// Carga rápida desde una foto: la app da un prompt para Gemini (u otra IA), que devuelve un CSV con lo que
// ve en el plato; ese CSV se pega (o se sube el archivo) y cada fila se carga POR GRAMOS: con el alimento de la
// tabla si ya existe, o creándolo antes con lo que estimó la IA.
// No hay ninguna clave ni conexión con Gemini: el paso por la IA lo hace la persona en su teléfono.
import { estado, emitir } from '../estado.js';
import { delegar, mostrar, visible, desplazarA } from '../lib/dom.js';
import { esc, fmtNum, normalizarTexto } from '../lib/texto.js';
import { encolarAlta, encolarAlimento } from '../servicios/cola.js';
import { esValido, macrosDe, registrarUso } from '../servicios/alimentos.js';

export const COLUMNAS = ['alimento', 'gramos', 'kcal', 'proteinas', 'carbos', 'grasas', 'fibra'];

export const PROMPT = `Mirá la foto de mi comida y estimá cada alimento que aparece.
Respondé SOLO con un CSV, sin texto antes ni después, separado por punto y coma, con esta primera fila:
alimento;gramos;kcal;proteinas;carbos;grasas;fibra
Una fila por alimento. "gramos" es la cantidad estimada del plato y kcal, proteinas, carbos, grasas y fibra
son los valores para ESA cantidad (no por 100 g). Números con punto decimal y sin unidades.
Ejemplo:
Pechuga de pollo a la plancha;150;248;46;0;5;0
Arroz blanco cocido;120;156;3;34;0;0`;

// Lee el CSV que devuelve la IA. Tolera bloque de código (```), separador ; , o tab, decimales con coma
// y la fila de encabezado opcional. Devuelve { filas, errores }.
export function leerCsvComida(texto) {
  const lineas = String(texto || '').replace(/```[a-z]*/gi, '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const filas = [], errores = [];
  if (!lineas.length) return { filas, errores: ['El texto está vacío.'] };
  const sep = lineas[0].includes(';') ? ';' : lineas[0].includes('\t') ? '\t' : ',';
  lineas.forEach((linea, i) => {
    const celdas = linea.split(sep).map(c => c.trim().replace(/^"|"$/g, ''));
    if (i === 0 && normalizarTexto(celdas[0]) === 'alimento') return;
    const nums = celdas.slice(1, 7).map(c => {
      const t = sep === ',' ? c : c.replace(',', '.');
      return t === '' ? 0 : Number(t);
    });
    const [gramos, kcal, proteinas, carbos, grasas, fibra = 0] = nums;
    const nombre = celdas[0];
    if (!nombre || nums.length < 5 || !(gramos > 0) || nums.some(n => !isFinite(n) || n < 0) || !(kcal > 0) || kcal > 5000) {
      errores.push(`Fila ${i + 1}: "${linea.slice(0, 60)}"`);
      return;
    }
    filas.push({ nombre: nombre.slice(0, 80), gramos, kcal, proteinas, carbos, grasas, fibra });
  });
  return { filas, errores };
}

// Qué alimento de la tabla usa cada fila. Por gramos solo sirve uno con porción en gramos (no un "plato" de
// porción 1): si el nombre ya existe como plato, se usa "<nombre> (foto)". Si no hay ninguno, se crea.
export function resolverFila(f, alimentos) {
  const buscar = (n) => alimentos.find(a => normalizarTexto(a.nombre) === normalizarTexto(n));
  for (const nombre of [f.nombre, f.nombre + ' (foto)']) {
    const a = buscar(nombre);
    if (!a) {
      return {
        nombre, existente: null,
        crear: { nombre, estado: 'Estimado por foto', categoria: 'Agregados desde la app', porcionBase: f.gramos, kcal: f.kcal, proteinas: f.proteinas, carbos: f.carbos, grasas: f.grasas, fibra: f.fibra },
        macros: { kcal: f.kcal, proteinas: f.proteinas, carbos: f.carbos, grasas: f.grasas }
      };
    }
    if (a.porcionBase > 1 && esValido(a)) return { nombre: a.nombre, existente: a, crear: null, macros: macrosDe(a, f.gramos) };
  }
  return null;
}

const plantilla = () => `
  <button type="button" class="btn-toggle" data-accion="abrir">📷 Cargar desde una foto (Gemini)</button>
  <div class="panel" id="panelFoto" style="display:none;">
    <div class="panel-titulo">Cargar desde una foto</div>
    <ol class="pasos">
      <li>Copiá el pedido y pegalo en Gemini junto con la foto del plato.
        <button type="button" class="btn-mini" data-accion="copiar">Copiar pedido</button></li>
      <li>Copiá el CSV que te responde y pegalo acá (o subí el archivo).</li>
    </ol>
    <textarea id="csvTexto" rows="5" placeholder="alimento;gramos;kcal;proteinas;carbos;grasas;fibra"></textarea>
    <input type="file" id="csvArchivo" accept=".csv,.txt,text/csv,text/plain">
    <div id="csvVista"></div>
    <div class="aviso-chico">Si un alimento ya está en la tabla se usan sus valores; si no, se agrega con lo que estimó la IA.</div>
    <button type="button" class="btn-add btn-acento" id="btnCsv" data-accion="cargar" disabled>Cargar en la comida elegida</button>
  </div>
`;

export function montarImportarFoto(raiz, comidaActual) {
  raiz.innerHTML = plantilla();
  const q = (s) => raiz.querySelector(s);
  const panel = q('#panelFoto');
  let filas = [];

  function vista() {
    const r = leerCsvComida(q('#csvTexto').value);
    filas = (q('#csvTexto').value.trim() ? r.filas : []).filter(f => f.gramos > 0)
      .map(f => ({ f, res: resolverFila(f, estado.alimentos) })).filter(x => x.res);
    const t = filas.reduce((s, x) => ({ kcal: s.kcal + x.res.macros.kcal, p: s.p + x.res.macros.proteinas }), { kcal: 0, p: 0 });
    q('#csvVista').innerHTML = !q('#csvTexto').value.trim() ? '' : `
      ${filas.map(({ f, res }) => `<div class="csv-fila"><b>${esc(res.nombre)}</b> · ${fmtNum(f.gramos)} g · ${fmtNum(res.macros.kcal)} kcal · P: ${fmtNum(res.macros.proteinas)}g
        <span class="texto-suave texto-chico">${res.existente ? '(valores de la tabla)' : '(nuevo)'}</span></div>`).join('')}
      ${filas.length ? `<div class="preview" style="display:block;">Total: <b>${fmtNum(t.kcal)} kcal</b> · P: <b>${fmtNum(t.p)}g</b></div>` : ''}
      ${r.errores.length ? `<div class="aviso-invalido">No se pudieron leer ${r.errores.length === 1 ? 'esta fila' : 'estas filas'}:<br>${r.errores.map(esc).join('<br>')}</div>` : ''}`;
    q('#btnCsv').disabled = !filas.length;
  }

  async function copiar() {
    try { await navigator.clipboard.writeText(PROMPT); alert('Pedido copiado. Pegalo en Gemini con la foto.'); }
    catch { prompt('Copiá este pedido:', PROMPT); }
  }

  function cargar() {
    if (!filas.length) return;
    const comida = comidaActual();
    if (!confirm(`¿Cargar ${filas.length === 1 ? '1 alimento' : filas.length + ' alimentos'} en ${comida}?`)) return;
    filas.forEach(({ f, res }) => {
      // El alta del alimento nuevo va antes en la misma cola que la carga, así nunca se carga sin él
      if (res.crear && !estado.alimentos.some(a => normalizarTexto(a.nombre) === normalizarTexto(res.nombre))) encolarAlimento(res.crear);
      registrarUso(res.nombre, 'g', f.gramos);
      encolarAlta({ comida, alimento: res.nombre, cantidad: f.gramos, preview: { cantidad: f.gramos + 'g', ...res.macros } });
    });
    q('#csvTexto').value = '';
    q('#csvArchivo').value = '';
    vista();
    mostrar(panel, false);
    emitir('agregado');
  }

  delegar(raiz, 'click', {
    abrir: () => { const a = !visible(panel); mostrar(panel, a); if (a) desplazarA(panel); },
    copiar,
    cargar
  });
  q('#csvTexto').addEventListener('input', vista);
  q('#csvArchivo').addEventListener('change', async (ev) => {
    const archivo = ev.target.files && ev.target.files[0];
    if (!archivo) return;
    q('#csvTexto').value = await archivo.text();
    vista();
  });
}

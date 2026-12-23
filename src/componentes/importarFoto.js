// Carga rápida desde una foto: la app da un prompt para Gemini (u otra IA), que devuelve un CSV con lo que
// ve en el plato; ese CSV se pega (o se sube el archivo) y cada fila se carga como un plato con sus macros.
// No hay ninguna clave ni conexión con Gemini: el paso por la IA lo hace la persona en su teléfono.
import { estado, emitir } from '../estado.js';
import { delegar, mostrar, visible, desplazarA } from '../lib/dom.js';
import { esc, fmtNum, normalizarTexto } from '../lib/texto.js';
import { horaActual } from '../lib/fechas.js';
import { encolar, encolarAlimento } from '../servicios/cola.js';
import { escribirAhora } from '../servicios/dia.js';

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
    if (!nombre || nums.length < 5 || nums.some(n => !isFinite(n) || n < 0) || !(kcal > 0) || kcal > 5000) {
      errores.push(`Fila ${i + 1}: "${linea.slice(0, 60)}"`);
      return;
    }
    filas.push({ nombre: nombre.slice(0, 80), gramos, kcal, proteinas, carbos, grasas, fibra });
  });
  return { filas, errores };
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
    <label class="check-ambos"><input type="checkbox" id="csvGuardarTabla"> Guardar también en la tabla de alimentos</label>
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
    filas = q('#csvTexto').value.trim() ? r.filas : [];
    const t = filas.reduce((s, f) => ({ kcal: s.kcal + f.kcal, p: s.p + f.proteinas }), { kcal: 0, p: 0 });
    q('#csvVista').innerHTML = !q('#csvTexto').value.trim() ? '' : `
      ${filas.map(f => `<div class="csv-fila"><b>${esc(f.nombre)}</b> · ${fmtNum(f.gramos)} g · ${fmtNum(f.kcal)} kcal · P: ${fmtNum(f.proteinas)}g</div>`).join('')}
      ${filas.length ? `<div class="preview" style="display:block;">Total: <b>${fmtNum(t.kcal)} kcal</b> · P: <b>${fmtNum(t.p)}g</b></div>` : ''}
      ${r.errores.length ? `<div class="aviso-invalido">No se pudieron leer ${r.errores.length === 1 ? 'esta fila' : 'estas filas'}:<br>${r.errores.map(esc).join('<br>')}</div>` : ''}`;
    q('#btnCsv').disabled = !filas.length;
  }

  async function copiar() {
    try { await navigator.clipboard.writeText(PROMPT); alert('Pedido copiado. Pegalo en Gemini con la foto.'); }
    catch { prompt('Copiá este pedido:', PROMPT); }
  }

  async function cargar() {
    if (!filas.length) return;
    const comida = comidaActual();
    if (!confirm(`¿Cargar ${filas.length === 1 ? '1 alimento' : filas.length + ' alimentos'} en ${comida}?`)) return;
    const guardarTabla = q('#csvGuardarTabla').checked;
    filas.forEach(f => {
      const m = { kcal: f.kcal, proteinas: f.proteinas, carbos: f.carbos, grasas: f.grasas, fibra: f.fibra };
      // Se carga como plato (sus macros tal cual, cantidad 1): no depende de que exista en la tabla
      encolar({
        tipo: 'add',
        usuario: estado.usuario,
        descripcion: f.nombre,
        payload: { action: 'addManualDish', usuario: estado.usuario, comida, nombrePlato: f.nombre, ...m, hora: horaActual() },
        preview: { comida, alimento: f.nombre, cantidad: '1 plato', ...m }
      });
    });
    if (guardarTabla) {
      for (const f of filas) {
        if (!(f.gramos > 0) || estado.alimentos.some(a => normalizarTexto(a.nombre) === normalizarTexto(f.nombre))) continue;
        const alimento = { nombre: f.nombre, estado: 'Estimado por foto', porcionBase: f.gramos, kcal: f.kcal, proteinas: f.proteinas, carbos: f.carbos, grasas: f.grasas, fibra: f.fibra };
        if (navigator.onLine) { try { await escribirAhora({ action: 'addFood', alimento }); } catch { encolarAlimento(alimento); } }
        else encolarAlimento(alimento);
      }
    }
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

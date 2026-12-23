// Carga con Gemini: una foto o una descripción se manda al Apps Script, que consulta a Gemini (la clave queda
// en el servidor) y devuelve los alimentos estimados. Alternativa sin eso: pegar el CSV que devuelve Gemini.
// Cada fila se carga POR GRAMOS: con el alimento de la
// tabla si ya existe, o creándolo antes con lo que estimó la IA.
import { estado, emitir } from '../estado.js';
import { delegar, mostrar, visible, desplazarA } from '../lib/dom.js';
import { esc, fmtNum, normalizarTexto } from '../lib/texto.js';
import { encolarAlta, encolarAlimento } from '../servicios/cola.js';
import { esValido, macrosDe, registrarUso } from '../servicios/alimentos.js';
import { apiPost, esErrorDeRed, esErrorDeClave, pedirClave } from '../servicios/api.js';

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

// Achica la foto antes de mandarla (lado mayor 1280 px, JPEG): de varios MB a ~200 KB
export async function prepararFoto(archivo, maximo = 1280) {
  const url = URL.createObjectURL(archivo);
  try {
    const img = await new Promise((ok, mal) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => mal(new Error('No se pudo leer la foto.'));
      i.src = url;
    });
    const escala = Math.min(1, maximo / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * escala);
    canvas.height = Math.round(img.naturalHeight * escala);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return { imagen: canvas.toDataURL('image/jpeg', 0.8).split(',')[1], mimeType: 'image/jpeg' };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Fila de Gemini (alimento, gramos, ...) al formato interno (nombre, gramos, ...)
const desdeGemini = (a) => ({ nombre: a.alimento, gramos: a.gramos, kcal: a.kcal, proteinas: a.proteinas, carbos: a.carbos, grasas: a.grasas, fibra: a.fibra || 0 });

const plantilla = () => `
  <button type="button" class="btn-toggle" data-accion="abrir">📷 Cargar con foto o descripción (Gemini)</button>
  <div class="panel" id="panelFoto" style="display:none;">
    <div class="panel-titulo">Cargar con Gemini</div>
    <label class="btn-foto" for="fotoArchivo">📷 Sacar o elegir foto</label>
    <input type="file" id="fotoArchivo" accept="image/*" capture="environment" hidden>
    <label for="fotoTexto">…o describí lo que comiste (también sirve para aclarar la foto)</label>
    <textarea id="fotoTexto" rows="2" placeholder="Ej: 2 huevos revueltos y una tostada con queso crema"></textarea>
    <button type="button" class="btn-toggle" id="btnAnalizar" data-accion="analizar">✨ Analizar descripción</button>
    <div class="aviso-chico" id="fotoEstado"></div>

    <div id="csvVista"></div>
    <div class="aviso-chico" id="avisoTabla" style="display:none;">Si un alimento ya está en la tabla se usan sus valores; si no, se agrega con lo estimado. Podés ajustar los gramos.</div>
    <button type="button" class="btn-add btn-acento" id="btnCsv" data-accion="cargar" disabled>Cargar en la comida elegida</button>

    <details class="csv-alternativa">
      <summary>Sin Gemini en la app: pegar un CSV</summary>
      <div class="aviso-chico">Copiá el pedido, pegalo en Gemini con la foto y pegá acá lo que responde (o subí el archivo).
        <button type="button" class="btn-mini" data-accion="copiar">Copiar pedido</button></div>
      <textarea id="csvTexto" rows="4" placeholder="alimento;gramos;kcal;proteinas;carbos;grasas;fibra"></textarea>
      <input type="file" id="csvArchivo" accept=".csv,.txt,text/csv,text/plain">
      <div id="csvErrores"></div>
    </details>
  </div>
`;

export function montarImportarFoto(raiz, comidaActual) {
  raiz.innerHTML = plantilla();
  const q = (s) => raiz.querySelector(s);
  const panel = q('#panelFoto');
  let base = [];    // filas estimadas (gramos y macros de la estimación)
  let cant = [];    // gramos a cargar de cada fila (se pueden ajustar)

  // Macros de una fila para la cantidad elegida
  function resolver(i) {
    const f = base[i];
    const res = resolverFila(f, estado.alimentos);
    if (!res) return null;
    const g = Number(cant[i]) || 0;
    const macros = res.existente ? macrosDe(res.existente, g)
      : Object.fromEntries(['kcal', 'proteinas', 'carbos', 'grasas'].map(k => [k, f[k] * g / f.gramos]));
    return { ...res, macros, g };
  }

  function ponerFilas(filas) {
    base = filas.filter(f => f.gramos > 0);
    cant = base.map(f => f.gramos);
    vista();
  }

  function vista() {
    const rs = base.map((f, i) => resolver(i));
    const validas = rs.filter(r => r && r.g > 0);
    const t = validas.reduce((s, r) => ({ kcal: s.kcal + r.macros.kcal, p: s.p + r.macros.proteinas }), { kcal: 0, p: 0 });
    q('#csvVista').innerHTML = !base.length ? '' : `
      ${rs.map((r, i) => !r ? '' : `
        <div class="csv-fila">
          <div class="csv-fila-info"><b>${esc(r.nombre)}</b> <span class="texto-suave texto-chico">${r.existente ? '(de la tabla)' : '(nuevo)'}</span><br>
            <span class="texto-chico">${fmtNum(r.macros.kcal)} kcal · P: ${fmtNum(r.macros.proteinas)}g · C: ${fmtNum(r.macros.carbos)}g · G: ${fmtNum(r.macros.grasas)}g</span></div>
          <input type="number" class="ingrediente-gramos csv-gramos" data-indice="${i}" inputmode="decimal" value="${esc(cant[i])}" aria-label="Gramos de ${esc(r.nombre)}">
          <span class="texto-suave texto-chico">g</span>
          <button type="button" class="btn-del" data-accion="quitar" data-indice="${i}" aria-label="Quitar ${esc(r.nombre)}">✕</button>
        </div>`).join('')}
      ${validas.length ? `<div class="preview" style="display:block;">Total: <b>${fmtNum(t.kcal)} kcal</b> · P: <b>${fmtNum(t.p)}g</b></div>` : ''}`;
    mostrar(q('#avisoTabla'), validas.length > 0);
    q('#btnCsv').disabled = !validas.length;
  }

  function leerCsv() {
    const r = leerCsvComida(q('#csvTexto').value);
    q('#csvErrores').innerHTML = q('#csvTexto').value.trim() && r.errores.length
      ? `<div class="aviso-invalido">No se pudieron leer ${r.errores.length === 1 ? 'esta fila' : 'estas filas'}:<br>${r.errores.map(esc).join('<br>')}</div>` : '';
    ponerFilas(q('#csvTexto').value.trim() ? r.filas : []);
  }

  async function analizar(datos) {
    const estadoTxt = q('#fotoEstado');
    if (!navigator.onLine) return alert('Sin conexión: Gemini necesita internet. Podés pegar un CSV más abajo.');
    estadoTxt.textContent = '✨ Analizando con Gemini…';
    q('#btnAnalizar').disabled = true;
    try {
      const r = await apiPost({ action: 'analizarComida', usuario: estado.usuario, ...datos, texto: q('#fotoTexto').value.trim() });
      const filas = (r && r.alimentos || []).map(desdeGemini);
      estadoTxt.textContent = filas.length ? 'Revisá la lista y ajustá los gramos si hace falta.' : 'Gemini no reconoció comida. Probá con otra foto o una descripción.';
      ponerFilas(filas);
    } catch (err) {
      estadoTxt.textContent = '';
      if (esErrorDeClave(err)) { if (pedirClave()) return analizar(datos); return; }
      alert(esErrorDeRed(err) ? 'Sin conexión.' : err.message.includes('GEMINI_API_KEY')
        ? 'Falta configurar la clave de Gemini en el Apps Script. Mientras tanto podés pegar un CSV.' : err.message);
    } finally {
      q('#btnAnalizar').disabled = false;
    }
  }

  async function copiar() {
    try { await navigator.clipboard.writeText(PROMPT); alert('Pedido copiado. Pegalo en Gemini con la foto.'); }
    catch { prompt('Copiá este pedido:', PROMPT); }
  }

  function cargar() {
    const items = base.map((f, i) => ({ f, r: resolver(i) })).filter(x => x.r && x.r.g > 0);
    if (!items.length) return;
    const comida = comidaActual();
    if (!confirm(`¿Cargar ${items.length === 1 ? '1 alimento' : items.length + ' alimentos'} en ${comida}?`)) return;
    items.forEach(({ r }) => {
      // El alta del alimento nuevo va antes en la misma cola que la carga, así nunca se carga sin él
      if (r.crear && !estado.alimentos.some(a => normalizarTexto(a.nombre) === normalizarTexto(r.nombre))) encolarAlimento(r.crear);
      registrarUso(r.nombre, 'g', r.g);
      encolarAlta({ comida, alimento: r.nombre, cantidad: r.g, preview: { cantidad: r.g + 'g', ...r.macros } });
    });
    ['#csvTexto', '#csvArchivo', '#fotoTexto', '#fotoArchivo'].forEach(s => { q(s).value = ''; });
    q('#fotoEstado').textContent = '';
    q('#csvErrores').innerHTML = '';
    ponerFilas([]);
    mostrar(panel, false);
    emitir('agregado');
  }

  delegar(raiz, 'click', {
    abrir: () => { const a = !visible(panel); mostrar(panel, a); if (a) desplazarA(panel); },
    analizar: () => {
      if (!q('#fotoTexto').value.trim()) return alert('Escribí lo que comiste, o sacá una foto.');
      analizar({});
    },
    quitar: (el) => { const i = Number(el.dataset.indice); base.splice(i, 1); cant.splice(i, 1); vista(); },
    copiar,
    cargar
  });
  q('#fotoArchivo').addEventListener('change', async (ev) => {
    const archivo = ev.target.files && ev.target.files[0];
    if (!archivo) return;
    try { await analizar(await prepararFoto(archivo)); }
    catch (err) { alert(err.message); }
    ev.target.value = '';
  });
  raiz.addEventListener('input', (ev) => {
    if (ev.target.id === 'csvTexto') return leerCsv();
    if (!ev.target.classList.contains('csv-gramos')) return;
    cant[Number(ev.target.dataset.indice)] = Number(String(ev.target.value).replace(',', '.')) || 0;
    // Solo se actualizan los números (sin redibujar, para no perder el foco del campo)
    const fila = ev.target.closest('.csv-fila');
    const r = resolver(Number(ev.target.dataset.indice));
    if (r) fila.querySelector('.csv-fila-info .texto-chico:last-child').textContent =
      `${fmtNum(r.macros.kcal)} kcal · P: ${fmtNum(r.macros.proteinas)}g · C: ${fmtNum(r.macros.carbos)}g · G: ${fmtNum(r.macros.grasas)}g`;
    const total = base.map((f, i) => resolver(i)).filter(x => x && x.g > 0)
      .reduce((s, x) => ({ kcal: s.kcal + x.macros.kcal, p: s.p + x.macros.proteinas }), { kcal: 0, p: 0 });
    const prev = q('#csvVista .preview');
    if (prev) prev.innerHTML = `Total: <b>${fmtNum(total.kcal)} kcal</b> · P: <b>${fmtNum(total.p)}g</b>`;
  });
  q('#csvArchivo').addEventListener('change', async (ev) => {
    const archivo = ev.target.files && ev.target.files[0];
    if (!archivo) return;
    q('#csvTexto').value = await archivo.text();
    leerCsv();
  });
}

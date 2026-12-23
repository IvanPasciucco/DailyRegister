// Alimento nuevo en la Tabla de Alimentos (a mano o desde el código de barras con Open Food Facts)
// y corrección de los datos de uno existente (el nombre no se cambia: lo usan los registros y el historial)
import { estado, escuchar, emitir } from '../estado.js';
import { delegar, mostrar, visible, conBotonOcupado, desplazarA } from '../lib/dom.js';
import { esc, fmtNum, normalizarTexto } from '../lib/texto.js';
import { buscarPorNombre, camposInvalidos } from '../servicios/alimentos.js';
import { escribirAhora } from '../servicios/dia.js';
import { encolarAlimento } from '../servicios/cola.js';
import { codigoValido, buscarProducto } from '../servicios/openfoodfacts.js';
import { abrirEscaner } from './escaner.js';

// Campos del formulario: id del input → clave del alimento
const TEXTOS = { aNombre: 'nombre', aEstado: 'estado', aCategoria: 'categoria', aCasera: 'medidaCasera', aCodigo: 'codigo' };
const NUMEROS = { aPorcion: 'porcionBase', aKcal: 'kcal', aProt: 'proteinas', aCarb: 'carbos', aGras: 'grasas', aFib: 'fibra' };
// Opcionales: vacíos no se mandan (no pisan lo que haya en la planilla)
const OPCIONALES = { aAzucar: 'azucar', aSodio: 'sodio' };

const campo = (id, etiqueta, tipo, extra = '') =>
  `<div><label for="${id}">${etiqueta}</label><input type="${tipo}" id="${id}" ${tipo === 'number' ? 'inputmode="decimal"' : ''} ${extra}></div>`;

const plantilla = () => `
  <button type="button" class="btn-toggle" data-accion="abrir">+ Agregar alimento nuevo a la tabla</button>
  <div id="panelAlimento" class="panel" style="display:none;">
    <div class="panel-titulo" id="tituloAlimento">Alimento nuevo</div>
    <button type="button" class="btn-secondary" id="btnEscanear" data-accion="escanear">📷 Escanear código de barras</button>
    <div id="avisoEscaneo" class="aviso-chico" style="display:none;"></div>
    <label for="aNombre">Nombre</label>
    <input type="text" id="aNombre" placeholder="Ej: Yogur griego natural">
    <div class="grid-2">
      ${campo('aEstado', 'Estado', 'text', 'list="listaEstados" placeholder="Ej: Envasado"')}
      ${campo('aCategoria', 'Categoría', 'text', 'list="listaCategorias" placeholder="Ej: Lácteos"')}
      ${campo('aPorcion', 'Porción (g o ml)', 'number', 'value="100"')}
      ${campo('aCasera', 'Medida casera', 'text', 'placeholder="Ej: 1 pote"')}
    </div>
    <div class="aviso-chico">Valores para esa porción:</div>
    <div class="grid-2">
      ${campo('aKcal', 'Calorías (kcal)', 'number')}
      ${campo('aProt', 'Proteínas (g)', 'number')}
      ${campo('aCarb', 'Carbos (g)', 'number')}
      ${campo('aGras', 'Grasas (g)', 'number')}
    </div>
    <div class="grid-2">
      ${campo('aFib', 'Fibra (g)', 'number', 'placeholder="Opcional"')}
      ${campo('aAzucar', 'Azúcares (g)', 'number', 'placeholder="Opcional"')}
      ${campo('aSodio', 'Sodio (mg)', 'number', 'placeholder="Opcional"')}
      ${campo('aCodigo', 'Código de barras', 'text', 'inputmode="numeric" placeholder="Opcional"')}
    </div>
    <datalist id="listaEstados"></datalist>
    <datalist id="listaCategorias"></datalist>
    <button type="button" class="btn-add btn-acento" id="btnAlimento" data-accion="guardar">Guardar en la tabla</button>
  </div>
`;

export function montarAlimentoNuevo(raiz) {
  raiz.innerHTML = plantilla();
  const panel = raiz.querySelector('#panelAlimento');
  const aviso = raiz.querySelector('#avisoEscaneo');
  const input = (id) => raiz.querySelector('#' + id);
  let editando = '';   // nombre del alimento que se corrige ('' = alimento nuevo)

  function ponerModo(nombreEditado) {
    editando = nombreEditado;
    input('tituloAlimento').textContent = editando ? 'Corregir alimento' : 'Alimento nuevo';
    input('aNombre').readOnly = !!editando;
    mostrar(input('btnEscanear'), !editando);
    input('btnAlimento').textContent = editando ? 'Guardar cambios' : 'Guardar en la tabla';
  }

  // Abre el formulario con los datos actuales del alimento (los inválidos quedan vacíos para completar)
  function abrirEdicion(nombre) {
    const a = buscarPorNombre(nombre);
    if (!a) return;
    limpiar();
    ponerModo(a.nombre);
    Object.entries(TEXTOS).forEach(([id, k]) => { input(id).value = a[k] || ''; });
    const malos = new Set(camposInvalidos(a));
    const etiqueta = { porcionBase: 'porción', kcal: 'calorías', proteinas: 'proteínas', carbos: 'carbos', grasas: 'grasas', fibra: 'fibra' };
    Object.entries(NUMEROS).forEach(([id, k]) => {
      const v = Number(a[k]);
      input(id).value = malos.has(etiqueta[k]) || !isFinite(v) ? '' : (v || (k === 'porcionBase' ? 100 : 0));
    });
    Object.entries(OPCIONALES).forEach(([id, k]) => { input(id).value = a[k] == null ? '' : a[k]; });
    mostrar(panel, true);
    desplazarA(panel);
  }

  function abrir(nombre) {
    const conNombre = typeof nombre === 'string' && nombre.trim();
    if (editando) {
      // Venía corrigiendo otro alimento: se abre vacío para uno nuevo
      limpiar();
      if (!conNombre) return mostrar(panel, true);
    }
    if (conNombre) {
      mostrar(panel, true);
      input('aNombre').value = nombre.trim();
      desplazarA(panel);
      return;
    }
    mostrar(panel, !visible(panel));
  }

  function limpiar() {
    raiz.querySelectorAll('#panelAlimento input').forEach(i => { i.value = ''; });
    input('aPorcion').value = '100';
    mostrar(aviso, false);
    ponerModo('');
  }

  // Estados y categorías existentes como sugerencias
  function actualizarSugerencias() {
    const unicos = (k) => [...new Set(estado.alimentos.map(a => String(a[k] || '').trim()).filter(Boolean))]
      .sort((x, y) => x.localeCompare(y, 'es'))
      .map(v => `<option value="${esc(v)}"></option>`).join('');
    input('listaEstados').innerHTML = unicos('estado');
    input('listaCategorias').innerHTML = unicos('categoria');
  }

  function leerFormulario() {
    const a = {};
    Object.entries(TEXTOS).forEach(([id, k]) => { a[k] = input(id).value.trim(); });
    Object.entries(NUMEROS).forEach(([id, k]) => {
      const t = input(id).value.trim();
      a[k] = t === '' ? 0 : Number(t.replace(',', '.'));
    });
    Object.entries(OPCIONALES).forEach(([id, k]) => {
      const t = input(id).value.trim();
      if (t !== '') a[k] = Number(t.replace(',', '.'));
    });
    if (!a.codigo) delete a.codigo;
    return a;
  }

  async function guardar(btn) {
    const alimento = leerFormulario();
    if (!alimento.nombre) return alert('Ingresá el nombre del alimento.');
    if (!editando && estado.alimentos.some(a => normalizarTexto(a.nombre) === normalizarTexto(alimento.nombre))) {
      return alert(`Ya existe "${alimento.nombre}" en la tabla.`);
    }
    if (!(alimento.porcionBase > 0)) return alert('La porción tiene que ser mayor a 0.');
    if (alimento.codigo && !codigoValido(alimento.codigo)) return alert('El código de barras tiene que tener entre 8 y 14 números.');
    if (alimento.codigo) alimento.codigo = codigoValido(alimento.codigo);
    const nums = ['kcal', 'proteinas', 'carbos', 'grasas', 'fibra', 'azucar', 'sodio'].filter(k => alimento[k] !== undefined);
    if (nums.some(k => !isFinite(alimento[k]) || alimento[k] < 0)) return alert('Revisá los valores: tienen que ser números de 0 en adelante.');
    if (alimento.kcal <= 0) return alert('Ingresá las calorías de la porción.');

    // Controles de sentido común (se pueden saltear)
    const suma = alimento.proteinas + alimento.carbos + alimento.grasas + alimento.fibra;
    if (alimento.porcionBase > 1 && suma > alimento.porcionBase * 1.05 &&
        !confirm(`Los macros suman ${fmtNum(suma)}g y la porción es de ${fmtNum(alimento.porcionBase)}g. ¿Guardar igual?`)) return;
    const estimadas = 4 * alimento.proteinas + 4 * alimento.carbos + 9 * alimento.grasas;
    if (estimadas > 0 && Math.abs(estimadas - alimento.kcal) / alimento.kcal > 0.35 &&
        !confirm(`Las calorías (${fmtNum(alimento.kcal)}) no coinciden con los macros (≈${fmtNum(estimadas)} kcal). ¿Guardar igual?`)) return;

    const nombre = editando;
    const payload = nombre ? { action: 'updateFood', nombre, alimento } : { action: 'addFood', alimento };
    // Sin señal, un alimento nuevo queda en espera y ya se puede usar (las cargas van detrás en la misma cola)
    const ok = !nombre && !navigator.onLine
      ? encolarAlimento(alimento)
      : await conBotonOcupado(btn, 'Guardando...', () => escribirAhora(payload));
    if (!ok) return;
    limpiar();
    mostrar(panel, false);
    emitir('elegir-alimento', nombre ? { nombre } : { nombre: alimento.nombre, defecto: true });
  }

  // ---------- Código de barras ----------

  async function completarDesdeCodigo(codigo) {
    const limpio = codigoValido(codigo);
    if (!limpio) return alert('El código de barras tiene que tener entre 8 y 14 números.');
    mostrar(aviso, true);
    aviso.textContent = 'Buscando el producto...';
    try {
      const p = await buscarProducto(limpio);
      if (!p) {
        aviso.textContent = `No encontré el código ${limpio} en Open Food Facts. Cargá los datos a mano desde la etiqueta.`;
        return;
      }
      Object.entries({ ...TEXTOS, ...NUMEROS, ...OPCIONALES }).forEach(([id, k]) => { if (p[k] !== undefined) input(id).value = p[k]; });
      aviso.textContent = 'Datos de Open Food Facts cada 100 g. Revisalos contra la etiqueta antes de guardar.';
    } catch (err) {
      aviso.textContent = 'No se pudo consultar Open Food Facts (¿sin conexión?). Cargá los datos a mano.';
    }
  }

  async function escanear() {
    const codigo = await abrirEscaner();
    if (codigo) await completarDesdeCodigo(codigo);
  }

  // Código escaneado desde el buscador que no está en la tabla: formulario nuevo con los datos del producto
  async function desdeCodigo(codigo) {
    limpiar();
    mostrar(panel, true);
    input('aCodigo').value = codigo;
    desplazarA(panel);
    await completarDesdeCodigo(codigo);
  }

  delegar(raiz, 'click', { abrir, guardar, escanear });
  escuchar('datos', actualizarSugerencias);
  escuchar('abrir-alimento-nuevo', abrir);
  escuchar('editar-alimento', abrirEdicion);
  escuchar('alimento-desde-codigo', desdeCodigo);
}

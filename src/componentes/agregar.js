// Tarjeta "Agregar alimento": comida, repetir de ayer, chips (combos y favoritos), buscador,
// cantidad por gramos o unidades, vista previa y guardado. Adentro monta el plato manual y el alimento nuevo.
import { NOMBRE_VISIBLE, ORDEN_COMIDAS, USUARIOS } from '../config.js';
import { estado, escuchar, emitir } from '../estado.js';
import { delegar, mostrar, visible, confirmarEnBoton, desplazarA } from '../lib/dom.js';
import { comidaPorHora, fechaLarga, isoHaceDias } from '../lib/fechas.js';
import { esc, plural } from '../lib/texto.js';
import {
  buscarAlimentos, buscarPorNombre, camposInvalidos, esValido, esPlato, macrosDe,
  leerPrefs, registrarUso, chipsFavoritos, leerCombos, quitarCombo
} from '../servicios/alimentos.js';
import { encolarAlta } from '../servicios/cola.js';
import { diaAnteriorConDatos, itemsParaRepetir } from '../servicios/historial.js';
import { montarPlatoManual } from './platoManual.js';
import { montarAlimentoNuevo } from './alimentoNuevo.js';
import { montarImportarFoto } from './importarFoto.js';
import { abrirEscaner } from './escaner.js';
import { codigoValido } from '../servicios/openfoodfacts.js';

const avisoInvalido = (malos) => `<div class="aviso-invalido" style="margin-top:0;">⚠ Este alimento tiene mal cargado: <b>${esc(malos.join(', '))}</b>.` +
  `<button type="button" class="btn-corregir" data-accion="corregir">Corregir ahora</button></div>`;

// El otro usuario (para "cargar también para...")
const otroUsuario = () => USUARIOS.find(u => u !== estado.usuario);

const plantilla = () => `
  <h2><span class="icono" aria-hidden="true">➕</span>Agregar alimento</h2>
  <label for="comida">Comida</label>
  <select id="comida">
    ${ORDEN_COMIDAS.map(c => `<option value="${c}">${c}</option>`).join('')}
  </select>
  <button type="button" class="btn-secondary" id="btnRepetirAyer" data-accion="repetirAyer" style="display:none;"></button>

  <div class="fav-row" id="favRow" style="display:none;"></div>
  <button type="button" class="btn-link" id="linkCombos" data-accion="verCombos" style="display:none; margin-top:0;">Administrar combos</button>
  <div id="panelCombos" class="panel" style="display:none; margin-top:4px;"></div>

  <label for="buscador">Buscar y elegir alimento</label>
  <div class="fila-buscador">
    <input type="text" id="buscador" placeholder="Ej: pollo, arroz, huevo..." autocomplete="off">
    <button type="button" class="btn-escanear" id="btnEscanearBuscar" data-accion="escanear" aria-label="Escanear código de barras" title="Escanear código de barras">📷</button>
  </div>
  <div class="resultados" id="resultados"></div>
  <div class="seleccion vacia" id="seleccion"></div>

  <div class="fila-modos">
    <button type="button" id="modoGramos" class="user-btn btn-modo active" data-accion="modo" data-modo="g">Por gramos (g/ml)</button>
    <button type="button" id="modoUnidades" class="user-btn btn-modo" data-accion="modo" data-modo="u">Por unidad</button>
  </div>

  <label for="cantidad" id="labelCantidad">Cantidad pesada (g o ml)</label>
  <div class="fila-cantidad">
    <button type="button" id="btnMenos" class="user-btn btn-paso" data-accion="paso" data-delta="-0.5" style="display:none;">−</button>
    <input type="number" id="cantidad" placeholder="Ej: 150" inputmode="decimal">
    <button type="button" id="btnMas" class="user-btn btn-paso" data-accion="paso" data-delta="0.5" style="display:none;">+</button>
  </div>

  <div class="preview" id="previewBox"></div>

  <label class="check-ambos"><input type="checkbox" id="paraAmbos"> También cargarlo para <span id="nombreOtro"></span></label>
  <button type="button" class="btn-add" id="btnAdd" data-accion="guardar">+ Agregar al registro</button>

  <div class="zona-extra">
    <div id="zonaFoto"></div>
    <div id="zonaPlatoManual"></div>
    <div id="zonaAlimentoNuevo"></div>
  </div>
`;

export function montarAgregar(raiz) {
  raiz.innerHTML = plantilla();
  const q = (sel) => raiz.querySelector(sel);
  const selComida = q('#comida');
  const buscador = q('#buscador');
  const inpCantidad = q('#cantidad');

  let elegido = '';          // nombre del alimento elegido
  let modo = 'g';            // 'g' gramos/ml | 'u' unidades/porciones
  let cantidadAuto = true;   // la cantidad la puso la app (no el usuario)

  const alimentoElegido = () => buscarPorNombre(elegido);

  // ---------- Buscador y selección ----------

  function renderResultados() {
    const cont = q('#resultados');
    const texto = buscador.value.trim();
    if (!texto) { cont.innerHTML = ''; return; }
    const res = buscarAlimentos(texto);
    const botones = res.map(a => `
      <button type="button" class="resultado" data-accion="elegir" data-nombre="${esc(a.nombre)}">
        ${esc(a.nombre)} <span class="estado">(${esc(a.estado)})${camposInvalidos(a).length ? ' ⚠ revisar planilla' : ''}</span>
      </button>`).join('');
    const nuevo = `<button type="button" class="resultado nuevo" data-accion="nuevoAlimento">+ No está: agregar "${esc(texto)}" a la tabla</button>`;
    cont.innerHTML = (res.length ? botones : '<div class="loading" style="padding:8px;">Sin resultados.</div>') + nuevo;
  }

  function renderSeleccion() {
    const box = q('#seleccion');
    const a = alimentoElegido();
    box.classList.toggle('vacia', !a);
    box.innerHTML = a
      ? `<span>Elegido: <b>${esc(a.nombre)}</b> <span class="texto-suave">(${esc(a.estado)})</span></span>
         <span class="seleccion-acciones">
           <button type="button" data-accion="corregir" aria-label="Corregir los datos del alimento" title="Corregir datos">✏️</button>
           <button type="button" data-accion="quitar" aria-label="Quitar">✕</button>
         </span>`
      : 'Buscá un alimento y tocalo en la lista';
  }

  // opciones.defecto: si no hay cantidad recordada, pone una porción típica
  // opciones.modo / opciones.valor: cantidad exacta (sugerencias de proteína)
  function elegir(nombre, opciones = {}) {
    const a = buscarPorNombre(nombre);
    if (!a) return;
    elegido = a.nombre;
    buscador.value = '';
    renderResultados();
    renderSeleccion();
    if (opciones.modo) {
      cambiarModo(opciones.modo);
      inpCantidad.value = opciones.valor;
      cantidadAuto = true;
    } else {
      // Platos manuales (porción = 1 plato): siempre por unidad, nunca por gramos
      if (esPlato(a) && modo === 'g') cambiarModo('u');
      // No pisar una cantidad que escribió el usuario (salvo con opciones.defecto)
      if (opciones.defecto || cantidadAuto || !inpCantidad.value) aplicarCantidadRecordada(a, !!opciones.defecto);
    }
    actualizarPreview();
    if (opciones.desplazar) desplazarA(buscador);
  }

  function quitarSeleccion() {
    elegido = '';
    renderSeleccion();
    actualizarPreview();
  }

  // Pone la cantidad que usaste la última vez; si no hay y usarDefecto, una porción típica
  function aplicarCantidadRecordada(a, usarDefecto) {
    const pref = leerPrefs()[a.nombre];
    if (pref && pref.modo && pref.valor > 0) {
      cambiarModo(pref.modo);
      inpCantidad.value = pref.valor;
    } else if (usarDefecto) {
      // Contable = tiene medida casera cargada en la planilla
      cambiarModo(a.medidaCasera ? 'u' : 'g');
      inpCantidad.value = a.medidaCasera ? '1' : (a.porcionBase || 100);
    } else {
      return;
    }
    cantidadAuto = true;
  }

  // Alimentos nuevos del servidor: se conserva el elegido si sigue existiendo
  function refrescarAlimentos() {
    if (elegido && !alimentoElegido()) elegido = '';
    renderResultados();
    renderSeleccion();
    actualizarPreview();
  }

  // ---------- Cantidad y vista previa ----------

  function cambiarModo(nuevo) {
    modo = nuevo;
    const esUnidad = modo === 'u';
    q('#modoGramos').classList.toggle('active', !esUnidad);
    q('#modoUnidades').classList.toggle('active', esUnidad);
    q('#labelCantidad').textContent = esUnidad ? 'Cantidad de unidades / porciones (ej: 1, 1.5, 2)' : 'Cantidad pesada (g o ml)';
    mostrar(q('#btnMenos'), esUnidad);
    mostrar(q('#btnMas'), esUnidad);
    inpCantidad.placeholder = esUnidad ? 'Ej: 1' : 'Ej: 150';
    inpCantidad.value = esUnidad ? '1' : '';
    cantidadAuto = true;
    actualizarPreview();
  }

  function calcularGramos() {
    const a = alimentoElegido();
    const val = Number(inpCantidad.value);
    if (!a || !val || val <= 0) return { a, gramos: 0, unidades: 0 };
    const gramos = modo === 'u' ? Math.round(val * (a.porcionBase || 100)) : val;
    return { a, gramos, unidades: val };
  }

  function actualizarPreview() {
    const box = q('#previewBox');
    const { a, gramos, unidades } = calcularGramos();
    const malos = camposInvalidos(alimentoElegido());
    if (malos.length) {
      box.innerHTML = avisoInvalido(malos);
      return mostrar(box, true);
    }
    if (!a || !gramos) return mostrar(box, false);
    const mac = macrosDe(a, gramos);
    const extraUnidad = modo === 'u' ? `<b>${unidades} unid.</b> (${esc(a.medidaCasera || (a.porcionBase + 'g'))}) ≈ ` : '';
    box.innerHTML = `${extraUnidad}<b>${gramos}g</b> · <b>${Math.round(mac.kcal)} kcal</b> · P: ${Math.round(mac.proteinas)}g | C: ${Math.round(mac.carbos)}g | G: ${Math.round(mac.grasas)}g`;
    mostrar(box, true);
  }

  // ---------- Guardar ----------

  function guardar(btn) {
    const comida = selComida.value;
    const { a, gramos } = calcularGramos();
    if (!a || !gramos) return alert('Ingresá un alimento y una cantidad mayor a 0.');
    const malos = camposInvalidos(a);
    if (malos.length) {
      return alert(`"${a.nombre}" tiene mal cargado en la planilla: ${malos.join(', ')}.\nTocá ✏️ junto al alimento para corregirlo antes de registrarlo.`);
    }

    registrarUso(a.nombre, modo, Number(inpCantidad.value));
    const preview = { cantidad: gramos + 'g', ...macrosDe(a, gramos) };
    encolarAlta({ comida, alimento: a.nombre, cantidad: gramos, preview });
    const ambos = q('#paraAmbos').checked;
    if (ambos) encolarAlta({ comida, alimento: a.nombre, cantidad: gramos, preview, usuario: otroUsuario() });
    q('#paraAmbos').checked = false;

    // El formulario queda libre enseguida para cargar lo siguiente
    inpCantidad.value = modo === 'u' ? '1' : '';
    cantidadAuto = true;
    buscador.value = '';
    elegido = '';
    refrescarAlimentos();
    confirmarEnBoton(btn, ambos ? 'Agregado para los dos ✓' : 'Agregado ✓', 1200);
    emitir('agregado');
  }

  // ---------- Chips: combos y favoritos ----------

  function renderChips() {
    const row = q('#favRow');
    const chips = chipsFavoritos();
    const combos = leerCombos();
    mostrar(row, chips.length || combos.length, 'flex');
    row.innerHTML = combos
      .map((c, i) => `<button type="button" class="fav-chip combo" data-accion="combo" data-indice="${i}">⚡ ${esc(c.nombre)}</button>`)
      .join('') + chips
      .map(x => `<button type="button" class="fav-chip" data-accion="favorito" data-nombre="${esc(x.nombre)}">${esc(x.label)}</button>`)
      .join('');
    mostrar(q('#linkCombos'), combos.length);
    if (!combos.length) mostrar(q('#panelCombos'), false);
    else if (visible(q('#panelCombos'))) renderPanelCombos();
  }

  function usarCombo(i) {
    const combo = leerCombos()[i];
    if (!combo) return;
    const comida = selComida.value;
    const items = combo.items.filter(it => esValido(buscarPorNombre(it.alimento)));
    if (!items.length) return alert('Los alimentos de este combo ya no están en la tabla o tienen datos inválidos.');
    const faltan = combo.items.length - items.length;
    const lista = items.map(it => `• ${it.alimento} (${it.cantidad})`).join('\n');
    if (!confirm(`¿Cargar "${combo.nombre}" en ${comida}?\n\n${lista}${faltan ? `\n\n(${faltan} se omite por datos inválidos)` : ''}`)) return;
    items.forEach(it => {
      registrarUso(it.alimento);
      encolarAlta({ comida, alimento: it.alimento, cantidad: it.cantidad, preview: { cantidad: it.cantidad, ...macrosDe(buscarPorNombre(it.alimento), it.cantidad) } });
    });
    emitir('agregado');
  }

  function renderPanelCombos() {
    const combos = leerCombos();
    q('#panelCombos').innerHTML = combos.length
      ? combos.map((c, i) => `
          <div class="combo-fila">
            <span><b>${esc(c.nombre)}</b> <span class="texto-suave texto-chico">· ${esc(c.items.map(it => it.alimento).join(', '))}</span></span>
            <button type="button" class="btn-del" data-accion="borrarCombo" data-indice="${i}">Borrar</button>
          </div>`).join('')
      : '<div class="loading" style="padding:8px;">No hay combos.</div>';
  }

  function verCombos() {
    const panel = q('#panelCombos');
    const abrir = !visible(panel);
    mostrar(panel, abrir);
    if (abrir) renderPanelCombos();
  }

  function borrarCombo(i) {
    const combo = leerCombos()[i];
    if (!combo || !confirm(`¿Borrar el combo "${combo.nombre}"?`)) return;
    quitarCombo(i);
  }

  // ---------- Repetir la comida de ayer ----------

  const cuandoFue = (d) => d.fecha === isoHaceDias(1) ? 'de ayer' : 'del ' + fechaLarga(d.fecha);

  function paraRepetir() {
    const d = diaAnteriorConDatos();
    return { d, items: d ? itemsParaRepetir(d, selComida.value) : [] };
  }

  function actualizarRepetirAyer() {
    const btn = q('#btnRepetirAyer');
    const { d, items } = paraRepetir();
    if (items.length) {
      btn.textContent = `↺ Repetir ${selComida.value.toLowerCase()} ${cuandoFue(d)} (${plural(items.length, 'alimento', 'alimentos')})`;
    }
    mostrar(btn, items.length);
  }

  function repetirAyer() {
    const { d, items } = paraRepetir();
    if (!items.length) return;
    const comida = selComida.value;
    const lista = items.map(r => `• ${r.alimento} (${r.cantidad})`).join('\n');
    if (!confirm(`¿Cargar en ${comida} lo mismo que ${cuandoFue(d)}?\n\n${lista}`)) return;
    items.forEach(r => {
      registrarUso(r.alimento);
      encolarAlta({ comida, alimento: r.alimento, cantidad: Number(r.cantidad), preview: { cantidad: r.cantidad, kcal: r.kcal, proteinas: r.proteinas, carbos: r.carbos, grasas: r.grasas } });
    });
    emitir('agregado');
  }

  // ---------- Código de barras ----------

  // Si el producto ya está en la tabla (con su código) se elige directo; si no, se ofrece darlo de alta
  async function escanearCodigo() {
    const leido = await abrirEscaner();
    if (!leido) return;
    const codigo = codigoValido(leido);
    if (!codigo) return alert('El código de barras tiene que tener entre 8 y 14 números.');
    const a = estado.alimentos.find(x => x.codigo && codigoValido(x.codigo) === codigo);
    if (a) return elegir(a.nombre, { defecto: true });
    if (confirm(`El código ${codigo} no está en la tabla. ¿Lo agregás como alimento nuevo?`)) emitir('alimento-desde-codigo', codigo);
  }

  // ---------- Eventos ----------

  delegar(raiz, 'click', {
    elegir: (el) => elegir(el.dataset.nombre),
    favorito: (el) => elegir(el.dataset.nombre, { defecto: true }),
    quitar: quitarSeleccion,
    corregir: () => { if (elegido) emitir('editar-alimento', elegido); },
    nuevoAlimento: () => {
      const nombre = buscador.value.trim();
      buscador.value = '';
      renderResultados();
      emitir('abrir-alimento-nuevo', nombre);
    },
    modo: (el) => cambiarModo(el.dataset.modo),
    paso: (el) => {
      inpCantidad.value = Math.max(0.5, (Number(inpCantidad.value) || 0) + Number(el.dataset.delta));
      cantidadAuto = false;
      actualizarPreview();
    },
    guardar,
    combo: (el) => usarCombo(Number(el.dataset.indice)),
    verCombos,
    borrarCombo: (el) => borrarCombo(Number(el.dataset.indice)),
    repetirAyer,
    escanear: escanearCodigo
  });

  buscador.addEventListener('input', renderResultados);
  buscador.addEventListener('keydown', (ev) => {
    // Enter elige el primer resultado
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    const primero = buscarAlimentos(buscador.value)[0];
    if (primero) elegir(primero.nombre);
  });
  inpCantidad.addEventListener('input', () => { cantidadAuto = false; actualizarPreview(); });
  selComida.addEventListener('change', actualizarRepetirAyer);

  escuchar('datos', () => { refrescarAlimentos(); renderChips(); actualizarRepetirAyer(); });
  escuchar('historial', actualizarRepetirAyer);
  escuchar('preferencias', renderChips);
  escuchar('usuario', () => { quitarSeleccion(); renderChips(); renderOtro(); });
  escuchar('dia-nuevo', () => { selComida.value = comidaPorHora(); actualizarRepetirAyer(); });
  escuchar('elegir-alimento', ({ nombre, ...opciones }) => elegir(nombre, opciones));

  function renderOtro() {
    q('#nombreOtro').textContent = NOMBRE_VISIBLE[otroUsuario()];
    q('#paraAmbos').checked = false;
  }

  selComida.value = comidaPorHora();
  renderSeleccion();
  renderOtro();
  montarImportarFoto(q('#zonaFoto'), () => selComida.value);
  montarPlatoManual(q('#zonaPlatoManual'), () => selComida.value);
  montarAlimentoNuevo(q('#zonaAlimentoNuevo'));
}

// Receta casera: se arma con ingredientes de la tabla y se guarda como un alimento nuevo
// cuya porción es una parte de la receta (peso total ÷ porciones). Así se carga como cualquier otro.
import { estado, escuchar, emitir } from '../estado.js';
import { delegar, mostrar, visible, conBotonOcupado, desplazarA } from '../lib/dom.js';
import { esc, fmtNum, normalizarTexto } from '../lib/texto.js';
import { buscarAlimentos, buscarPorNombre, esPlato, esValido } from '../servicios/alimentos.js';
import { escribirAhora } from '../servicios/dia.js';

const MACROS = ['kcal', 'proteinas', 'carbos', 'grasas', 'fibra'];

const plantilla = () => `
  <button type="button" class="btn-toggle" data-accion="abrir">+ Crear receta casera</button>
  <div id="panelReceta" class="panel" style="display:none;">
    <div class="panel-titulo">Receta casera</div>
    <label for="rNombre">Nombre de la receta</label>
    <input type="text" id="rNombre" placeholder="Ej: Tarta de verduras">

    <label for="rBuscar">Ingredientes</label>
    <input type="text" id="rBuscar" placeholder="Buscá y tocá cada ingrediente" autocomplete="off">
    <div class="resultados" id="rResultados"></div>
    <div class="ingredientes" id="rLista"></div>

    <div class="grid-2">
      <div><label for="rPorciones">Porciones</label><input type="number" id="rPorciones" inputmode="decimal" value="1"></div>
      <div><label for="rPeso">Peso final (g) — opcional</label><input type="number" id="rPeso" inputmode="decimal" placeholder="Si cambia al cocinar"></div>
    </div>
    <div class="preview" id="rTotal"></div>
    <button type="button" class="btn-add btn-acento" id="btnReceta" data-accion="guardar">Guardar receta</button>
  </div>
`;

// Totales de la receta y valores de una porción
export function calcularReceta(ingredientes, porciones, pesoFinal) {
  const total = { gramos: 0, kcal: 0, proteinas: 0, carbos: 0, grasas: 0, fibra: 0 };
  ingredientes.forEach(({ nombre, gramos }) => {
    const a = buscarPorNombre(nombre);
    const g = Number(gramos) || 0;
    if (!a || g <= 0) return;
    const f = g / (a.porcionBase || 100);
    total.gramos += g;
    MACROS.forEach(k => { total[k] += (Number(a[k]) || 0) * f; });
  });
  const n = Number(porciones) > 0 ? Number(porciones) : 1;
  const peso = Number(pesoFinal) > 0 ? Number(pesoFinal) : total.gramos;
  const porcion = { gramos: Math.round(peso / n) };
  MACROS.forEach(k => { porcion[k] = Math.round((total[k] / n) * 10) / 10; });
  return { total, peso, porcion };
}

export function montarReceta(raiz) {
  raiz.innerHTML = plantilla();
  const q = (sel) => raiz.querySelector(sel);
  const panel = q('#panelReceta');
  const buscador = q('#rBuscar');
  let ingredientes = [];   // [{ nombre, gramos }]

  // Ingredientes posibles: alimentos válidos por peso (no platos completos)
  function renderResultados() {
    const texto = buscador.value.trim();
    const res = texto ? buscarAlimentos(texto, 8).filter(a => esValido(a) && !esPlato(a)) : [];
    q('#rResultados').innerHTML = res.map(a => `
      <button type="button" class="resultado" data-accion="agregar" data-nombre="${esc(a.nombre)}">
        ${esc(a.nombre)} <span class="estado">(${esc(a.estado)})</span>
      </button>`).join('') || (texto ? '<div class="loading" style="padding:8px;">Sin resultados.</div>' : '');
  }

  function renderLista() {
    q('#rLista').innerHTML = ingredientes.map((it, i) => `
      <div class="ingrediente">
        <span class="ingrediente-nombre">${esc(it.nombre)}</span>
        <input type="number" class="ingrediente-gramos" data-indice="${i}" inputmode="decimal" value="${esc(it.gramos)}" aria-label="Gramos de ${esc(it.nombre)}">
        <span class="texto-suave texto-chico">g</span>
        <button type="button" class="btn-del" data-accion="quitar" data-indice="${i}" aria-label="Quitar ${esc(it.nombre)}">✕</button>
      </div>`).join('');
    renderTotal();
  }

  function renderTotal() {
    const box = q('#rTotal');
    if (!ingredientes.length) return mostrar(box, false);
    const { total, peso, porcion } = calcularReceta(ingredientes, q('#rPorciones').value, q('#rPeso').value);
    box.innerHTML = `Total: <b>${fmtNum(peso)} g</b> · <b>${fmtNum(total.kcal)} kcal</b><br>` +
      `Cada porción (${fmtNum(porcion.gramos)} g): <b>${fmtNum(porcion.kcal)} kcal</b> · P: ${fmtNum(porcion.proteinas)}g | C: ${fmtNum(porcion.carbos)}g | G: ${fmtNum(porcion.grasas)}g`;
    mostrar(box, true);
  }

  function agregar(el) {
    const a = buscarPorNombre(el.dataset.nombre);
    if (!a) return;
    ingredientes.push({ nombre: a.nombre, gramos: a.porcionBase || 100 });
    buscador.value = '';
    renderResultados();
    renderLista();
  }

  function limpiar() {
    ingredientes = [];
    q('#rNombre').value = '';
    q('#rPorciones').value = '1';
    q('#rPeso').value = '';
    buscador.value = '';
    renderResultados();
    renderLista();
  }

  async function guardar(btn) {
    const nombre = q('#rNombre').value.trim();
    if (!nombre) return alert('Ingresá el nombre de la receta.');
    if (estado.alimentos.some(a => normalizarTexto(a.nombre) === normalizarTexto(nombre))) {
      return alert(`Ya existe "${nombre}" en la tabla.`);
    }
    const validos = ingredientes.filter(it => Number(it.gramos) > 0);
    if (!validos.length) return alert('Agregá al menos un ingrediente con su cantidad en gramos.');
    if (!(Number(q('#rPorciones').value) > 0)) return alert('Las porciones tienen que ser un número mayor a 0.');

    const { porcion } = calcularReceta(validos, q('#rPorciones').value, q('#rPeso').value);
    if (!(porcion.gramos > 0) || !(porcion.kcal > 0)) return alert('Revisá las cantidades: la receta no suma calorías.');
    const alimento = {
      nombre,
      estado: 'Receta casera',
      categoria: 'Recetas caseras',
      porcionBase: porcion.gramos,
      medidaCasera: `1 porción (${porcion.gramos} g)`,
      kcal: porcion.kcal, proteinas: porcion.proteinas, carbos: porcion.carbos, grasas: porcion.grasas, fibra: porcion.fibra
    };
    const ok = await conBotonOcupado(btn, 'Guardando...', () => escribirAhora({ action: 'addFood', alimento }));
    if (!ok) return;
    limpiar();
    mostrar(panel, false);
    emitir('elegir-alimento', { nombre, defecto: true, desplazar: true });
  }

  delegar(raiz, 'click', {
    abrir: () => {
      const abrir = !visible(panel);
      mostrar(panel, abrir);
      if (abrir) desplazarA(panel);
    },
    agregar,
    quitar: (el) => { ingredientes.splice(Number(el.dataset.indice), 1); renderLista(); },
    guardar
  });

  buscador.addEventListener('input', renderResultados);
  raiz.addEventListener('input', (ev) => {
    const el = ev.target;
    if (el.classList.contains('ingrediente-gramos')) {
      ingredientes[Number(el.dataset.indice)].gramos = el.value;
      renderTotal();
    } else if (el.id === 'rPorciones' || el.id === 'rPeso') {
      renderTotal();
    }
  });
  // Si un ingrediente deja de existir en la tabla, se recalcula sin él
  escuchar('datos', renderTotal);
}

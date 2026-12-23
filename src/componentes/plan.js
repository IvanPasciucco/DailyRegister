// Plan del día siguiente: se arman las comidas de mañana con alimentos de la tabla, se ve si cierran
// con la meta y, ese día, se carga cada comida con un toque. Se guarda en este teléfono, por usuario.
import { ORDEN_COMIDAS, ICONO_COMIDA } from '../config.js';
import { estado, escuchar, emitir } from '../estado.js';
import { leerJSON, guardarJSON } from '../lib/almacen.js';
import { delegar } from '../lib/dom.js';
import { hoyISO, isoDe, fechaLarga } from '../lib/fechas.js';
import { esc, fmtNum } from '../lib/texto.js';
import { buscarAlimentos, buscarPorNombre, esValido, macrosDe, registrarUso } from '../servicios/alimentos.js';
import { encolarAlta } from '../servicios/cola.js';

const manana = () => { const d = new Date(); d.setDate(d.getDate() + 1); return isoDe(d); };

export const leerPlan = (usuario = estado.usuario) => {
  const p = leerJSON('plan_' + usuario, null);
  // Un plan viejo (de un día que ya pasó) se descarta
  return p && p.fecha >= hoyISO() && Array.isArray(p.items) ? p : { fecha: manana(), items: [], cargadas: [] };
};
const guardarPlan = (p) => { guardarJSON('plan_' + estado.usuario, p); emitir('plan'); };

// Totales del plan (para comparar con la meta)
export function totalesPlan(items) {
  const t = { kcal: 0, proteinas: 0, carbos: 0, grasas: 0 };
  items.forEach(it => {
    const a = buscarPorNombre(it.nombre);
    if (!a) return;
    const m = macrosDe(a, Number(it.gramos) || 0);
    Object.keys(t).forEach(k => { t[k] += m[k] || 0; });
  });
  return t;
}

const plantilla = () => `
  <div class="aviso-chico" style="margin-top:0;">Armá las comidas de mañana y mirá si cierran con tu meta. Ese día las cargás con un toque.</div>
  <div class="grid-2">
    <div><label for="planComida">Comida</label><select id="planComida">${ORDEN_COMIDAS.map(c => `<option>${c}</option>`).join('')}</select></div>
    <div><label for="planBuscar">Alimento</label><input type="text" id="planBuscar" placeholder="Buscar..." autocomplete="off"></div>
  </div>
  <div class="resultados" id="planResultados"></div>
  <div id="planLista"></div>
`;

export function montarPlan(raiz) {
  raiz.innerHTML = plantilla();
  const q = (s) => raiz.querySelector(s);

  function renderResultados() {
    const t = q('#planBuscar').value.trim();
    const res = t ? buscarAlimentos(t, 6).filter(esValido) : [];
    q('#planResultados').innerHTML = res.map(a => `
      <button type="button" class="resultado" data-accion="agregar" data-nombre="${esc(a.nombre)}">${esc(a.nombre)} <span class="estado">(${esc(a.estado)})</span></button>`).join('')
      || (t ? '<div class="loading" style="padding:8px;">Sin resultados.</div>' : '');
  }

  function render() {
    const plan = leerPlan();
    const caja = q('#planLista');
    if (!plan.items.length) return (caja.innerHTML = '');
    const esHoy = plan.fecha === hoyISO();
    const comidas = ORDEN_COMIDAS.filter(c => plan.items.some(it => it.comida === c));
    const t = totalesPlan(plan.items);
    const m = estado.resumen ? estado.resumen.m : null;
    caja.innerHTML = `
      <div class="plan-cabecera">${esHoy ? 'Plan de hoy' : 'Plan para mañana'} · ${esc(fechaLarga(plan.fecha))}</div>
      ${comidas.map(c => {
        const cargada = (plan.cargadas || []).includes(c);
        return `
        <div class="plan-comida">
          <div class="plan-comida-titulo">${ICONO_COMIDA[c] || ''} ${c}
            ${esHoy ? (cargada ? '<span class="tag-ok">Cargada ✓</span>' : `<button type="button" class="btn-mini" data-accion="cargar" data-comida="${c}">Cargar</button>`) : ''}</div>
          ${plan.items.map((it, i) => it.comida !== c ? '' : `
            <div class="ingrediente">
              <span class="ingrediente-nombre">${esc(it.nombre)}</span>
              <input type="number" class="ingrediente-gramos plan-gramos" data-indice="${i}" inputmode="decimal" value="${esc(it.gramos)}" aria-label="Gramos de ${esc(it.nombre)}">
              <span class="texto-suave texto-chico">g</span>
              <button type="button" class="btn-del" data-accion="quitar" data-indice="${i}" aria-label="Quitar ${esc(it.nombre)}">✕</button>
            </div>`).join('')}
        </div>`;
      }).join('')}
      <div class="preview" style="display:block;">Total: <b>${fmtNum(t.kcal)} kcal</b>${m ? ` de ${fmtNum(m.kcal)}` : ''} · P: <b>${fmtNum(t.proteinas)}g</b>${m ? ` de ${fmtNum(m.proteinas)}` : ''} · C: ${fmtNum(t.carbos)}g · G: ${fmtNum(t.grasas)}g</div>
      <button type="button" class="btn-toggle" data-accion="vaciar">Borrar el plan</button>`;
  }

  function agregar(el) {
    const a = buscarPorNombre(el.dataset.nombre);
    if (!a) return;
    const plan = leerPlan();
    plan.items.push({ comida: q('#planComida').value, nombre: a.nombre, gramos: a.porcionBase || 100 });
    guardarPlan(plan);
    q('#planBuscar').value = '';
    renderResultados();
  }

  function cargar(el) {
    const comida = el.dataset.comida;
    const plan = leerPlan();
    const items = plan.items.filter(it => it.comida === comida && Number(it.gramos) > 0 && buscarPorNombre(it.nombre));
    if (!items.length) return;
    items.forEach(it => {
      const g = Number(it.gramos);
      registrarUso(it.nombre);
      encolarAlta({ comida, alimento: it.nombre, cantidad: g, preview: { cantidad: g + 'g', ...macrosDe(buscarPorNombre(it.nombre), g) } });
    });
    plan.cargadas = [...(plan.cargadas || []), comida];
    guardarPlan(plan);
    emitir('agregado');
  }

  delegar(raiz, 'click', {
    agregar,
    cargar,
    quitar: (el) => { const p = leerPlan(); p.items.splice(Number(el.dataset.indice), 1); guardarPlan(p); },
    vaciar: () => { if (confirm('¿Borrar el plan?')) guardarPlan({ fecha: manana(), items: [], cargadas: [] }); }
  });
  q('#planBuscar').addEventListener('input', renderResultados);
  raiz.addEventListener('change', (ev) => {
    if (!ev.target.classList.contains('plan-gramos')) return;
    const p = leerPlan();
    p.items[Number(ev.target.dataset.indice)].gramos = Number(String(ev.target.value).replace(',', '.')) || 0;
    guardarPlan(p);
  });
  ['plan', 'usuario', 'datos'].forEach(e => escuchar(e, render));
  render();
}

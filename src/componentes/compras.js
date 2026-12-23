// Lista de compras: ítems a mano o sumados desde el plan de mañana (de los dos), con tilde y para compartir.
// Se guarda en este teléfono.
import { USUARIOS } from '../config.js';
import { leerJSON, guardarJSON } from '../lib/almacen.js';
import { delegar } from '../lib/dom.js';
import { esc, fmtNum, normalizarTexto } from '../lib/texto.js';
import { leerPlan } from './plan.js';

const leer = () => leerJSON('compras', []);
const guardar = (l) => guardarJSON('compras', l);

// Suma los gramos de cada alimento de los planes de todos (sin repetir lo que ya está en la lista)
export function itemsDesdePlanes(lista, planes) {
  const gramos = {};
  planes.forEach(p => p.items.forEach(it => { gramos[it.nombre] = (gramos[it.nombre] || 0) + (Number(it.gramos) || 0); }));
  const nuevos = [...lista];
  Object.entries(gramos).forEach(([nombre, g]) => {
    const texto = `${nombre} (${fmtNum(g)} g)`;
    const i = nuevos.findIndex(x => normalizarTexto(x.texto).startsWith(normalizarTexto(nombre) + ' ('));
    if (i >= 0) nuevos[i] = { ...nuevos[i], texto };
    else nuevos.push({ texto, hecho: false });
  });
  return nuevos;
}

const plantilla = () => `
  <div class="fila-peso">
    <input type="text" id="compraTexto" placeholder="Ej: tomates, yogur..." autocomplete="off">
    <button type="button" class="btn-add" data-accion="agregar">Agregar</button>
  </div>
  <div id="compraLista"></div>
  <div class="compras-acciones">
    <button type="button" class="btn-toggle" data-accion="desdePlan">+ Sumar lo del plan de mañana</button>
    <button type="button" class="btn-toggle" data-accion="compartir">Compartir lista</button>
    <button type="button" class="btn-toggle" data-accion="limpiar">Quitar lo tildado</button>
  </div>
`;

export function montarCompras(raiz) {
  raiz.innerHTML = plantilla();
  const q = (s) => raiz.querySelector(s);

  function render() {
    const l = leer();
    q('#compraLista').innerHTML = l.length ? l.map((it, i) => `
      <label class="compra${it.hecho ? ' hecha' : ''}">
        <input type="checkbox" data-indice="${i}" ${it.hecho ? 'checked' : ''}>
        <span>${esc(it.texto)}</span>
        <button type="button" class="btn-del" data-accion="quitar" data-indice="${i}" aria-label="Quitar ${esc(it.texto)}">✕</button>
      </label>`).join('') : '<div class="aviso-chico">La lista está vacía.</div>';
  }

  function agregar() {
    const t = q('#compraTexto').value.trim();
    if (!t) return;
    guardar([...leer(), { texto: t, hecho: false }]);
    q('#compraTexto').value = '';
    render();
  }

  async function compartir() {
    const texto = leer().filter(x => !x.hecho).map(x => '• ' + x.texto).join('\n');
    if (!texto) return alert('No hay nada pendiente en la lista.');
    try {
      if (navigator.share) await navigator.share({ title: 'Lista de compras', text: texto });
      else { await navigator.clipboard.writeText(texto); alert('Lista copiada.'); }
    } catch { /* compartir cancelado */ }
  }

  delegar(raiz, 'click', {
    agregar,
    compartir,
    quitar: (el) => { const l = leer(); l.splice(Number(el.dataset.indice), 1); guardar(l); render(); },
    limpiar: () => { guardar(leer().filter(x => !x.hecho)); render(); },
    desdePlan: () => {
      const planes = USUARIOS.map(u => leerPlan(u)).filter(p => p.items.length);
      if (!planes.length) return alert('No hay ningún plan armado.');
      guardar(itemsDesdePlanes(leer(), planes));
      render();
    }
  });
  q('#compraTexto').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') agregar(); });
  raiz.addEventListener('change', (ev) => {
    if (ev.target.type !== 'checkbox') return;
    const l = leer();
    l[Number(ev.target.dataset.indice)].hecho = ev.target.checked;
    guardar(l);
    render();
  });
  render();
}

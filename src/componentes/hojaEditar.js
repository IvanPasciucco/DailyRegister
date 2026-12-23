// Hoja inferior para editar un registro: cantidad y comida (para moverlo, ej. de Almuerzo a Merienda)
import { ORDEN_COMIDAS } from '../config.js';
import { estado, escuchar } from '../estado.js';
import { delegar, mostrar } from '../lib/dom.js';
import { esc, leerNumero } from '../lib/texto.js';
import { buscarPorNombre, esPlato } from '../servicios/alimentos.js';
import { encolar, matchDe } from '../servicios/cola.js';

const plantilla = () => `
  <div class="hoja" role="dialog" aria-labelledby="edTitulo">
    <div class="hoja-titulo" id="edTitulo"></div>
    <label for="edCantidad" id="edLabel">Cantidad</label>
    <input type="number" id="edCantidad" inputmode="decimal">
    <label for="edComida">Comida</label>
    <select id="edComida">${ORDEN_COMIDAS.map(c => `<option value="${c}">${c}</option>`).join('')}</select>
    <div class="grid-2" style="margin-top:14px;">
      <button type="button" class="btn-secondary" style="margin-top:0;" data-accion="cancelar">Cancelar</button>
      <button type="button" class="btn-add" style="margin-top:0;" data-accion="guardar">Guardar</button>
    </div>
  </div>
`;

export function montarHojaEditar() {
  const raiz = document.createElement('div');
  raiz.className = 'hoja-fondo';
  raiz.id = 'hojaEditar';
  raiz.style.display = 'none';
  raiz.innerHTML = plantilla();
  document.body.appendChild(raiz);

  const q = (sel) => raiz.querySelector(sel);
  let registro = null;

  function abrir(r) {
    registro = r;
    q('#edTitulo').textContent = r.alimento;
    q('#edLabel').textContent = esPlato(buscarPorNombre(r.alimento)) ? 'Porciones' : 'Cantidad (g o ml)';
    q('#edCantidad').value = r.cantidad;
    const sel = q('#edComida');
    if (![...sel.options].some(o => o.value === r.comida)) {
      sel.insertAdjacentHTML('beforeend', `<option value="${esc(r.comida)}">${esc(r.comida)}</option>`);
    }
    sel.value = r.comida;
    mostrar(raiz, true, 'flex');
  }

  function cerrar() {
    registro = null;
    mostrar(raiz, false);
  }

  function guardar() {
    const r = registro;
    if (!r) return cerrar();
    const n = leerNumero(q('#edCantidad').value);
    if (!(n > 0)) return alert('La cantidad tiene que ser un número mayor a 0.');
    const comida = q('#edComida').value;
    const cambiaComida = comida && comida !== r.comida;
    if (n === Number(r.cantidad) && !cambiaComida) return cerrar();

    const payload = { action: 'updateEntry', usuario: estado.usuario, cantidad: n };
    if (cambiaComida) payload.comida = comida;
    encolar({ tipo: 'update', usuario: estado.usuario, descripcion: 'editar ' + r.alimento, payload, match: matchDe(r) });
    cerrar();
  }

  delegar(raiz, 'click', { cancelar: cerrar, guardar });
  // Tocar el fondo oscuro cierra la hoja
  raiz.addEventListener('click', (ev) => { if (ev.target === raiz) cerrar(); });
  escuchar('editar-registro', abrir);
  escuchar('usuario', cerrar);
}

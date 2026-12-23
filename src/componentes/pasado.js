// Días pasados (calendario y "Últimos 7 días"): agregar un alimento a un día ya cerrado, cambiar la cantidad
// o borrar un registro. Se guarda en la pestaña Historial al momento (necesita conexión).
import { ORDEN_COMIDAS } from '../config.js';
import { estado } from '../estado.js';
import { conBotonOcupado } from '../lib/dom.js';
import { fechaLarga, isoHaceDias, hoyISO } from '../lib/fechas.js';
import { esc, fmtNum, leerNumero } from '../lib/texto.js';
import { buscarAlimentos, buscarPorNombre, esValido, macrosDe } from '../servicios/alimentos.js';
import { apiPost, esErrorDeRed, esErrorDeClave, pedirClave } from '../servicios/api.js';
import { ponerHistorial } from '../servicios/historial.js';

export const DIAS_EDITABLES = 62;

// Se pueden cambiar los días anteriores a hoy dentro de los últimos 62
export const fechaEditable = (fecha) => fecha < hoyISO() && fecha >= isoHaceDias(DIAS_EDITABLES);

export const formPasadoHtml = (fecha) => `
  <button type="button" class="btn-toggle btn-pasado" data-accion="abrirPasado" data-fecha="${esc(fecha)}">+ Agregar a este día</button>
  <div class="form-pasado" data-fecha="${esc(fecha)}" hidden>
    <div class="grid-2">
      <div><label>Comida</label><select class="pasado-comida">${ORDEN_COMIDAS.map(c => `<option>${c}</option>`).join('')}</select></div>
      <div><label>Gramos</label><input type="number" class="pasado-gramos" inputmode="decimal" placeholder="Ej: 150"></div>
    </div>
    <label>Alimento</label>
    <input type="text" class="pasado-buscar" placeholder="Buscá en la tabla" autocomplete="off">
    <div class="resultados pasado-resultados"></div>
    <div class="aviso-chico pasado-elegido"></div>
    <button type="button" class="btn-add" data-accion="guardarPasado">Agregar al ${esc(fechaLarga(fecha))}</button>
  </div>`;

async function enviar(btn, payload) {
  if (!navigator.onLine) { alert('Sin conexión: los días pasados se cambian con internet.'); return false; }
  const intentar = async () => {
    try {
      ponerHistorial(await apiPost({ usuario: estado.usuario, ...payload }));
      return true;
    } catch (err) {
      if (esErrorDeClave(err) && pedirClave()) return intentar();
      alert(esErrorDeRed(err) ? 'Sin conexión.' : err.message);
      return false;
    }
  };
  return btn ? conBotonOcupado(btn, 'Guardando...', intentar) : intentar();
}

// Registro de un día del historial por fecha y fila
function registro(el) {
  const h = estado.historial;
  const d = h && h.dias.find(x => x.fecha === el.dataset.fecha);
  return d && (d.registros || []).find(r => String(r.fila) === el.dataset.fila);
}

// Acciones para delegar() en los componentes que muestran días pasados
export const accionesPasado = {
  abrirPasado: (el) => {
    const form = el.parentElement.querySelector(`.form-pasado[data-fecha="${el.dataset.fecha}"]`);
    form.hidden = !form.hidden;
    if (!form.hidden) form.querySelector('.pasado-buscar').focus();
  },
  elegirPasado: (el) => {
    const form = el.closest('.form-pasado');
    const a = buscarPorNombre(el.dataset.nombre);
    if (!a) return;
    form.dataset.elegido = a.nombre;
    form.querySelector('.pasado-buscar').value = a.nombre;
    form.querySelector('.pasado-resultados').innerHTML = '';
    const g = form.querySelector('.pasado-gramos');
    if (!g.value) g.value = a.porcionBase || 100;
    form.querySelector('.pasado-elegido').textContent = `${a.nombre}: ${fmtNum(macrosDe(a, leerNumero(g.value)).kcal)} kcal`;
  },
  guardarPasado: async (btn) => {
    const form = btn.closest('.form-pasado');
    const alimento = form.dataset.elegido;
    const cantidad = leerNumero(form.querySelector('.pasado-gramos').value);
    if (!alimento) return alert('Elegí un alimento de la lista.');
    if (!(cantidad > 0)) return alert('Ingresá los gramos.');
    await enviar(btn, { action: 'addPastEntry', fecha: form.dataset.fecha, comida: form.querySelector('.pasado-comida').value, alimento, cantidad });
  },
  editarPasado: async (el) => {
    const r = registro(el);
    if (!r) return;
    const t = prompt(`Nueva cantidad de "${r.alimento}" (el ${fechaLarga(el.dataset.fecha)}):`, r.cantidad);
    if (t == null) return;
    const cantidad = leerNumero(t);
    if (!(cantidad > 0)) return alert('La cantidad tiene que ser mayor a 0.');
    if (cantidad === Number(r.cantidad)) return;
    await enviar(null, { action: 'updatePastEntry', fila: r.fila, esperado: { fecha: el.dataset.fecha, alimento: r.alimento }, cantidad });
  },
  borrarPasado: async (el) => {
    const r = registro(el);
    if (!r || !confirm(`¿Borrar "${r.alimento}" del ${fechaLarga(el.dataset.fecha)}?`)) return;
    await enviar(null, { action: 'deletePastEntry', fila: r.fila, esperado: { fecha: el.dataset.fecha, alimento: r.alimento } });
  }
};

// Búsqueda del formulario (evento input delegado en la raíz del componente)
export function escucharBusquedaPasado(raiz) {
  raiz.addEventListener('input', (ev) => {
    const form = ev.target.closest('.form-pasado');
    if (!form) return;
    if (ev.target.classList.contains('pasado-buscar')) {
      delete form.dataset.elegido;
      form.querySelector('.pasado-elegido').textContent = '';
      const t = ev.target.value.trim();
      const res = t ? buscarAlimentos(t, 6).filter(esValido) : [];
      form.querySelector('.pasado-resultados').innerHTML = res.map(a => `
        <button type="button" class="resultado" data-accion="elegirPasado" data-nombre="${esc(a.nombre)}">${esc(a.nombre)} <span class="estado">(${esc(a.estado)})</span></button>`).join('')
        || (t ? '<div class="loading" style="padding:8px;">Sin resultados.</div>' : '');
    } else if (ev.target.classList.contains('pasado-gramos') && form.dataset.elegido) {
      const a = buscarPorNombre(form.dataset.elegido);
      if (a) form.querySelector('.pasado-elegido').textContent = `${a.nombre}: ${fmtNum(macrosDe(a, leerNumero(ev.target.value) || 0).kcal)} kcal`;
    }
  });
}

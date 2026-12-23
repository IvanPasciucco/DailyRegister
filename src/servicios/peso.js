// Peso corporal (pestaña "Peso" de la planilla)
import { DIAS_PESO } from '../config.js';
import { estado, emitir } from '../estado.js';
import { leerJSON, guardarJSON } from '../lib/almacen.js';
import { apiGetPesos, apiPost, esErrorDeRed, esErrorDeClave, pedirClave } from './api.js';

const VERSION_VIEJA = 'El peso necesita la versión nueva del Apps Script.';

function mostrarPesos(p, mensaje = '') {
  estado.pesos = p;
  estado.pesosMensaje = mensaje;
  emitir('pesos');
}

export function resetPeso() {
  estado.pesos = null;
  estado.pesosPedido = null;
  estado.pesosMensaje = 'Cargando...';
  emitir('pesos');
}

export function usarPesosGuardados(usuario) {
  if (estado.pesos && estado.pesos.usuario === usuario) return;
  const copia = leerJSON('pesos_' + usuario, null);
  if (copia && copia.usuario === usuario && Array.isArray(copia.pesos)) mostrarPesos(copia);
}

export async function cargarPesos() {
  const usuario = estado.usuario;
  estado.pesosPedido = usuario;
  try {
    const p = await apiGetPesos(usuario, DIAS_PESO);
    if (usuario !== estado.usuario) return;
    if (!p || !Array.isArray(p.pesos)) return mostrarPesos(null, VERSION_VIEJA);
    guardarJSON('pesos_' + usuario, p);
    mostrarPesos(p);
  } catch (err) {
    if (usuario !== estado.usuario) return;
    estado.pesosPedido = null;
    const copia = leerJSON('pesos_' + usuario, null);
    if (copia && Array.isArray(copia.pesos)) return mostrarPesos(copia);
    mostrarPesos(null, esErrorDeRed(err) ? 'Sin conexión.' : 'No se pudo leer el peso.');
  }
}

// Guarda el peso de hoy. Devuelve true si se guardó.
export async function guardarPeso(kg) {
  const usuario = estado.usuario;
  try {
    const p = await apiPost({ action: 'addWeight', usuario, peso: kg });
    if (!p || !Array.isArray(p.pesos)) throw new Error(VERSION_VIEJA);
    guardarJSON('pesos_' + usuario, p);
    if (usuario === estado.usuario) mostrarPesos(p);
    return true;
  } catch (err) {
    if (esErrorDeClave(err) && pedirClave()) return guardarPeso(kg);
    alert(esErrorDeRed(err) ? 'Necesitás conexión para guardar el peso.' : err.message);
    return false;
  }
}

// ---------- Objetivo de peso y proyección ----------

export const leerObjetivo = () => {
  const v = Number(leerJSON('objetivoPeso_' + estado.usuario, null));
  return v > 0 ? v : null;
};

export function guardarObjetivo(kg) {
  guardarJSON('objetivoPeso_' + estado.usuario, kg > 0 ? kg : null);
  emitir('pesos');
}

// Tendencia con una recta (mínimos cuadrados) sobre los pesos de los últimos 30 días.
// Necesita al menos 3 mediciones que abarquen una semana. Devuelve kg por semana y,
// si la tendencia va hacia el objetivo, en cuántas semanas se llegaría.
export function proyeccion(pesos, objetivo, hoy = new Date()) {
  const desde = hoy.getTime() - 30 * 86400000;
  const pts = pesos
    .map(p => ({ t: new Date(p.fecha + 'T12:00:00').getTime(), kg: Number(p.peso) }))
    .filter(p => p.t >= desde && p.kg > 0);
  if (pts.length < 3 || pts[pts.length - 1].t - pts[0].t < 6 * 86400000) return null;
  const n = pts.length;
  const mt = pts.reduce((s, p) => s + p.t, 0) / n;
  const mk = pts.reduce((s, p) => s + p.kg, 0) / n;
  const num = pts.reduce((s, p) => s + (p.t - mt) * (p.kg - mk), 0);
  const den = pts.reduce((s, p) => s + (p.t - mt) ** 2, 0);
  const porDia = den ? num / den * 86400000 : 0;
  const porSemana = porDia * 7;
  const actual = mk + (pts[n - 1].t - mt) / 86400000 * porDia;   // valor de la recta en la última medición
  const res = { porSemana, actual, semanas: null, fecha: null };
  if (objetivo && Math.abs(porSemana) >= 0.05) {
    const falta = objetivo - actual;
    if (Math.sign(falta) === Math.sign(porSemana) && Math.abs(falta) > 0.1) {
      res.semanas = falta / porSemana;
      res.fecha = new Date(pts[n - 1].t + res.semanas * 7 * 86400000);
    }
  }
  return res;
}

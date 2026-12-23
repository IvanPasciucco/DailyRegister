// Historial de días cerrados (pestaña "Historial" de la planilla) y cálculos sobre él
import { DIAS_CALENDARIO, DIAS_HISTORIAL, DIAS_RACHA } from '../config.js';
import { estado, emitir, historialDelUsuario } from '../estado.js';
import { leerJSON, guardarJSON } from '../lib/almacen.js';
import { hoyISO, isoHaceDias } from '../lib/fechas.js';
import { apiGetHistorial, esErrorDeRed, esErrorDeClave } from './api.js';
import { camposInvalidos } from './alimentos.js';

function mostrarHistorial(h, mensaje = '') {
  estado.historial = h;
  estado.historialMensaje = mensaje;
  emitir('historial');
}

// Historial nuevo que devolvió el servidor después de cambiar un día pasado
export function ponerHistorial(h) {
  if (!h || !Array.isArray(h.dias)) return;
  guardarJSON('hist_' + h.usuario, h);
  if (h.usuario === estado.usuario) mostrarHistorial(h);
}

export function resetHistorial() {
  estado.historial = null;
  estado.historialPedido = null;
  estado.historialMensaje = 'Cargando historial...';
  emitir('historial');
}

// Copia guardada en el teléfono: se muestra mientras llega la del servidor
export function usarHistorialGuardado(usuario) {
  if (historialDelUsuario()) return;
  const copia = leerJSON('hist_' + usuario, null);
  if (copia && copia.usuario === usuario && Array.isArray(copia.dias)) mostrarHistorial(copia);
}

export async function cargarHistorial() {
  const usuario = estado.usuario;
  estado.historialPedido = usuario;
  try {
    const h = await apiGetHistorial(usuario, DIAS_CALENDARIO);
    if (usuario !== estado.usuario) return;
    if (!h || !Array.isArray(h.dias)) {
      // El Apps Script viejo ignora el parámetro y devuelve el día actual
      mostrarHistorial(null, 'El historial necesita la versión nueva del Apps Script.');
      return;
    }
    guardarJSON('hist_' + usuario, h);
    mostrarHistorial(h);
  } catch (err) {
    if (usuario !== estado.usuario) return;
    estado.historialPedido = null; // se reintenta en la próxima carga de datos
    const copia = leerJSON('hist_' + usuario, null);
    if (copia && Array.isArray(copia.dias)) return mostrarHistorial(copia);
    mostrarHistorial(null, esErrorDeRed(err) ? 'Sin conexión.'
      : esErrorDeClave(err) ? 'Falta la clave de la app.' : 'Error: ' + err.message);
  }
}

// Días guardados de la última semana (sin hoy), del más reciente al más viejo
export function ultimosDias() {
  const h = historialDelUsuario();
  if (!h) return [];
  const desde = isoHaceDias(DIAS_HISTORIAL);
  return h.dias.filter(d => d.fecha >= desde && d.fecha < hoyISO());
}

// Días seguidos cumpliendo la meta de proteína (hasta ayer, más hoy si ya se cumplió)
export function calcularRacha() {
  const h = historialDelUsuario();
  if (!h || !estado.resumen) return null;
  const meta = Number(estado.resumen.m.proteinas) || 0;
  if (meta <= 0) return null;
  const porFecha = {};
  h.dias.forEach(d => { porFecha[d.fecha] = Number(d.proteinas) || 0; });
  let seguidos = 0;
  for (let i = 1; i <= DIAS_RACHA; i++) {
    const p = porFecha[isoHaceDias(i)];
    if (p != null && p >= meta) seguidos++;
    else break;
  }
  const hoyOk = (Number(estado.resumen.c.proteinas) || 0) >= meta;
  return { total: seguidos + (hoyOk ? 1 : 0), hoyOk };
}

// Último día guardado con registros (normalmente ayer)
export function diaAnteriorConDatos() {
  const h = historialDelUsuario();
  if (!h) return null;
  return h.dias.find(d => d.fecha < hoyISO() && (d.registros || []).length) || null;
}

// Registros de esa comida que se pueden volver a cargar (alimento existente y con datos válidos)
export function itemsParaRepetir(d, comida) {
  return (d.registros || []).filter(r => r.comida === comida && Number(r.cantidad) > 0 &&
    estado.alimentos.some(a => a.nombre === r.alimento && !camposInvalidos(a).length));
}

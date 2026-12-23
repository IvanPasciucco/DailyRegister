// Estado compartido de la app y un bus de eventos simple.
// Los servicios modifican el estado y avisan con emitir(); los componentes escuchan y se vuelven a pintar.
import { USUARIO_POR_DEFECTO, USUARIOS } from './config.js';
import { leerJSON, leerTexto } from './lib/almacen.js';

const guardado = leerTexto('usuarioRegistro');

export const estado = {
  usuario: USUARIOS.includes(guardado) ? guardado : USUARIO_POR_DEFECTO,
  alimentos: [],         // Tabla de Alimentos
  datos: null,           // último dato del día del usuario actual (servidor o caché)
  resumen: null,         // { c: consumido, m: meta }
  cola: leerJSON('colaPendiente', []),   // escrituras pendientes de enviar
  sinConexion: false,
  undoBorrado: null,     // borrado esperando la ventana de "Deshacer"
  escriturasOk: {},      // escrituras confirmadas por usuario (para descartar GETs viejos)
  carga: null,           // estado de la carga del día: null | { tipo: 'cargando' | 'error' | 'clave', mensaje }
  historial: null,       // { usuario, meta, dias }
  historialMensaje: '',  // texto a mostrar cuando no hay historial (error, sin datos, etc.)
  historialPedido: null, // usuario para el que ya se pidió el historial
  pesos: null,           // { usuario, pesos: [{ fecha, peso }] } del más viejo al más nuevo
  pesosMensaje: '',
  pesosPedido: null
};

// Eventos: 'usuario' | 'datos' | 'cola' | 'red' | 'carga' | 'historial' | 'pesos' | 'preferencias' | 'borrado'
const oyentes = {};

export function escuchar(evento, fn) {
  (oyentes[evento] = oyentes[evento] || []).push(fn);
}

export function emitir(evento, detalle) {
  (oyentes[evento] || []).forEach(fn => fn(detalle));
}

export const historialDelUsuario = () =>
  estado.historial && estado.historial.usuario === estado.usuario ? estado.historial : null;

export const pesosDelUsuario = () =>
  estado.pesos && estado.pesos.usuario === estado.usuario ? estado.pesos.pesos : [];

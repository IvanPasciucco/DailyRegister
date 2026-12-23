// Datos del día (resumen, registros y Tabla de Alimentos): carga, caché en el teléfono y escrituras directas
import { estado, emitir } from '../estado.js';
import { leerJSON, guardarJSON } from '../lib/almacen.js';
import { hoyISO } from '../lib/fechas.js';
import { apiGetDia, apiPost, esErrorDeRed, esErrorDeClave, pedirClave } from './api.js';
import { cargarHistorial, usarHistorialGuardado } from './historial.js';
import { cargarPesos, usarPesosGuardados } from './peso.js';

const CONSUMO_VACIO = { kcal: 0, proteinas: 0, carbos: 0, grasas: 0, fibra: 0 };

// Pone los datos en el estado y avisa a los componentes
export function mostrarDatos(data) {
  estado.datos = data;
  if (Array.isArray(data.alimentos) && data.alimentos.length) estado.alimentos = data.alimentos;
  estado.resumen = { c: data.resumen.consumido, m: data.resumen.meta };
  estado.carga = null;
  emitir('datos');
}

// Caché del último dato de cada usuario: si es de otro día, se muestran las metas sin consumos.
// La Tabla de Alimentos se guarda aparte: las respuestas de los guardados no la incluyen.
export function datosDeCache(cache) {
  const alimentos = cache.data.alimentos || leerJSON('alimentos', []);
  if (cache.fecha === hoyISO()) return { ...cache.data, alimentos };
  return {
    ...cache.data,
    alimentos,
    registros: [],
    resumen: { meta: cache.data.resumen.meta, consumido: { ...CONSUMO_VACIO } }
  };
}

// Respuesta del servidor (GET o escritura): se guarda en caché y se muestra si es del usuario actual
export function recibirDatos(usuario, data) {
  if (Array.isArray(data.alimentos)) guardarJSON('alimentos', data.alimentos);
  const completo = { ...data, alimentos: data.alimentos || leerJSON('alimentos', estado.alimentos) };
  guardarJSON('cache_' + usuario, { fecha: hoyISO(), data: { ...completo, alimentos: undefined } });
  if (usuario === estado.usuario) mostrarDatos(completo);
}

export function marcarEscrituraOk(usuario) {
  estado.escriturasOk[usuario] = (estado.escriturasOk[usuario] || 0) + 1;
}

function ponerCarga(carga) {
  estado.carga = carga;
  emitir('carga');
}

export function ponerSinConexion(valor) {
  if (estado.sinConexion === valor) return;
  estado.sinConexion = valor;
  emitir('red');
}

export async function cargarDatos() {
  const usuario = estado.usuario;
  const marca = estado.escriturasOk[usuario] || 0;
  const cache = leerJSON('cache_' + usuario, null);
  const hayCache = !!(cache && cache.data && cache.data.resumen);

  // Lo guardado en el teléfono se muestra mientras llega lo del servidor
  usarHistorialGuardado(usuario);
  usarPesosGuardados(usuario);
  if (hayCache) mostrarDatos(datosDeCache(cache));
  else ponerCarga({ tipo: 'cargando', mensaje: `Cargando registro de ${usuario}...` });

  try {
    const data = await apiGetDia(usuario);
    ponerSinConexion(false);
    // Si mientras tanto se confirmó una escritura, su respuesta es más nueva: se descarta este GET
    if ((estado.escriturasOk[usuario] || 0) === marca) recibirDatos(usuario, data);
    // Historial y peso se piden después del día (así, si falta la clave, se pide una sola vez)
    if (usuario === estado.usuario) {
      if (estado.historialPedido !== usuario) cargarHistorial();
      if (estado.pesosPedido !== usuario) cargarPesos();
    }
  } catch (err) {
    if (esErrorDeClave(err)) {
      if (pedirClave()) return cargarDatos();
      ponerCarga({ tipo: 'clave', mensaje: 'Falta la clave de la app.' });
      return;
    }
    if (esErrorDeRed(err)) ponerSinConexion(true);
    if (!hayCache && usuario === estado.usuario) ponerCarga({ tipo: 'error', mensaje: 'Error: ' + err.message });
  }
}

// Escrituras que necesitan conexión (no pasan por la cola): metas y alimento nuevo
export async function escribirAhora(payload) {
  const usuario = estado.usuario;
  try {
    const data = await apiPost({ ...payload, usuario });
    marcarEscrituraOk(usuario);
    recibirDatos(usuario, data);
    return true;
  } catch (err) {
    if (esErrorDeClave(err)) {
      if (pedirClave()) return escribirAhora(payload);
      return false;
    }
    alert(esErrorDeRed(err) ? 'Necesitás conexión para esto.' : err.message);
    return false;
  }
}

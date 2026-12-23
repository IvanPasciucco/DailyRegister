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

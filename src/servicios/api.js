// Cliente de la API (Google Apps Script). GET para leer, POST con text/plain para escribir
// (text/plain evita el preflight CORS, que Apps Script no responde).
import { API_URL } from '../config.js';
import { leerTexto, guardarTexto } from '../lib/almacen.js';

// fetch tira TypeError cuando no hay red (o no llega al servidor)
export const esErrorDeRed = (err) => err instanceof TypeError;
export const esErrorDeClave = (err) => !!err && err.message === 'CLAVE_INVALIDA';

// Clave de acceso: se escribe una vez por teléfono y queda guardada acá (no en el código, que es público)
const claveApp = () => leerTexto('claveApp') || '';
let pidiendoClave = false;

export function pedirClave() {
  if (pidiendoClave) return false;
  pidiendoClave = true;
  const c = prompt('Esta app tiene clave. Escribila (queda guardada en este teléfono):');
  pidiendoClave = false;
  if (!c || !c.trim()) return false;
  guardarTexto('claveApp', c.trim());
  return true;
}

async function leerRespuesta(res, mensajeError) {
  const json = await res.json();
  if (!json.ok) throw new Error(json.error || mensajeError);
  return json.data;
}

async function get(params, mensajeError) {
  const query = new URLSearchParams({ ...params, clave: claveApp() });
  return leerRespuesta(await fetch(`${API_URL}?${query}`), mensajeError);
}

export async function apiPost(payload) {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...payload, clave: claveApp() })
  });
  return leerRespuesta(res, 'Error al guardar datos');
}

export const apiGetDia = (usuario) => get({ usuario }, 'Error al leer datos');
export const apiGetHistorial = (usuario, dias) => get({ usuario, historial: dias }, 'Error al leer el historial');
export const apiGetPesos = (usuario, dias) => get({ usuario, peso: dias }, 'Error al leer el peso');

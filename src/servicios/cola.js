// Cola de escrituras: guardado optimista (se ve al instante) y envío diferido cuando no hay conexión.
// También el borrado con "Deshacer", que entra a la cola recién cuando vence la ventana.
import { SEG_DESHACER } from '../config.js';
import { estado, emitir } from '../estado.js';
import { leerJSON, guardarJSON } from '../lib/almacen.js';
import { hoyISO, horaActual } from '../lib/fechas.js';
import { apiPost, esErrorDeRed, esErrorDeClave, pedirClave } from './api.js';
import { recibirDatos, marcarEscrituraOk, ponerSinConexion } from './dia.js';

let procesando = false;

function guardarCola() {
  guardarJSON('colaPendiente', estado.cola);
  emitir('cola');
}

function quitarDeCola(op) {
  estado.cola = estado.cola.filter(x => x.id !== op.id);
  guardarCola();
}

export function encolar(op) {
  op.id = Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  estado.cola.push(op);
  guardarCola();
  procesarCola();
}

// Atajo para cargar un alimento en el día de un usuario (por defecto, el actual)
export function encolarAlta({ comida, alimento, cantidad, preview, usuario = estado.usuario }) {
  encolar({
    tipo: 'add',
    usuario,
    descripcion: usuario === estado.usuario ? alimento : `${alimento} (para ${usuario})`,
    payload: { action: 'addEntry', usuario, comida, alimento, cantidad, hora: horaActual() },
    preview: { comida, alimento, hora: horaActual(), ...preview }
  });
}

// Alimento nuevo sin conexión: se agrega ya a la lista (se puede elegir y cargar) y se envía en orden
// cuando vuelve la señal; las cargas que lo usan van detrás en la misma cola.
export function encolarAlimento(alimento) {
  const local = { categoria: 'Agregados desde la app', estado: '', medidaCasera: '', fibra: 0, ...alimento, invalido: false, camposInvalidos: [], pendiente: true };
  estado.alimentos = [...estado.alimentos, local];
  guardarJSON('alimentos', estado.alimentos);
  encolar({
    tipo: 'food',
    usuario: estado.usuario,
    descripcion: 'alimento ' + alimento.nombre,
    payload: { action: 'addFood', usuario: estado.usuario, alimento }
  });
  emitir('datos');
  return true;
}

// Busca el registro al que apunta un borrado/edición: primero por fila exacta, si no por contenido
// (una fila vaciada puede volver a usarse para otra carga)
export function resolverMatch(registros, m, usados = new Set()) {
  return registros.find(r => !usados.has(r) && r.rowIndex === m.rowIndex && r.alimento === m.alimento && String(r.cantidad) === String(m.cantidad))
    || registros.find(r => !usados.has(r) && r.alimento === m.alimento && r.comida === m.comida && String(r.cantidad) === String(m.cantidad));
}

export const matchDe = (r) => ({ rowIndex: r.rowIndex, alimento: r.alimento, comida: r.comida, cantidad: r.cantidad });

export async function procesarCola() {
  if (procesando) return;
  procesando = true;
  try {
    while (estado.cola.length) {
      const op = estado.cola[0];
      const payload = { ...op.payload };

      if (op.match) {
        // Borrar/editar: el rowIndex se resuelve contra el último dato del servidor
        const cache = leerJSON('cache_' + op.usuario, null);
        const regs = cache && cache.fecha === hoyISO() ? (cache.data.registros || []) : [];
        const r = resolverMatch(regs, op.match);
        if (!r) { quitarDeCola(op); continue; }
        payload.rowIndex = r.rowIndex;
      }

      try {
        const data = await apiPost(payload);
        ponerSinConexion(false);
        quitarDeCola(op);
        marcarEscrituraOk(op.usuario);
        recibirDatos(op.usuario, data);
      } catch (err) {
        if (esErrorDeRed(err)) {
          ponerSinConexion(true);
          break;
        }
        if (esErrorDeClave(err)) {
          // No se descarta la carga: se pide la clave y se reintenta
          if (pedirClave()) continue;
          break;
        }
        quitarDeCola(op);
        alert(`No se pudo guardar "${op.descripcion}": ${err.message}`);
      }
    }
  } finally {
    procesando = false;
    emitir('cola');
  }
}

// Registros del servidor tal como deben verse: sin los borrados pendientes y con las ediciones pendientes aplicadas
export function registrosVisibles(registros) {
  const usuario = estado.usuario;
  const matchers = estado.cola.filter(op => op.tipo === 'delete' && op.usuario === usuario).map(op => op.match);
  if (estado.undoBorrado && estado.undoBorrado.usuario === usuario) matchers.push(estado.undoBorrado.match);
  const usados = new Set();
  matchers.forEach(m => {
    const r = resolverMatch(registros, m, usados);
    if (r) usados.add(r);
  });

  // Ediciones pendientes: se muestran con la cantidad nueva (macros proporcionales) y la comida nueva
  const editados = new Map();
  estado.cola
    .filter(op => op.tipo === 'update' && op.usuario === usuario)
    .forEach(op => {
      const r = resolverMatch(registros.filter(x => !usados.has(x)), op.match, new Set(editados.keys()));
      if (!r) return;
      const k = (Number(r.cantidad) || 0) > 0 ? op.payload.cantidad / r.cantidad : 1;
      editados.set(r, {
        ...r, cantidad: op.payload.cantidad, pendiente: true,
        comida: op.payload.comida || r.comida,
        kcal: r.kcal * k, proteinas: r.proteinas * k, carbos: r.carbos * k, grasas: r.grasas * k
      });
    });

  return registros.filter(r => !usados.has(r)).map(r => editados.get(r) || r);
}

// Filas de "Cargado hoy": lo confirmado (con lo pendiente aplicado) más las altas pendientes
export function filasDelDia() {
  if (!estado.datos) return [];
  const servidor = registrosVisibles(estado.datos.registros || []);
  const pendientes = estado.cola
    .filter(op => op.usuario === estado.usuario && op.preview)
    .map(op => ({ ...op.preview, pendiente: true }));
  return [...servidor, ...pendientes];
}

// ---------- Borrado con "Deshacer" ----------

export function borrarRegistro(r) {
  confirmarBorradoPendiente();
  estado.undoBorrado = { usuario: estado.usuario, descripcion: r.alimento, match: matchDe(r) };
  estado.undoBorrado.timer = setTimeout(confirmarBorradoPendiente, SEG_DESHACER * 1000);
  emitir('borrado');
}

export function confirmarBorradoPendiente() {
  const u = estado.undoBorrado;
  if (!u) return;
  estado.undoBorrado = null;
  clearTimeout(u.timer);
  emitir('borrado');
  encolar({
    tipo: 'delete',
    usuario: u.usuario,
    descripcion: 'borrar ' + u.descripcion,
    payload: { action: 'deleteEntry', usuario: u.usuario },
    match: u.match
  });
}

export function deshacerBorrado() {
  if (!estado.undoBorrado) return;
  clearTimeout(estado.undoBorrado.timer);
  estado.undoBorrado = null;
  emitir('borrado');
}

// Metas por tipo de día (entreno / descanso): se guardan en el teléfono de cada usuario y,
// al elegir el tipo de día, se escriben como metas en la planilla (la planilla tiene una sola fila de metas).
import { estado } from '../estado.js';
import { leerJSON, guardarJSON } from '../lib/almacen.js';
import { hoyISO } from '../lib/fechas.js';

export const leerPerfiles = () => leerJSON('perfiles_' + estado.usuario, {});

export function guardarPerfil(tipo, metas) {
  guardarJSON('perfiles_' + estado.usuario, { ...leerPerfiles(), [tipo]: { ...metas } });
}

// Tipo elegido para hoy ('' si todavía no se eligió)
export function tipoDeHoy() {
  const t = leerJSON('tipoDia_' + estado.usuario, null);
  return t && t.fecha === hoyISO() ? t.tipo : '';
}

export function marcarTipoDeHoy(tipo) {
  guardarJSON('tipoDia_' + estado.usuario, { fecha: hoyISO(), tipo });
}

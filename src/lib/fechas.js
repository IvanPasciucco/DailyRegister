// Fechas en formato ISO local (yyyy-mm-dd), sin zona horaria: la app usa la hora del teléfono

const DIAS_SEMANA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

export function isoDe(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const hoyISO = () => isoDe(new Date());

// "08:05": hora del teléfono, para guardar cuándo se cargó cada comida
export const horaActual = (d = new Date()) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export function isoHaceDias(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return isoDe(d);
}

export function fechaDeIso(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const diaSemana = (iso) => DIAS_SEMANA[fechaDeIso(iso).getDay()];

// "mar 22/12" (armado a mano: el formato de toLocaleDateString cambia según el navegador)
export function fechaLarga(iso) {
  const f = fechaDeIso(iso);
  return `${DIAS_SEMANA[f.getDay()]} ${String(f.getDate()).padStart(2, '0')}/${String(f.getMonth() + 1).padStart(2, '0')}`;
}

// "22/12"
export const fechaCorta = (iso) => fechaLarga(iso).split(' ')[1];

// Comida que corresponde a la hora actual
export function comidaPorHora(ahora = new Date()) {
  const min = ahora.getHours() * 60 + ahora.getMinutes();
  if (min >= 5 * 60 && min < 11 * 60 + 30) return 'Desayuno';
  if (min >= 11 * 60 + 30 && min < 15 * 60 + 30) return 'Almuerzo';
  if (min >= 15 * 60 + 30 && min < 20 * 60) return 'Merienda';
  return 'Cena';
}

// Texto y números para mostrar

// Minúsculas y sin acentos, para comparar y buscar
export const normalizarTexto = (txt) => String(txt || '')
  .toLowerCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .trim();

// Escapa texto para insertarlo en HTML (los nombres vienen de la planilla)
export const esc = (txt) => String(txt ?? '').replace(/[&<>"']/g, ch => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
));

// 1.850 (separador de miles argentino, sin decimales)
export const fmtNum = (n) => Math.round(Number(n) || 0).toLocaleString('es-AR');

// 72,6 (un decimal)
export const fmtKg = (n) => (Math.round(n * 10) / 10).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

// Número escrito por el usuario, con coma o punto. NaN si no es válido.
export const leerNumero = (txt) => parseFloat(String(txt ?? '').replace(',', '.'));

export const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

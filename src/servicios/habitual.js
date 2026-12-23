// "Lo de siempre": lo que cada uno come habitualmente en una comida, sacado del historial.
// Un alimento entra si aparece en más de la mitad de los días que se cargó esa comida (mínimo 4 días),
// con la cantidad que más se repite (no el promedio, que daría números raros).
import { isoDe } from '../lib/fechas.js';
import { buscarPorNombre, esValido, macrosDe, pluralMedida } from './alimentos.js';

export const DIAS_HABITUAL = 28;
export const MINIMO_DIAS = 4;

// dias: historial [{ fecha, registros }]. Devuelve [{ alimento, cantidad, a }] o [] si no hay patrón.
export function loDeSiempre(dias, comida, hoy = new Date()) {
  const desde = isoDe(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - DIAS_HABITUAL));
  const hasta = isoDe(hoy);
  const conComida = (dias || [])
    .filter(d => d.fecha >= desde && d.fecha < hasta)
    .map(d => (d.registros || []).filter(r => r.comida === comida && Number(r.cantidad) > 0))
    .filter(rs => rs.length);
  if (conComida.length < MINIMO_DIAS) return [];

  // Por alimento: en cuántos días aparece y cuántas veces cada cantidad (sumando si se cargó dos veces el mismo día)
  const stats = {};
  conComida.forEach(rs => {
    const delDia = {};
    rs.forEach(r => { delDia[r.alimento] = (delDia[r.alimento] || 0) + Number(r.cantidad); });
    Object.entries(delDia).forEach(([alimento, cant]) => {
      const s = stats[alimento] || (stats[alimento] = { dias: 0, cantidades: {} });
      s.dias++;
      s.cantidades[cant] = (s.cantidades[cant] || 0) + 1;
    });
  });

  return Object.entries(stats)
    .filter(([, s]) => s.dias > conComida.length / 2 && s.dias >= MINIMO_DIAS)
    .map(([alimento, s]) => {
      const a = buscarPorNombre(alimento);
      // La cantidad más repetida; si empatan, la más chica (más conservadora)
      const cantidad = Number(Object.entries(s.cantidades).sort((x, y) => y[1] - x[1] || Number(x[0]) - Number(y[0]))[0][0]);
      return { alimento, cantidad, a, dias: s.dias };
    })
    .filter(x => x.a && esValido(x.a))
    .sort((x, y) => y.dias - x.dias);
}

// "2 tostadas" si la cantidad son unidades enteras (o medias) de la medida casera; si no, "150 g"
export function textoCantidad(a, cantidad) {
  const unidades = cantidad / (a.porcionBase || 100);
  if (a.medidaCasera && a.porcionBase > 1 && Math.abs(unidades * 2 - Math.round(unidades * 2)) < 0.01 && unidades <= 6) {
    const medida = a.medidaCasera.replace(/^1\s+/, '');
    return unidades === 1 ? a.medidaCasera : `${String(unidades).replace('.', ',')} ${pluralMedida(medida)}`;
  }
  return `${Math.round(cantidad)} g`;
}

export const totalHabitual = (items) => items.reduce((s, x) => {
  const m = macrosDe(x.a, x.cantidad);
  return { kcal: s.kcal + m.kcal, proteinas: s.proteinas + m.proteinas };
}, { kcal: 0, proteinas: 0 });

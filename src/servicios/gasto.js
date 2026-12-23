// Gasto real estimado (mantenimiento) a partir de lo que se comió y de cómo cambió el peso:
// si en 4 semanas se comieron 1.800 kcal de promedio y se bajaron 0,3 kg por semana, el gasto es
// 1.800 + 0,3 × 7.700 / 7 ≈ 2.130 kcal. Con eso se sugiere una meta para el ritmo elegido.

export const KCAL_POR_KG = 7700;
export const DIAS_VENTANA = 28;
export const MINIMO_KCAL = 1200;

// dias: historial [{ fecha, kcal }], pesos: [{ fecha, peso }], metaKcal: meta actual (para descartar días a medio cargar)
export function estimarGasto(dias, pesos, metaKcal, hoy = new Date()) {
  const desde = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - DIAS_VENTANA);
  const enVentana = (f) => new Date(f + 'T12:00:00') >= desde && new Date(f + 'T12:00:00') < new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());

  // Días cargados de verdad: un día con menos del 50% de la meta probablemente quedó incompleto
  const piso = (Number(metaKcal) || 0) * 0.5;
  const comidos = (dias || []).filter(d => enVentana(d.fecha) && Number(d.kcal) > Math.max(piso, 400));
  const pts = (pesos || [])
    .filter(p => enVentana(p.fecha) && Number(p.peso) > 0)
    .map(p => ({ t: new Date(p.fecha + 'T12:00:00').getTime() / 86400000, kg: Number(p.peso) }));

  const faltan = [];
  if (comidos.length < 14) faltan.push(`${14 - comidos.length} días más con comidas cargadas`);
  if (pts.length < 4) faltan.push(`${4 - pts.length} pesos más`);
  else if (pts[pts.length - 1].t - pts[0].t < 14) faltan.push('pesos que abarquen al menos 2 semanas');
  if (faltan.length) return { listo: false, faltan, diasComidos: comidos.length, pesos: pts.length };

  const kcal = comidos.reduce((s, d) => s + Number(d.kcal), 0) / comidos.length;
  // Tendencia del peso (recta por mínimos cuadrados): más estable que comparar el primer y el último peso
  const mt = pts.reduce((s, p) => s + p.t, 0) / pts.length;
  const mk = pts.reduce((s, p) => s + p.kg, 0) / pts.length;
  const kgPorDia = pts.reduce((s, p) => s + (p.t - mt) * (p.kg - mk), 0) / pts.reduce((s, p) => s + (p.t - mt) ** 2, 0);
  const gasto = kcal - kgPorDia * KCAL_POR_KG;
  return { listo: true, gasto, kcal, kgPorSemana: kgPorDia * 7, diasComidos: comidos.length, pesos: pts.length };
}

// Meta para un ritmo (kg por semana, negativo = bajar). El déficit no pasa del 25% del gasto ni de 1.200 kcal de mínimo.
export function metaParaRitmo(gasto, kgPorSemana) {
  const cambio = kgPorSemana * KCAL_POR_KG / 7;
  const limite = Math.max(gasto * 0.75, MINIMO_KCAL);
  const meta = Math.max(gasto + cambio, limite);
  return { meta: Math.round(meta / 10) * 10, limitada: gasto + cambio < limite };
}

// Metas nuevas: cambian las calorías y los carbohidratos (4 kcal/g); proteína, grasas y fibra quedan igual
export function ajustarMetas(metas, kcalNueva) {
  const delta = kcalNueva - Number(metas.kcal);
  return { ...metas, kcal: kcalNueva, carbos: Math.max(50, Math.round(Number(metas.carbos) + delta / 4)) };
}

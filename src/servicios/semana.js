// Resumen semanal en texto, para compartir (ej. con la nutricionista)
import { ORDEN_COMIDAS } from '../config.js';
import { estado, historialDelUsuario, pesosDelUsuario } from '../estado.js';
import { fechaLarga, fechaCorta, hoyISO } from '../lib/fechas.js';
import { fmtNum, fmtKg } from '../lib/texto.js';
import { buscarPorNombre, esPlato } from './alimentos.js';
import { ultimosDias } from './historial.js';

const NOMBRES = { Ivan: 'Iván' };

export function textoSemana() {
  const h = historialDelUsuario();
  const dias = ultimosDias().slice().sort((a, b) => a.fecha < b.fecha ? -1 : 1);
  if (!h || !dias.length) return '';
  const meta = h.meta || {};
  const prom = (k) => fmtNum(dias.reduce((s, d) => s + (Number(d[k]) || 0), 0) / dias.length);
  const cumple = dias.filter(d => d.proteinas >= (Number(meta.proteinas) || Infinity)).length;
  const cantidadTxt = (r) => esPlato(buscarPorNombre(r.alimento)) ? `${r.cantidad} porc.` : `${r.cantidad}g`;

  const lineas = [
    `Resumen semanal de ${NOMBRES[estado.usuario] || estado.usuario} (${fechaCorta(dias[0].fecha)} al ${fechaCorta(dias[dias.length - 1].fecha)})`,
    `Promedio: ${prom('kcal')} kcal (meta ${fmtNum(meta.kcal)}) · P ${prom('proteinas')}g (meta ${fmtNum(meta.proteinas)}) · C ${prom('carbos')}g · G ${prom('grasas')}g · F ${prom('fibra')}g`,
    `Días cumpliendo proteína: ${cumple} de ${dias.length}`,
    ''
  ];
  dias.forEach(d => {
    const registros = d.registros || [];
    lineas.push(`${fechaLarga(d.fecha)}: ${fmtNum(d.kcal)} kcal · P ${fmtNum(d.proteinas)} · C ${fmtNum(d.carbos)} · G ${fmtNum(d.grasas)} · F ${fmtNum(d.fibra)}`);
    const comidas = [...new Set([...ORDEN_COMIDAS, ...registros.map(r => r.comida)])];
    comidas.forEach(c => {
      const items = registros.filter(r => r.comida === c);
      if (items.length) lineas.push(`  ${c}: ${items.map(r => `${r.alimento} (${cantidadTxt(r)})`).join(', ')}`);
    });
  });

  const pesos = pesosDelUsuario().filter(p => p.fecha >= dias[0].fecha && p.fecha <= hoyISO());
  if (pesos.length) {
    const primero = pesos[0];
    const ultimo = pesos[pesos.length - 1];
    lineas.push('');
    lineas.push(pesos.length === 1
      ? `Peso: ${fmtKg(primero.peso)} kg (${fechaCorta(primero.fecha)})`
      : `Peso: ${fmtKg(primero.peso)} kg (${fechaCorta(primero.fecha)}) → ${fmtKg(ultimo.peso)} kg (${fechaCorta(ultimo.fecha)})`);
  }
  return lineas.join('\n');
}

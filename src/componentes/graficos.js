// Gráficos SVG simples: una serie por gráfico, una sola escala, y tocar una marca muestra su valor.
// Devuelven HTML; el detalle al tocar se maneja con data-accion="detalle".
import { esc, fmtNum, fmtKg } from '../lib/texto.js';
import { diaSemana, fechaLarga, fechaDeIso } from '../lib/fechas.js';

// Barras de los últimos días (hoy más claro) con la meta como línea punteada.
// dias: [{ iso, esHoy, [clave]: número | null }]
export function graficoBarras(titulo, dias, clave, meta, unidad) {
  const W = 320, H = 120, arriba = 14, abajo = 18, alto = H - arriba - abajo, base = arriba + alto;
  const max = Math.max(meta * 1.15, ...dias.map(d => Number(d[clave]) || 0)) || 1;
  const ranura = W / dias.length;
  const anchoBarra = Math.min(24, ranura - 10);
  const y = (v) => base - (v / max) * alto;

  const barras = dias.map((d, i) => {
    const v = Number(d[clave]) || 0;
    const x = i * ranura + (ranura - anchoBarra) / 2;
    const etiqueta = d.esHoy ? 'hoy' : diaSemana(d.iso);
    const detalle = d[clave] == null
      ? `${fechaLarga(d.iso)} · sin datos`
      : `${d.esHoy ? 'Hoy (en curso)' : fechaLarga(d.iso)} · ${fmtNum(v)} ${unidad} (meta ${fmtNum(meta)})`;
    let barra = '';
    if (v > 0) {
      const yt = y(v);
      const r = Math.min(4, base - yt, anchoBarra / 2);
      // Un solo color: la línea de meta ya muestra qué días la superan (pasar la meta de proteína no es malo)
      barra = `<path class="g-bar${d.esHoy ? ' hoy' : ''}" d="M${x},${base} L${x},${yt + r} Q${x},${yt} ${x + r},${yt} L${x + anchoBarra - r},${yt} Q${x + anchoBarra},${yt} ${x + anchoBarra},${yt + r} L${x + anchoBarra},${base} Z"/>`;
    }
    return `${barra}
      <text class="g-txt" x="${x + anchoBarra / 2}" y="${H - 4}" text-anchor="middle">${esc(etiqueta)}</text>
      <rect class="g-hit" x="${i * ranura}" y="0" width="${ranura}" height="${H}" data-accion="detalle" data-detalle="${esc(detalle)}"><title>${esc(detalle)}</title></rect>`;
  }).join('');

  const yMeta = y(meta);
  return `
    <div class="grafico">
      <div class="grafico-titulo">${esc(titulo)}</div>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${titulo}: últimos ${dias.length} días contra la meta de ${fmtNum(meta)} ${unidad}`)}">
        <line class="g-base" x1="0" y1="${base}" x2="${W}" y2="${base}"/>
        <line class="g-meta" x1="0" y1="${yMeta}" x2="${W}" y2="${yMeta}"/>
        <text class="g-txt" x="${W}" y="${yMeta - 3}" text-anchor="end">meta ${fmtNum(meta)}</text>
        ${barras}
      </svg>
      <div class="g-detalle">Tocá una barra para ver el valor</div>
    </div>`;
}

// Línea de peso (2px, puntos con anillo del color de la tarjeta). pesos: [{ fecha, peso }] ordenados.
// objetivo (opcional): línea punteada, si queda cerca del rango (hasta 3 kg) para no aplastar la curva
export function graficoPeso(pesos, dias, objetivo = null) {
  const W = 320, H = 130, izq = 34, der = 8, arriba = 10, abajo = 18;
  const valores = pesos.map(p => p.peso);
  const verObjetivo = objetivo && objetivo >= Math.min(...valores) - 3 && objetivo <= Math.max(...valores) + 3;
  if (verObjetivo) valores.push(objetivo);
  const min = Math.min(...valores) - 0.5;
  const max = Math.max(...valores) + 0.5;
  const t0 = fechaDeIso(pesos[0].fecha).getTime();
  const t1 = fechaDeIso(pesos[pesos.length - 1].fecha).getTime();
  const x = (f) => (izq + (t1 > t0 ? (fechaDeIso(f).getTime() - t0) / (t1 - t0) : 0.5) * (W - izq - der)).toFixed(1);
  const y = (kg) => (arriba + (1 - (kg - min) / (max - min)) * (H - arriba - abajo)).toFixed(1);
  const puntos = pesos.map(p => `${x(p.fecha)},${y(p.peso)}`).join(' ');
  const marcas = pesos.map(p => {
    const detalle = `${fechaLarga(p.fecha)} · ${fmtKg(p.peso)} kg`;
    return `<circle class="g-punto" cx="${x(p.fecha)}" cy="${y(p.peso)}" r="4"/>
      <circle class="g-hit" cx="${x(p.fecha)}" cy="${y(p.peso)}" r="14" data-accion="detalle" data-detalle="${esc(detalle)}"><title>${esc(detalle)}</title></circle>`;
  }).join('');
  return `
    <div class="grafico">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Peso de los últimos ${dias} días">
        <line class="g-base" x1="${izq}" y1="${H - abajo}" x2="${W - der}" y2="${H - abajo}"/>
        <text class="g-txt" x="${izq - 4}" y="${arriba + 4}" text-anchor="end">${fmtKg(max)}</text>
        <text class="g-txt" x="${izq - 4}" y="${H - abajo}" text-anchor="end">${fmtKg(min)}</text>
        <text class="g-txt" x="${izq}" y="${H - 4}">${esc(fechaLarga(pesos[0].fecha))}</text>
        <text class="g-txt" x="${W - der}" y="${H - 4}" text-anchor="end">${esc(fechaLarga(pesos[pesos.length - 1].fecha))}</text>
        ${verObjetivo ? `<line class="g-meta" x1="${izq}" y1="${y(objetivo)}" x2="${W - der}" y2="${y(objetivo)}"/>
        <text class="g-txt" x="${W - der}" y="${Number(y(objetivo)) - 3}" text-anchor="end">objetivo ${fmtKg(objetivo)}</text>` : ''}
        <polyline class="g-linea" points="${puntos}"/>
        ${marcas}
      </svg>
      <div class="g-detalle">Tocá un punto para ver el valor</div>
    </div>`;
}

// Acción común: tocar una marca escribe su valor debajo del gráfico
export function mostrarDetalle(el) {
  const g = el.closest('.grafico');
  if (g) g.querySelector('.g-detalle').textContent = el.dataset.detalle;
}

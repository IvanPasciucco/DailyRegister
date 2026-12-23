// "Últimos 7 días": gráficos de calorías y proteínas, lista de días con detalle y resumen semanal para compartir
import { DIAS_HISTORIAL, ORDEN_COMIDAS } from '../config.js';
import { estado, escuchar, historialDelUsuario } from '../estado.js';
import { delegar, mostrar, confirmarEnBoton } from '../lib/dom.js';
import { fechaLarga, isoHaceDias } from '../lib/fechas.js';
import { esc, fmtNum, plural } from '../lib/texto.js';
import { ultimosDias } from '../servicios/historial.js';
import { textoSemana } from '../servicios/semana.js';
import { graficoBarras, mostrarDetalle } from './graficos.js';

const plantilla = () => `
  <h2><span class="icono" aria-hidden="true">📊</span>Últimos 7 días</h2>
  <div id="graficos"></div>
  <div id="historial"><div class="loading">Cargando historial...</div></div>
  <button type="button" class="btn-secondary" id="btnSemana" data-accion="semana" style="display:none;">Compartir resumen de la semana</button>
`;

function diaHtml(d, meta) {
  const pct = meta.kcal > 0 ? Math.min((d.kcal / meta.kcal) * 100, 100) : 0;
  const over = meta.kcal > 0 && d.kcal > meta.kcal;
  // Proteína por comida del día
  const porComida = {};
  (d.registros || []).forEach(r => { porComida[r.comida] = (porComida[r.comida] || 0) + (Number(r.proteinas) || 0); });
  const reparto = ORDEN_COMIDAS.filter(c => porComida[c] > 0).map(c => `${esc(c)} ${fmtNum(porComida[c])}g`).join(' · ');
  const items = (d.registros || []).map(r => `
    <div class="hist-item">
      <div><b>${esc(r.comida)}</b> · ${esc(r.alimento)} <span class="texto-suave">(${esc(r.cantidad)})</span></div>
      <div class="sub">${fmtNum(r.kcal)} kcal · P: ${fmtNum(r.proteinas)}g | C: ${fmtNum(r.carbos)}g | G: ${fmtNum(r.grasas)}g</div>
    </div>`).join('');
  return `
    <details class="hist-dia">
      <summary>
        <div class="hist-fila">
          <span class="hist-fecha">${esc(fechaLarga(d.fecha))}</span>
          <span class="hist-kcal"><b>${fmtNum(d.kcal)}</b> kcal · P: ${fmtNum(d.proteinas)}g · C: ${fmtNum(d.carbos)}g · G: ${fmtNum(d.grasas)}g</span>
        </div>
        <div class="macro-bar"><div class="macro-fill${over ? ' over' : ''}" style="width:${pct}%;"></div></div>
      </summary>
      ${reparto ? `<div class="hist-item"><div class="sub">Proteína por comida: ${reparto}</div></div>` : ''}
      ${items}
    </details>`;
}

export function montarHistorial(raiz) {
  raiz.innerHTML = plantilla();
  const cont = raiz.querySelector('#historial');
  const graficos = raiz.querySelector('#graficos');
  const btnSemana = raiz.querySelector('#btnSemana');

  function renderLista() {
    const h = historialDelUsuario();
    const ultimos = ultimosDias();
    mostrar(btnSemana, ultimos.length);
    if (!h) {
      cont.innerHTML = `<div class="loading${/^(Error|Sin conexión|Falta)/.test(estado.historialMensaje) ? ' texto-error' : ''}">${esc(estado.historialMensaje || 'Cargando historial...')}</div>`;
      return;
    }
    if (!ultimos.length) {
      cont.innerHTML = '<div class="loading">Todavía no hay días guardados. El historial se llena con cada cierre del día (a las 00).</div>';
      return;
    }
    const meta = h.meta || {};
    const prom = (k) => ultimos.reduce((s, d) => s + (Number(d[k]) || 0), 0) / ultimos.length;
    cont.innerHTML = `<div class="hist-prom">Promedio de ${plural(ultimos.length, 'día', 'días')}: ` +
      `<b>${fmtNum(prom('kcal'))}</b> / ${fmtNum(meta.kcal)} kcal · P: <b>${fmtNum(prom('proteinas'))}</b>/${fmtNum(meta.proteinas)}g</div>` +
      ultimos.map(d => diaHtml(d, meta)).join('');
  }

  // Últimos 7 días con hoy (del resumen en curso); solo si hay al menos un día guardado
  function renderGraficos() {
    const h = historialDelUsuario();
    if (!h || !estado.resumen) { graficos.innerHTML = ''; return; }
    const { c, m } = estado.resumen;
    const dias = [];
    for (let i = DIAS_HISTORIAL - 1; i >= 0; i--) {
      const iso = isoHaceDias(i);
      const esHoy = i === 0;
      const d = h.dias.find(x => x.fecha === iso);
      dias.push({
        iso, esHoy,
        kcal: esHoy ? c.kcal : (d ? d.kcal : null),
        proteinas: esHoy ? c.proteinas : (d ? d.proteinas : null)
      });
    }
    if (!dias.some(d => !d.esHoy && d.kcal != null)) { graficos.innerHTML = ''; return; }
    graficos.innerHTML = graficoBarras('Calorías', dias, 'kcal', Number(m.kcal) || 0, 'kcal')
      + graficoBarras('Proteínas', dias, 'proteinas', Number(m.proteinas) || 0, 'g');
  }

  async function compartirSemana(btn) {
    const texto = textoSemana();
    if (!texto) return alert('Todavía no hay días guardados para resumir.');
    try {
      if (navigator.share) {
        await navigator.share({ text: texto });
        return;
      }
      await navigator.clipboard.writeText(texto);
      confirmarEnBoton(btn, 'Resumen copiado ✓', 2000);
    } catch (err) {
      if (err && err.name === 'AbortError') return; // canceló el menú de compartir
      alert('No se pudo compartir automáticamente:\n\n' + texto);
    }
  }

  delegar(raiz, 'click', { detalle: mostrarDetalle, semana: compartirSemana });
  escuchar('historial', () => { renderLista(); renderGraficos(); });
  escuchar('datos', renderGraficos);
}

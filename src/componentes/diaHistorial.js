// Detalle de un día guardado (lo usan "Últimos 7 días" y el calendario) y copia de una comida a hoy
import { ICONO_COMIDA, ORDEN_COMIDAS } from '../config.js';
import { historialDelUsuario } from '../estado.js';
import { fechaLarga } from '../lib/fechas.js';
import { esc, fmtNum, plural } from '../lib/texto.js';
import { registrarUso } from '../servicios/alimentos.js';
import { encolarAlta } from '../servicios/cola.js';
import { itemsParaRepetir } from '../servicios/historial.js';
import { fechaEditable, formPasadoHtml } from './pasado.js';

const ordenComida = (c) => { const i = ORDEN_COMIDAS.indexOf(c); return i === -1 ? 99 : i; };

export function diaHtml(d, meta, { abierto = false } = {}) {
  const pct = meta.kcal > 0 ? Math.min((d.kcal / meta.kcal) * 100, 100) : 0;
  const over = meta.kcal > 0 && d.kcal > meta.kcal;
  const registros = d.registros || [];
  const editable = fechaEditable(d.fecha);

  // Proteína por comida del día
  const porComida = {};
  registros.forEach(r => { porComida[r.comida] = (porComida[r.comida] || 0) + (Number(r.proteinas) || 0); });
  const reparto = ORDEN_COMIDAS.filter(c => porComida[c] > 0).map(c => `${esc(c)} ${fmtNum(porComida[c])}g`).join(' · ');

  // Registros agrupados por comida, cada grupo con su botón para copiarlo a hoy
  const comidas = [...new Set(registros.map(r => r.comida))].sort((a, b) => ordenComida(a) - ordenComida(b));
  const grupos = comidas.map(comida => {
    const items = registros.filter(r => r.comida === comida);
    const kcal = items.reduce((s, r) => s + (Number(r.kcal) || 0), 0);
    const copiable = itemsParaRepetir(d, comida).length > 0;
    return `
      <div class="hist-comida">
        <span>${ICONO_COMIDA[comida] || '🍴'} <b>${esc(comida)}</b> <span class="texto-suave">· ${fmtNum(kcal)} kcal</span></span>
        ${copiable ? `<button type="button" class="btn-mini" data-accion="copiarComida" data-fecha="${esc(d.fecha)}" data-comida="${esc(comida)}">Copiar a hoy</button>` : ''}
      </div>
      ${items.map(r => `
        <div class="hist-item${editable && r.fila ? ' hist-editable' : ''}">
          <div class="hist-item-info">
            <div>${esc(r.alimento)} <span class="texto-suave">(${esc(r.cantidad)})</span></div>
            <div class="sub">${fmtNum(r.kcal)} kcal · P: ${fmtNum(r.proteinas)}g | C: ${fmtNum(r.carbos)}g | G: ${fmtNum(r.grasas)}g</div>
          </div>
          ${editable && r.fila ? `<button type="button" class="btn-icono" data-accion="editarPasado" data-fecha="${esc(d.fecha)}" data-fila="${r.fila}" aria-label="Cambiar cantidad de ${esc(r.alimento)}">✎</button>
          <button type="button" class="btn-icono" data-accion="borrarPasado" data-fecha="${esc(d.fecha)}" data-fila="${r.fila}" aria-label="Borrar ${esc(r.alimento)}">🗑</button>` : ''}
        </div>`).join('')}`;
  }).join('');

  return `
    <details class="hist-dia" data-fecha="${esc(d.fecha)}"${abierto ? ' open' : ''}>
      <summary>
        <div class="hist-fila">
          <span class="hist-fecha">${esc(fechaLarga(d.fecha))}</span>
          <span class="hist-kcal"><b>${fmtNum(d.kcal)}</b> kcal · P: ${fmtNum(d.proteinas)}g · C: ${fmtNum(d.carbos)}g · G: ${fmtNum(d.grasas)}g</span>
        </div>
        <div class="macro-bar"><div class="macro-fill${over ? ' over' : ''}" style="width:${pct}%;"></div></div>
      </summary>
      ${reparto ? `<div class="hist-item"><div class="sub">Proteína por comida: ${reparto}</div></div>` : ''}
      ${grupos}
      ${editable ? formPasadoHtml(d.fecha) : ''}
    </details>`;
}

// Carga hoy, en la misma comida, lo que se comió ese día (solo alimentos que siguen en la tabla y son válidos)
export function copiarComida(fecha, comida) {
  const h = historialDelUsuario();
  const d = h && h.dias.find(x => x.fecha === fecha);
  if (!d) return;
  const items = itemsParaRepetir(d, comida);
  if (!items.length) return alert('Esos alimentos ya no están en la tabla o tienen datos inválidos.');
  const lista = items.map(r => `• ${r.alimento} (${r.cantidad})`).join('\n');
  if (!confirm(`¿Cargar hoy en ${comida} lo mismo que el ${fechaLarga(fecha)}? (${plural(items.length, 'alimento', 'alimentos')})\n\n${lista}`)) return;
  items.forEach(r => {
    registrarUso(r.alimento);
    encolarAlta({
      comida, alimento: r.alimento, cantidad: Number(r.cantidad),
      preview: { cantidad: r.cantidad, kcal: r.kcal, proteinas: r.proteinas, carbos: r.carbos, grasas: r.grasas }
    });
  });
}

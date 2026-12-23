// Pestaña Peso: gasto real estimado con las comidas y el peso de las últimas 4 semanas,
// y meta de calorías sugerida para el ritmo elegido (se aplica con un toque).
import { estado, escuchar, historialDelUsuario, pesosDelUsuario } from '../estado.js';
import { leerJSON, guardarJSON } from '../lib/almacen.js';
import { delegar, conBotonOcupado } from '../lib/dom.js';
import { esc, fmtNum, fmtKg } from '../lib/texto.js';
import { estimarGasto, metaParaRitmo, ajustarMetas } from '../servicios/gasto.js';
import { escribirAhora } from '../servicios/dia.js';
import { leerPerfiles, guardarPerfil } from '../servicios/metas.js';
import { leerObjetivo } from '../servicios/peso.js';

const RITMOS = [
  { kg: -0.5, texto: 'Bajar 0,5 kg/sem' },
  { kg: -0.25, texto: 'Bajar 0,25 kg/sem' },
  { kg: 0, texto: 'Mantener' },
  { kg: 0.25, texto: 'Subir 0,25 kg/sem' }
];

const plantilla = () => `
  <h2><span class="icono" aria-hidden="true">🔥</span>Tu gasto real</h2>
  <div id="gastoCuerpo"></div>
`;

export function montarGastoReal(raiz) {
  raiz.innerHTML = plantilla();
  const cuerpo = raiz.querySelector('#gastoCuerpo');

  // Ritmo elegido (por usuario); si no eligió, según el objetivo de peso
  function ritmoElegido() {
    const guardado = leerJSON('ritmo_' + estado.usuario, null);
    if (guardado != null && RITMOS.some(r => r.kg === guardado)) return guardado;
    const objetivo = leerObjetivo();
    const pesos = pesosDelUsuario();
    const actual = pesos.length ? pesos[pesos.length - 1].peso : null;
    if (objetivo && actual) return objetivo < actual - 0.3 ? -0.5 : objetivo > actual + 0.3 ? 0.25 : 0;
    return 0;
  }

  function render() {
    const h = historialDelUsuario();
    if (!h || !estado.resumen) return (cuerpo.innerHTML = '<div class="loading">Cargando...</div>');
    const metaActual = Number(estado.resumen.m.kcal) || 0;
    const e = estimarGasto(h.dias, pesosDelUsuario(), metaActual);
    if (!e.listo) {
      cuerpo.innerHTML = `<div class="aviso-chico" style="margin-top:0;">Con 4 semanas de comidas y pesos la app calcula tu gasto real
        (más preciso que cualquier fórmula) y te sugiere la meta de calorías.<br>
        Por ahora tenés ${e.diasComidos} ${e.diasComidos === 1 ? 'día' : 'días'} con comidas y ${e.pesos} ${e.pesos === 1 ? 'peso' : 'pesos'} en las últimas 4 semanas.
        Faltan: ${esc(e.faltan.join(' y '))}.</div>`;
      return;
    }
    const ritmo = ritmoElegido();
    const s = metaParaRitmo(e.gasto, ritmo);
    const diferencia = s.meta - metaActual;
    const tendencia = Math.abs(e.kgPorSemana) < 0.05 ? 'estable' : `${e.kgPorSemana > 0 ? '+' : '−'}${fmtKg(Math.abs(e.kgPorSemana))} kg por semana`;
    cuerpo.innerHTML = `
      <div class="gasto-numero"><b>${fmtNum(e.gasto)}</b> kcal por día</div>
      <div class="aviso-chico" style="margin-top:2px;">Comiste <b>${fmtNum(e.kcal)}</b> kcal de promedio (${e.diasComidos} días) y tu peso va <b>${tendencia}</b> (${e.pesos} pesos), en las últimas 4 semanas.</div>
      <div class="ritmos" role="group" aria-label="Ritmo">
        ${RITMOS.map(r => `<button type="button" class="chip-tipo${r.kg === ritmo ? ' active' : ''}" data-accion="ritmo" data-kg="${r.kg}" aria-pressed="${r.kg === ritmo}">${r.texto}</button>`).join('')}
      </div>
      <div class="preview" style="display:block;">Meta sugerida: <b>${fmtNum(s.meta)} kcal</b>
        ${Math.abs(diferencia) < 30 ? ' · ya es tu meta ✓' : ` · hoy tenés ${fmtNum(metaActual)} (${diferencia > 0 ? '+' : '−'}${fmtNum(Math.abs(diferencia))})`}
        ${s.limitada ? '<br><span class="texto-chico">Limitada para no bajar más del 25% de tu gasto ni de 1.200 kcal.</span>' : ''}</div>
      ${Math.abs(diferencia) >= 30 ? `<button type="button" class="btn-add" data-accion="aplicar" data-meta="${s.meta}">Usar ${fmtNum(s.meta)} kcal como meta</button>
      <div class="aviso-chico">Se ajustan las calorías y los carbohidratos; proteína y grasas quedan igual${Object.keys(leerPerfiles()).length ? ' (también en tus metas de entreno/descanso)' : ''}.</div>` : ''}
      <div class="aviso-chico">Es una estimación: conviene recalcular cada 2 o 3 semanas.</div>`;
  }

  async function aplicar(btn) {
    const nueva = Number(btn.dataset.meta);
    const actuales = estado.resumen.m;
    const delta = nueva - Number(actuales.kcal);
    if (!confirm(`¿Cambiar tu meta de ${fmtNum(actuales.kcal)} a ${fmtNum(nueva)} kcal?`)) return;
    const ok = await conBotonOcupado(btn, 'Guardando...', () => escribirAhora({ action: 'setGoals', metas: ajustarMetas(actuales, nueva) }));
    if (!ok) return;
    // Las metas por tipo de día se corren lo mismo, así entreno sigue teniendo más que descanso
    Object.entries(leerPerfiles()).forEach(([tipo, m]) => guardarPerfil(tipo, ajustarMetas(m, Math.round(Number(m.kcal) + delta))));
    render();
  }

  delegar(raiz, 'click', {
    ritmo: (el) => { guardarJSON('ritmo_' + estado.usuario, Number(el.dataset.kg)); render(); },
    aplicar
  });
  ['historial', 'pesos', 'datos', 'usuario'].forEach(ev => escuchar(ev, render));
  render();
}

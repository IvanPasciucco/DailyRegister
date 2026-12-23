// Calendario mensual: cada día marcado según calorías y proteína contra la meta; al tocarlo se ve su detalle.
// La marca de cada día lleva un símbolo además del color (✓ · ↑), así no depende solo del color.
import { DIAS_CALENDARIO } from '../config.js';
import { estado, escuchar, historialDelUsuario } from '../estado.js';
import { delegar } from '../lib/dom.js';
import { hoyISO, isoDe, isoHaceDias, fechaDeIso } from '../lib/fechas.js';
import { esc, fmtNum, plural } from '../lib/texto.js';
import { diaHtml, copiarComida } from './diaHistorial.js';
import { accionesPasado, escucharBusquedaPasado, fechaEditable } from './pasado.js';

const SEMANA = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const MARCAS = { ok: '✓', parcial: '·', alto: '↑' };

const plantilla = () => `
  <h2><span class="icono" aria-hidden="true">📅</span>Calendario</h2>
  <div id="calendario"></div>
  <div id="calDetalle"></div>
`;

// ok: proteína cumplida sin pasarse de calorías · alto: más de 10% sobre las calorías · parcial: el resto con datos
export function estadoDia(d, meta) {
  if (!d || !(Number(d.kcal) > 0)) return 'vacio';
  if (meta.kcal > 0 && d.kcal > meta.kcal * 1.1) return 'alto';
  if (meta.proteinas > 0 && d.proteinas >= meta.proteinas) return 'ok';
  return 'parcial';
}

const claveMes = (y, m) => y * 12 + m;

export function montarCalendario(raiz) {
  raiz.innerHTML = plantilla();
  const cont = raiz.querySelector('#calendario');
  const detalle = raiz.querySelector('#calDetalle');
  const mesActual = () => { const f = new Date(); return { y: f.getFullYear(), m: f.getMonth() }; };
  let mes = mesActual();
  let elegido = null;

  // Primer mes con datos posibles (el historial trae los últimos DIAS_CALENDARIO días)
  const minimo = () => { const f = fechaDeIso(isoHaceDias(DIAS_CALENDARIO)); return claveMes(f.getFullYear(), f.getMonth()); };
  const maximo = () => { const f = mesActual(); return claveMes(f.y, f.m); };

  function diasConDatos() {
    const h = historialDelUsuario();
    const porFecha = {};
    (h ? h.dias : []).forEach(d => { porFecha[d.fecha] = d; });
    // Hoy sale del resumen en curso
    if (estado.resumen) porFecha[hoyISO()] = { fecha: hoyISO(), ...estado.resumen.c, hoy: true };
    return porFecha;
  }

  function render() {
    const h = historialDelUsuario();
    if (!h) { cont.innerHTML = `<div class="loading">${esc(estado.historialMensaje || 'Cargando historial...')}</div>`; detalle.innerHTML = ''; return; }
    const meta = h.meta || {};
    const porFecha = diasConDatos();
    const primero = new Date(mes.y, mes.m, 1);
    const enMes = new Date(mes.y, mes.m + 1, 0).getDate();
    const desfase = (primero.getDay() + 6) % 7; // semana empezando el lunes
    const hoyIso = hoyISO();

    let celdas = '<span class="cal-vacia"></span>'.repeat(desfase);
    let registrados = 0;
    let cumplidos = 0;
    let sumaKcal = 0;
    for (let dia = 1; dia <= enMes; dia++) {
      const iso = isoDe(new Date(mes.y, mes.m, dia));
      const d = porFecha[iso];
      const tipo = iso > hoyIso ? 'futuro' : estadoDia(d, meta);
      if (tipo !== 'vacio' && tipo !== 'futuro' && !(d && d.hoy)) {
        registrados++;
        sumaKcal += Number(d.kcal) || 0;
        if (tipo === 'ok') cumplidos++;
      }
      const marca = MARCAS[tipo] || '';
      const titulo = d && tipo !== 'futuro' && tipo !== 'vacio' ? `${fmtNum(d.kcal)} kcal · P: ${fmtNum(d.proteinas)}g` : '';
      celdas += `<button type="button" class="cal-dia ${tipo}${iso === hoyIso ? ' hoy' : ''}${iso === elegido ? ' elegido' : ''}"
        data-accion="dia" data-fecha="${iso}" ${tipo === 'futuro' || (tipo === 'vacio' && !fechaEditable(iso)) ? 'disabled' : ''} title="${titulo}">
        <span class="cal-num">${dia}</span><span class="cal-marca" aria-hidden="true">${marca}</span></button>`;
    }

    const nombreMes = primero.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
    const actual = claveMes(mes.y, mes.m);
    cont.innerHTML = `
      <div class="cal-nav">
        <button type="button" class="cal-flecha" data-accion="mes" data-delta="-1" aria-label="Mes anterior" ${actual <= minimo() ? 'disabled' : ''}>‹</button>
        <span class="cal-mes">${esc(nombreMes)}</span>
        <button type="button" class="cal-flecha" data-accion="mes" data-delta="1" aria-label="Mes siguiente" ${actual >= maximo() ? 'disabled' : ''}>›</button>
      </div>
      <div class="cal-grilla">
        ${SEMANA.map(s => `<span class="cal-cab">${s}</span>`).join('')}
        ${celdas}
      </div>
      <div class="cal-leyenda">
        <span><i class="cal-punto ok">✓</i> Proteína cumplida</span>
        <span><i class="cal-punto parcial">·</i> Registrado</span>
        <span><i class="cal-punto alto">↑</i> +10% calorías</span>
      </div>
      <div class="hist-prom">${registrados
        ? `${plural(registrados, 'día registrado', 'días registrados')} · <b>${cumplidos}</b> con proteína cumplida · promedio <b>${fmtNum(sumaKcal / registrados)}</b> kcal`
        : 'Sin días guardados en este mes.'}</div>`;
    renderDetalle(meta, porFecha);
  }

  function renderDetalle(meta, porFecha) {
    // Un día pasado sin registros se puede elegir para cargarle algo
    const d = elegido && (porFecha[elegido] || (fechaEditable(elegido) ? { fecha: elegido, kcal: 0, proteinas: 0, carbos: 0, grasas: 0, registros: [] } : null));
    if (!d) { detalle.innerHTML = ''; return; }
    detalle.innerHTML = d.hoy
      ? '<div class="loading">Lo de hoy está en "Cargado hoy".</div>'
      : diaHtml(d, meta, { abierto: true });
  }

  delegar(raiz, 'click', {
    mes: (el) => {
      const nueva = claveMes(mes.y, mes.m) + Number(el.dataset.delta);
      if (nueva < minimo() || nueva > maximo()) return;
      mes = { y: Math.floor(nueva / 12), m: nueva % 12 };
      elegido = null;
      render();
    },
    dia: (el) => { elegido = elegido === el.dataset.fecha ? null : el.dataset.fecha; render(); },
    copiarComida: (el) => copiarComida(el.dataset.fecha, el.dataset.comida),
    ...accionesPasado
  });
  escucharBusquedaPasado(raiz);

  escuchar('historial', render);
  escuchar('datos', render);
  escuchar('usuario', () => { elegido = null; render(); });
  escuchar('dia-nuevo', () => { mes = mesActual(); elegido = null; render(); });
}

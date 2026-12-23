// Progreso: estadísticas del mes y desafío de la semana entre los dos.
// El desafío compara días "en meta" (proteína cumplida sin pasarse más de 10% de calorías), cada uno con su meta.
import { USUARIOS, NOMBRE_VISIBLE } from '../config.js';
import { estado, escuchar, historialDelUsuario } from '../estado.js';
import { leerJSON, guardarJSON } from '../lib/almacen.js';
import { hoyISO, isoDe, fechaDeIso } from '../lib/fechas.js';
import { esc, fmtNum, plural } from '../lib/texto.js';
import { apiGetHistorial } from '../servicios/api.js';
import { estadoDia } from './calendario.js';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const plantilla = () => `
  <h2><span class="icono" aria-hidden="true">🏆</span>Desafío y mes</h2>
  <div id="desafio"></div>
  <div id="statsMes"></div>
`;

// Mes a mostrar: el actual (hasta ayer); el día 1, el mes anterior completo
export function periodoMes(hoy = new Date()) {
  const ref = hoy.getDate() === 1 ? new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1) : hoy;
  const y = ref.getFullYear(), m = ref.getMonth();
  return { y, m, desde: isoDe(new Date(y, m, 1)), hasta: isoDe(new Date(y, m + 1, 0)), nombre: MESES[m] };
}

// Semana del desafío: de lunes a ayer; los lunes, la semana pasada completa
export function periodoSemana(hoy = new Date()) {
  const lunes = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - ((hoy.getDay() + 6) % 7));
  if (isoDe(lunes) === isoDe(hoy)) {
    return { desde: isoDe(new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() - 7)), hasta: isoDe(new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() - 1)), pasada: true };
  }
  return { desde: isoDe(lunes), hasta: isoDe(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1)), pasada: false };
}

// Resumen de los días guardados entre dos fechas (sin hoy)
export function estadisticas(dias, meta, desde, hasta) {
  const lista = (dias || []).filter(d => d.fecha >= desde && d.fecha <= hasta && d.fecha < hoyISO() && Number(d.kcal) > 0);
  if (!lista.length) return null;
  const n = lista.length;
  const suma = (k) => lista.reduce((s, d) => s + (Number(d[k]) || 0), 0);
  const enMeta = lista.filter(d => estadoDia(d, meta) === 'ok').length;
  const conProt = meta.proteinas > 0 ? lista.filter(d => d.proteinas >= meta.proteinas).length : 0;
  // Racha más larga del período cumpliendo proteína (días consecutivos de calendario)
  let mejor = 0, actual = 0, anterior = null;
  [...lista].sort((a, b) => a.fecha.localeCompare(b.fecha)).forEach(d => {
    const ok = meta.proteinas > 0 && d.proteinas >= meta.proteinas;
    const seguido = anterior && (fechaDeIso(d.fecha) - fechaDeIso(anterior)) / 86400000 === 1;
    actual = ok ? (seguido ? actual + 1 : 1) : 0;
    mejor = Math.max(mejor, actual);
    anterior = d.fecha;
  });
  return { dias: n, kcal: suma('kcal') / n, proteinas: suma('proteinas') / n, enMeta, conProt, mejorRacha: mejor };
}

const metaDe = (h) => ({ kcal: Number(h && h.meta && h.meta.kcal) || 0, proteinas: Number(h && h.meta && h.meta.proteinas) || 0 });

export function montarProgresoMes(raiz) {
  raiz.innerHTML = plantilla();
  const otros = {};   // historial de la otra persona (para el desafío), por usuario
  const pedidos = new Set();   // se pide una vez por sesión a cada uno

  const otroUsuario = () => USUARIOS.find(u => u !== estado.usuario);

  async function cargarOtro() {
    const u = otroUsuario();
    if (!u || pedidos.has(u)) return;
    pedidos.add(u);
    if (!otros[u]) otros[u] = leerJSON('desafio_' + u, null);
    const previo = otros[u];
    otros[u] = 'cargando';
    try {
      const h = await apiGetHistorial(u, 14);
      otros[u] = h && Array.isArray(h.dias) ? h : previo;
      if (otros[u]) guardarJSON('desafio_' + u, otros[u]);
    } catch {
      otros[u] = previo;
    }
    render();
  }

  function renderDesafio() {
    const caja = raiz.querySelector('#desafio');
    const mio = historialDelUsuario();
    const u = otroUsuario();
    const suyo = typeof otros[u] === 'object' ? otros[u] : null;
    if (!mio) return (caja.innerHTML = '');
    const sem = periodoSemana();
    const puntos = (h) => {
      const s = estadisticas(h.dias, metaDe(h), sem.desde, sem.hasta);
      return s ? s.enMeta : 0;
    };
    const filas = [
      { nombre: NOMBRE_VISIBLE[estado.usuario], pts: puntos(mio) },
      suyo ? { nombre: NOMBRE_VISIBLE[u], pts: puntos(suyo) } : null
    ].filter(Boolean);
    const max = Math.max(...filas.map(f => f.pts));
    const total = Math.round((fechaDeIso(sem.hasta) - fechaDeIso(sem.desde)) / 86400000) + 1;
    const lider = filas.length === 2 && filas[0].pts !== filas[1].pts ? filas.find(f => f.pts === max).nombre : null;
    caja.innerHTML = `
      <div class="mas-titulo">${sem.pasada ? 'Resultado de la semana pasada' : 'Esta semana'} <span class="texto-suave texto-chico">· días en meta (hasta ayer)</span></div>
      ${filas.map(f => `
        <div class="desafio-fila">
          <span class="desafio-nombre">${esc(f.nombre)}${lider === f.nombre ? ' 👑' : ''}</span>
          <span class="desafio-barra"><span style="width:${total ? Math.round(f.pts / total * 100) : 0}%"></span></span>
          <span class="desafio-pts"><b>${f.pts}</b>/${total}</span>
        </div>`).join('')}
      <div class="aviso-chico">${!suyo ? 'Cargando a ' + esc(NOMBRE_VISIBLE[u]) + '…'
        : lider ? `${sem.pasada ? 'Ganó' : 'Va ganando'} ${esc(lider)}.` : filas[0].pts ? 'Van empatados.' : 'Todavía nadie sumó días esta semana.'}
        En meta = proteína cumplida sin pasarse más de 10% de calorías, cada uno con su meta.</div>`;
  }

  function renderMes() {
    const caja = raiz.querySelector('#statsMes');
    const h = historialDelUsuario();
    if (!h) return (caja.innerHTML = '');
    const p = periodoMes();
    const s = estadisticas(h.dias, metaDe(h), p.desde, p.hasta);
    const titulo = `<div class="mas-titulo">Resumen de ${p.nombre}</div>`;
    if (!s) return (caja.innerHTML = `${titulo}<div class="aviso-chico">Todavía no hay días guardados este mes.</div>`);
    const meta = metaDe(h);
    caja.innerHTML = `${titulo}
      <div class="stats-grid">
        <div class="stat"><b>${s.dias}</b><span>${s.dias === 1 ? 'día registrado' : 'días registrados'}</span></div>
        <div class="stat"><b>${s.enMeta}</b><span>en meta</span></div>
        <div class="stat"><b>${fmtNum(s.kcal)}</b><span>kcal promedio${meta.kcal ? ` (meta ${fmtNum(meta.kcal)})` : ''}</span></div>
        <div class="stat"><b>${fmtNum(s.proteinas)} g</b><span>proteína promedio${meta.proteinas ? ` (meta ${fmtNum(meta.proteinas)})` : ''}</span></div>
        <div class="stat"><b>${s.conProt}</b><span>con proteína cumplida</span></div>
        <div class="stat"><b>${plural(s.mejorRacha, 'día', 'días')}</b><span>mejor racha de proteína</span></div>
      </div>`;
  }

  function render() {
    renderDesafio();
    renderMes();
  }

  escuchar('historial', () => { render(); if (historialDelUsuario()) cargarOtro(); });
  escuchar('usuario', render);
  render();
}

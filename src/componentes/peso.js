// Tarjeta de peso: último valor, cambio en una semana, calorías promedio y gráfico de 90 días
import { DIAS_PESO } from '../config.js';
import { estado, escuchar, pesosDelUsuario } from '../estado.js';
import { delegar, conBotonOcupado } from '../lib/dom.js';
import { fechaLarga, fechaDeIso, isoDe } from '../lib/fechas.js';
import { esc, fmtNum, fmtKg, leerNumero } from '../lib/texto.js';
import { ultimosDias } from '../servicios/historial.js';
import { guardarPeso, leerObjetivo, guardarObjetivo, proyeccion } from '../servicios/peso.js';
import { graficoPeso, mostrarDetalle } from './graficos.js';

const plantilla = () => `
  <h2><span class="icono" aria-hidden="true">⚖️</span>Peso</h2>
  <div class="peso-info" id="pesoInfo">Cargando...</div>
  <div class="peso-proyeccion" id="pesoProyeccion"></div>
  <div id="pesoGrafico"></div>
  <div class="fila-peso">
    <input type="number" id="pesoInput" inputmode="decimal" placeholder="Peso de hoy (kg)" step="0.1">
    <button type="button" class="btn-add" id="btnPeso" data-accion="guardar">Guardar</button>
  </div>
  <details class="peso-meta">
    <summary>🎯 Objetivo de peso</summary>
    <div class="fila-peso">
      <input type="number" id="objetivoInput" inputmode="decimal" placeholder="Objetivo (kg)" step="0.1">
      <button type="button" class="btn-add" id="btnObjetivo" data-accion="objetivo">Guardar</button>
    </div>
    <div class="aviso-chico">Se guarda en este teléfono. Dejalo vacío para quitarlo.</div>
  </details>
`;

export function montarPeso(raiz) {
  raiz.innerHTML = plantilla();
  const info = raiz.querySelector('#pesoInfo');
  const graf = raiz.querySelector('#pesoGrafico');
  const input = raiz.querySelector('#pesoInput');

  function render() {
    const pesos = pesosDelUsuario();
    if (!pesos.length) {
      info.textContent = estado.pesos && estado.pesos.usuario === estado.usuario ? 'Todavía no hay pesos anotados. Anotá el de hoy y vas a ver la tendencia.'
        : (estado.pesosMensaje || 'Cargando...');
      graf.innerHTML = '';
      raiz.querySelector('#pesoProyeccion').innerHTML = '';
      return;
    }
    const ultimo = pesos[pesos.length - 1];
    // Comparación con la medición más cercana a una semana antes de la última
    const objetivo = isoDe(new Date(fechaDeIso(ultimo.fecha).getTime() - 7 * 86400000));
    const previos = pesos.filter(p => p.fecha <= objetivo);
    const ref = previos.length ? previos[previos.length - 1] : null;
    let cambio = '';
    if (ref) {
      const dif = ultimo.peso - ref.peso;
      cambio = ` · ${dif > 0 ? '+' : dif < 0 ? '−' : ''}${fmtKg(Math.abs(dif))} kg desde el ${esc(fechaLarga(ref.fecha))}`;
    }
    // Promedio de calorías de la última semana, para mirarlo al lado del peso
    const dias = ultimosDias();
    const kcalSemana = dias.length
      ? `<br>Calorías promedio de la última semana: <b class="dato-chico">${fmtNum(dias.reduce((s, d) => s + d.kcal, 0) / dias.length)}</b>`
      : '';
    info.innerHTML = `<b>${fmtKg(ultimo.peso)} kg</b> (${esc(fechaLarga(ultimo.fecha))})${cambio}${kcalSemana}`;
    const meta = leerObjetivo();
    graf.innerHTML = pesos.length >= 2 ? graficoPeso(pesos, DIAS_PESO, meta) : '';
    renderProyeccion(pesos, ultimo, meta);
  }

  // Ritmo de las últimas semanas y, si hay objetivo, cuánto falta y cuándo se llegaría a este ritmo
  function renderProyeccion(pesos, ultimo, meta) {
    const caja = raiz.querySelector('#pesoProyeccion');
    const p = proyeccion(pesos, meta);
    const partes = [];
    if (meta) {
      const falta = meta - ultimo.peso;
      partes.push(Math.abs(falta) < 0.15
        ? `🎯 <b>¡Llegaste al objetivo de ${fmtKg(meta)} kg!</b>`
        : `🎯 Objetivo <b>${fmtKg(meta)} kg</b>: te ${falta < 0 ? 'faltan bajar' : 'faltan subir'} <b>${fmtKg(Math.abs(falta))} kg</b>`);
    }
    if (p) {
      const ritmo = Math.abs(p.porSemana) < 0.05 ? 'estable' : `${p.porSemana > 0 ? '+' : '−'}${fmtKg(Math.abs(p.porSemana))} kg por semana`;
      partes.push(`Ritmo del último mes: <b>${ritmo}</b>`);
      if (meta && p.fecha && p.semanas <= 104) {
        partes.push(`A este ritmo llegarías en ~${Math.max(1, Math.round(p.semanas))} ${Math.round(p.semanas) === 1 ? 'semana' : 'semanas'} (${esc(fechaLarga(isoDe(p.fecha)))})`);
      } else if (meta && Math.abs(meta - ultimo.peso) >= 0.15) {
        partes.push('Con la tendencia actual no te estás acercando al objetivo.');
      }
    } else if (meta) {
      partes.push('Anotá el peso unas veces por semana para ver la proyección.');
    }
    caja.innerHTML = partes.join('<br>');
  }

  function guardarMeta() {
    const t = raiz.querySelector('#objetivoInput').value.trim();
    if (t === '') return guardarObjetivo(null);
    const kg = leerNumero(t);
    if (!(kg >= 20 && kg <= 400)) return alert('Ingresá el objetivo en kg (por ejemplo 68).');
    guardarObjetivo(kg);
    raiz.querySelector('#objetivoInput').value = '';
  }

  async function guardar(btn) {
    const kg = leerNumero(input.value);
    if (!(kg >= 20 && kg <= 400)) return alert('Ingresá el peso en kg (por ejemplo 72,5).');
    const ok = await conBotonOcupado(btn, '...', () => guardarPeso(kg));
    if (ok) input.value = '';
  }

  delegar(raiz, 'click', { guardar, detalle: mostrarDetalle, objetivo: guardarMeta });
  escuchar('usuario', render);
  escuchar('pesos', render);
  escuchar('historial', render);
}

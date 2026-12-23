// Tarjeta de peso: último valor, cambio en una semana, calorías promedio y gráfico de 90 días
import { DIAS_PESO } from '../config.js';
import { estado, escuchar, pesosDelUsuario } from '../estado.js';
import { delegar, conBotonOcupado } from '../lib/dom.js';
import { fechaLarga, fechaDeIso, isoDe } from '../lib/fechas.js';
import { esc, fmtNum, fmtKg, leerNumero } from '../lib/texto.js';
import { ultimosDias } from '../servicios/historial.js';
import { guardarPeso } from '../servicios/peso.js';
import { graficoPeso, mostrarDetalle } from './graficos.js';

const plantilla = () => `
  <h2><span class="icono" aria-hidden="true">⚖️</span>Peso</h2>
  <div class="peso-info" id="pesoInfo">Cargando...</div>
  <div id="pesoGrafico"></div>
  <div class="fila-peso">
    <input type="number" id="pesoInput" inputmode="decimal" placeholder="Peso de hoy (kg)" step="0.1">
    <button type="button" class="btn-add" id="btnPeso" data-accion="guardar">Guardar</button>
  </div>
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
    graf.innerHTML = pesos.length >= 2 ? graficoPeso(pesos, DIAS_PESO) : '';
  }

  async function guardar(btn) {
    const kg = leerNumero(input.value);
    if (!(kg >= 20 && kg <= 400)) return alert('Ingresá el peso en kg (por ejemplo 72,5).');
    const ok = await conBotonOcupado(btn, '...', () => guardarPeso(kg));
    if (ok) input.value = '';
  }

  delegar(raiz, 'click', { guardar, detalle: mostrarDetalle });
  escuchar('pesos', render);
  escuchar('historial', render);
}

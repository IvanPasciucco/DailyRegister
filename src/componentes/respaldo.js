// Copia de seguridad: descarga en CSV el historial (hasta 2 años), los pesos y la tabla de alimentos.
// Los archivos usan ; y coma decimal para abrirse bien en Excel o Google Sheets en español.
import { NOMBRE_VISIBLE } from '../config.js';
import { estado } from '../estado.js';
import { delegar, conBotonOcupado } from '../lib/dom.js';
import { hoyISO } from '../lib/fechas.js';
import { apiGetHistorial, apiGetPesos } from '../servicios/api.js';

const celda = (v) => {
  if (typeof v === 'number') return String(Math.round(v * 100) / 100).replace('.', ',');
  // Un texto que empieza con = + - @ se ejecutaría como fórmula al abrir el archivo en Excel o Sheets
  let s = String(v ?? '');
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const aCsv = (encabezado, filas) => '\uFEFF' + [encabezado, ...filas].map(f => f.map(celda).join(';')).join('\r\n');

function descargar(nombre, contenido) {
  const url = URL.createObjectURL(new Blob([contenido], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function filasHistorial(h) {
  const filas = [];
  [...h.dias].reverse().forEach(d => (d.registros || []).forEach(r => {
    filas.push([d.fecha, r.hora || '', r.comida, r.alimento, Number(r.cantidad) || 0, Number(r.kcal) || 0, Number(r.proteinas) || 0, Number(r.carbos) || 0, Number(r.grasas) || 0, Number(r.fibra) || 0]);
  }));
  return filas;
}

const plantilla = () => `
  <div class="aviso-chico" style="margin-top:0;">Bajá tus datos en CSV para guardarlos o abrirlos en una planilla.</div>
  <div class="compras-acciones">
    <button type="button" class="btn-toggle" data-accion="historial">⬇ Historial (2 años)</button>
    <button type="button" class="btn-toggle" data-accion="pesos">⬇ Pesos</button>
    <button type="button" class="btn-toggle" data-accion="alimentos">⬇ Tabla de alimentos</button>
  </div>
`;

export function montarRespaldo(raiz) {
  raiz.innerHTML = plantilla();
  const sufijo = () => `${NOMBRE_VISIBLE[estado.usuario]}-${hoyISO()}.csv`;
  const error = (e) => alert('No se pudo descargar: ' + (e instanceof TypeError ? 'sin conexión.' : e.message));

  delegar(raiz, 'click', {
    historial: (btn) => conBotonOcupado(btn, 'Descargando...', async () => {
      try {
        const h = await apiGetHistorial(estado.usuario, 730);
        if (!h || !Array.isArray(h.dias)) throw new Error('el historial necesita la versión nueva del Apps Script.');
        descargar('historial-' + sufijo(), aCsv(['Fecha', 'Hora', 'Comida', 'Alimento', 'Cantidad', 'Kcal', 'Proteínas', 'Carbos', 'Grasas', 'Fibra'], filasHistorial(h)));
        return true;
      } catch (e) { error(e); return false; }
    }),
    pesos: (btn) => conBotonOcupado(btn, 'Descargando...', async () => {
      try {
        const p = await apiGetPesos(estado.usuario, 730);
        const pesos = (p && p.pesos) || [];
        descargar('pesos-' + sufijo(), aCsv(['Fecha', 'Peso (kg)'], pesos.map(x => [x.fecha, Number(x.peso)])));
        return true;
      } catch (e) { error(e); return false; }
    }),
    alimentos: () => {
      const filas = estado.alimentos.map(a => [a.nombre, a.estado || '', a.categoria || '', a.porcionBase, a.medidaCasera || '', a.kcal, a.proteinas, a.carbos, a.grasas, a.fibra || 0, a.azucar ?? '', a.sodio ?? '', a.codigo || '']);
      descargar(`alimentos-${hoyISO()}.csv`, aCsv(['Alimento', 'Estado', 'Categoría', 'Porción (g)', 'Medida casera', 'Kcal', 'Proteínas', 'Carbos', 'Grasas', 'Fibra', 'Azúcares', 'Sodio (mg)', 'Código de barras'], filas));
    }
  });
}

// "Cargado hoy": registros del día agrupados por comida, con +1, borrar (con deshacer), editar,
// guardar una comida como combo y copiar el resumen del día
import { ICONO_COMIDA, ORDEN_COMIDAS } from '../config.js';
import { estado, escuchar, emitir, historialDelUsuario } from '../estado.js';
import { delegar, mostrar, confirmarEnBoton } from '../lib/dom.js';
import { esc, plural, leerNumero, fmtNum } from '../lib/texto.js';
import { comidaPorHora, hoyISO } from '../lib/fechas.js';
import { leerJSON, guardarJSON } from '../lib/almacen.js';
import { loDeSiempre, textoCantidad, totalHabitual } from '../servicios/habitual.js';
import { buscarPorNombre, registrarUso, agregarCombo, macrosDe } from '../servicios/alimentos.js';
import { filasDelDia, encolarAlta, borrarRegistro, deshacerBorrado } from '../servicios/cola.js';
import { cargarDatos } from '../servicios/dia.js';

const plantilla = () => `
  <h2><span class="icono" aria-hidden="true">🍽️</span>Cargado hoy</h2>
  <div id="loDeSiempre"></div>
  <div id="listaRegistros"><div class="loading">Cargando datos de la planilla...</div></div>
  <button type="button" class="btn-secondary" id="btnCopiar" data-accion="copiar">Copiar resumen de hoy</button>
`;

const ordenComida = (c) => { const i = ORDEN_COMIDAS.indexOf(c); return i === -1 ? 99 : i; };

export function montarCargadoHoy(raiz) {
  raiz.innerHTML = plantilla();
  const lista = raiz.querySelector('#listaRegistros');
  let filas = [];   // filas mostradas (el índice va en data-indice)

  function itemHtml(r) {
    const idx = filas.indexOf(r);
    const repetible = !r.pendiente && !!buscarPorNombre(r.alimento);
    const editable = !r.pendiente && r.rowIndex;
    const acciones = r.pendiente
      ? `<span class="tag-pend">${estado.sinConexion ? 'Pendiente' : 'Guardando…'}</span>`
      : `${repetible ? `<button type="button" class="btn-rep" data-accion="repetir" data-indice="${idx}">+1</button>` : ''}
         <button type="button" class="btn-del" data-accion="borrar" data-indice="${idx}">Borrar</button>`;
    return `
      <div class="item${r.pendiente ? ' pendiente' : ''}">
        <div class="item-info${editable ? ' editable' : ''}"${editable ? ` data-accion="editar" data-indice="${idx}" title="Tocá para cambiar la cantidad o la comida"` : ''}>
          <div class="title">${esc(r.alimento)} <span class="cantidad">(${esc(r.cantidad)})</span>${editable ? '<span class="lapiz">✎</span>' : ''}</div>
          <div class="sub">${r.hora ? `<span class="hora">${esc(r.hora)}</span> · ` : ''}<b>${Math.round(r.kcal)} kcal</b> · P: ${Math.round(r.proteinas)}g | C: ${Math.round(r.carbos)}g | G: ${Math.round(r.grasas)}g</div>
        </div>
        <div class="item-actions">${acciones}</div>
      </div>`;
  }

  function render() {
    if (estado.carga) return renderCarga();
    if (!estado.datos) return;
    filas = filasDelDia();
    if (!filas.length) {
      lista.innerHTML = '<div class="loading">Todavía no cargaste comidas hoy.</div>';
      return;
    }

    const grupos = {};
    filas.forEach(r => { (grupos[r.comida || 'Otros'] = grupos[r.comida || 'Otros'] || []).push(r); });
    const comidas = Object.keys(grupos).sort((a, b) => ordenComida(a) - ordenComida(b));

    // Proteína del día (confirmada) para mostrar cuánto aporta cada comida
    const protDia = filas.filter(x => !x.pendiente).reduce((s, x) => s + (Number(x.proteinas) || 0), 0);

    lista.innerHTML = comidas.map(comida => {
      const items = grupos[comida];
      // Los totales del grupo cuentan solo lo confirmado, igual que el resumen de arriba
      const confirmados = items.filter(x => !x.pendiente);
      const totalKcal = Math.round(confirmados.reduce((s, x) => s + x.kcal, 0));
      const totalProt = Math.round(confirmados.reduce((s, x) => s + x.proteinas, 0));
      const pct = protDia > 0 && comidas.length > 1 ? ` (${Math.round(totalProt / protDia * 100)}%)` : '';
      const combo = confirmados.length
        ? `<button type="button" class="btn-mini" data-accion="combo" data-comida="${esc(comida)}" title="Guardar esta comida como combo">☆ Combo</button>`
        : '';
      return `
        <div class="meal-group">
          <div class="meal-header">
            <span class="meal-nombre"><span class="meal-icono" aria-hidden="true">${ICONO_COMIDA[comida] || '🍴'}</span><span class="meal-title">${esc(comida)}${combo}</span></span>
            <span class="meal-sub">${totalKcal} kcal · P: ${totalProt}g${pct}</span>
          </div>
          ${items.map(itemHtml).join('')}
        </div>`;
    }).join('');
  }

  // "Lo de siempre" de la comida de esta hora: solo si todavía no se cargó y no se descartó hoy
  let habitual = { comida: '', items: [] };
  function renderHabitual() {
    const caja = raiz.querySelector('#loDeSiempre');
    const comida = comidaPorHora();
    const h = historialDelUsuario();
    const descartado = leerJSON('habitualNo_' + estado.usuario, null);
    const yaCargada = estado.datos && filasDelDia().some(r => r.comida === comida);
    const items = h && estado.datos && !yaCargada && !(descartado && descartado.fecha === hoyISO() && descartado.comida === comida)
      ? loDeSiempre(h.dias, comida) : [];
    habitual = { comida, items };
    if (!items.length) return (caja.innerHTML = '');
    const t = totalHabitual(items);
    caja.innerHTML = `
      <div class="habitual">
        <div class="habitual-titulo">${ICONO_COMIDA[comida] || '🍴'} Tu ${esc(comida.toLowerCase())} de siempre</div>
        <div class="habitual-items">${items.map(x => `${esc(x.alimento)} <span class="texto-suave">(${esc(textoCantidad(x.a, x.cantidad))})</span>`).join(' + ')}</div>
        <div class="habitual-pie">
          <span class="texto-suave texto-chico">${fmtNum(t.kcal)} kcal · P: ${fmtNum(t.proteinas)}g</span>
          <button type="button" class="btn-link" data-accion="habitualNo">Ahora no</button>
          <button type="button" class="btn-mini" data-accion="habitual">Cargar</button>
        </div>
      </div>`;
  }

  function cargarHabitual() {
    const { comida, items } = habitual;
    if (!items.length) return;
    const lista = items.map(x => `• ${x.alimento} (${textoCantidad(x.a, x.cantidad)})`).join('\n');
    if (!confirm(`¿Cargar en ${comida}?\n\n${lista}`)) return;
    items.forEach(x => {
      registrarUso(x.alimento);
      encolarAlta({ comida, alimento: x.alimento, cantidad: x.cantidad, preview: { cantidad: x.cantidad + 'g', ...macrosDe(x.a, x.cantidad) } });
    });
  }

  function renderCarga() {
    const c = estado.carga;
    lista.innerHTML = c.tipo === 'cargando'
      ? `<div class="loading">${esc(c.mensaje)}</div>`
      : `<div class="loading texto-error">${esc(c.mensaje)}${c.tipo === 'clave' ? ' <button type="button" class="btn-link" data-accion="reintentar">Ingresarla</button>' : ''}</div>`;
  }

  function repetir(r) {
    const cantidad = leerNumero(r.cantidad);
    if (!cantidad || cantidad <= 0) return alert('No se pudo leer la cantidad de este registro.');
    registrarUso(r.alimento);
    encolarAlta({
      comida: r.comida, alimento: r.alimento, cantidad,
      preview: { cantidad: r.cantidad, kcal: r.kcal, proteinas: r.proteinas, carbos: r.carbos, grasas: r.grasas }
    });
  }

  function guardarCombo(comida, btn) {
    const items = filas
      .filter(r => !r.pendiente && r.comida === comida && Number(r.cantidad) > 0 && buscarPorNombre(r.alimento))
      .map(r => ({ alimento: r.alimento, cantidad: Number(r.cantidad) }));
    if (!items.length) return alert('No hay alimentos de la tabla en esta comida para guardar.');
    const nombre = prompt(`Nombre del combo (${plural(items.length, 'alimento', 'alimentos')}):`, `Mi ${comida.toLowerCase()}`);
    if (!nombre || !nombre.trim()) return;
    agregarCombo(nombre, items);
    confirmarEnBoton(btn, '✓ Guardado');
  }

  async function copiarResumen(btn) {
    if (!estado.resumen) return alert('Todavía no se cargaron los datos de hoy.');
    const { c, m } = estado.resumen;
    const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('es-AR');
    const hoy = new Date();
    const fecha = String(hoy.getDate()).padStart(2, '0') + '/' + String(hoy.getMonth() + 1).padStart(2, '0');
    const texto = `${estado.usuario} · ${fecha}: ${fmt(c.kcal)} / ${fmt(m.kcal)} kcal | ` +
      `P: ${fmt(c.proteinas)}/${fmt(m.proteinas)}g | C: ${fmt(c.carbos)}/${fmt(m.carbos)}g | ` +
      `G: ${fmt(c.grasas)}/${fmt(m.grasas)}g | F: ${fmt(c.fibra)}/${fmt(m.fibra)}g`;
    try {
      await navigator.clipboard.writeText(texto);
      confirmarEnBoton(btn, 'Resumen copiado ✓', 2000, true);
    } catch (err) {
      alert('No se pudo copiar automáticamente:\n\n' + texto);
    }
  }

  const fila = (el) => {
    const r = filas[Number(el.dataset.indice)];
    return r && !r.pendiente ? r : null;
  };

  delegar(raiz, 'click', {
    repetir: (el) => { const r = fila(el); if (r) repetir(r); },
    borrar: (el) => { const r = fila(el); if (r) borrarRegistro(r); },
    editar: (el) => { const r = fila(el); if (r) emitir('editar-registro', r); },
    combo: (el) => guardarCombo(el.dataset.comida, el),
    copiar: copiarResumen,
    habitual: cargarHabitual,
    habitualNo: () => { guardarJSON('habitualNo_' + estado.usuario, { fecha: hoyISO(), comida: habitual.comida }); renderHabitual(); },
    reintentar: () => cargarDatos()
  });

  ['datos', 'cola', 'borrado', 'red', 'carga'].forEach(ev => escuchar(ev, render));
  ['datos', 'cola', 'historial', 'usuario', 'vista', 'dia-nuevo'].forEach(ev => escuchar(ev, renderHabitual));
  montarToast();
}

// Aviso "Borraste X · Deshacer" mientras dura la ventana para arrepentirse
function montarToast() {
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.id = 'toast';
  toast.style.display = 'none';
  toast.innerHTML = '<span id="toastTxt"></span><button type="button">Deshacer</button>';
  toast.querySelector('button').addEventListener('click', deshacerBorrado);
  document.body.appendChild(toast);

  escuchar('borrado', () => {
    const u = estado.undoBorrado;
    if (u) toast.querySelector('#toastTxt').textContent = `Borraste "${u.descripcion}"`;
    mostrar(toast, !!u, 'flex');
  });
}

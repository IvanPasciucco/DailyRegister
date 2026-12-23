// Navegación: cuatro vistas (Hoy, Progreso, Peso, Más) con la barra de abajo y la hoja "Agregar" que abre el botón ＋.
// La vista se recuerda durante la sesión (al recargar se queda donde estaba).
// La hoja usa el historial del navegador: el botón "atrás" del teléfono la cierra en vez de salir de la app.
// Cada apertura lleva una marca propia, así una entrada vieja del historial no se confunde con la hoja abierta.
import { emitir, escuchar } from './estado.js';
import { delegar } from './lib/dom.js';

const VISTAS = ['hoy', 'progreso', 'peso', 'mas'];
let vista = 'hoy';
let ignorarPopstate = false;
let marcaHoja = 0;

const $ = (id) => document.getElementById(id);
const hojaAbierta = () => !$('hojaAgregar').hidden;

export const vistaActual = () => vista;

export function mostrarVista(nombre) {
  vista = VISTAS.includes(nombre) ? nombre : 'hoy';
  document.querySelectorAll('.vista').forEach(el => { el.hidden = el.dataset.vista !== vista; });
  $('barraNav').querySelectorAll('[data-vista]').forEach(b => {
    const activo = b.dataset.vista === vista;
    b.classList.toggle('active', activo);
    if (activo) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  try { sessionStorage.setItem('vista', vista); } catch { /* sin almacenamiento */ }
  try { window.scrollTo(0, 0); } catch { /* jsdom */ }
  emitir('vista', vista);
}

export function abrirHoja() {
  if (hojaAbierta()) return;
  $('hojaAgregar').hidden = false;
  document.body.classList.add('con-hoja');
  marcaHoja = Date.now();
  history.pushState({ hoja: marcaHoja }, '');
  emitir('hoja', true);
}

export function cerrarHoja() {
  if (!hojaAbierta()) return;
  $('hojaAgregar').hidden = true;
  document.body.classList.remove('con-hoja');
  // Saca del historial la entrada que agregó abrirHoja (sin cerrar dos veces)
  if (history.state && history.state.hoja === marcaHoja) {
    ignorarPopstate = true;
    history.back();
  }
  emitir('hoja', false);
}

export function montarNavegacion() {
  delegar($('barraNav'), 'click', { vista: (el) => { cerrarHoja(); mostrarVista(el.dataset.vista); } });
  $('btnAgregar').addEventListener('click', abrirHoja);

  const fondo = $('hojaAgregar');
  fondo.addEventListener('click', (ev) => {
    // Tocar afuera de la hoja o la ✕ la cierra
    if (ev.target === fondo || ev.target.closest('[data-accion="cerrarHoja"]')) cerrarHoja();
  });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') cerrarHoja(); });

  window.addEventListener('popstate', () => {
    if (ignorarPopstate) { ignorarPopstate = false; return; }
    if (hojaAbierta() && !(history.state && history.state.hoja === marcaHoja)) {
      $('hojaAgregar').hidden = true;
      document.body.classList.remove('con-hoja');
      emitir('hoja', false);
    }
  });

  // Elegir un alimento desde otra pantalla (sugerencias, receta nueva) abre la hoja; cargarlo la cierra
  escuchar('elegir-alimento', abrirHoja);
  escuchar('agregado', cerrarHoja);

  let guardada = '';
  try { guardada = sessionStorage.getItem('vista') || ''; } catch { /* sin almacenamiento */ }
  // Accesos directos del ícono (manifest): ?accion=agregar | peso, ?vista=progreso
  const params = new URLSearchParams(location.search);
  const accion = params.get('accion');
  if (params.get('vista') && VISTAS.includes(params.get('vista'))) guardada = params.get('vista');
  if (accion === 'peso') guardada = 'peso';
  if (accion || params.get('vista')) {
    try { history.replaceState(history.state, '', location.pathname); } catch { /* sin history */ }
  }
  mostrarVista(guardada);
  if (accion === 'agregar') abrirHoja();
  if (accion === 'peso') setTimeout(() => { const i = $('pesoInput'); if (i) i.focus(); }, 300);
}

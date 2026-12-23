// Título, botón de modo oscuro, selector de usuario, aviso de versión nueva y estado de la conexión
import { estado, escuchar } from '../estado.js';
import { delegar, mostrar } from '../lib/dom.js';
import { plural } from '../lib/texto.js';
import { cambiarUsuario } from '../servicios/usuario.js';
import { aplicarTema, alternarOscuro, esOscuro, seguirModoDelSistema } from '../tema.js';

const plantilla = () => `
  <div class="top-bar">
    <div>
      <h1 id="titulo">Mi Registro Diario</h1>
      <div class="subtitulo" id="subtitulo"></div>
    </div>
    <button type="button" class="btn-icono" id="btnOscuro" data-accion="oscuro" aria-label="Cambiar modo oscuro">🌙</button>
  </div>

  <div class="user-switch">
    <button type="button" class="user-btn" id="btnSole" data-accion="usuario" data-usuario="Sole">Sole</button>
    <button type="button" class="user-btn" id="btnIvan" data-accion="usuario" data-usuario="Ivan">Iván</button>
  </div>

  <div class="aviso-version" id="avisoVersion" style="display:none;">
    <span>Hay una versión nueva de la app</span>
    <button type="button" data-accion="actualizar">Actualizar</button>
  </div>

  <div class="estado-red" id="estadoRed" style="display:none;"></div>
`;

export function montarEncabezado(raiz) {
  raiz.innerHTML = plantilla();

  function renderUsuario() {
    const esSole = estado.usuario === 'Sole';
    aplicarTema();
    raiz.querySelector('#titulo').textContent = esSole ? 'Registro de Sole ✨' : 'Registro de Iván';
    raiz.querySelector('#btnSole').textContent = esSole ? 'Sole 🌸' : 'Sole';
    raiz.querySelector('#btnSole').classList.toggle('active', esSole);
    raiz.querySelector('#btnIvan').classList.toggle('active', !esSole);
    renderOscuro();
  }

  // "martes 23 de diciembre" (la primera letra se pone en mayúscula con CSS)
  function renderFecha() {
    raiz.querySelector('#subtitulo').textContent =
      new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
  }

  function renderOscuro() {
    raiz.querySelector('#btnOscuro').textContent = esOscuro() ? '☀️' : '🌙';
  }

  function renderRed() {
    const el = raiz.querySelector('#estadoRed');
    const n = estado.cola.length;
    const offline = estado.sinConexion || !navigator.onLine;
    el.textContent = !offline ? ''
      : n ? `Sin conexión · ${plural(n, 'carga pendiente', 'cargas pendientes')}, se envían al volver la señal`
        : 'Sin conexión · mostrando lo último guardado';
    mostrar(el, offline);
  }

  delegar(raiz, 'click', {
    oscuro: () => { alternarOscuro(); renderOscuro(); },
    usuario: (el) => cambiarUsuario(el.dataset.usuario),
    actualizar: () => location.reload()
  });

  seguirModoDelSistema(() => { aplicarTema(); renderOscuro(); });
  escuchar('usuario', renderUsuario);
  escuchar('red', renderRed);
  escuchar('cola', renderRed);
  escuchar('dia-nuevo', renderFecha);
  renderUsuario();
  renderFecha();
}

// Lo llama el registro del service worker cuando se activa una versión nueva con la app abierta
export function avisarVersionNueva() {
  mostrar(document.getElementById('avisoVersion'), true, 'flex');
}

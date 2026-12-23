// Punto de entrada: estilos, componentes, service worker y eventos globales (conexión, volver a la app, día nuevo)
import './estilos/fuente.css';
import './estilos/base.css';
import './estilos/componentes.css';
import './estilos/temas.css';

import { REINTENTO_COLA_MS } from './config.js';
import { estado, emitir } from './estado.js';
import { hoyISO } from './lib/fechas.js';
import { procesarCola, confirmarBorradoPendiente } from './servicios/cola.js';
import { cargarDatos, ponerSinConexion } from './servicios/dia.js';
import { resetHistorial } from './servicios/historial.js';
import { resetPeso } from './servicios/peso.js';
import { montarEncabezado, avisarVersionNueva } from './componentes/encabezado.js';
import { montarResumen } from './componentes/resumen.js';
import { montarAgregar } from './componentes/agregar.js';
import { montarCargadoHoy } from './componentes/cargadoHoy.js';
import { montarHistorial } from './componentes/historial.js';
import { montarCalendario } from './componentes/calendario.js';
import { montarPeso } from './componentes/peso.js';
import { montarHojaEditar } from './componentes/hojaEditar.js';
import { montarMas } from './componentes/mas.js';
import { montarProgresoMes } from './componentes/progresoMes.js';
import { montarGastoReal } from './componentes/gastoReal.js';
import { montarNavegacion } from './navegacion.js';

let swRegistro = null;

// Al pie: cuándo se compiló la versión que está corriendo (para saber si el teléfono ya se actualizó)
function mostrarVersion() {
  const pie = document.getElementById('pieVersion');
  if (pie) pie.textContent = 'Versión ' + __VERSION_APP__;
}

// Si con la app abierta se publica una versión nueva, se avisa con un cartel
function registrarServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const habiaVersion = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').then(reg => { swRegistro = reg; }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (habiaVersion) avisarVersionNueva();
  });
}

function escucharEventosGlobales() {
  window.addEventListener('online', () => {
    ponerSinConexion(false);
    emitir('red');
    procesarCola();
  });
  window.addEventListener('offline', () => ponerSinConexion(true));

  let diaCargado = hoyISO();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      // Si se cierra la app durante el "Deshacer", el borrado se confirma igual
      confirmarBorradoPendiente();
      return;
    }
    if (diaCargado !== hoyISO()) {
      diaCargado = hoyISO();
      emitir('dia-nuevo');
      resetHistorial();
      cargarDatos();
    }
    if (estado.cola.length) procesarCola();
    if (swRegistro) swRegistro.update().catch(() => {});
  });

  // Reintento periódico de lo pendiente
  setInterval(() => { if (estado.cola.length) procesarCola(); }, REINTENTO_COLA_MS);
}

export function iniciar() {
  const $ = (id) => document.getElementById(id);
  mostrarVersion();
  montarEncabezado($('encabezado'));
  montarResumen($('tarjetaResumen'));
  montarAgregar($('tarjetaAgregar'));
  montarCargadoHoy($('tarjetaCargado'));
  montarProgresoMes($('tarjetaMes'));
  montarHistorial($('tarjetaHistorial'));
  montarCalendario($('tarjetaCalendario'));
  montarPeso($('tarjetaPeso'));
  montarGastoReal($('tarjetaGasto'));
  montarMas($('tarjetaMas'));
  montarHojaEditar();
  montarNavegacion();

  registrarServiceWorker();
  escucharEventosGlobales();

  resetHistorial();
  resetPeso();
  cargarDatos();
  procesarCola();
}

iniciar();

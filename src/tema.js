// Tema de cada usuario (Sole rosa, Iván celeste) y modo oscuro (automático según el teléfono, o elegido)
import { COLOR_BARRA } from './config.js';
import { estado } from './estado.js';
import { leerTexto, guardarTexto } from './lib/almacen.js';

const consultaOscuro = () => window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

export function esOscuro() {
  const pref = leerTexto('modoOscuro'); // 'si' | 'no' | null (automático)
  const mq = consultaOscuro();
  return pref ? pref === 'si' : !!(mq && mq.matches);
}

export function aplicarTema() {
  const esSole = estado.usuario === 'Sole';
  const oscuro = esOscuro();
  document.body.classList.toggle('theme-sole', esSole);
  document.body.classList.toggle('theme-ivan', !esSole);
  document.body.classList.toggle('dark', oscuro);

  // Barra superior del navegador / PWA en el celular
  const colores = COLOR_BARRA[estado.usuario] || COLOR_BARRA.Sole;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', oscuro ? colores.oscuro : colores.claro);
}

export function alternarOscuro() {
  guardarTexto('modoOscuro', esOscuro() ? 'no' : 'si');
  aplicarTema();
}

// Si el modo es automático, sigue los cambios del teléfono
export function seguirModoDelSistema(alCambiar) {
  const mq = consultaOscuro();
  if (mq && mq.addEventListener) {
    mq.addEventListener('change', () => { if (!leerTexto('modoOscuro')) alCambiar(); });
  }
}

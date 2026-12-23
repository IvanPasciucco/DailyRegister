// Cambio de usuario (Sole / Iván)
import { estado, emitir } from '../estado.js';
import { guardarTexto } from '../lib/almacen.js';
import { confirmarBorradoPendiente } from './cola.js';
import { cargarDatos } from './dia.js';
import { resetHistorial } from './historial.js';
import { resetPeso } from './peso.js';

export function cambiarUsuario(nuevo) {
  if (estado.usuario === nuevo) return;
  confirmarBorradoPendiente();
  estado.usuario = nuevo;
  guardarTexto('usuarioRegistro', nuevo);
  resetHistorial();
  resetPeso();
  emitir('usuario');
  cargarDatos();
}

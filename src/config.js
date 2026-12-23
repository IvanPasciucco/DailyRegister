// Configuración general de la app

// URL de la implementación del Apps Script (es pública: la protege la clave CLAVE_APP del script)
export const API_URL = 'https://script.google.com/macros/s/AKfycbxg9SHAvk6byU1KO0tMehdIJtk7MnIfZgULCDFo5GyyKWORlx6cPV045pCvqMjeByoVig/exec';

export const USUARIOS = ['Sole', 'Ivan'];
export const USUARIO_POR_DEFECTO = 'Sole';
export const ORDEN_COMIDAS = ['Desayuno', 'Almuerzo', 'Merienda', 'Cena', 'Colación'];
export const ICONO_COMIDA = { Desayuno: '☕', Almuerzo: '🥗', Merienda: '🧉', Cena: '🌙', 'Colación': '🍎' };

// Chips sugeridos cuando todavía no hay alimentos usados 2 o más veces
export const FAVORITOS = ['Mate cebado', 'Café con leche descremada', 'Huevo entero', 'Banana', 'Pan lactal integral'];
export const MAX_CHIPS = 8;

export const SEG_DESHACER = 5;
export const DIAS_HISTORIAL = 7;
export const DIAS_RACHA = 30;   // se piden 30 días para poder contar rachas largas
export const DIAS_PESO = 90;
export const REINTENTO_COLA_MS = 30000;

// Colores de la barra del teléfono según tema y modo
export const COLOR_BARRA = {
  Sole: { claro: '#d96b93', oscuro: '#2a2327' },
  Ivan: { claro: '#4a90d9', oscuro: '#1e2630' }
};

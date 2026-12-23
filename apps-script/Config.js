// Configuración de la planilla. Todos los archivos del proyecto comparten el mismo espacio global.

const SHEET_ALIMENTOS = 'Tabla de Alimentos';
const SHEET_HISTORIAL = 'Historial';
const SHEET_PESO = 'Peso';

// Usuarios y sus pestañas de registro
const SHEETS_POR_USUARIO = {
  'Ivan': 'Registro Ivan',
  'Sole': 'Registro Sole'
};
const USUARIO_POR_DEFECTO = 'Sole';

// Tabla de carga en las pestañas de registro: fila 12 en adelante.
// Columnas: B=2 (Comida), C=3 (Alimento), F=6 (Cantidad). G..K son fórmulas (kcal y macros).
const FILA_INICIO_CARGA = 12;
const COL_COMIDA = 2;
const COL_ALIMENTO = 3;
const COL_CANTIDAD = 6;
// Hora de cada carga: columna L. Se usa solo si su encabezado (fila 11) está vacío o dice "Hora",
// así nunca se pisa algo que ya esté en esa columna.
const COL_HORA = 12;
const FILA_ENCABEZADO_CARGA = 11;
const TITULO_HORA = 'Hora';

// Resumen del día: fila 6 consumido, fila 7 metas (kcal, proteínas, carbos, grasas, fibra)
const RANGO_RESUMEN = 'C6:G7';
const RANGO_METAS = 'C7:G7';

const ZONA_HORARIA = 'America/Argentina/Buenos_Aires';
// El cierre corre a las 00 (Argentina). Se archiva con la fecha de "hace HORAS_CORTE horas":
// cualquier corrida entre las 00:00 y las 06:00 queda con la fecha del día que se cierra.
const HORAS_CORTE = 6;

const MACROS = ['kcal', 'proteinas', 'carbos', 'grasas', 'fibra'];

// Columnas opcionales de la Tabla de Alimentos: si no existen, se crean al guardar el primer dato
const COLUMNAS_OPCIONALES = { codigo: 'Código de barras', azucar: 'Azúcares', sodio: 'Sodio (mg)' };

// Recordatorio por mail (Recordatorio.js): hora en Argentina y enlace a la app.
// Los mails no van en el código (es público): Propiedades del script EMAIL_SOLE y EMAIL_IVAN.
const HORA_RECORDATORIO = 22;
const URL_APP = 'https://ivanpasciucco.github.io/DailyRegister/';

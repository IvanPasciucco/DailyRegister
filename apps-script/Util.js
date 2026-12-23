// Utilidades compartidas

// Convierte una celda a número. Devuelve NaN si no es un número válido:
// por ejemplo una fecha (en planillas en español "4.2" se toma como 4 de febrero).
function num(v) {
  if (v instanceof Date) return NaN;
  if (typeof v === 'number') return v;
  const s = String(v == null ? '' : v).trim();
  if (s === '') return 0;
  return Number(s.replace(',', '.'));
}

function fechaComoTexto(v, tz) {
  return v instanceof Date ? Utilities.formatDate(v, tz || ZONA_HORARIA, 'yyyy-MM-dd') : String(v || '').trim();
}

// Fecha yyyy-MM-dd en Argentina, desplazada "horasAtras" horas
function fechaArgentina(horasAtras) {
  return Utilities.formatDate(new Date(Date.now() - (horasAtras || 0) * 3600 * 1000), ZONA_HORARIA, 'yyyy-MM-dd');
}

// Usuario conocido o el usuario por defecto
function usuarioValido(usuario) {
  return SHEETS_POR_USUARIO[usuario] ? usuario : USUARIO_POR_DEFECTO;
}

function getSheetForUser(usuario) {
  const sheetName = SHEETS_POR_USUARIO[usuarioValido(usuario)];
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(sheetName);
  if (!sh) throw new Error('No se encontró la pestaña "' + sheetName + '". Verificá que el nombre sea exacto.');
  return sh;
}

// Crea la pestaña con sus encabezados si no existe (fecha en la columna A como texto yyyy-MM-dd)
function hojaConEncabezados(nombre, encabezados) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(nombre);
  if (!sh) {
    sh = ss.insertSheet(nombre);
    sh.getRange(1, 1, 1, encabezados.length).setValues([encabezados]);
    sh.setFrozenRows(1);
    sh.getRange('A:A').setNumberFormat('@');
  }
  return sh;
}

// Primera fila sin alimento desde FILA_INICIO_CARGA (revisa al menos "margen" filas)
function primeraFilaVacia(shReg, margen) {
  const maxCheck = Math.max(shReg.getLastRow() + 2, FILA_INICIO_CARGA + margen);
  const valores = shReg.getRange(FILA_INICIO_CARGA, COL_ALIMENTO, maxCheck - FILA_INICIO_CARGA + 1, 1).getValues();
  for (let i = 0; i < valores.length; i++) {
    if (String(valores[i][0]).trim() === '') return FILA_INICIO_CARGA + i;
  }
  return maxCheck + 1;
}

// Texto para escribir en la planilla: recortado y sin interpretarse como fórmula.
// Un texto que empieza con = + - @ se guardaría como fórmula (por ejemplo un nombre escrito a mano
// o devuelto por Gemini): con el apóstrofo adelante Sheets lo guarda como texto y no lo muestra.
function textoSeguro(v, max) {
  const s = String(v == null ? '' : v).trim().slice(0, max || 100);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

// Número válido entre minimo y maximo, o error con el nombre del campo
function numeroEnRango(v, minimo, maximo, campo) {
  const n = Number(v);
  if (!isFinite(n) || n < minimo || n > maximo) throw new Error('Valor inválido en ' + campo + '.');
  return n;
}

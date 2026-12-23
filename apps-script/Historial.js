// Cierre diario: copia el día a la pestaña "Historial" y limpia las pestañas de registro

// Ejecutar UNA vez a mano desde el editor: crea el disparador diario de limpiarRegistrosDiarios
// a las 00 hora Argentina (Google lo corre en algún momento entre 00:00 y 01:00).
// Si ya había disparadores para esa función, los reemplaza para que no corra dos veces.
function instalarDisparador() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'limpiarRegistrosDiarios')
    .forEach(t => ScriptApp.deleteTrigger(t));

  ScriptApp.newTrigger('limpiarRegistrosDiarios')
    .timeBased()
    .everyDays(1)
    .atHour(0)
    .inTimezone(ZONA_HORARIA)
    .create();
}

function limpiarRegistrosDiarios() {
  // Primero se guarda el día en Historial; si falla, no se borra nada
  archivarDia();

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEETS_POR_USUARIO).forEach(usuario => {
    const sh = ss.getSheetByName(SHEETS_POR_USUARIO[usuario]);
    if (!sh) return;
    const numRows = Math.max(sh.getLastRow(), FILA_INICIO_CARGA) - FILA_INICIO_CARGA + 1;
    // Borra SOLO las columnas editables (Comida=B, Alimento=C, Cantidad=F y la hora) para no tocar las fórmulas
    sh.getRange(FILA_INICIO_CARGA, COL_COMIDA, numRows, 2).clearContent();
    sh.getRange(FILA_INICIO_CARGA, COL_CANTIDAD, numRows, 1).clearContent();
    if (columnaHoraEnUso(sh)) sh.getRange(FILA_INICIO_CARGA, COL_HORA, numRows, 1).clearContent();
  });
}

const ENCABEZADOS_HISTORIAL = ['Fecha', 'Usuario', 'Comida', 'Alimento', 'Cantidad', 'Kcal', 'Proteínas', 'Carbos', 'Grasas', 'Fibra', 'Hora'];

function getHistorialSheet() {
  const sh = hojaConEncabezados(SHEET_HISTORIAL, ENCABEZADOS_HISTORIAL);
  // Pestañas creadas antes de guardar la hora: se agrega el encabezado que falta
  if (String(sh.getRange(1, 11).getValue()).trim() === '') sh.getRange(1, 11).setValue('Hora');
  return sh;
}

// Copia los registros del día a Historial (una vez por fecha y usuario)
function archivarDia() {
  const fecha = fechaArgentina(HORAS_CORTE);
  const sh = getHistorialSheet();
  const ultima = sh.getLastRow();
  const existentes = ultima > 1 ? sh.getRange(2, 1, ultima - 1, 12).getValues() : [];
  // Las filas cargadas desde la app para un día pasado (Origen = "app") no cuentan como día ya archivado
  const yaArchivado = (usuario) => existentes.some(r => fechaComoTexto(r[0]) === fecha && String(r[1]) === usuario && String(r[11]) !== 'app');

  const filas = [];
  Object.keys(SHEETS_POR_USUARIO).forEach(usuario => {
    if (yaArchivado(usuario)) return;
    leerRegistros(getSheetForUser(usuario)).forEach(r => {
      filas.push([fecha, usuario, textoSeguro(r.comida, 30), textoSeguro(r.alimento), r.cantidad, r.kcal, r.proteinas, r.carbos, r.grasas, r.fibra, r.hora || '']);
    });
  });

  if (filas.length) sh.getRange(sh.getLastRow() + 1, 1, filas.length, filas[0].length).setValues(filas);
}

// Últimos N días guardados del usuario (sin incluir hoy), del más reciente al más viejo
function getHistorial(usuario, dias) {
  const user = usuarioValido(usuario);
  const n = Math.min(Math.max(Number(dias) || 7, 1), 730);
  const desde = fechaArgentina(n * 24);
  const meta = leerResumen(getSheetForUser(user)).meta;

  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_HISTORIAL);
  if (!sh || sh.getLastRow() < 2) return { usuario: user, meta: meta, dias: [] };

  const porFecha = {};
  sh.getRange(2, 1, sh.getLastRow() - 1, 11).getValues().forEach((v, i) => {
    const fecha = fechaComoTexto(v[0]);
    if (String(v[1]) !== user || fecha < desde) return;
    if (!porFecha[fecha]) porFecha[fecha] = { fecha: fecha, kcal: 0, proteinas: 0, carbos: 0, grasas: 0, fibra: 0, registros: [] };
    const d = porFecha[fecha];
    const r = {
      fila: i + 2,   // para corregir o borrar el registro (días pasados)
      comida: String(v[2] || ''),
      alimento: String(v[3] || ''),
      cantidad: Number(v[4]) || 0,
      kcal: Number(v[5]) || 0,
      proteinas: Number(v[6]) || 0,
      carbos: Number(v[7]) || 0,
      grasas: Number(v[8]) || 0,
      fibra: Number(v[9]) || 0,
      hora: horaComoTexto(v[10])
    };
    d.registros.push(r);
    MACROS.forEach(k => { d[k] += r[k]; });
  });

  return { usuario: user, meta: meta, dias: Object.keys(porFecha).sort().reverse().map(f => porFecha[f]) };
}

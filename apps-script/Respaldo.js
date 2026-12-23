// Respaldo automático: una copia completa de la planilla por semana en una carpeta de Drive,
// guardando las últimas COPIAS_A_GUARDAR (las más viejas van a la papelera de Drive, de donde se pueden
// recuperar durante 30 días). Si se borra algo o se rompe una fórmula, se abre la copia y se recupera.
// Configuración: ejecutar instalarRespaldo una vez desde el editor (pide permiso para usar Drive).

const CARPETA_COPIAS = 'DailyRegister - Copias';
const COPIAS_A_GUARDAR = 8;
const HORA_RESPALDO = 3;   // lunes 03:00, después del cierre del domingo

function instalarRespaldo() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'hacerRespaldo')
    .forEach(t => ScriptApp.deleteTrigger(t));

  ScriptApp.newTrigger('hacerRespaldo')
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay.MONDAY)
    .atHour(HORA_RESPALDO)
    .inTimezone(ZONA_HORARIA)
    .create();

  hacerRespaldo();   // la primera copia, en el momento
}

// Carpeta de las copias: la guardada en las propiedades, o una con ese nombre, o una nueva
function carpetaCopias() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('CARPETA_COPIAS_ID');
  if (id) {
    try {
      const c = DriveApp.getFolderById(id);
      if (!c.isTrashed()) return c;
    } catch (e) { /* la carpeta ya no existe: se busca o se crea otra */ }
  }
  const existentes = DriveApp.getFoldersByName(CARPETA_COPIAS);
  const carpeta = existentes.hasNext() ? existentes.next() : DriveApp.createFolder(CARPETA_COPIAS);
  props.setProperty('CARPETA_COPIAS_ID', carpeta.getId());
  return carpeta;
}

function hacerRespaldo() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const carpeta = carpetaCopias();
  const nombre = ss.getName() + ' - copia ' + fechaArgentina(0);
  const copia = DriveApp.getFileById(ss.getId()).makeCopy(nombre, carpeta);

  // Rotación: solo las copias de esta planilla (por nombre), de la más nueva a la más vieja
  const prefijo = ss.getName() + ' - copia ';
  const copias = [];
  const archivos = carpeta.getFiles();
  while (archivos.hasNext()) {
    const f = archivos.next();
    if (f.getName().indexOf(prefijo) === 0) copias.push(f);
  }
  copias.sort((a, b) => b.getDateCreated() - a.getDateCreated());
  copias.slice(COPIAS_A_GUARDAR).forEach(f => f.setTrashed(true));

  return { copia: copia.getName(), url: copia.getUrl(), guardadas: Math.min(copias.length, COPIAS_A_GUARDAR) };
}

// Para probar desde el editor: hace una copia ahora y muestra dónde quedó
function probarRespaldo() {
  const r = hacerRespaldo();
  Logger.log('Copia: ' + r.copia + '\n' + r.url + '\nCopias guardadas: ' + r.guardadas);
}

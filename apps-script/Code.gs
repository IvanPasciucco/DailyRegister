const SHEET_ALIMENTOS = 'Tabla de Alimentos';

// Mapa de usuarios a sus respectivas pestañas
const SHEETS_POR_USUARIO = {
  'Ivan': 'Registro Ivan',
  'Sole': 'Registro Sole'
};

// Configuración de la tabla de carga en las pestañas de registro
// Fila 12 en adelante. Columnas: B=2 (Comida), C=3 (Alimento), F=6 (Cantidad Consumida)
const FILA_INICIO_CARGA = 12;
const COL_COMIDA = 2;
const COL_ALIMENTO = 3;
const COL_CANTIDAD = 6;

// Historial: copia de cada día que se guarda antes de limpiar las pestañas de registro
const SHEET_HISTORIAL = 'Historial';
const ZONA_HORARIA = 'America/Argentina/Buenos_Aires';
// El cierre corre a las 00 (Argentina). Se archiva con la fecha de "hace HORAS_CORTE horas":
// cualquier corrida entre las 00:00 y las 06:00 queda con la fecha del día que se cierra.
const HORAS_CORTE = 6;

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

// Convierte una celda a número. Devuelve NaN si no es un número válido:
// por ejemplo una fecha (en planillas en español "4.2" se toma como 4 de febrero).
function num(v) {
  if (v instanceof Date) return NaN;
  if (typeof v === 'number') return v;
  const s = String(v == null ? '' : v).trim();
  if (s === '') return 0;
  return Number(s.replace(',', '.'));
}

// Helper para responder JSON desde doGet y doPost
function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// Clave de acceso: se guarda en Configuración del proyecto → Propiedades del script → CLAVE_APP
// (no en el código, que es público). Si la propiedad no existe, la app funciona sin clave.
function verificarClave(clave) {
  const esperada = PropertiesService.getScriptProperties().getProperty('CLAVE_APP');
  if (esperada && String(clave || '') !== esperada) throw new Error('CLAVE_INVALIDA');
}

// Endpoint GET: devuelve alimentos, resumen y registros del día
// Uso: https://script.google.com/.../exec?usuario=Sole
// Historial: https://script.google.com/.../exec?usuario=Sole&historial=7
function doGet(e) {
  try {
    verificarClave(e && e.parameter && e.parameter.clave);
    const usuario = (e && e.parameter && e.parameter.usuario) ? e.parameter.usuario : 'Sole';
    const p = (e && e.parameter) || {};
    const data = p.historial ? getHistorial(usuario, p.historial)
      : p.peso ? getPesos(usuario, p.peso)
      : getData(usuario);
    return jsonResponse({ ok: true, data: data });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  }
}

// Endpoint POST: ejecuta addEntry, addManualDish, updateEntry o deleteEntry
// Las respuestas no incluyen la Tabla de Alimentos (la app la guarda), salvo addManualDish que la cambia.
function doPost(e) {
  // Evita que dos cargas simultáneas (dos teléfonos) elijan la misma fila vacía
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    const body = JSON.parse(e.postData.contents);
    verificarClave(body.clave);
    const action = body.action;
    const usuario = body.usuario || 'Sole';
    let data;

    if (action === 'addFood') {
      data = addFood(usuario, body.alimento);
    } else if (action === 'setGoals') {
      data = setGoals(usuario, body.metas);
    } else if (action === 'updateEntry') {
      data = updateEntry(usuario, body.rowIndex, body.cantidad, body.comida);
    } else if (action === 'addWeight') {
      data = addWeight(usuario, body.peso);
    } else if (action === 'addEntry') {
      data = addEntry(usuario, body.comida, body.alimento, body.cantidad);
    } else if (action === 'addManualDish') {
      data = addManualDish(
        usuario,
        body.comida,
        body.nombrePlato,
        body.kcal,
        body.proteinas,
        body.carbos,
        body.grasas,
        body.fibra
      );
    } else if (action === 'deleteEntry') {
      data = deleteEntry(usuario, body.rowIndex);
    } else {
      throw new Error('Acción no reconocida: ' + action);
    }

    return jsonResponse({ ok: true, data: data });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  } finally {
    lock.releaseLock();
  }
}

function getSheetForUser(usuario) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheetName = SHEETS_POR_USUARIO[usuario] || SHEETS_POR_USUARIO['Sole'];
  const sh = ss.getSheetByName(sheetName);
  if (!sh) {
    throw new Error('No se encontró la pestaña "' + sheetName + '". Verificá que el nombre sea exacto.');
  }
  return sh;
}

// opciones.alimentos === false: no lee ni devuelve la Tabla de Alimentos (respuesta más liviana)
function getData(usuario, opciones) {
  const user = SHEETS_POR_USUARIO[usuario] ? usuario : 'Sole';
  const incluirAlimentos = !(opciones && opciones.alimentos === false);
  const shReg = getSheetForUser(user);
  const resumen = leerResumen(shReg);
  const registros = leerRegistros(shReg);

  const data = { usuario: user, resumen, registros };
  if (incluirAlimentos) data.alimentos = leerAlimentos();
  return data;
}

// Busca la fila de encabezados de la Tabla de Alimentos (en las primeras 15 filas)
// y la posición (índice desde la columna A) de cada columna. null si no la encuentra.
function leerEncabezadoAlimentos(alimValues) {
  for (let i = 0; i < Math.min(alimValues.length, 15); i++) {
    const fila = alimValues[i].map(c => String(c).toLowerCase().trim());
    const posAlim = fila.findIndex(c => c === 'alimento');
    const posEst = fila.findIndex(c => c.includes('estado'));

    if (posAlim !== -1 && posEst !== -1) {
      return {
        fila: i,
        ancho: fila.length,
        idxCat: fila.findIndex(c => c.includes('categor')),
        idxNom: posAlim,
        idxEst: posEst,
        idxPor: fila.findIndex(c => c.includes('porci')),
        idxCas: fila.findIndex(c => c.includes('casera')),
        idxKcal: fila.findIndex(c => c.includes('calor') || c.includes('kcal')),
        idxProt: fila.findIndex(c => c.includes('prote')),
        idxCarb: fila.findIndex(c => c.includes('carbo')),
        idxGras: fila.findIndex(c => c.includes('grasa')),
        idxFib: fila.findIndex(c => c.includes('fibra'))
      };
    }
  }
  return null;
}

function leerAlimentos() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // Leer Tabla de Alimentos (compartida por ambos)
  const shAlim = ss.getSheetByName(SHEET_ALIMENTOS);
  const alimValues = shAlim.getDataRange().getValues();
  const alimentos = [];

  const enc = leerEncabezadoAlimentos(alimValues);
  const headerRow = enc ? enc.fila : -1;
  const { idxCat, idxNom, idxEst, idxPor, idxCas, idxKcal, idxProt, idxCarb, idxGras, idxFib } = enc || {};

  if (headerRow !== -1) {
    for (let i = headerRow + 1; i < alimValues.length; i++) {
      const row = alimValues[i];
      const nombre = row[idxNom];
      if (!nombre || String(nombre).trim() === '') continue;

      // Celdas que no son números (ej. fechas): se devuelven en 0 y se marcan para corregir
      const camposInvalidos = [];
      const campo = (idx, etiqueta, defecto) => {
        if (idx === -1) return defecto;
        const n = num(row[idx]);
        if (isNaN(n)) {
          camposInvalidos.push(etiqueta);
          return defecto;
        }
        return n;
      };

      alimentos.push({
        categoria: idxCat !== -1 ? String(row[idxCat] || '').trim() : '',
        nombre: String(nombre).trim(),
        estado: idxEst !== -1 ? String(row[idxEst] || '').trim() : '',
        porcionBase: campo(idxPor, 'porción', 100) || 100,
        medidaCasera: idxCas !== -1 ? String(row[idxCas] || '').trim() : '',
        kcal: campo(idxKcal, 'calorías', 0),
        proteinas: campo(idxProt, 'proteínas', 0),
        carbos: campo(idxCarb, 'carbos', 0),
        grasas: campo(idxGras, 'grasas', 0),
        fibra: campo(idxFib, 'fibra', 0),
        invalido: camposInvalidos.length > 0,
        camposInvalidos
      });
    }
  }

  return alimentos;
}

function leerResumen(shReg) {
  const resumenRange = shReg.getRange('C6:G7').getValues();
  const resumen = {
    consumido: {
      kcal: Number(resumenRange[0][0]) || 0,
      proteinas: Number(resumenRange[0][1]) || 0,
      carbos: Number(resumenRange[0][2]) || 0,
      grasas: Number(resumenRange[0][3]) || 0,
      fibra: Number(resumenRange[0][4]) || 0
    },
    meta: {
      kcal: Number(resumenRange[1][0]) || 1800,
      proteinas: Number(resumenRange[1][1]) || 130,
      carbos: Number(resumenRange[1][2]) || 180,
      grasas: Number(resumenRange[1][3]) || 60,
      fibra: Number(resumenRange[1][4]) || 25
    }
  };
  return resumen;
}

function leerRegistros(shReg) {
  const lastRow = Math.max(shReg.getLastRow(), FILA_INICIO_CARGA);
  const numRows = lastRow - FILA_INICIO_CARGA + 1;
  const regValues = shReg.getRange(FILA_INICIO_CARGA, COL_COMIDA, numRows, 10).getValues();
  const registros = [];

  for (let i = 0; i < regValues.length; i++) {
    const r = regValues[i];
    if (r[1] && String(r[1]).trim() !== '') {
      registros.push({
        rowIndex: FILA_INICIO_CARGA + i,
        comida: String(r[0] || 'Sin categoría').trim(),
        alimento: String(r[1] || '').trim(),
        cantidad: Number(r[4]) || 0,
        kcal: Number(r[5]) || 0,
        proteinas: Number(r[6]) || 0,
        carbos: Number(r[7]) || 0,
        grasas: Number(r[8]) || 0,
        fibra: Number(r[9]) || 0
      });
    }
  }

  return registros;
}

// ---------- Historial ----------

function getHistorialSheet(ss) {
  let sh = ss.getSheetByName(SHEET_HISTORIAL);
  if (!sh) {
    sh = ss.insertSheet(SHEET_HISTORIAL);
    sh.getRange(1, 1, 1, 10).setValues([[
      'Fecha', 'Usuario', 'Comida', 'Alimento', 'Cantidad', 'Kcal', 'Proteínas', 'Carbos', 'Grasas', 'Fibra'
    ]]);
    sh.setFrozenRows(1);
    sh.getRange('A:A').setNumberFormat('@'); // fecha como texto yyyy-MM-dd
  }
  return sh;
}

function fechaComoTexto(v, tz) {
  return v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : String(v || '').trim();
}

// Copia los registros del día a la pestaña Historial (una vez por fecha y usuario)
function archivarDia() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tz = ZONA_HORARIA;
  const fecha = Utilities.formatDate(new Date(Date.now() - HORAS_CORTE * 3600 * 1000), tz, 'yyyy-MM-dd');
  const sh = getHistorialSheet(ss);

  const ultima = sh.getLastRow();
  const existentes = ultima > 1 ? sh.getRange(2, 1, ultima - 1, 2).getValues() : [];
  const yaArchivado = (usuario) => existentes.some(r => fechaComoTexto(r[0], tz) === fecha && String(r[1]) === usuario);

  const filas = [];
  Object.keys(SHEETS_POR_USUARIO).forEach(usuario => {
    if (yaArchivado(usuario)) return;
    leerRegistros(getSheetForUser(usuario)).forEach(r => {
      filas.push([fecha, usuario, r.comida, r.alimento, r.cantidad, r.kcal, r.proteinas, r.carbos, r.grasas, r.fibra]);
    });
  });

  if (filas.length) {
    sh.getRange(sh.getLastRow() + 1, 1, filas.length, filas[0].length).setValues(filas);
  }
}

// Últimos N días guardados del usuario (sin incluir hoy), del más reciente al más viejo
function getHistorial(usuario, dias) {
  const user = SHEETS_POR_USUARIO[usuario] ? usuario : 'Sole';
  const n = Math.min(Math.max(Number(dias) || 7, 1), 60);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tz = ZONA_HORARIA;
  const desde = Utilities.formatDate(new Date(Date.now() - n * 24 * 3600 * 1000), tz, 'yyyy-MM-dd');
  const meta = leerResumen(getSheetForUser(user)).meta;

  const sh = ss.getSheetByName(SHEET_HISTORIAL);
  if (!sh || sh.getLastRow() < 2) return { usuario: user, meta, dias: [] };

  const valores = sh.getRange(2, 1, sh.getLastRow() - 1, 10).getValues();
  const porFecha = {};
  valores.forEach(v => {
    const fecha = fechaComoTexto(v[0], tz);
    if (String(v[1]) !== user || fecha < desde) return;
    if (!porFecha[fecha]) {
      porFecha[fecha] = { fecha, kcal: 0, proteinas: 0, carbos: 0, grasas: 0, fibra: 0, registros: [] };
    }
    const d = porFecha[fecha];
    const r = {
      comida: String(v[2] || ''),
      alimento: String(v[3] || ''),
      cantidad: Number(v[4]) || 0,
      kcal: Number(v[5]) || 0,
      proteinas: Number(v[6]) || 0,
      carbos: Number(v[7]) || 0,
      grasas: Number(v[8]) || 0,
      fibra: Number(v[9]) || 0
    };
    d.registros.push(r);
    ['kcal', 'proteinas', 'carbos', 'grasas', 'fibra'].forEach(k => { d[k] += r[k]; });
  });

  const lista = Object.keys(porFecha).sort().reverse().map(f => porFecha[f]);
  return { usuario: user, meta, dias: lista };
}

// ---------- Peso corporal (pestaña "Peso": Fecha | Usuario | Peso kg, una medición por día) ----------

const SHEET_PESO = 'Peso';

function getPesoSheet(ss) {
  let sh = ss.getSheetByName(SHEET_PESO);
  if (!sh) {
    sh = ss.insertSheet(SHEET_PESO);
    sh.getRange(1, 1, 1, 3).setValues([['Fecha', 'Usuario', 'Peso (kg)']]);
    sh.setFrozenRows(1);
    sh.getRange('A:A').setNumberFormat('@');
  }
  return sh;
}

function leerPesos(sh, user) {
  if (sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues()
    .map((v, i) => ({ fila: i + 2, fecha: fechaComoTexto(v[0], ZONA_HORARIA), usuario: String(v[1]), peso: Number(v[2]) }))
    .filter(x => x.usuario === user && x.peso > 0 && x.fecha);
}

// Últimos N días de peso del usuario, del más viejo al más nuevo
function getPesos(usuario, dias) {
  const user = SHEETS_POR_USUARIO[usuario] ? usuario : 'Sole';
  const n = Math.min(Math.max(Number(dias) || 90, 1), 730);
  const desde = Utilities.formatDate(new Date(Date.now() - n * 24 * 3600 * 1000), ZONA_HORARIA, 'yyyy-MM-dd');
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_PESO);
  const pesos = sh ? leerPesos(sh, user).filter(x => x.fecha >= desde) : [];
  pesos.sort((a, b) => a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0);
  return { usuario: user, pesos: pesos.map(x => ({ fecha: x.fecha, peso: x.peso })) };
}

// Registra el peso de hoy (si ya había uno hoy, lo reemplaza)
function addWeight(usuario, peso) {
  const user = SHEETS_POR_USUARIO[usuario] ? usuario : 'Sole';
  const kg = Number(peso);
  if (!(kg >= 20 && kg <= 400)) throw new Error('Peso fuera de rango: ' + peso);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = getPesoSheet(ss);
  const hoy = Utilities.formatDate(new Date(), ZONA_HORARIA, 'yyyy-MM-dd');
  const existente = leerPesos(sh, user).find(x => x.fecha === hoy);
  if (existente) {
    sh.getRange(existente.fila, 3).setValue(kg);
  } else {
    sh.getRange(sh.getLastRow() + 1, 1, 1, 3).setValues([[hoy, user, kg]]);
  }
  SpreadsheetApp.flush();
  return getPesos(user, 90);
}

function limpiarRegistrosDiarios() {
  // Primero se guarda el día en Historial; si falla, no se borra nada
  archivarDia();

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const pestañas = ['Registro Sole', 'Registro Ivan'];

  pestañas.forEach(nombre => {
    const sh = ss.getSheetByName(nombre);
    if (!sh) return;

    const lastRow = Math.max(sh.getLastRow(), FILA_INICIO_CARGA);
    const numRows = lastRow - FILA_INICIO_CARGA + 1;

    // Borra SOLO las columnas editables (Comida=B, Alimento=C, Cantidad=F)
    // para que las fórmulas de calorías, macros y micros no se toquen
    sh.getRange(FILA_INICIO_CARGA, COL_COMIDA, numRows, 2).clearContent();   // B y C
    sh.getRange(FILA_INICIO_CARGA, COL_CANTIDAD, numRows, 1).clearContent(); // F
  });
}

function addEntry(usuario, comida, alimento, cantidad) {
  const shReg = getSheetForUser(usuario);

  // Buscar la primera fila vacía en la columna C (Alimento) desde la fila 12
  let targetRow = FILA_INICIO_CARGA;
  const maxCheck = Math.max(shReg.getLastRow() + 2, FILA_INICIO_CARGA + 30);
  const colCValues = shReg.getRange(FILA_INICIO_CARGA, COL_ALIMENTO, maxCheck - FILA_INICIO_CARGA + 1, 1).getValues();

  let found = false;
  for (let i = 0; i < colCValues.length; i++) {
    if (String(colCValues[i][0]).trim() === '') {
      targetRow = FILA_INICIO_CARGA + i;
      found = true;
      break;
    }
  }
  if (!found) targetRow = maxCheck + 1;

  // Escribimos SOLO comida, alimento y gramos para preservar todas las fórmulas
  shReg.getRange(targetRow, COL_COMIDA).setValue(comida);
  shReg.getRange(targetRow, COL_ALIMENTO).setValue(alimento);
  shReg.getRange(targetRow, COL_CANTIDAD).setValue(Number(cantidad));

  SpreadsheetApp.flush();
  return getData(usuario, { alimentos: false });
}

// Cambia solo la cantidad de un registro existente (las fórmulas recalculan el resto)
// comida es opcional: si viene, también mueve el registro a esa comida
function updateEntry(usuario, rowIndex, cantidad, comida) {
  const fila = Number(rowIndex);
  const n = Number(cantidad);
  if (!fila || fila < FILA_INICIO_CARGA) throw new Error('Fila inválida: ' + rowIndex);
  if (!(n > 0)) throw new Error('La cantidad tiene que ser mayor a 0.');
  const nuevaComida = comida == null ? '' : String(comida).trim();

  const shReg = getSheetForUser(usuario);
  if (String(shReg.getRange(fila, COL_ALIMENTO).getValue()).trim() === '') {
    throw new Error('Ese registro ya no existe. Actualizá la app.');
  }
  shReg.getRange(fila, COL_CANTIDAD).setValue(n);
  if (nuevaComida) shReg.getRange(fila, COL_COMIDA).setValue(nuevaComida);

  SpreadsheetApp.flush();
  return getData(usuario, { alimentos: false });
}

function addManualDish(usuario, comida, nombrePlato, kcal, proteinas, carbos, grasas, fibra) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const shAlim = ss.getSheetByName(SHEET_ALIMENTOS);
  const shReg = getSheetForUser(usuario);

  const nombre = String(nombrePlato || '').trim();
  if (!nombre) throw new Error('Ingresá un nombre para el plato.');

  // 1. Verificar si ya existe en Tabla de Alimentos para no duplicarlo
  const alimValues = shAlim.getDataRange().getValues();
  let yaExiste = false;
  for (let i = 0; i < alimValues.length; i++) {
    // Columna C (índice 2) es Alimento
    if (String(alimValues[i][2] || '').trim().toLowerCase() === nombre.toLowerCase()) {
      yaExiste = true;
      break;
    }
  }

  // 2. Si no existe, lo agregamos al final de Tabla de Alimentos (B:L)
  // Orden: Categoría | Alimento | Estado | Porción | Medida Casera | Kcal | Prot | Carb | Gras | Fibra | Micros
  if (!yaExiste) {
    const nuevaFila = [
      'Platos Manuales',
      nombre,
      'Plato completo',
      1,
      '1 plato / porción',
      Number(kcal) || 0,
      Number(proteinas) || 0,
      Number(carbos) || 0,
      Number(grasas) || 0,
      Number(fibra) || 0,
      'Carga manual'
    ];
    const ultimaFilaAlim = shAlim.getLastRow() + 1;
    shAlim.getRange(ultimaFilaAlim, 2, 1, nuevaFila.length).setValues([nuevaFila]);
  }

  // 3. Registrarlo en la pestaña del usuario como 1 porción
  let targetRow = FILA_INICIO_CARGA;
  const maxCheck = Math.max(shReg.getLastRow() + 2, FILA_INICIO_CARGA + 50);
  const colCValues = shReg.getRange(FILA_INICIO_CARGA, COL_ALIMENTO, maxCheck - FILA_INICIO_CARGA + 1, 1).getValues();

  let found = false;
  for (let i = 0; i < colCValues.length; i++) {
    if (String(colCValues[i][0]).trim() === '') {
      targetRow = FILA_INICIO_CARGA + i;
      found = true;
      break;
    }
  }
  if (!found) targetRow = maxCheck + 1;

  shReg.getRange(targetRow, COL_COMIDA).setValue(comida);
  shReg.getRange(targetRow, COL_ALIMENTO).setValue(nombre);
  shReg.getRange(targetRow, COL_CANTIDAD).setValue(1);

  SpreadsheetApp.flush();
  return getData(usuario);
}

// Agrega un alimento a la Tabla de Alimentos ubicando cada valor según los encabezados.
// Los valores se escriben como números (evita que "4.2" se convierta en fecha).
function addFood(usuario, alimento) {
  const a = alimento || {};
  const nombre = String(a.nombre || '').trim();
  if (!nombre) throw new Error('Ingresá el nombre del alimento.');
  const porcion = Number(a.porcionBase);
  if (!(porcion > 0)) throw new Error('La porción tiene que ser mayor a 0.');
  const valores = {};
  ['kcal', 'proteinas', 'carbos', 'grasas', 'fibra'].forEach(k => {
    const n = Number(a[k] === '' || a[k] == null ? 0 : a[k]);
    if (!isFinite(n) || n < 0) throw new Error('Valor inválido en ' + k + '.');
    valores[k] = n;
  });

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const shAlim = ss.getSheetByName(SHEET_ALIMENTOS);
  const alimValues = shAlim.getDataRange().getValues();
  const enc = leerEncabezadoAlimentos(alimValues);
  if (!enc) throw new Error('No se encontró el encabezado de "' + SHEET_ALIMENTOS + '".');

  const normalizar = (s) => String(s || '').trim().toLowerCase();
  const existe = alimValues.slice(enc.fila + 1).some(r => normalizar(r[enc.idxNom]) === normalizar(nombre));
  if (existe) throw new Error('Ya existe un alimento llamado "' + nombre + '".');

  const fila = new Array(enc.ancho).fill('');
  const poner = (idx, v) => { if (idx !== -1) fila[idx] = v; };
  poner(enc.idxCat, String(a.categoria || 'Agregados desde la app').trim());
  poner(enc.idxNom, nombre);
  poner(enc.idxEst, String(a.estado || '').trim());
  poner(enc.idxPor, porcion);
  poner(enc.idxCas, String(a.medidaCasera || '').trim());
  poner(enc.idxKcal, valores.kcal);
  poner(enc.idxProt, valores.proteinas);
  poner(enc.idxCarb, valores.carbos);
  poner(enc.idxGras, valores.grasas);
  poner(enc.idxFib, valores.fibra);

  shAlim.getRange(shAlim.getLastRow() + 1, 1, 1, fila.length).setValues([fila]);
  SpreadsheetApp.flush();
  return getData(usuario);
}

// Cambia las metas (C7:G7) del usuario. Si en la planilla son fórmulas, no las pisa.
function setGoals(usuario, metas) {
  const shReg = getSheetForUser(usuario);
  const rango = shReg.getRange('C7:G7');
  if (rango.getFormulas()[0].some(f => f)) {
    throw new Error('Las metas se calculan con fórmulas en la pestaña "' + shReg.getName() + '": cambialas ahí.');
  }
  const valores = ['kcal', 'proteinas', 'carbos', 'grasas', 'fibra'].map(k => Number(metas && metas[k]));
  if (valores.some(v => !(v > 0))) throw new Error('Todas las metas tienen que ser mayores a 0.');

  rango.setValues([valores]);
  SpreadsheetApp.flush();
  return getData(usuario, { alimentos: false });
}

function deleteEntry(usuario, rowIndex) {
  // Protege el encabezado y el resumen (filas 1 a 11) de un rowIndex equivocado
  const fila = Number(rowIndex);
  if (!fila || fila < FILA_INICIO_CARGA) throw new Error('Fila inválida: ' + rowIndex);

  const shReg = getSheetForUser(usuario);

  shReg.getRange(fila, COL_COMIDA).clearContent();
  shReg.getRange(fila, COL_ALIMENTO).clearContent();
  shReg.getRange(fila, COL_CANTIDAD).clearContent();

  SpreadsheetApp.flush();
  return getData(usuario, { alimentos: false });
}

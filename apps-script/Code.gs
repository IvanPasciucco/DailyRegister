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

// Helper para responder JSON desde doGet y doPost
function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// Endpoint GET: devuelve alimentos, resumen y registros del día
// Uso: https://script.google.com/.../exec?usuario=Sole
function doGet(e) {
  try {
    const usuario = (e && e.parameter && e.parameter.usuario) ? e.parameter.usuario : 'Sole';
    const data = getData(usuario);
    return jsonResponse({ ok: true, data: data });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  }
}

// Endpoint POST: ejecuta addEntry, addManualDish o deleteEntry
function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    const action = body.action;
    const usuario = body.usuario || 'Sole';
    let data;

    if (action === 'addEntry') {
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

function getData(usuario) {
  const user = SHEETS_POR_USUARIO[usuario] ? usuario : 'Sole';
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // 1. Leer Tabla de Alimentos (compartida por ambos)
  const shAlim = ss.getSheetByName(SHEET_ALIMENTOS);
  const alimValues = shAlim.getDataRange().getValues();
  const alimentos = [];

  let headerRow = -1;
  let idxCat = -1, idxNom = -1, idxEst = -1, idxPor = -1, idxCas = -1;
  let idxKcal = -1, idxProt = -1, idxCarb = -1, idxGras = -1, idxFib = -1;

  for (let i = 0; i < Math.min(alimValues.length, 15); i++) {
    const fila = alimValues[i].map(c => String(c).toLowerCase().trim());
    const posAlim = fila.findIndex(c => c === 'alimento');
    const posEst = fila.findIndex(c => c.includes('estado'));

    if (posAlim !== -1 && posEst !== -1) {
      headerRow = i;
      idxCat = fila.findIndex(c => c.includes('categor'));
      idxNom = posAlim;
      idxEst = posEst;
      idxPor = fila.findIndex(c => c.includes('porci'));
      idxCas = fila.findIndex(c => c.includes('casera'));
      idxKcal = fila.findIndex(c => c.includes('calor') || c.includes('kcal'));
      idxProt = fila.findIndex(c => c.includes('prote'));
      idxCarb = fila.findIndex(c => c.includes('carbo'));
      idxGras = fila.findIndex(c => c.includes('grasa'));
      idxFib = fila.findIndex(c => c.includes('fibra'));
      break;
    }
  }

  if (headerRow !== -1) {
    for (let i = headerRow + 1; i < alimValues.length; i++) {
      const row = alimValues[i];
      const nombre = row[idxNom];
      if (!nombre || String(nombre).trim() === '') continue;

      alimentos.push({
        categoria: idxCat !== -1 ? String(row[idxCat] || '').trim() : '',
        nombre: String(nombre).trim(),
        estado: idxEst !== -1 ? String(row[idxEst] || '').trim() : '',
        porcionBase: idxPor !== -1 ? (Number(row[idxPor]) || 100) : 100,
        medidaCasera: idxCas !== -1 ? String(row[idxCas] || '').trim() : '',
        kcal: idxKcal !== -1 ? (Number(row[idxKcal]) || 0) : 0,
        proteinas: idxProt !== -1 ? (Number(row[idxProt]) || 0) : 0,
        carbos: idxCarb !== -1 ? (Number(row[idxCarb]) || 0) : 0,
        grasas: idxGras !== -1 ? (Number(row[idxGras]) || 0) : 0,
        fibra: idxFib !== -1 ? (Number(row[idxFib]) || 0) : 0
      });
    }
  }

  // 2. Leer Resumen y Entradas de la pestaña del usuario elegido
  const shReg = getSheetForUser(user);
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

  return { usuario: user, alimentos, resumen, registros };
}

function limpiarRegistrosDiarios() {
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
  return getData(usuario);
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

function deleteEntry(usuario, rowIndex) {
  const shReg = getSheetForUser(usuario);

  shReg.getRange(rowIndex, COL_COMIDA).clearContent();
  shReg.getRange(rowIndex, COL_ALIMENTO).clearContent();
  shReg.getRange(rowIndex, COL_CANTIDAD).clearContent();

  SpreadsheetApp.flush();
  return getData(usuario);
}

// Día actual de cada usuario: resumen, registros y escrituras sobre la pestaña de registro.
// Solo se escriben comida, alimento, cantidad y hora: kcal y macros los calculan las fórmulas de la planilla.

// opciones.alimentos === false: no lee ni devuelve la Tabla de Alimentos (respuesta más liviana)
function getData(usuario, opciones) {
  const user = usuarioValido(usuario);
  const shReg = getSheetForUser(user);
  const data = { usuario: user, resumen: leerResumen(shReg), registros: leerRegistros(shReg) };
  if (!(opciones && opciones.alimentos === false)) data.alimentos = leerAlimentos();
  return data;
}

function leerResumen(shReg) {
  const v = shReg.getRange(RANGO_RESUMEN).getValues();
  const defectos = [1800, 130, 180, 60, 25];
  const consumido = {};
  const meta = {};
  MACROS.forEach((k, i) => {
    consumido[k] = Number(v[0][i]) || 0;
    meta[k] = Number(v[1][i]) || defectos[i];
  });
  return { consumido: consumido, meta: meta };
}

function leerRegistros(shReg) {
  const lastRow = Math.max(shReg.getLastRow(), FILA_INICIO_CARGA);
  const valores = shReg.getRange(FILA_INICIO_CARGA, COL_COMIDA, lastRow - FILA_INICIO_CARGA + 1, COL_HORA - COL_COMIDA + 1).getValues();
  const conHora = columnaHoraEnUso(shReg);
  const registros = [];
  valores.forEach((r, i) => {
    if (!r[1] || String(r[1]).trim() === '') return;
    registros.push({
      rowIndex: FILA_INICIO_CARGA + i,
      comida: String(r[0] || 'Sin categoría').trim(),
      alimento: String(r[1] || '').trim(),
      cantidad: Number(r[4]) || 0,
      kcal: Number(r[5]) || 0,
      proteinas: Number(r[6]) || 0,
      carbos: Number(r[7]) || 0,
      grasas: Number(r[8]) || 0,
      fibra: Number(r[9]) || 0,
      hora: conHora ? horaComoTexto(r[COL_HORA - COL_COMIDA]) : ''
    });
  });
  return registros;
}

// "08:15" (la celda puede venir como texto o como fecha si alguien la editó a mano)
function horaComoTexto(v) {
  if (v instanceof Date) return Utilities.formatDate(v, ZONA_HORARIA, 'HH:mm');
  const s = String(v || '').trim();
  return /^\d{1,2}:\d{2}$/.test(s) ? s : '';
}

// La columna de hora ya es nuestra (su encabezado dice "Hora")
function columnaHoraEnUso(shReg) {
  return String(shReg.getRange(FILA_ENCABEZADO_CARGA, COL_HORA).getValue()).trim() === TITULO_HORA;
}

// La columna de hora se puede usar: es nuestra, o está totalmente vacía (y entonces se le pone el encabezado)
function columnaHoraDisponible(shReg) {
  if (columnaHoraEnUso(shReg)) return true;
  if (String(shReg.getRange(FILA_ENCABEZADO_CARGA, COL_HORA).getValue()).trim() !== '') return false;
  const n = Math.max(shReg.getLastRow(), FILA_INICIO_CARGA) - FILA_INICIO_CARGA + 1;
  const vacia = shReg.getRange(FILA_INICIO_CARGA, COL_HORA, n, 1).getValues().every(r => String(r[0]).trim() === '');
  if (!vacia) return false;
  shReg.getRange(FILA_ENCABEZADO_CARGA, COL_HORA).setValue(TITULO_HORA);
  return true;
}

function escribirHora(shReg, fila, hora) {
  const h = horaComoTexto(hora);
  if (!h || !columnaHoraDisponible(shReg)) return;
  shReg.getRange(fila, COL_HORA).setNumberFormat('@');
  shReg.getRange(fila, COL_HORA).setValue(h);
}

function escribirRegistro(shReg, fila, comida, alimento, cantidad) {
  shReg.getRange(fila, COL_COMIDA).setValue(textoSeguro(comida || 'Otros', 30));
  shReg.getRange(fila, COL_ALIMENTO).setValue(textoSeguro(alimento));
  shReg.getRange(fila, COL_CANTIDAD).setValue(cantidad);
}

// Protege el encabezado y el resumen (filas 1 a 11) de un rowIndex equivocado
function filaDeRegistro(rowIndex) {
  const fila = Number(rowIndex);
  if (!fila || fila < FILA_INICIO_CARGA) throw new Error('Fila inválida: ' + rowIndex);
  return fila;
}

function addEntry(usuario, comida, alimento, cantidad, hora) {
  if (!String(alimento || '').trim()) throw new Error('Falta el alimento.');
  const cant = numeroEnRango(cantidad, 0.01, 10000, 'cantidad');
  const shReg = getSheetForUser(usuario);
  const fila = primeraFilaVacia(shReg, 30);
  escribirRegistro(shReg, fila, comida, alimento, cant);
  escribirHora(shReg, fila, hora);
  SpreadsheetApp.flush();
  return getData(usuario, { alimentos: false });
}

// Cambia la cantidad de un registro (las fórmulas recalculan el resto).
// comida es opcional: si viene, también mueve el registro a esa comida.
function updateEntry(usuario, rowIndex, cantidad, comida) {
  const fila = filaDeRegistro(rowIndex);
  const n = Number(cantidad);
  if (!(n > 0) || n > 10000) throw new Error('La cantidad tiene que ser mayor a 0.');
  const nuevaComida = comida == null ? '' : textoSeguro(comida, 30);

  const shReg = getSheetForUser(usuario);
  if (String(shReg.getRange(fila, COL_ALIMENTO).getValue()).trim() === '') {
    throw new Error('Ese registro ya no existe. Actualizá la app.');
  }
  shReg.getRange(fila, COL_CANTIDAD).setValue(n);
  if (nuevaComida) shReg.getRange(fila, COL_COMIDA).setValue(nuevaComida);

  SpreadsheetApp.flush();
  return getData(usuario, { alimentos: false });
}

function deleteEntry(usuario, rowIndex) {
  const fila = filaDeRegistro(rowIndex);
  const shReg = getSheetForUser(usuario);
  [COL_COMIDA, COL_ALIMENTO, COL_CANTIDAD].forEach(col => shReg.getRange(fila, col).clearContent());
  if (columnaHoraEnUso(shReg)) shReg.getRange(fila, COL_HORA).clearContent();
  SpreadsheetApp.flush();
  return getData(usuario, { alimentos: false });
}

// Plato completo cargado a mano: se agrega a la Tabla de Alimentos (si no existe) y se registra como 1 porción
function addManualDish(usuario, comida, nombrePlato, kcal, proteinas, carbos, grasas, fibra, hora) {
  const nombre = String(nombrePlato || '').trim().slice(0, 100);
  if (!nombre) throw new Error('Ingresá un nombre para el plato.');
  const m = [kcal, proteinas, carbos, grasas, fibra].map((v, i) =>
    numeroEnRango(v == null || v === '' ? 0 : v, 0, 10000, MACROS[i]));
  const shReg = getSheetForUser(usuario);
  agregarPlatoATabla(nombre, m[0], m[1], m[2], m[3], m[4]);
  const fila = primeraFilaVacia(shReg, 50);
  escribirRegistro(shReg, fila, comida, nombre, 1);
  escribirHora(shReg, fila, hora);
  SpreadsheetApp.flush();
  return getData(usuario);
}

// Cambia las metas del usuario. Si en la planilla son fórmulas, no las pisa.
function setGoals(usuario, metas) {
  const shReg = getSheetForUser(usuario);
  const rango = shReg.getRange(RANGO_METAS);
  if (rango.getFormulas()[0].some(f => f)) {
    throw new Error('Las metas se calculan con fórmulas en la pestaña "' + shReg.getName() + '": cambialas ahí.');
  }
  const valores = MACROS.map(k => Number(metas && metas[k]));
  if (valores.some(v => !(v > 0))) throw new Error('Todas las metas tienen que ser mayores a 0.');

  rango.setValues([valores]);
  SpreadsheetApp.flush();
  return getData(usuario, { alimentos: false });
}

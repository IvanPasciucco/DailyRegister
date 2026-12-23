// Peso corporal: pestaña "Peso" (Fecha | Usuario | Peso kg), una medición por día y usuario

function leerPesos(sh, user) {
  if (sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues()
    .map((v, i) => ({ fila: i + 2, fecha: fechaComoTexto(v[0]), usuario: String(v[1]), peso: Number(v[2]) }))
    .filter(x => x.usuario === user && x.peso > 0 && x.fecha);
}

// Últimos N días de peso del usuario, del más viejo al más nuevo
function getPesos(usuario, dias) {
  const user = usuarioValido(usuario);
  const n = Math.min(Math.max(Number(dias) || 90, 1), 730);
  const desde = fechaArgentina(n * 24);
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_PESO);
  const pesos = sh ? leerPesos(sh, user).filter(x => x.fecha >= desde) : [];
  pesos.sort((a, b) => a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0);
  return { usuario: user, pesos: pesos.map(x => ({ fecha: x.fecha, peso: x.peso })) };
}

// Registra el peso de hoy (si ya había uno hoy, lo reemplaza)
function addWeight(usuario, peso) {
  const user = usuarioValido(usuario);
  const kg = Number(peso);
  if (!(kg >= 20 && kg <= 400)) throw new Error('Peso fuera de rango: ' + peso);
  const sh = hojaConEncabezados(SHEET_PESO, ['Fecha', 'Usuario', 'Peso (kg)']);
  const hoy = fechaArgentina(0);
  const existente = leerPesos(sh, user).find(x => x.fecha === hoy);
  if (existente) sh.getRange(existente.fila, 3).setValue(kg);
  else sh.getRange(sh.getLastRow() + 1, 1, 1, 3).setValues([[hoy, user, kg]]);
  SpreadsheetApp.flush();
  return getPesos(user, 90);
}

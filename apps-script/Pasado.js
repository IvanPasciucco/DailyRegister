// Días pasados: cargar, corregir o borrar registros de un día que ya se cerró (pestaña Historial).
// En Historial los valores están calculados (no hay fórmulas): al cargar se calculan con la Tabla de Alimentos
// y al cambiar la cantidad se escalan los macros. Las filas cargadas así llevan "app" en la columna Origen,
// para que el cierre diario no las confunda con un día ya archivado.

const DIAS_PASADOS_EDITABLES = 62;
const COL_ORIGEN_HISTORIAL = 12;

// La fecha tiene que ser anterior a hoy y no más vieja que DIAS_PASADOS_EDITABLES
function validarFechaPasada(fecha) {
  const f = String(fecha || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) throw new Error('Fecha inválida.');
  if (f >= fechaArgentina(0)) throw new Error('Para hoy cargalo desde la pantalla principal.');
  if (f < fechaArgentina(DIAS_PASADOS_EDITABLES * 24)) throw new Error('Solo se pueden cambiar los últimos ' + DIAS_PASADOS_EDITABLES + ' días.');
  return f;
}

// Fila de Historial del usuario, comprobando que siga siendo la misma que vio la app (otro teléfono pudo cambiarla)
function filaPasada(sh, usuario, fila, esperado) {
  const n = Number(fila);
  if (!n || n < 2 || n > sh.getLastRow()) throw new Error('Ese registro ya no existe. Actualizá la pantalla.');
  const v = sh.getRange(n, 1, 1, 10).getValues()[0];
  const e = esperado || {};
  if (String(v[1]) !== usuario || fechaComoTexto(v[0]) !== e.fecha || String(v[3]) !== e.alimento) {
    throw new Error('Ese registro cambió. Actualizá la pantalla.');
  }
  validarFechaPasada(e.fecha);
  return { n: n, v: v };
}

function addPastEntry(usuario, fecha, comida, alimento, cantidad) {
  const user = usuarioValido(usuario);
  const f = validarFechaPasada(fecha);
  const cant = Number(cantidad);
  if (!(cant > 0) || cant > 10000) throw new Error('La cantidad tiene que ser mayor a 0.');
  const a = leerAlimentos().find(x => x.nombre === String(alimento || '').trim());
  if (!a) throw new Error('No se encontró "' + alimento + '" en la tabla.');
  if (a.invalido) throw new Error('"' + a.nombre + '" tiene datos mal cargados: corregilo antes.');
  const factor = cant / (a.porcionBase || 100);
  const r = x => Math.round((Number(x) || 0) * factor * 10) / 10;

  const sh = getHistorialSheet();
  if (String(sh.getRange(1, COL_ORIGEN_HISTORIAL).getValue()).trim() === '') sh.getRange(1, COL_ORIGEN_HISTORIAL).setValue('Origen');
  sh.getRange(sh.getLastRow() + 1, 1, 1, COL_ORIGEN_HISTORIAL)
    .setValues([[f, user, textoSeguro(comida || 'Otros', 30), textoSeguro(a.nombre), cant, r(a.kcal), r(a.proteinas), r(a.carbos), r(a.grasas), r(a.fibra), '', 'app']]);
  SpreadsheetApp.flush();
  return getHistorial(user, DIAS_PASADOS_EDITABLES);
}

// Cambia la cantidad (los macros se escalan) y, si viene, la comida
function updatePastEntry(usuario, fila, esperado, cantidad, comida) {
  const user = usuarioValido(usuario);
  const sh = getHistorialSheet();
  const p = filaPasada(sh, user, fila, esperado);
  const cant = Number(cantidad);
  if (!(cant > 0)) throw new Error('La cantidad tiene que ser mayor a 0.');
  const anterior = Number(p.v[4]) || 0;
  if (anterior > 0) {
    const f = cant / anterior;
    const macros = p.v.slice(5, 10).map(x => Math.round((Number(x) || 0) * f * 10) / 10);
    sh.getRange(p.n, 5, 1, 6).setValues([[cant].concat(macros)]);
  } else {
    sh.getRange(p.n, 5).setValue(cant);
  }
  if (comida) sh.getRange(p.n, 3).setValue(textoSeguro(comida, 30));
  SpreadsheetApp.flush();
  return getHistorial(user, DIAS_PASADOS_EDITABLES);
}

function deletePastEntry(usuario, fila, esperado) {
  const user = usuarioValido(usuario);
  const sh = getHistorialSheet();
  const p = filaPasada(sh, user, fila, esperado);
  sh.deleteRow(p.n);
  SpreadsheetApp.flush();
  return getHistorial(user, DIAS_PASADOS_EDITABLES);
}

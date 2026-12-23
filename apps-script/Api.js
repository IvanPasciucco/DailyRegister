// API web: doGet para leer y doPost para escribir. Responde siempre { ok, data } o { ok: false, error }.
//
// GET  ?usuario=Sole                 → día actual (resumen, registros y Tabla de Alimentos)
// GET  ?usuario=Sole&historial=62    → últimos N días archivados (hasta 730)
// GET  ?usuario=Sole&peso=90         → pesos de los últimos N días
// POST { action, usuario, clave, ... } con las acciones de ACCIONES_POST (abajo)
// POST { action: 'analizarComida', imagen?, mimeType?, texto? } → alimentos estimados por Gemini (no escribe)

function doGet(e) {
  try {
    const p = (e && e.parameter) || {};
    verificarClave(p.clave);
    const usuario = p.usuario || USUARIO_POR_DEFECTO;
    const data = p.historial ? getHistorial(usuario, p.historial)
      : p.peso ? getPesos(usuario, p.peso)
        : getData(usuario);
    return jsonResponse({ ok: true, data: data });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  }
}

// Las respuestas de los guardados no incluyen la Tabla de Alimentos (la app la guarda),
// salvo las acciones que la cambian (addManualDish y addFood).
function doPost(e) {
  // Analizar una comida con Gemini no escribe nada y tarda varios segundos: va sin el lock,
  // así no frena las cargas del otro teléfono
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return jsonResponse({ ok: false, error: 'Pedido inválido.' });
  }
  if (body.action === 'analizarComida') {
    try {
      verificarClave(body.clave);
      return jsonResponse({ ok: true, data: analizarComida(body.usuario, body) });
    } catch (err) {
      return jsonResponse({ ok: false, error: err.message });
    }
  }

  // Evita que dos cargas simultáneas (dos teléfonos) elijan la misma fila vacía
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    verificarClave(body.clave);
    const usuario = body.usuario || USUARIO_POR_DEFECTO;
    const accion = accionesPost()[body.action];
    if (!accion) throw new Error('Acción no reconocida: ' + body.action);
    return jsonResponse({ ok: true, data: accion(usuario, body) });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  } finally {
    lock.releaseLock();
  }
}

// Se arma dentro de una función: las funciones de los otros archivos ya existen cuando se llama
function accionesPost() {
  return {
    addEntry: (u, b) => addEntry(u, b.comida, b.alimento, b.cantidad, b.hora),
    updateEntry: (u, b) => updateEntry(u, b.rowIndex, b.cantidad, b.comida),
    deleteEntry: (u, b) => deleteEntry(u, b.rowIndex),
    addManualDish: (u, b) => addManualDish(u, b.comida, b.nombrePlato, b.kcal, b.proteinas, b.carbos, b.grasas, b.fibra, b.hora),
    addFood: (u, b) => addFood(u, b.alimento),
    updateFood: (u, b) => updateFood(u, b.nombre, b.alimento),
    setGoals: (u, b) => setGoals(u, b.metas),
    addWeight: (u, b) => addWeight(u, b.peso),
    addPastEntry: (u, b) => addPastEntry(u, b.fecha, b.comida, b.alimento, b.cantidad),
    updatePastEntry: (u, b) => updatePastEntry(u, b.fila, b.esperado, b.cantidad, b.comida),
    deletePastEntry: (u, b) => deletePastEntry(u, b.fila, b.esperado)
  };
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// Clave de acceso: se guarda en Configuración del proyecto → Propiedades del script → CLAVE_APP
// (no en el código, que es público). Si la propiedad no existe, la app funciona sin clave.
// La URL de la API está en el repo público: sin CLAVE_APP configurada no se responde nada (no queda abierta)
function verificarClave(clave) {
  const esperada = PropertiesService.getScriptProperties().getProperty('CLAVE_APP');
  if (!esperada) throw new Error('Falta configurar CLAVE_APP en las propiedades del script.');
  if (String(clave || '') !== esperada) throw new Error('CLAVE_INVALIDA');
}

// Tabla de Alimentos (compartida por los dos usuarios). Las columnas se ubican por el texto del encabezado.

// Busca la fila de encabezados (en las primeras 15 filas) y la posición (desde la columna A) de cada columna.
// null si no la encuentra.
function leerEncabezadoAlimentos(valores) {
  for (let i = 0; i < Math.min(valores.length, 15); i++) {
    const fila = valores[i].map(c => String(c).toLowerCase().trim());
    const posAlim = fila.findIndex(c => c === 'alimento');
    const posEst = fila.findIndex(c => c.includes('estado'));
    if (posAlim === -1 || posEst === -1) continue;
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
  return null;
}

function hojaAlimentos() {
  return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_ALIMENTOS);
}

function leerAlimentos() {
  const valores = hojaAlimentos().getDataRange().getValues();
  const enc = leerEncabezadoAlimentos(valores);
  if (!enc) return [];
  const texto = (row, idx) => idx !== -1 ? String(row[idx] || '').trim() : '';

  const alimentos = [];
  for (let i = enc.fila + 1; i < valores.length; i++) {
    const row = valores[i];
    const nombre = row[enc.idxNom];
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
      categoria: texto(row, enc.idxCat),
      nombre: String(nombre).trim(),
      estado: texto(row, enc.idxEst),
      porcionBase: campo(enc.idxPor, 'porción', 100) || 100,
      medidaCasera: texto(row, enc.idxCas),
      kcal: campo(enc.idxKcal, 'calorías', 0),
      proteinas: campo(enc.idxProt, 'proteínas', 0),
      carbos: campo(enc.idxCarb, 'carbos', 0),
      grasas: campo(enc.idxGras, 'grasas', 0),
      fibra: campo(enc.idxFib, 'fibra', 0),
      invalido: camposInvalidos.length > 0,
      camposInvalidos: camposInvalidos
    });
  }
  return alimentos;
}

// Valida los datos de un alimento que llegan de la app. Los valores quedan como números
// (evita que "4.2" se convierta en fecha en una planilla en español).
function validarAlimento(alimento) {
  const a = alimento || {};
  const nombre = String(a.nombre || '').trim();
  if (!nombre) throw new Error('Ingresá el nombre del alimento.');
  const porcion = Number(a.porcionBase);
  if (!(porcion > 0)) throw new Error('La porción tiene que ser mayor a 0.');
  const valores = {};
  MACROS.forEach(k => {
    const n = Number(a[k] === '' || a[k] == null ? 0 : a[k]);
    if (!isFinite(n) || n < 0) throw new Error('Valor inválido en ' + k + '.');
    valores[k] = n;
  });
  return { a: a, nombre: nombre, porcion: porcion, valores: valores };
}

const normalizarNombre = (s) => String(s || '').trim().toLowerCase();

function tablaConEncabezado() {
  const sh = hojaAlimentos();
  const todo = sh.getDataRange().getValues();
  const enc = leerEncabezadoAlimentos(todo);
  if (!enc) throw new Error('No se encontró el encabezado de "' + SHEET_ALIMENTOS + '".');
  return { sh: sh, todo: todo, enc: enc };
}

// Agrega un alimento ubicando cada valor según los encabezados
function addFood(usuario, alimento) {
  const v = validarAlimento(alimento);
  const a = v.a, nombre = v.nombre, porcion = v.porcion, valores = v.valores;
  const t = tablaConEncabezado();
  const sh = t.sh, todo = t.todo, enc = t.enc;

  if (todo.slice(enc.fila + 1).some(r => normalizarNombre(r[enc.idxNom]) === normalizarNombre(nombre))) {
    throw new Error('Ya existe un alimento llamado "' + nombre + '".');
  }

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

  sh.getRange(sh.getLastRow() + 1, 1, 1, fila.length).setValues([fila]);
  SpreadsheetApp.flush();
  return getData(usuario);
}

// Corrige los datos de un alimento existente (no el nombre: lo usan los registros y el historial).
// Escribe celda por celda para no tocar otras columnas de la fila (por ejemplo, Micros).
function updateFood(usuario, nombre, alimento) {
  const v = validarAlimento(Object.assign({}, alimento, { nombre: nombre }));
  const t = tablaConEncabezado();
  const enc = t.enc;
  let fila = -1;
  for (let i = enc.fila + 1; i < t.todo.length; i++) {
    if (normalizarNombre(t.todo[i][enc.idxNom]) === normalizarNombre(v.nombre)) { fila = i; break; }
  }
  if (fila === -1) throw new Error('No se encontró "' + v.nombre + '" en la tabla.');

  const poner = (idx, valor) => { if (idx !== -1) t.sh.getRange(fila + 1, idx + 1).setValue(valor); };
  if (v.a.estado != null) poner(enc.idxEst, String(v.a.estado).trim());
  if (v.a.categoria != null) poner(enc.idxCat, String(v.a.categoria).trim());
  if (v.a.medidaCasera != null) poner(enc.idxCas, String(v.a.medidaCasera).trim());
  poner(enc.idxPor, v.porcion);
  poner(enc.idxKcal, v.valores.kcal);
  poner(enc.idxProt, v.valores.proteinas);
  poner(enc.idxCarb, v.valores.carbos);
  poner(enc.idxGras, v.valores.grasas);
  poner(enc.idxFib, v.valores.fibra);
  SpreadsheetApp.flush();
  return getData(usuario);
}

// Plato manual: se agrega al final de la tabla (columnas B:L) como 1 porción, si no existe.
// Orden: Categoría | Alimento | Estado | Porción | Medida Casera | Kcal | Prot | Carb | Gras | Fibra | Micros
function agregarPlatoATabla(nombre, kcal, proteinas, carbos, grasas, fibra) {
  const sh = hojaAlimentos();
  const existe = sh.getDataRange().getValues()
    .some(r => String(r[2] || '').trim().toLowerCase() === nombre.toLowerCase()); // columna C = Alimento
  if (existe) return;
  const nuevaFila = [
    'Platos Manuales', nombre, 'Plato completo', 1, '1 plato / porción',
    Number(kcal) || 0, Number(proteinas) || 0, Number(carbos) || 0, Number(grasas) || 0, Number(fibra) || 0,
    'Carga manual'
  ];
  sh.getRange(sh.getLastRow() + 1, 2, 1, nuevaFila.length).setValues([nuevaFila]);
}

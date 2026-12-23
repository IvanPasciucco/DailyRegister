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
      idxFib: fila.findIndex(c => c.includes('fibra')),
      idxCod: fila.findIndex(c => c.includes('código') || c.includes('codigo')),
      idxAzu: fila.findIndex(c => c.includes('azúcar') || c.includes('azucar')),
      idxSod: fila.findIndex(c => c.includes('sodio'))
    };
  }
  return null;
}

// Valor de una columna opcional: null si la columna no existe o la celda está vacía o no es un número
function opcional(row, idx) {
  if (idx === -1 || String(row[idx]).trim() === '') return null;
  const n = num(row[idx]);
  return isNaN(n) ? null : n;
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
      codigo: enc.idxCod !== -1 ? String(row[enc.idxCod] || '').trim() : '',
      azucar: opcional(row, enc.idxAzu),
      sodio: opcional(row, enc.idxSod),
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
  if (nombre.length > 100) throw new Error('El nombre es demasiado largo (máximo 100 caracteres).');
  const porcion = Number(a.porcionBase);
  if (!(porcion > 0) || porcion > 10000) throw new Error('La porción tiene que ser mayor a 0.');
  const valores = {};
  MACROS.forEach(k => {
    const n = Number(a[k] === '' || a[k] == null ? 0 : a[k]);
    if (!isFinite(n) || n < 0 || n > 10000) throw new Error('Valor inválido en ' + k + '.');
    valores[k] = n;
  });
  // Opcionales: azúcar (g) y sodio (mg) por porción, y código de barras (solo números)
  const extras = {};
  ['azucar', 'sodio'].forEach(k => {
    if (a[k] === '' || a[k] == null) return;
    const n = Number(a[k]);
    if (!isFinite(n) || n < 0) throw new Error('Valor inválido en ' + k + '.');
    extras[k] = n;
  });
  if (a.codigo != null && String(a.codigo).trim() !== '') {
    const codigo = String(a.codigo).replace(/\D/g, '');
    if (codigo.length < 8 || codigo.length > 14) throw new Error('El código de barras tiene que tener entre 8 y 14 números.');
    extras.codigo = codigo;
  }
  return { a: a, nombre: nombre, porcion: porcion, valores: valores, extras: extras };
}

// Crea en la fila de encabezados las columnas opcionales que hagan falta para estos datos
function asegurarColumnas(t, extras) {
  const idx = { codigo: 'idxCod', azucar: 'idxAzu', sodio: 'idxSod' };
  let cambio = false;
  Object.keys(extras).forEach(k => {
    if (t.enc[idx[k]] !== -1) return;
    t.sh.getRange(t.enc.fila + 1, t.enc.ancho + 1).setValue(COLUMNAS_OPCIONALES[k]);
    t.enc[idx[k]] = t.enc.ancho;
    t.enc.ancho += 1;
    cambio = true;
  });
  return cambio;
}

// Texto para que un código largo no se convierta en número (y pierda ceros a la izquierda)
function ponerCodigo(sh, fila, col, codigo) {
  sh.getRange(fila, col).setNumberFormat('@');
  sh.getRange(fila, col).setValue(codigo);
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
  asegurarColumnas(t, v.extras);
  const sh = t.sh, todo = t.todo, enc = t.enc;

  if (todo.slice(enc.fila + 1).some(r => normalizarNombre(r[enc.idxNom]) === normalizarNombre(nombre))) {
    throw new Error('Ya existe un alimento llamado "' + nombre + '".');
  }

  const fila = new Array(enc.ancho).fill('');
  const poner = (idx, v) => { if (idx !== -1) fila[idx] = v; };
  poner(enc.idxCat, textoSeguro(a.categoria || 'Agregados desde la app'));
  poner(enc.idxNom, textoSeguro(nombre));
  poner(enc.idxEst, textoSeguro(a.estado));
  poner(enc.idxPor, porcion);
  poner(enc.idxCas, textoSeguro(a.medidaCasera));
  poner(enc.idxKcal, valores.kcal);
  poner(enc.idxProt, valores.proteinas);
  poner(enc.idxCarb, valores.carbos);
  poner(enc.idxGras, valores.grasas);
  poner(enc.idxFib, valores.fibra);
  if (v.extras.azucar != null) poner(enc.idxAzu, v.extras.azucar);
  if (v.extras.sodio != null) poner(enc.idxSod, v.extras.sodio);

  const nueva = sh.getLastRow() + 1;
  sh.getRange(nueva, 1, 1, fila.length).setValues([fila]);
  if (v.extras.codigo) ponerCodigo(sh, nueva, enc.idxCod + 1, v.extras.codigo);
  SpreadsheetApp.flush();
  return getData(usuario);
}

// Corrige los datos de un alimento existente (no el nombre: lo usan los registros y el historial).
// Escribe celda por celda para no tocar otras columnas de la fila (por ejemplo, Micros).
function updateFood(usuario, nombre, alimento) {
  const v = validarAlimento(Object.assign({}, alimento, { nombre: nombre }));
  const t = tablaConEncabezado();
  asegurarColumnas(t, v.extras);
  const enc = t.enc;
  let fila = -1;
  for (let i = enc.fila + 1; i < t.todo.length; i++) {
    if (normalizarNombre(t.todo[i][enc.idxNom]) === normalizarNombre(v.nombre)) { fila = i; break; }
  }
  if (fila === -1) throw new Error('No se encontró "' + v.nombre + '" en la tabla.');

  const poner = (idx, valor) => { if (idx !== -1) t.sh.getRange(fila + 1, idx + 1).setValue(valor); };
  if (v.a.estado != null) poner(enc.idxEst, textoSeguro(v.a.estado));
  if (v.a.categoria != null) poner(enc.idxCat, textoSeguro(v.a.categoria));
  if (v.a.medidaCasera != null) poner(enc.idxCas, textoSeguro(v.a.medidaCasera));
  poner(enc.idxPor, v.porcion);
  poner(enc.idxKcal, v.valores.kcal);
  poner(enc.idxProt, v.valores.proteinas);
  poner(enc.idxCarb, v.valores.carbos);
  poner(enc.idxGras, v.valores.grasas);
  poner(enc.idxFib, v.valores.fibra);
  if (v.extras.azucar != null) poner(enc.idxAzu, v.extras.azucar);
  if (v.extras.sodio != null) poner(enc.idxSod, v.extras.sodio);
  if (v.extras.codigo) ponerCodigo(t.sh, fila + 1, enc.idxCod + 1, v.extras.codigo);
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
    'Platos Manuales', textoSeguro(nombre), 'Plato completo', 1, '1 plato / porción',
    Number(kcal) || 0, Number(proteinas) || 0, Number(carbos) || 0, Number(grasas) || 0, Number(fibra) || 0,
    'Carga manual'
  ];
  sh.getRange(sh.getLastRow() + 1, 2, 1, nuevaFila.length).setValues([nuevaFila]);
}

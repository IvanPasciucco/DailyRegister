// Prueba del Apps Script (apps-script/*.js) con una planilla simulada en memoria.
// Los archivos se cargan juntos en un mismo contexto, igual que en Apps Script (espacio global compartido).
// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';

const TZ = 'America/Argentina/Buenos_Aires';
const colNum = (letras) => letras.split('').reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);

// ---------- Planilla simulada ----------
function crearHoja(nombre, opciones = {}) {
  const celdas = {}; // "f,c" -> valor
  const hoja = {
    nombre, celdas, formatos: {}, formulas: {},
    calc: opciones.calc || null,       // simula fórmulas: (fila, col, hoja) => valor | undefined
    filasFormula: opciones.filasFormula || 0,
    get(f, c) {
      const k = f + ',' + c;
      if (k in celdas) return celdas[k];
      if (hoja.calc) { const v = hoja.calc(f, c, hoja); if (v !== undefined) return v; }
      return '';
    },
    set(f, c, v) { celdas[f + ',' + c] = v; },
    getLastRow() {
      let max = hoja.filasFormula;
      Object.keys(celdas).forEach(k => { if (celdas[k] !== '') max = Math.max(max, Number(k.split(',')[0])); });
      return max;
    },
    getLastColumn() {
      let max = 1;
      Object.keys(celdas).forEach(k => { if (celdas[k] !== '') max = Math.max(max, Number(k.split(',')[1])); });
      return max;
    },
    getRange(a, b, nr = 1, nc = 1) {
      if (typeof a === 'string') {
        let m = a.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
        if (m) return rango(hoja, Number(m[2]), colNum(m[1]), Number(m[4]) - Number(m[2]) + 1, colNum(m[3]) - colNum(m[1]) + 1);
        m = a.match(/^([A-Z]+):([A-Z]+)$/);
        return rango(hoja, 1, colNum(m[1]), 1000, colNum(m[2]) - colNum(m[1]) + 1);
      }
      return rango(hoja, a, b, nr, nc);
    },
    getDataRange() { return rango(hoja, 1, 1, hoja.getLastRow(), hoja.getLastColumn()); },
    setFrozenRows() {},
    // Borra la fila y sube las de abajo
    deleteRow(f) {
      const nuevas = {};
      Object.keys(celdas).forEach(k => {
        const [ff, cc] = k.split(',').map(Number);
        if (ff < f) nuevas[k] = celdas[k];
        else if (ff > f) nuevas[(ff - 1) + ',' + cc] = celdas[k];
      });
      Object.keys(celdas).forEach(k => delete celdas[k]);
      Object.assign(celdas, nuevas);
    },
    getName() { return nombre; }
  };
  return hoja;
}

function rango(h, f, c, nr, nc) {
  const celdasDe = (fn) => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) fn(f + i, c + j, i, j); };
  const matriz = (fn) => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => fn(f + i, c + j)));
  return {
    getValues: () => matriz((ff, cc) => h.get(ff, cc)),
    getValue: () => h.get(f, c),
    getFormulas: () => matriz((ff, cc) => h.formulas[ff + ',' + cc] || ''),
    setValue(v) { h.set(f, c, v); return this; },
    setValues(vals) { celdasDe((ff, cc, i, j) => h.set(ff, cc, vals[i][j])); return this; },
    clearContent() { celdasDe((ff, cc) => h.set(ff, cc, '')); return this; },
    setNumberFormat(fmt) { h.formatos[c] = fmt; return this; }
  };
}

// Tabla de Alimentos: encabezado en la fila 3, columnas B..L
const alim = crearHoja('Tabla de Alimentos');
alim.getRange(3, 2, 1, 11).setValues([['Categoría', 'Alimento', 'Estado', 'Porción (g)', 'Medida Casera', 'Calorías', 'Proteínas', 'Carbohidratos', 'Grasas', 'Fibra', 'Micros']]);
alim.getRange(4, 2, 4, 11).setValues([
  ['Huevos', 'Huevo entero', 'crudo', 50, '1 unidad', 78, 6.5, 0.5, 5.5, 0, ''],
  ['Bebidas', 'Café cortado', 'preparado', 250, '1 taza grande (1/2 y 1/2)', 48, new Date(2026, 1, 4), new Date(2026, 1, 6), 0, 0, ''],
  ['Frutas', 'Banana', 'cruda', 120, '1 mediana', 107, '1,3', '27,6', 0.4, '3,1', ''],
  ['Cereales', 'Arroz blanco', 'cocido', 100, '', 130, 2.7, 28, 0.3, 'n/d', '']
]);
const porNombre = (n) => {
  const row = alim.getDataRange().getValues().find(r => r[2] === n);
  if (!row) return null;
  const nn = (x) => typeof x === 'number' ? x : (x instanceof Date ? x.getTime() : Number(String(x).replace(',', '.')) || 0);
  return { porcion: nn(row[4]), kcal: nn(row[6]), prot: nn(row[7]), carb: nn(row[8]), gras: nn(row[9]), fib: nn(row[10]) };
};

// Registro: fórmulas en G..K (7..11) para filas 12..40, resumen C6:G7
function calcRegistro(f, c, h) {
  if (f >= 12 && c >= 7 && c <= 11) {
    const nombre = h.get(f, 3);
    const a = nombre ? porNombre(nombre) : null;
    if (!a) return '';
    const k = (Number(h.get(f, 6)) || 0) / a.porcion;
    return [a.kcal, a.prot, a.carb, a.gras, a.fib][c - 7] * k;
  }
  if (f === 6 && c >= 3 && c <= 7) {
    let s = 0;
    for (let r = 12; r <= 40; r++) s += Number(h.get(r, c + 4)) || 0;
    return s;
  }
  if (f === 7 && c >= 3 && c <= 7) return [1850, 140, 192, 58, 28][c - 3];
  return undefined;
}
const regSole = crearHoja('Registro Sole', { calc: calcRegistro, filasFormula: 40 });
const regIvan = crearHoja('Registro Ivan', { calc: calcRegistro, filasFormula: 40 });
const hojas = { 'Tabla de Alimentos': alim, 'Registro Sole': regSole, 'Registro Ivan': regIvan };

const ss = {
  getName: () => 'Registro Comidas',
  getId: () => 'planilla-1',
  getSheetByName: (n) => hojas[n] || null,
  insertSheet: (n) => (hojas[n] = crearHoja(n))
};
const ctx = {
  SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {} },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => ctx.__props[k] || null, setProperty: (k, v) => { ctx.__props[k] = v; } }) },
  // Drive simulado: carpetas con archivos (nombre, fecha de creación, papelera)
  __drive: { carpetas: [], reloj: 0 },
  DriveApp: {
    getFolderById(id) { const c = ctx.__drive.carpetas.find(x => x.id === id); if (!c) throw new Error('no existe'); return c; },
    getFoldersByName(n) { const l = ctx.__drive.carpetas.filter(x => x.nombre === n && !x.borrada); let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; },
    createFolder(nombre) {
      const archivos = [];
      const c = {
        id: 'carpeta-' + ctx.__drive.carpetas.length, nombre, archivos, borrada: false,
        getId() { return this.id; }, isTrashed() { return this.borrada; },
        getFiles() { const l = archivos.filter(f => !f.papelera); let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; }
      };
      ctx.__drive.carpetas.push(c);
      return c;
    },
    getFileById(id) {
      return {
        makeCopy(nombre, carpeta) {
          const f = { nombre, creado: ++ctx.__drive.reloj, papelera: false, getName() { return nombre; }, getUrl() { return 'https://drive/' + nombre; },
            getDateCreated() { return new Date(this.creado); }, setTrashed(v) { this.papelera = v; } };
          carpeta.archivos.push(f);
          return f;
        }
      };
    }
  },
  __props: { CLAVE_APP: 'prueba' },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ setMimeType: () => JSON.parse(s) }) },
  Utilities: {
    formatDate: (d, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
  },
  MailApp: { enviados: [], sendEmail(to, asunto, cuerpo) { this.enviados.push({ to, asunto, cuerpo }); } },
  // Gemini simulado: lista de modelos y una respuesta configurable
  CacheService: { getScriptCache: () => ({ get: (k) => ctx.__cache[k] || null, put: (k, v) => { ctx.__cache[k] = v; }, remove: (k) => { delete ctx.__cache[k]; } }) },
  __cache: {},
  __fetches: [],
  __gemini: { codigo: 200, cuerpo: '' },
  UrlFetchApp: {
    fetch(url, opt) {
      ctx.__fetches.push({ url, opt });
      if (url.includes('/models?')) {
        const models = ['gemini-2.0-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro', 'gemini-3.0-flash-preview', 'text-embedding-004']
          .map(n => ({ name: 'models/' + n, supportedGenerationMethods: n.startsWith('text') ? ['embedContent'] : ['generateContent'] }));
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ models }) };
      }
      return { getResponseCode: () => ctx.__gemini.codigo, getContentText: () => ctx.__gemini.cuerpo };
    }
  },
  console
};

const get = (params) => ctx.doGet({ parameter: { clave: 'prueba', ...params } });
const post = (body) => ctx.doPost({ postData: { contents: JSON.stringify({ clave: 'prueba', ...body }) } });
const leerComidas = () => regSole.getRange(12, 2, 30, 1).getValues().map(r => r[0]);

beforeAll(() => {
  vm.createContext(ctx);
  const dir = resolve(process.cwd(), 'apps-script');
  // Mismo orden que en el editor (alfabético); ningún archivo depende de otro al cargarse
  readdirSync(dir).filter(f => f.endsWith('.js')).sort().forEach(f => {
    vm.runInContext(readFileSync(resolve(dir, f), 'utf8'), ctx, { filename: f });
  });
});

describe('apps script', () => {
  it('GET: alimentos, celdas inválidas, resumen y registros', () => {
    const r = get({ usuario: 'Sole' });
    expect(r.ok).toBe(true);
    expect(r.data.alimentos).toHaveLength(4);
    const cafe = r.data.alimentos.find(a => a.nombre === 'Café cortado');
    expect(cafe).toMatchObject({ invalido: true, proteinas: 0, camposInvalidos: ['proteínas', 'carbos'] });
    const banana = r.data.alimentos.find(a => a.nombre === 'Banana');
    expect(banana).toMatchObject({ invalido: false, proteinas: 1.3, fibra: 3.1 });
    const arroz = r.data.alimentos.find(a => a.nombre === 'Arroz blanco');
    expect(arroz.camposInvalidos).toEqual(['fibra']);
    expect(r.data.resumen.meta.kcal).toBe(1850);
    expect(r.data.registros).toHaveLength(0);
  });

  it('addEntry y updateEntry (cantidad, mover de comida, filas protegidas)', () => {
    let r = post({ action: 'addEntry', usuario: 'Sole', comida: 'Desayuno', alimento: 'Huevo entero', cantidad: 100 });
    expect(r.ok).toBe(true);
    expect('alimentos' in r.data).toBe(false);
    expect(r.data.registros[0].rowIndex).toBe(12);
    expect(Math.round(r.data.registros[0].kcal)).toBe(156);
    post({ action: 'addEntry', usuario: 'Sole', comida: 'Merienda', alimento: 'Banana', cantidad: 120 });

    r = post({ action: 'updateEntry', usuario: 'Sole', rowIndex: 12, cantidad: 150 });
    expect(r.data.registros[0].cantidad).toBe(150);
    r = post({ action: 'updateEntry', usuario: 'Sole', rowIndex: 20, cantidad: 150 });
    expect(r.error).toContain('ya no existe');
    r = post({ action: 'updateEntry', usuario: 'Sole', rowIndex: 7, cantidad: 150 });
    expect(r.ok).toBe(false);
    expect(regSole.get(7, 3)).toBe(1850);

    r = post({ action: 'updateEntry', usuario: 'Sole', rowIndex: 12, cantidad: 120, comida: 'Merienda' });
    expect(r.data.registros[0]).toMatchObject({ cantidad: 120, comida: 'Merienda' });
    r = post({ action: 'updateEntry', usuario: 'Sole', rowIndex: 12, cantidad: 150 });
    expect(r.data.registros[0].comida).toBe('Merienda');
    post({ action: 'updateEntry', usuario: 'Sole', rowIndex: 12, cantidad: 150, comida: 'Desayuno' });
  });

  it('peso: crea la pestaña, uno por día y por usuario, rango válido', () => {
    let r = get({ usuario: 'Sole', peso: '90' });
    expect(r.data.pesos).toHaveLength(0);
    expect(hojas.Peso).toBeUndefined();
    r = post({ action: 'addWeight', usuario: 'Sole', peso: 72.4 });
    expect(r.data.pesos).toEqual([expect.objectContaining({ peso: 72.4 })]);
    r = post({ action: 'addWeight', usuario: 'Sole', peso: 72.1 });
    expect(r.data.pesos).toEqual([expect.objectContaining({ peso: 72.1 })]);
    post({ action: 'addWeight', usuario: 'Ivan', peso: 80 });
    r = get({ usuario: 'Sole', peso: '90' });
    expect(r.data.pesos).toEqual([expect.objectContaining({ peso: 72.1 })]);
    r = post({ action: 'addWeight', usuario: 'Sole', peso: 7 });
    expect(r.error).toContain('fuera de rango');
  });

  it('deleteEntry protege el resumen y addManualDish agrega el plato', () => {
    let r = post({ action: 'deleteEntry', usuario: 'Sole', rowIndex: 6 });
    expect(r.error).toContain('Fila inválida');
    r = post({ action: 'addManualDish', usuario: 'Ivan', comida: 'Cena', nombrePlato: 'Ñoquis', kcal: 620, proteinas: 28, carbos: 75, grasas: 22, fibra: 5 });
    expect(r.data.alimentos.some(a => a.nombre === 'Ñoquis' && a.porcionBase === 1)).toBe(true);
    expect(r.data.registros[0].cantidad).toBe(1);
  });

  it('cierre del día: archiva, limpia y no duplica', () => {
    ctx.limpiarRegistrosDiarios();
    const hist = hojas.Historial;
    const fechaEsperada = ctx.Utilities.formatDate(new Date(Date.now() - 6 * 3600 * 1000), TZ);
    const filas = hist.getRange(2, 1, hist.getLastRow() - 1, 10).getValues();
    expect(filas).toHaveLength(3);
    expect(filas.every(f => f[0] === fechaEsperada)).toBe(true);
    expect(filas.some(f => f[1] === 'Ivan' && f[3] === 'Ñoquis' && f[5] === 620)).toBe(true);
    expect(get({ usuario: 'Sole' }).data.registros).toHaveLength(0);
    expect(regSole.get(7, 3)).toBe(1850);
    ctx.archivarDia();
    expect(hist.getLastRow()).toBe(4);
  });

  it('getHistorial: días por usuario con totales', () => {
    let r = get({ usuario: 'Sole', historial: '7' });
    expect(r.data.dias).toHaveLength(1);
    expect(r.data.dias[0].registros).toHaveLength(2);
    expect(r.data.meta.kcal).toBe(1850);
    expect(Math.round(r.data.dias[0].proteinas)).toBe(Math.round(6.5 * 3 + 1.3));
    r = get({ usuario: 'Ivan', historial: '7' });
    expect(r.data.dias[0].registros[0].alimento).toBe('Ñoquis');
    expect(post({ action: 'otra', usuario: 'Sole' }).error).toContain('no reconocida');
  });

  it('addFood: por encabezados, como números y sin duplicados', () => {
    let r = post({ action: 'addFood', usuario: 'Sole', alimento: { nombre: 'Yogur griego', estado: 'Envasado', categoria: 'Lácteos', porcionBase: 100, medidaCasera: '1 pote', kcal: 97, proteinas: 9.5, carbos: 4, grasas: 5, fibra: '' } });
    expect(r.data.alimentos.find(a => a.nombre === 'Yogur griego')).toMatchObject({ proteinas: 9.5, invalido: false, porcionBase: 100, medidaCasera: '1 pote' });
    const fila = alim.getDataRange().getValues().find(f => f[2] === 'Yogur griego');
    expect(fila[1]).toBe('Lácteos');
    expect(typeof fila[7]).toBe('number');
    expect(fila[11]).toBe('');
    expect(post({ action: 'addFood', usuario: 'Sole', alimento: { nombre: '  yogur GRIEGO ', porcionBase: 100, kcal: 1 } }).error).toContain('Ya existe');
    expect(post({ action: 'addFood', usuario: 'Sole', alimento: { nombre: 'X', porcionBase: 0, kcal: 1 } }).error).toContain('porción');
    expect(post({ action: 'addFood', usuario: 'Sole', alimento: { nombre: 'X', porcionBase: 100, kcal: -5 } }).error).toContain('inválido');
  });

  it('setGoals: escribe las metas, valida y no pisa fórmulas', () => {
    let r = post({ action: 'setGoals', usuario: 'Ivan', metas: { kcal: 2300, proteinas: 170, carbos: 240, grasas: 70, fibra: 33 } });
    expect(r.data.resumen.meta.proteinas).toBe(170);
    expect(regIvan.get(7, 4)).toBe(170);
    r = post({ action: 'setGoals', usuario: 'Ivan', metas: { kcal: 2300, proteinas: 0, carbos: 240, grasas: 70, fibra: 33 } });
    expect(r.error).toContain('mayores a 0');
    regSole.formulas = { '7,3': '=B2*30' };
    r = post({ action: 'setGoals', usuario: 'Sole', metas: { kcal: 2000, proteinas: 150, carbos: 200, grasas: 60, fibra: 30 } });
    expect(r.error).toContain('fórmulas');
    expect(regSole.get(7, 4)).toBe(140);
  });

  it('updateFood: corrige valores sin tocar el nombre ni otras columnas', () => {
    alim.set(5, 12, 'micros del café');
    let r = post({ action: 'updateFood', usuario: 'Sole', nombre: 'Café cortado', alimento: { porcionBase: 250, medidaCasera: '1 taza', kcal: 50, proteinas: 3.5, carbos: 4.8, grasas: 1.2, fibra: 0 } });
    expect(r.data.alimentos.find(a => a.nombre === 'Café cortado')).toMatchObject({ invalido: false, proteinas: 3.5, carbos: 4.8, medidaCasera: '1 taza', estado: 'preparado' });
    expect(alim.get(5, 12)).toBe('micros del café');
    expect(typeof alim.get(5, 8)).toBe('number');
    r = post({ action: 'updateFood', usuario: 'Sole', nombre: 'No existe', alimento: { porcionBase: 100, kcal: 1 } });
    expect(r.error).toContain('No se encontró');
    r = post({ action: 'updateFood', usuario: 'Sole', nombre: 'Banana', alimento: { porcionBase: 0, kcal: 1 } });
    expect(r.error).toContain('porción');
  });

  it('recordatorio: avisa lo que falta y no manda nada si el día está completo', () => {
    expect(ctx.mensajeRecordatorio('Sole').asunto).toContain('cargaste lo de hoy');
    post({ action: 'addEntry', usuario: 'Ivan', comida: 'Almuerzo', alimento: 'Huevo entero', cantidad: 100 });
    let m = ctx.mensajeRecordatorio('Ivan');
    expect(m.cuerpo).toContain('Te faltan 157 g de proteína');
    expect(m.cuerpo).toContain('Todavía no cargaste la cena');
    expect(m.cuerpo).toContain('https://ivanpasciucco.github.io/DailyRegister/');
    post({ action: 'addEntry', usuario: 'Ivan', comida: 'Cena', alimento: 'Banana', cantidad: 120 });
    post({ action: 'setGoals', usuario: 'Ivan', metas: { kcal: 2300, proteinas: 10, carbos: 240, grasas: 70, fibra: 33 } });
    expect(ctx.mensajeRecordatorio('Ivan')).toBeNull();

    ctx.__props.EMAIL_SOLE = 'sole@ejemplo.com';
    ctx.enviarRecordatorios();
    expect(ctx.MailApp.enviados).toEqual([expect.objectContaining({ to: 'sole@ejemplo.com' })]);
    delete ctx.__props.EMAIL_SOLE;
  });

  it('historial: acepta pedidos largos (copia de seguridad)', () => {
    expect(get({ usuario: 'Sole', historial: '500' }).ok).toBe(true);
  });

  it('código de barras, azúcar y sodio: crea las columnas al guardar el primer dato', () => {
    let r = post({ action: 'addFood', usuario: 'Sole', alimento: { nombre: 'Leche en polvo', porcionBase: 30, kcal: 150, proteinas: 8, carbos: 11, grasas: 8, codigo: '0779000000001', azucar: 11, sodio: 120 } });
    const leche = r.data.alimentos.find(a => a.nombre === 'Leche en polvo');
    expect(leche).toMatchObject({ codigo: '0779000000001', azucar: 11, sodio: 120 });
    const enc = alim.getRange(3, 1, 1, 16).getValues()[0];
    expect(enc).toContain('Código de barras');
    expect(enc).toContain('Azúcares');
    expect(enc).toContain('Sodio (mg)');
    expect(r.data.alimentos.find(a => a.nombre === 'Banana')).toMatchObject({ azucar: null, sodio: null, codigo: '' });
    r = post({ action: 'updateFood', usuario: 'Sole', nombre: 'Banana', alimento: { porcionBase: 120, kcal: 107, proteinas: 1.3, carbos: 27.6, grasas: 0.4, fibra: 3.1, azucar: 14 } });
    expect(r.data.alimentos.find(a => a.nombre === 'Banana').azucar).toBe(14);
    expect(post({ action: 'addFood', usuario: 'Sole', alimento: { nombre: 'Z', porcionBase: 100, kcal: 1, codigo: '123' } }).error).toContain('entre 8 y 14');
  });

  it('hora de cada carga: se guarda en la columna L solo si está libre, se archiva y se limpia', () => {
    regIvan.set(11, 12, 'Notas');   // la columna L de Iván ya tiene otro uso: no se toca
    let r = post({ action: 'addEntry', usuario: 'Sole', comida: 'Desayuno', alimento: 'Banana', cantidad: 120, hora: '08:15' });
    expect(regSole.get(11, 12)).toBe('Hora');
    expect(r.data.registros.find(x => x.alimento === 'Banana' && x.comida === 'Desayuno').hora).toBe('08:15');
    r = post({ action: 'addEntry', usuario: 'Ivan', comida: 'Cena', alimento: 'Huevo entero', cantidad: 50, hora: '21:30' });
    expect(r.data.registros.every(x => x.hora === '')).toBe(true);
    expect(regIvan.get(11, 12)).toBe('Notas');

    delete hojas.Historial;
    ctx.archivarDia();
    const filas = hojas.Historial.getRange(2, 1, hojas.Historial.getLastRow() - 1, 11).getValues();
    expect(filas.some(f => f[1] === 'Sole' && f[3] === 'Banana' && f[10] === '08:15')).toBe(true);
    expect(get({ usuario: 'Sole', historial: '7' }).data.dias[0].registros.some(x => x.hora === '08:15')).toBe(true);

    ctx.limpiarRegistrosDiarios();
    expect(regSole.get(12, 12)).toBe('');
    expect(regIvan.get(11, 12)).toBe('Notas');
  });

  it('gemini: elige el Flash estable más nuevo, manda la foto y limpia la respuesta (sin lock ni escrituras)', () => {
    expect(post({ action: 'analizarComida', usuario: 'Sole', texto: 'x' }).error).toContain('GEMINI_API_KEY');
    ctx.__props.GEMINI_API_KEY = 'k';
    const lista = { alimentos: [
      { alimento: 'Huevo revuelto', gramos: 100, kcal: 150, proteinas: 12.34, carbos: 1, grasas: 11, fibra: 0 },
      { alimento: 'Nada', gramos: 0, kcal: 10, proteinas: 0, carbos: 0, grasas: 0, fibra: 0 }
    ] };
    ctx.__gemini = { codigo: 200, cuerpo: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(lista) }] } }] }) };
    const filasAntes = leerComidas().filter(Boolean).length;
    const r = post({ action: 'analizarComida', usuario: 'Sole', imagen: 'QUJD', mimeType: 'image/jpeg', texto: 'almuerzo' });
    expect(r.ok).toBe(true);
    expect(r.data.modelo).toBe('gemini-2.5-flash');
    expect(r.data.alimentos).toEqual([{ alimento: 'Huevo revuelto', gramos: 100, kcal: 150, proteinas: 12.3, carbos: 1, grasas: 11, fibra: 0 }]);
    const llamada = ctx.__fetches[ctx.__fetches.length - 1];
    expect(llamada.url).toContain('models/gemini-2.5-flash:generateContent');
    expect(llamada.opt.headers['x-goog-api-key']).toBe('k');
    const cuerpo = JSON.parse(llamada.opt.payload);
    expect(cuerpo.contents[0].parts[0]).toEqual({ inline_data: { mime_type: 'image/jpeg', data: 'QUJD' } });
    expect(cuerpo.generationConfig.responseMimeType).toBe('application/json');
    expect(leerComidas().filter(Boolean).length).toBe(filasAntes);

    ctx.__gemini = { codigo: 429, cuerpo: '{}' };
    expect(post({ action: 'analizarComida', usuario: 'Sole', texto: 'x' }).error).toContain('límite');
    ctx.__props.GEMINI_MODELO = 'models/gemini-otro';
    ctx.__gemini = { codigo: 400, cuerpo: JSON.stringify({ error: { message: 'mal' } }) };
    expect(post({ action: 'analizarComida', usuario: 'Sole', texto: 'x' }).error).toBe('Gemini respondió 400: mal');
    expect(ctx.__fetches[ctx.__fetches.length - 1].url).toContain('models/gemini-otro:');
    expect(post({ action: 'analizarComida', usuario: 'Sole' }).error).toContain('foto o una descripción');
    delete ctx.__props.GEMINI_MODELO;
    delete ctx.__props.GEMINI_API_KEY;
  });

  it('días pasados: cargar, corregir y borrar en Historial sin romper el cierre diario', () => {
    const ayer = ctx.fechaArgentina(24);
    const hace3 = ctx.fechaArgentina(72);
    delete hojas.Historial;
    expect(post({ action: 'addPastEntry', usuario: 'Sole', fecha: ctx.fechaArgentina(0), comida: 'Cena', alimento: 'Banana', cantidad: 120 }).error).toContain('pantalla principal');
    expect(post({ action: 'addPastEntry', usuario: 'Sole', fecha: ctx.fechaArgentina(24 * 90), comida: 'Cena', alimento: 'Banana', cantidad: 120 }).error).toContain('62');
    expect(post({ action: 'addPastEntry', usuario: 'Sole', fecha: hace3, comida: 'Cena', alimento: 'Nada', cantidad: 1 }).error).toContain('No se encontró');

    let r = post({ action: 'addPastEntry', usuario: 'Sole', fecha: hace3, comida: 'Cena', alimento: 'Banana', cantidad: 240 });
    let dia = r.data.dias.find(d => d.fecha === hace3);
    expect(dia.registros).toHaveLength(1);
    const reg = dia.registros[0];
    expect(reg).toMatchObject({ comida: 'Cena', alimento: 'Banana', cantidad: 240 });
    expect(reg.kcal).toBeCloseTo(214, 0);   // 2 porciones de 107
    expect(hojas.Historial.get(1, 12)).toBe('Origen');

    // Otro teléfono no puede corregir una fila que ya no es la que vio
    expect(post({ action: 'updatePastEntry', usuario: 'Sole', fila: reg.fila, esperado: { fecha: hace3, alimento: 'Otra' }, cantidad: 60 }).error).toContain('cambió');
    expect(post({ action: 'updatePastEntry', usuario: 'Ivan', fila: reg.fila, esperado: { fecha: hace3, alimento: 'Banana' }, cantidad: 60 }).error).toContain('cambió');
    r = post({ action: 'updatePastEntry', usuario: 'Sole', fila: reg.fila, esperado: { fecha: hace3, alimento: 'Banana' }, cantidad: 120, comida: 'Merienda' });
    dia = r.data.dias.find(d => d.fecha === hace3);
    expect(dia.registros[0]).toMatchObject({ comida: 'Merienda', cantidad: 120 });
    expect(dia.kcal).toBeCloseTo(107, 0);

    // Una fila cargada desde la app para el día que va a cerrar no hace que el cierre se lo saltee
    post({ action: 'addPastEntry', usuario: 'Sole', fecha: ayer, comida: 'Cena', alimento: 'Banana', cantidad: 120 });
    const cierre = ctx.fechaArgentina(6);
    const h = hojas.Historial;
    const n = h.getLastRow() + 1;
    [cierre, 'Sole', 'Cena', 'Banana', 120, 107, 1, 27, 0, 3, '', 'app'].forEach((v, i) => h.set(n, i + 1, v));
    post({ action: 'addEntry', usuario: 'Sole', comida: 'Almuerzo', alimento: 'Huevo entero', cantidad: 50 });
    ctx.archivarDia();
    const filas = h.getRange(2, 1, h.getLastRow() - 1, 12).getValues();
    expect(filas.some(f => f[0] === cierre && f[1] === 'Sole' && f[3] === 'Huevo entero' && f[11] !== 'app')).toBe(true);
    // y no se archiva dos veces
    const total = h.getLastRow();
    ctx.archivarDia();
    expect(h.getLastRow()).toBe(total);

    r = post({ action: 'deletePastEntry', usuario: 'Sole', fila: reg.fila, esperado: { fecha: hace3, alimento: 'Banana' } });
    expect(r.data.dias.find(d => d.fecha === hace3)).toBeUndefined();
    expect(r.data.dias.find(d => d.fecha === ayer).registros.some(x => x.alimento === 'Banana')).toBe(true);
  });

  it('resumen semanal: promedios, días en meta, peso, mejor/peor día y desafío', () => {
    const semana = ctx.semanaAnterior();
    const lunes = new Date(semana.desde + 'T12:00:00');
    expect(lunes.getDay()).toBe(1);
    expect((new Date(semana.hasta + 'T12:00:00') - lunes) / 86400000).toBe(6);

    delete hojas.Historial;
    const h = ctx.getHistorialSheet();
    const dia = (i) => ctx.Utilities.formatDate(new Date(lunes.getTime() + i * 86400000), 'America/Argentina/Buenos_Aires');
    let fila = 2;
    const poner = (fecha, usuario, kcal, prot) => { [fecha, usuario, 'Almuerzo', 'X', 100, kcal, prot, 100, 50, 10].forEach((v, c) => h.set(fila, c + 1, v)); fila++; };
    // Sole (meta 1850/140 de la planilla simulada): 3 en meta, 1 pasado de calorías
    poner(dia(0), 'Sole', 1800, 150); poner(dia(1), 'Sole', 1700, 145); poner(dia(2), 'Sole', 1900, 160); poner(dia(3), 'Sole', 2400, 120);
    poner(dia(1), 'Ivan', 1800, 200);
    poner(ctx.fechaArgentina(0), 'Sole', 9999, 999);   // hoy: fuera de la semana
    delete hojas.Peso;
    const pe = ctx.hojaConEncabezados('Peso', ['Fecha', 'Usuario', 'Peso (kg)']);
    [[dia(-3), 'Sole', 70.4], [dia(5), 'Sole', 69.9]].forEach((v, i) => v.forEach((x, c) => pe.set(i + 2, c + 1, x)));

    const meta = ctx.getHistorial('Sole', 7).meta;
    const datos = { Sole: ctx.datosSemana('Sole', semana), Ivan: ctx.datosSemana('Ivan', semana) };
    expect(datos.Sole.dias).toHaveLength(4);
    const m = ctx.mensajeSemanal('Sole', semana, datos);
    expect(m.asunto).toContain('semana del ' + semana.desde.slice(8, 10) + '/' + semana.desde.slice(5, 7));
    expect(m.cuerpo).toContain('Días cargados: 4 de 7');
    const enMeta = [[1800, 150], [1700, 145], [1900, 160], [2400, 120]].filter(([k, p]) => p >= meta.proteinas && k <= meta.kcal * 1.1).length;
    expect(m.cuerpo).toContain('Días en meta: ' + enMeta);
    expect(m.cuerpo).toContain('Calorías promedio: 1.950');
    expect(m.cuerpo).toContain('Peso: 69,9 kg (−0,5 kg)');
    expect(m.cuerpo).toContain('Para mejorar: jueves');
    expect(m.cuerpo).toContain('Desafío: Sole ' + enMeta + ' – ');
    expect(ctx.mensajeSemanal('Ivan', semana, { Ivan: { meta, dias: [], pesos: [] }, Sole: datos.Sole }).cuerpo).toContain('no tuvo días cargados');

    ctx.__props.EMAIL_SOLE = 'sole@ejemplo.com';
    ctx.MailApp.enviados.length = 0;
    ctx.enviarResumenesSemanales();
    expect(ctx.MailApp.enviados.map(e => e.to)).toEqual(['sole@ejemplo.com']);
    delete ctx.__props.EMAIL_SOLE;
  });

  it('respaldo: copia la planilla en su carpeta y guarda solo las últimas 8', () => {
    const r1 = ctx.hacerRespaldo();
    expect(r1.copia).toBe('Registro Comidas - copia ' + ctx.fechaArgentina(0));
    const carpeta = ctx.__drive.carpetas[0];
    expect(carpeta.nombre).toBe('DailyRegister - Copias');
    expect(ctx.__props.CARPETA_COPIAS_ID).toBe(carpeta.id);
    // otro archivo en la carpeta: la rotación no lo toca
    carpeta.archivos.push({ nombre: 'otra cosa', creado: 0, papelera: false, getName() { return this.nombre; }, getDateCreated() { return new Date(0); }, setTrashed(v) { this.papelera = v; } });
    for (let i = 0; i < 9; i++) ctx.hacerRespaldo();
    const vivas = carpeta.archivos.filter(f => !f.papelera && f.nombre.startsWith('Registro Comidas - copia'));
    expect(vivas).toHaveLength(8);
    expect(carpeta.archivos.filter(f => f.papelera).map(f => f.creado)).toEqual([1, 2]);   // las dos más viejas
    expect(carpeta.archivos.find(f => f.nombre === 'otra cosa').papelera).toBe(false);
    expect(ctx.__drive.carpetas).toHaveLength(1);
    // si la carpeta se borró, se crea otra
    carpeta.borrada = true;
    ctx.hacerRespaldo();
    expect(ctx.__drive.carpetas).toHaveLength(2);
  });

  it('clave: sin CLAVE_APP configurada no responde; con clave se exige en GET y POST', () => {
    delete ctx.__props.CLAVE_APP;
    expect(get({ usuario: 'Sole' }).error).toContain('Falta configurar CLAVE_APP');
    expect(post({ action: 'addEntry', usuario: 'Sole', comida: 'Cena', alimento: 'Banana', cantidad: 120 }).error).toContain('Falta configurar CLAVE_APP');
    expect(post({ action: 'analizarComida', usuario: 'Sole', texto: 'x' }).error).toContain('Falta configurar CLAVE_APP');
    ctx.__props.CLAVE_APP = 'secreta';
    expect(get({ usuario: 'Sole', clave: '' }).error).toBe('CLAVE_INVALIDA');
    expect(get({ usuario: 'Sole' }).error).toBe('CLAVE_INVALIDA');   // la de las pruebas ya no sirve
    expect(get({ usuario: 'Sole', clave: 'secreta' }).ok).toBe(true);
    const r = post({ action: 'addEntry', usuario: 'Sole', comida: 'Cena', alimento: 'Banana', cantidad: 120, clave: 'otra' });
    expect(r.error).toBe('CLAVE_INVALIDA');
    expect(leerComidas()).not.toContain('Cena');
    expect(post({ action: 'addEntry', usuario: 'Sole', comida: 'Cena', alimento: 'Banana', cantidad: 120, clave: 'secreta' }).ok).toBe(true);
    ctx.__props.CLAVE_APP = 'prueba';
  });

  it('nada de lo que llega se guarda como fórmula, y se rechazan cantidades absurdas', () => {
    let r = post({ action: 'addFood', usuario: 'Sole', alimento: { nombre: '=IMPORTXML("http://x";"//a")', estado: '+cmd', medidaCasera: '@x', porcionBase: 100, kcal: 10 } });
    expect(r.ok).toBe(true);
    const enTabla = alim.getRange(1, 1, alim.getLastRow(), 16).getValues().flat().filter(v => typeof v === 'string');
    expect(enTabla).toContain("'=IMPORTXML(\"http://x\";\"//a\")");
    expect(enTabla).toContain("'+cmd");
    expect(enTabla).toContain("'@x");
    expect(enTabla.some(v => /^[=+@]/.test(v))).toBe(false);

    post({ action: 'addEntry', usuario: 'Sole', comida: '=1+1', alimento: '-2+3', cantidad: 50 });
    const col = (c) => regSole.getRange(12, c, 40, 1).getValues().map(x => x[0]);
    expect(col(2)).toContain("'=1+1");
    expect(col(3)).toContain("'-2+3");
    r = post({ action: 'addManualDish', usuario: 'Sole', comida: 'Cena', nombrePlato: '=HYPERLINK("x")', kcal: 100, proteinas: 10, carbos: 10, grasas: 1 });
    expect(r.ok).toBe(true);
    expect(col(3)).toContain("'=HYPERLINK(\"x\")");

    expect(post({ action: 'addEntry', usuario: 'Sole', comida: 'Cena', alimento: 'Banana', cantidad: -5 }).error).toContain('cantidad');
    expect(post({ action: 'addEntry', usuario: 'Sole', comida: 'Cena', alimento: 'Banana', cantidad: 'abc' }).error).toContain('cantidad');
    expect(post({ action: 'addEntry', usuario: 'Sole', comida: 'Cena', alimento: '', cantidad: 5 }).error).toContain('alimento');
    expect(post({ action: 'addManualDish', usuario: 'Sole', comida: 'Cena', nombrePlato: 'X', kcal: -100 }).error).toContain('kcal');
    expect(post({ action: 'addFood', usuario: 'Sole', alimento: { nombre: 'x'.repeat(101), porcionBase: 100, kcal: 1 } }).error).toContain('largo');
  });
});

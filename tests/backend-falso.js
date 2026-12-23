// Backend falso en memoria que imita al Apps Script (no toca la planilla real):
// filas desde la 12, borrar vacía la fila, cargar usa la primera vacía, los guardados (salvo plato manual
// y alimento nuevo) no devuelven la Tabla de Alimentos, clave opcional, historial y peso.

export function isoHace(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function crearBackend() {
  const b = {
    alimentos: [
      { nombre: 'Huevo entero', estado: 'crudo', categoria: 'Huevos', porcionBase: 50, medidaCasera: '1 unidad', kcal: 155, proteinas: 13, carbos: 1, grasas: 11 },
      { nombre: 'Banana', estado: 'cruda', categoria: 'Frutas', porcionBase: 120, medidaCasera: '1 mediana', kcal: 89, proteinas: 1, carbos: 23, grasas: 0 },
      { nombre: 'Arroz blanco', estado: 'cocido', categoria: 'Cereales', porcionBase: 100, medidaCasera: '', kcal: 130, proteinas: 3, carbos: 28, grasas: 0 },
      { nombre: 'Café con leche descremada', estado: 'preparado', categoria: 'Bebidas', porcionBase: 200, medidaCasera: '1 taza', kcal: 40, proteinas: 3, carbos: 5, grasas: 0 },
      { nombre: 'Yogur "light" <b>x</b>', estado: 'x', categoria: 'Lácteos', porcionBase: 100, medidaCasera: '1 pote', kcal: 50, proteinas: 4, carbos: 6, grasas: 1 },
      // Celdas tomadas como fecha en la planilla (milisegundos) y alimento marcado inválido por el script
      { nombre: 'Café cortado', estado: 'preparado', categoria: 'Bebidas', porcionBase: 250, medidaCasera: '1 taza grande', kcal: 48, proteinas: 1770174000000, carbos: 1770346800000, grasas: 0 },
      { nombre: 'Te con leche', estado: 'preparado', categoria: 'Bebidas', porcionBase: 250, medidaCasera: '1 taza', kcal: 30, proteinas: 0, carbos: 0, grasas: 0, invalido: true, camposInvalidos: ['proteínas'] }
    ],
    filas: [
      { comida: 'Desayuno', alimento: 'Huevo entero', cantidad: 100 },
      { comida: 'Desayuno', alimento: 'Banana', cantidad: 120 },
      { comida: 'Almuerzo', alimento: 'Arroz blanco', cantidad: 200 }
    ],
    meta: { kcal: 1850, proteinas: 140, carbos: 192, grasas: 58, fibra: 28 },
    pesos: [{ fecha: isoHace(9), peso: 73.4 }, { fecha: isoHace(5), peso: 73.0 }, { fecha: isoHace(1), peso: 72.6 }],
    historial: [
      { fecha: isoHace(1), kcal: 1900, proteinas: 150, carbos: 200, grasas: 60, fibra: 20, registros: [
        { comida: 'Desayuno', alimento: 'Huevo entero', cantidad: 100, kcal: 310, proteinas: 26, carbos: 2, grasas: 22, fibra: 0 },
        { comida: 'Desayuno', alimento: 'Café cortado', cantidad: 250, kcal: 48, proteinas: 0, carbos: 0, grasas: 0, fibra: 0 },
        { comida: 'Merienda', alimento: 'Banana', cantidad: 120, kcal: 89, proteinas: 1, carbos: 23, grasas: 0, fibra: 3 },
        { comida: 'Cena', alimento: 'Pizza <script>', cantidad: 300, kcal: 800, proteinas: 30, carbos: 90, grasas: 30, fibra: 4 }
      ] },
      { fecha: isoHace(2), kcal: 1700, proteinas: 145, carbos: 180, grasas: 50, fibra: 25, registros: [] },
      { fecha: isoHace(3), kcal: 2100, proteinas: 100, carbos: 250, grasas: 70, fibra: 18, registros: [] }
    ],
    online: true,
    claveRequerida: null,
    metasSonFormulas: false,
    posts: [],
    gets: []
  };

  b.vivas = () => b.filas.filter(Boolean);

  function macros(f) {
    const a = b.alimentos.find(x => x.nombre === f.alimento);
    const k = f.cantidad / a.porcionBase;
    return { kcal: a.kcal * k, proteinas: a.proteinas * k, carbos: a.carbos * k, grasas: a.grasas * k, fibra: 0 };
  }

  function datos(conAlimentos) {
    const registros = [];
    b.filas.forEach((f, i) => { if (f) registros.push({ ...f, rowIndex: 12 + i, ...macros(f) }); });
    const consumido = registros.reduce((s, r) => ({
      kcal: s.kcal + r.kcal, proteinas: s.proteinas + r.proteinas, carbos: s.carbos + r.carbos, grasas: s.grasas + r.grasas, fibra: 0
    }), { kcal: 0, proteinas: 0, carbos: 0, grasas: 0, fibra: 0 });
    const d = { usuario: 'Sole', registros, resumen: { consumido, meta: { ...b.meta } } };
    if (conAlimentos) d.alimentos = b.alimentos;
    return d;
  }

  const primeraVacia = () => { const i = b.filas.findIndex(f => !f); return i === -1 ? b.filas.length : i; };
  const resp = (obj) => ({ json: async () => obj });

  function post(p) {
    if (b.claveRequerida && p.clave !== b.claveRequerida) return { ok: false, error: 'CLAVE_INVALIDA' };
    b.posts.push(p);
    const fila = (p.rowIndex || 0) - 12;
    switch (p.action) {
      case 'addEntry':
        b.filas[primeraVacia()] = { comida: p.comida, alimento: p.alimento, cantidad: p.cantidad };
        break;
      case 'addManualDish':
        if (!b.alimentos.some(a => a.nombre === p.nombrePlato)) {
          b.alimentos.push({ nombre: p.nombrePlato, estado: 'Plato completo', porcionBase: 1, medidaCasera: '1 plato / porción', kcal: p.kcal, proteinas: p.proteinas, carbos: p.carbos, grasas: p.grasas });
        }
        b.filas[primeraVacia()] = { comida: p.comida, alimento: p.nombrePlato, cantidad: 1 };
        break;
      case 'deleteEntry':
        b.filas[fila] = null;
        break;
      case 'updateEntry':
        if (!b.filas[fila]) return { ok: false, error: 'Ese registro ya no existe.' };
        b.filas[fila].cantidad = p.cantidad;
        if (p.comida) b.filas[fila].comida = p.comida;
        break;
      case 'addWeight':
        b.pesos = b.pesos.filter(x => x.fecha !== isoHace(0)).concat([{ fecha: isoHace(0), peso: p.peso }]);
        return { ok: true, data: { usuario: p.usuario, pesos: b.pesos } };
      case 'setGoals':
        if (b.metasSonFormulas) return { ok: false, error: 'Las metas se calculan con fórmulas en la pestaña "Registro Sole": cambialas ahí.' };
        Object.assign(b.meta, p.metas);
        break;
      case 'addPastEntry': {
        let d = b.historial.find(x => x.fecha === p.fecha);
        if (!d) { d = { fecha: p.fecha, kcal: 0, proteinas: 0, carbos: 0, grasas: 0, fibra: 0, registros: [] }; b.historial.push(d); b.historial.sort((x, y) => y.fecha.localeCompare(x.fecha)); }
        const a = b.alimentos.find(x => x.nombre === p.alimento);
        const f = p.cantidad / (a.porcionBase || 100);
        const r = { fila: 1000 + b.posts.length, comida: p.comida, alimento: p.alimento, cantidad: p.cantidad, kcal: a.kcal * f, proteinas: a.proteinas * f, carbos: a.carbos * f, grasas: a.grasas * f, fibra: 0 };
        d.registros.push(r);
        d.kcal += r.kcal;
        return { ok: true, data: { usuario: p.usuario, meta: b.meta, dias: b.historial } };
      }
      case 'updatePastEntry':
      case 'deletePastEntry': {
        const d = b.historial.find(x => x.fecha === p.esperado.fecha);
        const i = d ? d.registros.findIndex(r => r.fila === p.fila && r.alimento === p.esperado.alimento) : -1;
        if (i === -1) return { ok: false, error: 'Ese registro cambió. Actualizá la pantalla.' };
        if (p.action === 'deletePastEntry') d.registros.splice(i, 1);
        else d.registros[i].cantidad = p.cantidad;
        return { ok: true, data: { usuario: p.usuario, meta: b.meta, dias: b.historial } };
      }
      case 'analizarComida':
        // Gemini simulado: no escribe nada en la planilla
        return { ok: true, data: { modelo: 'falso', alimentos: [
          { alimento: 'Tostada con queso crema', gramos: 60, kcal: 180, proteinas: 6, carbos: 24, grasas: 7, fibra: 1 },
          { alimento: 'Huevo entero', gramos: 100, kcal: 155, proteinas: 13, carbos: 1, grasas: 11, fibra: 0 }
        ] } };
      case 'addFood':
        b.alimentos.push({ ...p.alimento });
        break;
      case 'updateFood': {
        const a = b.alimentos.find(x => x.nombre === p.nombre);
        if (!a) return { ok: false, error: 'No se encontró "' + p.nombre + '" en la tabla.' };
        Object.assign(a, p.alimento, { nombre: p.nombre });
        break;
      }
      default:
        return { ok: false, error: 'Acción no reconocida: ' + p.action };
    }
    return { ok: true, data: datos(['addManualDish', 'addFood', 'updateFood'].includes(p.action)) };
  }

  function get(u) {
    b.gets.push(u.searchParams.toString());
    if (b.claveRequerida && u.searchParams.get('clave') !== b.claveRequerida) return { ok: false, error: 'CLAVE_INVALIDA' };
    if (u.searchParams.get('peso')) return { ok: true, data: { usuario: u.searchParams.get('usuario'), pesos: b.pesos } };
    if (u.searchParams.get('historial')) return { ok: true, data: { usuario: u.searchParams.get('usuario'), meta: b.meta, dias: b.historial } };
    return { ok: true, data: datos(true) };
  }

  function openFoodFacts(url) {
    if (url.includes('/7790000000001.json')) {
      return { status: 1, product: { product_name: 'Yogur bebible', brands: 'Marca X, Otra', serving_size: '200 ml', nutriments: { 'energy-kcal_100g': 62.4, proteins_100g: 3.1, carbohydrates_100g: 9.87, fat_100g: 1.2, fiber_100g: 0 } } };
    }
    return { status: 0 };
  }

  b.fetch = async (url, opts) => {
    await new Promise(r => setTimeout(r, 20));
    if (url.startsWith('https://world.openfoodfacts.org/')) return resp(openFoodFacts(url));
    if (!b.online) throw new TypeError('Failed to fetch');
    if (opts && opts.method === 'POST') return resp(post(JSON.parse(opts.body)));
    return resp(get(new URL(url)));
  };

  return b;
}

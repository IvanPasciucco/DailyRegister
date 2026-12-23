// Funciones puras de src/lib y cálculos de alimentos
import { describe, it, expect, beforeEach } from 'vitest';
import { esc, fmtNum, fmtKg, leerNumero, normalizarTexto } from '../src/lib/texto.js';
import { comidaPorHora, fechaLarga, isoDe } from '../src/lib/fechas.js';
import { estado } from '../src/estado.js';
import { buscarAlimentos, camposInvalidos, macrosDe, sugerenciasProteina } from '../src/servicios/alimentos.js';

describe('texto', () => {
  it('escapa HTML', () => {
    expect(esc('<b>"x" & \'y\'</b>')).toBe('&lt;b&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/b&gt;');
  });
  it('formatea números como en Argentina', () => {
    expect(fmtNum(1850.4)).toBe('1.850');
    expect(fmtKg(72.55)).toBe('72,6');
  });
  it('lee números con coma o punto', () => {
    expect(leerNumero('72,5')).toBe(72.5);
    expect(leerNumero('72.5')).toBe(72.5);
    expect(leerNumero('abc')).toBeNaN();
  });
  it('normaliza acentos y mayúsculas', () => {
    expect(normalizarTexto('  Café CON Leché ')).toBe('cafe con leche');
  });
});

describe('fechas', () => {
  it('arma fechas sin depender del navegador', () => {
    expect(isoDe(new Date(2026, 11, 22))).toBe('2026-12-22');
    expect(fechaLarga('2026-12-22')).toBe('mar 22/12');
  });
  it('elige la comida según la hora', () => {
    const a = (h, m) => comidaPorHora(new Date(2026, 0, 1, h, m));
    expect(a(8, 0)).toBe('Desayuno');
    expect(a(11, 30)).toBe('Almuerzo');
    expect(a(17, 0)).toBe('Merienda');
    expect(a(21, 0)).toBe('Cena');
    expect(a(3, 0)).toBe('Cena');
  });
});

describe('alimentos', () => {
  beforeEach(() => {
    localStorage.clear();
    estado.usuario = 'Sole';
    estado.alimentos = [
      { nombre: 'Pechuga de pollo', estado: 'cocida', porcionBase: 100, medidaCasera: '', kcal: 165, proteinas: 31, carbos: 0, grasas: 3.6 },
      { nombre: 'Huevo entero', estado: 'crudo', porcionBase: 50, medidaCasera: '1 unidad', kcal: 78, proteinas: 6.5, carbos: 0.5, grasas: 5.5 },
      { nombre: 'Café cortado', estado: 'preparado', porcionBase: 250, medidaCasera: '', kcal: 48, proteinas: 1770174000000, carbos: 0, grasas: 0 }
    ];
  });

  it('detecta valores imposibles (celdas tomadas como fecha)', () => {
    expect(camposInvalidos(estado.alimentos[2])).toEqual(['proteínas']);
    expect(camposInvalidos(estado.alimentos[0])).toEqual([]);
  });

  it('calcula macros por cantidad', () => {
    expect(macrosDe(estado.alimentos[0], 200)).toEqual({ kcal: 330, proteinas: 62, carbos: 0, grasas: 7.2 });
  });

  it('busca por palabras en cualquier orden', () => {
    expect(buscarAlimentos('pollo cocida').map(a => a.nombre)).toEqual(['Pechuga de pollo']);
    expect(buscarAlimentos('')).toEqual([]);
  });

  it('sugiere porciones normales (no las que cubrirían toda la proteína) y nunca alimentos inválidos', () => {
    estado.alimentos.push({ nombre: 'Atún al natural', estado: 'escurrido', porcionBase: 120, medidaCasera: '1 lata chica', kcal: 130, proteinas: 28, carbos: 0, grasas: 1 });
    // Faltan 60 g: igual se propone 1 lata, no 2,5
    const s = sugerenciasProteina({ kcal: 800, proteinas: 80 }, { kcal: 1850, proteinas: 140 }, 'Almuerzo');
    expect(s.map(o => o.a.nombre)).toEqual(['Atún al natural', 'Pechuga de pollo']);
    expect(s[0]).toMatchObject({ modo: 'u', valor: 1, texto: '1 lata chica' });
    expect(s[1].texto).toBe('100g');
    expect(sugerenciasProteina({ kcal: 800, proteinas: 135 }, { kcal: 1850, proteinas: 140 })).toEqual([]);
  });

  it('las unidades chicas van de a 2 y se respeta lo que cada uno suele comer', async () => {
    const { porcionHabitual } = await import('../src/servicios/alimentos.js');
    const huevo = estado.alimentos[1];
    expect(porcionHabitual(huevo, null)).toMatchObject({ modo: 'u', valor: 2 });
    expect(porcionHabitual(huevo, { modo: 'u', valor: 3 })).toMatchObject({ valor: 3 });
    expect(porcionHabitual(huevo, { modo: 'u', valor: 8 })).toMatchObject({ valor: 3 });
    expect(porcionHabitual(estado.alimentos[0], { modo: 'g', valor: 180 })).toMatchObject({ modo: 'g', valor: 180 });
    expect(porcionHabitual(estado.alimentos[0], { modo: 'g', valor: 600 })).toMatchObject({ valor: 250 });
  });

  it('plural de medidas caseras', async () => {
    const { pluralMedida } = await import('../src/servicios/alimentos.js');
    expect(pluralMedida('lata chica')).toBe('latas chicas');
    expect(pluralMedida('clara')).toBe('claras');
    expect(pluralMedida('rebanada de pan lactal')).toBe('rebanadas de pan lactal');
    expect(pluralMedida('taza grande (250 ml)')).toBe('tazas grandes (250 ml)');
    expect(pluralMedida('nuez')).toBe('nueces');
  });

  it('prioriza lo que se suele comer en esa comida', () => {
    estado.historial = { usuario: 'Sole', dias: [{ fecha: '2026-12-01', registros: [{ comida: 'Desayuno', alimento: 'Huevo entero' }] }] };
    const s = sugerenciasProteina({ kcal: 800, proteinas: 80 }, { kcal: 1850, proteinas: 140 }, 'Desayuno');
    expect(s[0].a.nombre).toBe('Huevo entero');
    expect(s[0].texto).toBe('2 unidades');
    estado.historial = null;
  });
});

describe('mejoras v6', () => {
  it('lee el CSV de Gemini: con bloque de código, encabezado, coma decimal y filas malas', async () => {
    const { leerCsvComida } = await import('../src/componentes/importarFoto.js');
    const r = leerCsvComida('```csv\nalimento;gramos;kcal;proteinas;carbos;grasas;fibra\nPollo;150;248;46,5;0;5;0\nArroz;120;156;3;34;0\nmal;x;y\n```');
    expect(r.filas).toEqual([
      { nombre: 'Pollo', gramos: 150, kcal: 248, proteinas: 46.5, carbos: 0, grasas: 5, fibra: 0 },
      { nombre: 'Arroz', gramos: 120, kcal: 156, proteinas: 3, carbos: 34, grasas: 0, fibra: 0 }
    ]);
    expect(r.errores.length).toBe(1);
    expect(leerCsvComida('Pollo,150,248.5,46,0,5').filas[0].kcal).toBe(248.5);
  });

  it('foto: cada fila se resuelve por gramos (tabla, nuevo o variante si el nombre es un plato)', async () => {
    const { resolverFila } = await import('../src/componentes/importarFoto.js');
    const fila = { nombre: 'Cerdo al horno', gramos: 120, kcal: 240, proteinas: 32, carbos: 0, grasas: 12, fibra: 0 };
    expect(resolverFila(fila, [])).toMatchObject({ nombre: 'Cerdo al horno', crear: { porcionBase: 120, kcal: 240 }, macros: { kcal: 240 } });
    const tabla = [{ nombre: 'Cerdo al horno', estado: 'x', porcionBase: 100, kcal: 250, proteinas: 27, carbos: 0, grasas: 15 }];
    expect(resolverFila(fila, tabla)).toMatchObject({ crear: null, macros: { kcal: 300 } });
    const plato = [{ nombre: 'Cerdo al horno', estado: 'Plato completo', porcionBase: 1, kcal: 500, proteinas: 30, carbos: 10, grasas: 20 }];
    expect(resolverFila(fila, plato)).toMatchObject({ nombre: 'Cerdo al horno (foto)', crear: { porcionBase: 120 } });
  });

  it('proyección de peso: ritmo semanal y fecha estimada', async () => {
    const { proyeccion } = await import('../src/servicios/peso.js');
    const hoy = new Date(2026, 11, 23, 12);
    const pesos = [0, 7, 14, 21].map(d => ({ fecha: isoDe(new Date(2026, 11, 2 + d)), peso: 80 - d / 14 }));   // −0,5 kg/semana
    const p = proyeccion(pesos, 77, hoy);
    expect(p.porSemana).toBeCloseTo(-0.5, 2);
    expect(p.semanas).toBeCloseTo(3, 1);
    expect(proyeccion(pesos, 82, hoy).semanas).toBeNull();      // va para el otro lado
    expect(proyeccion(pesos.slice(0, 2), 77, hoy)).toBeNull();  // pocas mediciones
  });

  it('estadísticas del mes y semana del desafío', async () => {
    const { estadisticas, periodoSemana } = await import('../src/componentes/progresoMes.js');
    const dias = [
      { fecha: '2026-12-01', kcal: 1800, proteinas: 150 },
      { fecha: '2026-12-02', kcal: 1700, proteinas: 145 },
      { fecha: '2026-12-03', kcal: 2300, proteinas: 150 },
      { fecha: '2026-12-05', kcal: 1600, proteinas: 100 }
    ];
    const s = estadisticas(dias, { kcal: 1850, proteinas: 140 }, '2026-12-01', '2026-12-31');
    expect(s).toMatchObject({ dias: 4, enMeta: 2, conProt: 3, mejorRacha: 3, kcal: 1850 });
    expect(periodoSemana(new Date(2026, 11, 23))).toEqual({ desde: '2026-12-21', hasta: '2026-12-22', pasada: false });
    expect(periodoSemana(new Date(2026, 11, 21))).toEqual({ desde: '2026-12-14', hasta: '2026-12-20', pasada: true });
  });

  it('lista de compras: suma los planes sin duplicar', async () => {
    const { itemsDesdePlanes } = await import('../src/componentes/compras.js');
    const planes = [{ items: [{ nombre: 'Banana', gramos: 120 }] }, { items: [{ nombre: 'Banana', gramos: 240 }, { nombre: 'Atún', gramos: 120 }] }];
    let l = itemsDesdePlanes([{ texto: 'Yogur', hecho: false }], planes);
    expect(l.map(x => x.texto)).toEqual(['Yogur', 'Banana (360 g)', 'Atún (120 g)']);
    l = itemsDesdePlanes(l, [{ items: [{ nombre: 'Banana', gramos: 100 }] }]);
    expect(l.filter(x => x.texto.startsWith('Banana'))).toEqual([{ texto: 'Banana (100 g)', hecho: false }]);
  });

  it('CSV de respaldo con ; y coma decimal', async () => {
    const { aCsv } = await import('../src/componentes/respaldo.js');
    expect(aCsv(['A', 'B'], [['x;y', 1.25]])).toBe('\uFEFFA;B\r\n"x;y";1,25');
    expect(aCsv(['A'], [['=HYPERLINK("x")'], [-3]])).toBe('\uFEFFA\r\n"\'=HYPERLINK(""x"")"\r\n-3');
  });
});

describe('gasto real', () => {
  const hoy = new Date(2026, 11, 23, 12);
  const dia = (n) => isoDe(new Date(2026, 11, 23 - n));

  it('calcula el gasto con lo comido y la tendencia del peso, sin días a medio cargar', async () => {
    const { estimarGasto } = await import('../src/servicios/gasto.js');
    const dias = Array.from({ length: 20 }, (_, i) => ({ fecha: dia(i + 1), kcal: 1800 }))
      .concat([{ fecha: dia(21), kcal: 300 }]);                                  // día incompleto: no cuenta
    const pesos = [27, 20, 13, 6, 1].map(n => ({ fecha: dia(n), peso: 80 - (27 - n) * 0.3 / 7 }));   // −0,3 kg/sem
    const e = estimarGasto(dias, pesos, 1850, hoy);
    expect(e.listo).toBe(true);
    expect(e.diasComidos).toBe(20);
    expect(e.kgPorSemana).toBeCloseTo(-0.3, 2);
    expect(e.gasto).toBeCloseTo(1800 + 0.3 * 7700 / 7, 0);   // ≈ 2.130
  });

  it('pide más datos si no alcanza', async () => {
    const { estimarGasto } = await import('../src/servicios/gasto.js');
    const e = estimarGasto([{ fecha: dia(1), kcal: 1800 }], [{ fecha: dia(1), peso: 80 }], 1850, hoy);
    expect(e.listo).toBe(false);
    expect(e.faltan.join(' ')).toContain('13 días más');
    expect(e.faltan.join(' ')).toContain('3 pesos más');
  });

  it('meta por ritmo con límites, y metas ajustadas por carbohidratos', async () => {
    const { metaParaRitmo, ajustarMetas } = await import('../src/servicios/gasto.js');
    expect(metaParaRitmo(2300, -0.5)).toEqual({ meta: 1750, limitada: false });
    expect(metaParaRitmo(2130, -0.5)).toEqual({ meta: 1600, limitada: true });   // 25% de déficit como máximo
    expect(metaParaRitmo(2130, 0)).toEqual({ meta: 2130, limitada: false });
    expect(metaParaRitmo(1500, -0.5)).toEqual({ meta: 1200, limitada: true });
    expect(ajustarMetas({ kcal: 1850, proteinas: 140, carbos: 192, grasas: 58, fibra: 28 }, 1650))
      .toEqual({ kcal: 1650, proteinas: 140, carbos: 142, grasas: 58, fibra: 28 });
  });
});

describe('lo de siempre', () => {
  const hoy = new Date(2026, 11, 23, 9);
  const dia = (n) => isoDe(new Date(2026, 11, 23 - n));
  const desayuno = (n, extra = []) => ({ fecha: dia(n), registros: [
    { comida: 'Desayuno', alimento: 'Banana', cantidad: 120 },
    { comida: 'Almuerzo', alimento: 'Pechuga de pollo', cantidad: 200 },
    ...extra
  ] });

  it('toma lo que aparece en más de la mitad de los días, con la cantidad más repetida', async () => {
    const { loDeSiempre } = await import('../src/servicios/habitual.js');
    if (!estado.alimentos.some(a => a.nombre === 'Banana')) estado.alimentos.push({ nombre: 'Banana', estado: 'cruda', porcionBase: 120, medidaCasera: '1 mediana', kcal: 107, proteinas: 1.3, carbos: 27, grasas: 0.4 });
    const dias = [
      desayuno(1, [{ comida: 'Desayuno', alimento: 'Huevo entero', cantidad: 100 }]),
      desayuno(2, [{ comida: 'Desayuno', alimento: 'Huevo entero', cantidad: 100 }]),
      desayuno(3, [{ comida: 'Desayuno', alimento: 'Huevo entero', cantidad: 50 }]),
      desayuno(4),
      desayuno(5, [{ comida: 'Desayuno', alimento: 'Huevo entero', cantidad: 100 }]),
      { fecha: dia(6), registros: [{ comida: 'Desayuno', alimento: 'Pechuga de pollo', cantidad: 100 }] },
      { fecha: dia(40), registros: [{ comida: 'Desayuno', alimento: 'Pechuga de pollo', cantidad: 100 }] }   // fuera de las 4 semanas
    ];
    const r = loDeSiempre(dias, 'Desayuno', hoy);
    expect(r.map(x => [x.alimento, x.cantidad])).toEqual([['Banana', 120], ['Huevo entero', 100]]);
    expect(loDeSiempre(dias, 'Merienda', hoy)).toEqual([]);
    expect(loDeSiempre(dias.slice(0, 3), 'Desayuno', hoy)).toEqual([]);   // menos de 4 días
  });

  it('muestra la cantidad en medidas caseras cuando son unidades', async () => {
    const { textoCantidad } = await import('../src/servicios/habitual.js');
    const huevo = { porcionBase: 50, medidaCasera: '1 unidad' };
    expect(textoCantidad(huevo, 100)).toBe('2 unidades');
    expect(textoCantidad(huevo, 50)).toBe('1 unidad');
    expect(textoCantidad(huevo, 73)).toBe('73 g');
    expect(textoCantidad({ porcionBase: 100, medidaCasera: '' }, 200)).toBe('200 g');
  });
});

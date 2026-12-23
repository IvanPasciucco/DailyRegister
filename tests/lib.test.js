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

  it('prioriza lo que se suele comer en esa comida', () => {
    estado.historial = { usuario: 'Sole', dias: [{ fecha: '2026-12-01', registros: [{ comida: 'Desayuno', alimento: 'Huevo entero' }] }] };
    const s = sugerenciasProteina({ kcal: 800, proteinas: 80 }, { kcal: 1850, proteinas: 140 }, 'Desayuno');
    expect(s[0].a.nombre).toBe('Huevo entero');
    expect(s[0].texto).toBe('2 × unidad');
    estado.historial = null;
  });
});

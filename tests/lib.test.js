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

  it('sugiere porciones razonables y nunca alimentos inválidos', () => {
    const s = sugerenciasProteina({ kcal: 800, proteinas: 80 }, { kcal: 1850, proteinas: 140 });
    expect(s.map(o => o.a.nombre)).toEqual(['Pechuga de pollo', 'Huevo entero']);
    expect(s[0].texto).toBe('190g');
    // por unidad: como máximo 3
    expect(s[1].valor).toBeLessThanOrEqual(3);
    expect(sugerenciasProteina({ kcal: 800, proteinas: 135 }, { kcal: 1850, proteinas: 140 })).toEqual([]);
  });
});

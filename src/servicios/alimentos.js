// Tabla de Alimentos: validación, búsqueda, preferencias de uso y combos (guardados en el teléfono)
import { FAVORITOS, MAX_CHIPS } from '../config.js';
import { estado, emitir, historialDelUsuario } from '../estado.js';
import { leerJSON, guardarJSON } from '../lib/almacen.js';
import { normalizarTexto } from '../lib/texto.js';
import { comidaPorHora } from '../lib/fechas.js';

const CAMPOS = { kcal: 'calorías', proteinas: 'proteínas', carbos: 'carbos', grasas: 'grasas', fibra: 'fibra' };

export const buscarPorNombre = (nombre) => estado.alimentos.find(a => a.nombre === nombre);

// Alimento con datos imposibles en la planilla (ej. una celda tomada como fecha)
export function camposInvalidos(a) {
  if (!a) return [];
  if (a.invalido) return a.camposInvalidos && a.camposInvalidos.length ? a.camposInvalidos : ['algún valor'];
  return Object.keys(CAMPOS).filter(k => Math.abs(Number(a[k]) || 0) > 100000).map(k => CAMPOS[k]);
}

export const esValido = (a) => !!a && !camposInvalidos(a).length;

// Platos cargados a mano (porción = 1 plato): siempre por unidad
export const esPlato = (a) => !!a && a.porcionBase <= 1;

// Macros de una cantidad en gramos (o porciones si es un plato)
export function macrosDe(a, gramos) {
  const f = gramos / (a.porcionBase || 100);
  return { kcal: a.kcal * f, proteinas: a.proteinas * f, carbos: a.carbos * f, grasas: a.grasas * f };
}

// ---------- Preferencias por usuario: usos y última cantidad de cada alimento ----------

export const leerPrefs = () => leerJSON('prefs_' + estado.usuario, {});

export function registrarUso(nombre, modo, valor) {
  const prefs = leerPrefs();
  const e = prefs[nombre] || { usos: 0 };
  e.usos += 1;
  e.ultimo = Date.now();
  if (modo && valor > 0) {
    e.modo = modo;
    e.valor = valor;
  }
  prefs[nombre] = e;
  guardarJSON('prefs_' + estado.usuario, prefs);
  emitir('preferencias');
}

// Busca por palabras en cualquier orden ("leche cafe"), en nombre y estado.
// Primero lo que más usa cada uno, después lo que empieza con la primera palabra.
export function buscarAlimentos(texto, max = 12) {
  const palabras = normalizarTexto(texto).split(/\s+/).filter(Boolean);
  if (!palabras.length) return [];
  const prefs = leerPrefs();
  return estado.alimentos
    .map(a => ({ a, nom: normalizarTexto(a.nombre), todo: normalizarTexto(a.nombre + ' ' + a.estado) }))
    .filter(x => palabras.every(p => x.todo.includes(p)))
    .map(x => ({ ...x, puntos: ((prefs[x.a.nombre] && prefs[x.a.nombre].usos) || 0) * 10 + (x.nom.startsWith(palabras[0]) ? 5 : 0) }))
    .sort((p, q) => (q.puntos - p.puntos) || p.a.nombre.localeCompare(q.a.nombre, 'es'))
    .slice(0, max)
    .map(x => x.a);
}

function buscarFavorito(nombre) {
  const n = normalizarTexto(nombre);
  const lista = estado.alimentos;
  return lista.find(a => normalizarTexto(a.nombre) === n)
    || lista.find(a => normalizarTexto(a.nombre).startsWith(n))
    || lista.find(a => normalizarTexto(a.nombre).includes(n));
}

// Chips: primero lo que más usa cada uno (2+ veces), después los sugeridos por defecto
export function chipsFavoritos() {
  const prefs = leerPrefs();
  const masUsados = Object.keys(prefs)
    .filter(n => prefs[n].usos >= 2 && estado.alimentos.some(a => a.nombre === n))
    .sort((x, y) => (prefs[y].usos - prefs[x].usos) || ((prefs[y].ultimo || 0) - (prefs[x].ultimo || 0)))
    .map(n => ({ label: n, nombre: n }));
  const sugeridos = FAVORITOS
    .map(fav => {
      const a = buscarFavorito(fav);
      return a ? { label: fav, nombre: a.nombre } : null;
    })
    .filter(x => x && !masUsados.some(u => u.nombre === x.nombre));
  return [...masUsados, ...sugeridos].slice(0, MAX_CHIPS);
}

// ---------- Combos: varias comidas guardadas que se cargan de un toque ----------

export const leerCombos = () => leerJSON('combos_' + estado.usuario, []);

function guardarCombos(combos) {
  guardarJSON('combos_' + estado.usuario, combos);
  emitir('preferencias');
}

export function agregarCombo(nombre, items) {
  const combos = leerCombos().filter(c => normalizarTexto(c.nombre) !== normalizarTexto(nombre));
  combos.unshift({ nombre: nombre.trim(), items });
  guardarCombos(combos);
}

export function quitarCombo(i) {
  const combos = leerCombos();
  combos.splice(i, 1);
  guardarCombos(combos);
}

// ---------- Azúcar y sodio del día (de los alimentos que tienen el dato cargado) ----------

export function extrasDelDia(registros) {
  let azucar = 0, sodio = 0, conAzucar = false, conSodio = false;
  (registros || []).forEach(r => {
    const a = buscarPorNombre(r.alimento);
    if (!a || !(Number(r.cantidad) > 0)) return;
    const f = Number(r.cantidad) / (a.porcionBase || 100);
    if (a.azucar != null) { azucar += Number(a.azucar) * f; conAzucar = true; }
    if (a.sodio != null) { sodio += Number(a.sodio) * f; conSodio = true; }
  });
  return { azucar: conAzucar ? azucar : null, sodio: conSodio ? sodio : null };
}

// ---------- Sugerencias para sumar proteína ----------

// Porción "normal" de un alimento, no la que haría falta para cubrir toda la proteína:
// por unidad, 1 (o 2 si la unidad es chica, como un huevo o una clara) o lo que la persona suele comer;
// por gramos, lo que suele comer o la porción de la tabla, entre 50 y 250 g.
export function porcionHabitual(a, pref) {
  const porUnidad = pref && pref.modo ? pref.modo === 'u' : !!a.medidaCasera;
  if (porUnidad) {
    const habitual = pref && pref.modo === 'u' && pref.valor > 0 ? pref.valor : (a.porcionBase <= 60 ? 2 : 1);
    const valor = Math.min(habitual, a.porcionBase <= 60 ? 3 : 1.5);
    return { modo: 'u', valor, gramos: valor * a.porcionBase };
  }
  const habitual = pref && pref.modo === 'g' && pref.valor > 0 ? pref.valor : a.porcionBase;
  const valor = Math.round(Math.min(Math.max(habitual, 50), 250) / 10) * 10;
  return { modo: 'g', valor, gramos: valor };
}

// Plural de una medida casera: cada palabra hasta la primera preposición ("lata chica" → "latas chicas",
// "rebanada de pan" → "rebanadas de pan")
export function pluralMedida(medida) {
  let corte = false;
  return medida.split(' ').map(w => {
    if (corte || !w) return w;
    if (/^[(\d]/.test(w)) { corte = true; return w; }
    if (['de', 'del', 'con', 'sin', 'a', 'en', 'para', '/'].includes(w.toLowerCase())) { corte = true; return w; }
    if (/s$/i.test(w)) return w;
    if (/z$/i.test(w)) return w.slice(0, -1) + 'ces';
    return /[aeiouáéó]$/i.test(w) ? w + 's' : w + 'es';
  }).join(' ');
}

// "1 lata chica" para una unidad; "2 claras" o "1,5 porciones" para varias
function textoPorcion(a, p) {
  if (p.modo === 'g') return `${p.valor}g`;
  const medida = a.medidaCasera || `porción de ${a.porcionBase}g`;
  if (p.valor === 1) return medida;
  return `${String(p.valor).replace('.', ',')} ${pluralMedida(medida.replace(/^1\s+/, ''))}`;
}

// Cuántas veces aparece cada alimento en esa comida en el historial (lo que se suele comer a esa hora)
function vecesEnLaComida(comida) {
  const veces = {};
  const h = historialDelUsuario();
  (h ? h.dias : []).forEach(d => (d.registros || []).forEach(r => {
    if (r.comida === comida) veces[r.alimento] = (veces[r.alimento] || 0) + 1;
  }));
  return veces;
}

// Hasta 2 alimentos con mucha proteína por caloría, en una porción normal y sin pasarse de las calorías
// que quedan. Primero los que se suelen comer en esta comida, después los que ya usa, después el resto.
export function sugerenciasProteina(c, m, comida = comidaPorHora()) {
  const falta = (Number(m.proteinas) || 0) - (Number(c.proteinas) || 0);
  if (falta < 10 || !estado.alimentos.length) return [];
  const prefs = leerPrefs();
  const veces = vecesEnLaComida(comida);
  const quedanKcal = Math.max((Number(m.kcal) || 0) - (Number(c.kcal) || 0), 150);

  return estado.alimentos
    .filter(a => esValido(a) && a.kcal > 0 && a.proteinas > 0 && a.porcionBase > 1 && a.proteinas / a.kcal >= 0.08)
    .map(a => {
      const p = porcionHabitual(a, prefs[a.nombre]);
      const mac = macrosDe(a, p.gramos);
      const prioridad = veces[a.nombre] ? 2 : (prefs[a.nombre] && prefs[a.nombre].usos > 0 ? 1 : 0);
      return { a, modo: p.modo, valor: p.valor, texto: textoPorcion(a, p), kcal: mac.kcal, prot: mac.proteinas, densidad: a.proteinas / a.kcal, prioridad };
    })
    // Que aporte algo (al menos 8 g o lo que falta) y entre en las calorías del día
    .filter(o => o.prot >= Math.min(8, falta) && o.kcal <= quedanKcal)
    .sort((x, y) => y.prioridad - x.prioridad || y.densidad - x.densidad)
    .slice(0, 2);
}

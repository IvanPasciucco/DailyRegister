// Tabla de Alimentos: validación, búsqueda, preferencias de uso y combos (guardados en el teléfono)
import { FAVORITOS, MAX_CHIPS } from '../config.js';
import { estado, emitir } from '../estado.js';
import { leerJSON, guardarJSON } from '../lib/almacen.js';
import { normalizarTexto } from '../lib/texto.js';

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

// ---------- Sugerencias para llegar a la proteína ----------

// Alimentos con mucha proteína por caloría, preferentemente entre los que ya usa cada uno,
// con una porción razonable: hasta 3 unidades o 300 g y sin pasarse de las calorías que quedan
// (mínimo 250 kcal). Si no alcanza para toda la proteína, se muestra cuánto aporta.
export function sugerenciasProteina(c, m) {
  const falta = (Number(m.proteinas) || 0) - (Number(c.proteinas) || 0);
  if (falta < 10 || !estado.alimentos.length) return [];
  const prefs = leerPrefs();
  const candidatos = estado.alimentos.filter(a => esValido(a) && a.kcal > 0 && a.proteinas > 0 &&
    a.porcionBase > 1 && a.proteinas / a.kcal >= 0.08);
  const usados = candidatos.filter(a => prefs[a.nombre] && prefs[a.nombre].usos > 0);
  const grupo = usados.length >= 2 ? usados : candidatos;
  const quedanKcal = Math.max((Number(m.kcal) || 0) - (Number(c.kcal) || 0), 250);

  return grupo.map(a => {
    const gramos = Math.min(falta / a.proteinas * a.porcionBase, 300, quedanKcal / a.kcal * a.porcionBase);
    const pref = prefs[a.nombre];
    const porUnidad = pref ? pref.modo === 'u' : !!a.medidaCasera;
    let modo, valor, texto, gramosUsados;
    if (porUnidad) {
      valor = Math.min(3, Math.max(0.5, Math.round(gramos / a.porcionBase * 2) / 2));
      gramosUsados = valor * a.porcionBase;
      modo = 'u';
      texto = `${String(valor).replace('.', ',')} × ${a.medidaCasera || a.porcionBase + 'g'}`;
    } else {
      valor = Math.max(10, Math.round(gramos / 10) * 10);
      gramosUsados = valor;
      modo = 'g';
      texto = `${valor}g`;
    }
    const mac = macrosDe(a, gramosUsados);
    return { a, modo, valor, texto, kcal: mac.kcal, prot: mac.proteinas, densidad: a.proteinas / a.kcal };
  })
    .filter(o => o.prot >= Math.min(10, falta))
    .sort((x, y) => y.densidad - x.densidad)
    .slice(0, 2);
}

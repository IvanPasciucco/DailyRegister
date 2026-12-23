// Resumen del día: calorías y macros contra las metas, lo que falta, racha, sugerencias de proteína y metas editables
import { estado, escuchar, emitir } from '../estado.js';
import { $, delegar, mostrar, visible, conBotonOcupado } from '../lib/dom.js';
import { esc, fmtNum } from '../lib/texto.js';
import { sugerenciasProteina, extrasDelDia } from '../servicios/alimentos.js';
import { calcularRacha } from '../servicios/historial.js';
import { escribirAhora } from '../servicios/dia.js';
import { leerPerfiles, guardarPerfil, tipoDeHoy, marcarTipoDeHoy } from '../servicios/metas.js';
import { TIPOS_DIA } from '../config.js';

const MACROS = [
  { clave: 'proteinas', etiqueta: 'Proteínas', val: 'mProt', barra: 'bProt' },
  { clave: 'carbos', etiqueta: 'Carbos', val: 'mCarb', barra: 'bCarb' },
  { clave: 'grasas', etiqueta: 'Grasas', val: 'mGras', barra: 'bGras' },
  { clave: 'fibra', etiqueta: 'Fibra', val: 'mFib', barra: 'bFib' }
];

const CAMPOS_META = [
  { id: 'metaKcal', clave: 'kcal', etiqueta: 'Calorías (kcal)' },
  { id: 'metaProt', clave: 'proteinas', etiqueta: 'Proteínas (g)' },
  { id: 'metaCarb', clave: 'carbos', etiqueta: 'Carbos (g)' },
  { id: 'metaGras', clave: 'grasas', etiqueta: 'Grasas (g)' },
  { id: 'metaFib', clave: 'fibra', etiqueta: 'Fibra (g)' }
];

// Anillo de calorías (SVG): el trazo se completa según lo consumido
const RADIO = 52;
const CIRCUNFERENCIA = +(2 * Math.PI * RADIO).toFixed(2);

const campoMeta = (c) => `<div><label for="${c.id}">${c.etiqueta}</label><input type="number" id="${c.id}" inputmode="decimal"></div>`;

const plantilla = () => `
  <div class="resumen-top">
    <div class="anillo">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle class="anillo-fondo" cx="60" cy="60" r="${RADIO}"></circle>
        <circle class="anillo-valor" id="kcalAnillo" cx="60" cy="60" r="${RADIO}"
          stroke-dasharray="${CIRCUNFERENCIA}" stroke-dashoffset="${CIRCUNFERENCIA}"></circle>
      </svg>
      <div class="anillo-centro">
        <span class="kcal-big" id="kcalCons">0</span>
        <span class="kcal-meta">de <span id="kcalMeta">0</span> kcal</span>
      </div>
    </div>
    <div class="resumen-lado">
      <span class="kcal-rest" id="kcalRest"></span>
      <div class="faltan" id="faltan"></div>
      <div class="racha" id="racha"></div>
    </div>
  </div>

  <div class="macros-grid">
    ${MACROS.map(m => `
      <div class="macro-box">
        <span class="label">${m.etiqueta}</span><span class="val" id="${m.val}">0g</span>
        <div class="macro-bar"><div class="macro-fill" id="${m.barra}"></div></div>
      </div>`).join('')}
  </div>
  <div class="extras-dia" id="extrasDia"></div>
  <div class="tipo-dia" id="tipoDia"></div>
  <div class="sugerencia" id="sugerencia"></div>

  <button type="button" class="btn-link" data-accion="metas">Editar metas</button>
  <div id="panelMetas" class="panel" style="display:none;">
    <label for="metaPerfil">Guardar como</label>
    <select id="metaPerfil">
      <option value="">Metas de hoy</option>
      ${Object.entries(TIPOS_DIA).map(([k, t]) => `<option value="${k}">Metas de los días de ${t.split(' ')[1].toLowerCase()} (${t.split(' ')[0]})</option>`).join('')}
    </select>
    <div class="aviso-chico" id="avisoPerfil">Guardá metas de entreno y de descanso para cambiarlas con un toque.</div>
    <div class="grid-2">${CAMPOS_META.slice(0, 4).map(campoMeta).join('')}</div>
    ${campoMeta(CAMPOS_META[4]).replace(/^<div>|<\/div>$/g, '')}
    <button type="button" class="btn-add" id="btnMetas" data-accion="guardarMetas">Guardar metas</button>
  </div>
`;

export function montarResumen(raiz) {
  raiz.innerHTML = plantilla();
  const panelMetas = raiz.querySelector('#panelMetas');

  function render() {
    if (!estado.resumen) return;
    const { c, m } = estado.resumen;
    const rest = Math.round(m.kcal - c.kcal);
    const restEl = $('kcalRest');
    $('kcalCons').textContent = Math.round(c.kcal);
    $('kcalMeta').textContent = Math.round(m.kcal);
    restEl.textContent = rest >= 0 ? `Quedan ${rest} kcal` : `Excedido ${Math.abs(rest)} kcal`;
    restEl.classList.toggle('excedido', rest < 0);

    const anillo = $('kcalAnillo');
    const pct = Math.min(c.kcal / (m.kcal || 1), 1);
    anillo.setAttribute('stroke-dashoffset', (CIRCUNFERENCIA * (1 - pct)).toFixed(2));
    anillo.classList.toggle('over', c.kcal > m.kcal);

    MACROS.forEach(({ clave, val, barra }) => {
      const cons = Number(c[clave]) || 0;
      const meta = Number(m[clave]) || 0;
      $(val).textContent = Math.round(cons) + '/' + Math.round(meta) + 'g';
      const fill = $(barra);
      fill.style.width = (meta > 0 ? Math.min((cons / meta) * 100, 100) : 0) + '%';
      fill.classList.toggle('over', meta > 0 && cons > meta);
    });

    // Cuánto falta para las metas de proteína y fibra (las kcal ya se ven arriba)
    const falta = (k) => Math.round((Number(m[k]) || 0) - (Number(c[k]) || 0));
    const partes = [];
    if (falta('proteinas') > 0) partes.push(`<b>${falta('proteinas')}g</b> de proteína`);
    if (falta('fibra') > 0) partes.push(`<b>${falta('fibra')}g</b> de fibra`);
    $('faltan').innerHTML = partes.length ? 'Te faltan ' + partes.join(' y ') : 'Metas de proteína y fibra cumplidas ✓';

    // Azúcar y sodio: solo si algún alimento de hoy tiene el dato
    const ex = extrasDelDia(estado.datos && estado.datos.registros);
    const partesEx = [];
    if (ex.azucar != null) partesEx.push(`Azúcares <b>${fmtNum(ex.azucar)} g</b>`);
    if (ex.sodio != null) partesEx.push(`Sodio <b>${fmtNum(ex.sodio)} mg</b>`);
    $('extrasDia').innerHTML = partesEx.join(' · ');

    renderRacha();
    renderSugerencias();
  }

  function renderRacha() {
    const r = calcularRacha();
    $('racha').textContent = r && r.total >= 2
      ? `🔥 ${r.total} días seguidos cumpliendo proteína${r.hoyOk ? '' : ' (falta hoy)'}`
      : '';
  }

  function renderSugerencias() {
    const opciones = estado.resumen ? sugerenciasProteina(estado.resumen.c, estado.resumen.m) : [];
    $('sugerencia').innerHTML = opciones.length
      ? `Ideas para sumar proteína:<div class="sugs">${opciones.map(o => `
          <button type="button" class="sug" data-accion="sugerencia" data-nombre="${esc(o.a.nombre)}" data-modo="${o.modo}" data-valor="${o.valor}">
            <b>${esc(o.texto)}</b> de ${esc(o.a.nombre)} · +${fmtNum(o.prot)}g P · ${fmtNum(o.kcal)} kcal</button>`).join('')}</div>`
      : '';
  }

  function ponerCamposMeta(metas) {
    CAMPOS_META.forEach(f => { $(f.id).value = Math.round(metas[f.clave]); });
  }

  function abrirMetas() {
    const abrir = !visible(panelMetas);
    mostrar(panelMetas, abrir);
    if (abrir && estado.resumen) {
      $('metaPerfil').value = tipoDeHoy();
      ponerCamposMeta(estado.resumen.m);
    }
  }

  // Al elegir un tipo de día ya guardado, el formulario muestra sus metas
  function cambiarPerfil() {
    const perfil = leerPerfiles()[$('metaPerfil').value];
    if (perfil) ponerCamposMeta(perfil);
  }

  async function guardarMetas(btn) {
    const metas = {};
    CAMPOS_META.forEach(f => { metas[f.clave] = Number($(f.id).value); });
    if (Object.values(metas).some(v => !(v > 0))) return alert('Todas las metas tienen que ser números mayores a 0.');
    const tipo = $('metaPerfil').value;
    if (tipo) {
      guardarPerfil(tipo, metas);
      marcarTipoDeHoy(tipo);
    }
    const ok = await conBotonOcupado(btn, 'Guardando...', () => escribirAhora({ action: 'setGoals', metas }));
    if (ok) mostrar(panelMetas, false);
    renderTipoDia();
  }

  // Botones de tipo de día: aparecen los que tienen metas guardadas
  function renderTipoDia() {
    const perfiles = leerPerfiles();
    const tipos = Object.keys(TIPOS_DIA).filter(k => perfiles[k]);
    const hoy = tipoDeHoy();
    $('tipoDia').innerHTML = tipos.length
      ? `<span class="texto-suave texto-chico">Hoy es día de</span>` + tipos.map(k => `
          <button type="button" class="chip-tipo${k === hoy ? ' active' : ''}" data-accion="tipoDia" data-tipo="${k}" aria-pressed="${k === hoy}">${TIPOS_DIA[k]}</button>`).join('')
      : '';
  }

  async function elegirTipoDia(btn) {
    const tipo = btn.dataset.tipo;
    const metas = leerPerfiles()[tipo];
    if (!metas || tipo === tipoDeHoy()) return;
    const ok = await conBotonOcupado(btn, 'Aplicando...', () => escribirAhora({ action: 'setGoals', metas }));
    if (ok) marcarTipoDeHoy(tipo);
    renderTipoDia();
  }

  delegar(raiz, 'click', {
    metas: abrirMetas,
    guardarMetas,
    tipoDia: elegirTipoDia,
    sugerencia: (el) => emitir('elegir-alimento', { nombre: el.dataset.nombre, modo: el.dataset.modo, valor: el.dataset.valor, desplazar: true })
  });

  escuchar('datos', () => { render(); renderTipoDia(); });
  escuchar('dia-nuevo', renderTipoDia);
  $('metaPerfil').addEventListener('change', cambiarPerfil);
  // Las sugerencias priorizan lo que se suele comer en cada comida (sale del historial)
  escuchar('historial', () => { renderRacha(); renderSugerencias(); });
  escuchar('preferencias', renderSugerencias);
  escuchar('usuario', () => { mostrar(panelMetas, false); renderTipoDia(); });
}

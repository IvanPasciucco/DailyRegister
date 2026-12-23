// Prueba de punta a punta de la app contra el backend falso: se usa solo la pantalla
// (tocar botones, escribir en campos), como lo haría una persona. Los pasos van en orden y comparten estado.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { crearBackend, isoHace } from './backend-falso.js';

const b = crearBackend();
const $ = (id) => document.getElementById(id);
const esperar = (ms = 150) => new Promise(r => setTimeout(r, ms));
const alertas = [];
const confirmes = [];
let respuestaPrompt = null;
let confirmar = true;
let copiado = '';
let estado;

// ---------- Ayudas para usar la pantalla ----------
const escribir = (el, valor) => { el.value = valor; el.dispatchEvent(new Event('input', { bubbles: true })); };
const cambiar = (el, valor) => { el.value = valor; el.dispatchEvent(new Event('change', { bubbles: true })); };
const tocar = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
const lista = () => [...document.querySelectorAll('#listaRegistros .item')].map(e =>
  e.querySelector('.title').textContent.replace('✎', '').replace(/\s+/g, ' ').trim() + (e.classList.contains('pendiente') ? ' [PEND]' : ''));
const buscar = (t) => {
  escribir($('buscador'), t);
  return [...document.querySelectorAll('#resultados .resultado:not(.nuevo)')].map(x => x.dataset.nombre);
};
const elegido = () => ($('seleccion').querySelector('b') || {}).textContent || '';
const porUnidad = () => $('modoUnidades').classList.contains('active');
const chip = (texto) => [...document.querySelectorAll('.fav-chip')].find(c => c.textContent === texto);
const grupo = (comida) => [...document.querySelectorAll('.meal-group')].find(g => g.querySelector('.meal-title').textContent.startsWith(comida));
const editable = (alimento) => [...document.querySelectorAll('.item-info.editable')].find(e => e.textContent.includes(alimento));
const ultimoPost = () => b.posts[b.posts.length - 1];
const enZona = (zona, accion) => $(zona).querySelector(`[data-accion="${accion}"]`);

beforeAll(async () => {
  const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
  document.body.innerHTML = html.split('<body>')[1].split('</body>')[0].replace(/<script[\s\S]*?<\/script>/g, '');
  document.head.insertAdjacentHTML('beforeend', '<meta name="theme-color" content="#1a73e8">');
  localStorage.clear();

  globalThis.fetch = b.fetch;
  window.alert = (m) => { alertas.push(String(m)); };
  window.prompt = () => respuestaPrompt;
  window.confirm = (m) => { confirmes.push(String(m)); return confirmar; };
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => b.online });
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { copiado = t; } } });

  ({ estado } = await import('../src/estado.js'));
  await import('../src/main.js');
  await esperar(250);
});

describe('app', () => {
  it('carga el día, el historial y el peso al abrir', () => {
    expect($('pieVersion').textContent).toMatch(/^Versión \d{2}\/\d{2} \d{2}:\d{2} · /);
    expect(lista()).toHaveLength(3);
    expect($('mProt').textContent).toContain('/140g');
    expect(b.gets.some(g => g.includes('historial=62'))).toBe(true);
    expect(b.gets.some(g => g.includes('peso=90'))).toBe(true);
    expect(elegido()).toBe('');
  });

  it('buscador: palabras en cualquier orden, por estado y alta de alimento nuevo', () => {
    expect(buscar('leche cafe')).toEqual(['Café con leche descremada']);
    expect(buscar('cocido')).toContain('Arroz blanco');
    expect(document.querySelector('#resultados .resultado.nuevo').textContent).toContain('cocido');
  });

  it('tocar un resultado lo elige, se puede quitar y Enter elige el primero', () => {
    buscar('cocido');
    tocar(document.querySelector('#resultados .resultado[data-nombre="Arroz blanco"]'));
    expect(elegido()).toBe('Arroz blanco');
    expect($('buscador').value).toBe('');

    tocar($('seleccion').querySelector('[data-accion="quitar"]'));
    expect(elegido()).toBe('');
    expect($('seleccion').classList.contains('vacia')).toBe(true);

    $('buscador').value = 'bana';
    $('buscador').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(elegido()).toBe('Banana');
  });

  it('chip + guardado optimista + confirmación del servidor', async () => {
    tocar(chip('Banana'));
    expect(elegido()).toBe('Banana');
    expect($('cantidad').value).toBe('1');
    expect(porUnidad()).toBe(true);

    escribir($('cantidad'), '2');
    tocar($('btnAdd'));
    expect(lista()).toContain('Banana (240g) [PEND]');
    expect(elegido()).toBe('');

    await esperar();
    expect(lista()).toHaveLength(4);
    expect(lista().some(t => t.includes('[PEND]'))).toBe(false);
    // La respuesta del guardado no trae la Tabla de Alimentos: se conserva la que había
    expect(estado.alimentos).toHaveLength(b.alimentos.length);
  });

  it('lo más usado aparece primero y recuerda la última cantidad', () => {
    expect(buscar('a')[0]).toBe('Banana');
    tocar(document.querySelector('#resultados .resultado[data-nombre="Banana"]'));
    expect($('cantidad').value).toBe('2');
    expect(porUnidad()).toBe(true);
  });

  it('muestra el % de proteína de cada comida', () => {
    expect([...document.querySelectorAll('.meal-sub')].some(s => /\(\d+%\)/.test(s.textContent))).toBe(true);
  });

  it('historial: días, gráficos, racha y escape de nombres', () => {
    expect(document.querySelectorAll('#historial details.hist-dia')).toHaveLength(3);
    expect(document.querySelectorAll('#graficos .grafico')).toHaveLength(2);
    expect(document.querySelectorAll('#graficos .g-hit')).toHaveLength(14);
    expect(document.querySelectorAll('#graficos path.g-bar.hoy')).toHaveLength(2);
    expect(document.querySelector('#graficos .g-meta')).not.toBeNull();

    tocar(document.querySelectorAll('#graficos .g-hit')[5]);
    expect(document.querySelector('#graficos .g-detalle').textContent).toMatch(/\d{2}\/\d{2} · 1\.900 kcal/);

    expect($('racha').textContent).toContain('2 días seguidos');
    expect($('racha').textContent).toContain('falta hoy');
    expect(document.querySelector('#historial script')).toBeNull();
    expect($('historial').textContent).toContain('Pizza <script>');
    expect($('historial').textContent).toContain('Proteína por comida: Desayuno 26g');
  });

  it('repetir la comida de ayer (sin los alimentos inválidos)', async () => {
    cambiar($('comida'), 'Desayuno');
    expect($('btnRepetirAyer').style.display).toBe('block');
    expect($('btnRepetirAyer').textContent).toContain('desayuno de ayer (1 alimento)');
    cambiar($('comida'), 'Almuerzo');
    expect($('btnRepetirAyer').style.display).toBe('none');

    cambiar($('comida'), 'Desayuno');
    const antes = b.vivas().length;
    tocar($('btnRepetirAyer'));
    await esperar();
    expect(b.vivas()).toHaveLength(antes + 1);
    expect(b.vivas().some(f => f.comida === 'Desayuno' && f.alimento === 'Huevo entero' && f.cantidad === 100 && b.filas.indexOf(f) > 2)).toBe(true);
  });

  it('metas: precarga, guarda y respeta las fórmulas de la planilla', async () => {
    tocar(enZona('tarjetaResumen', 'metas'));
    expect($('metaKcal').value).toBe('1850');
    expect($('metaProt').value).toBe('140');
    $('metaProt').value = '150';
    tocar($('btnMetas'));
    await esperar();
    expect(b.meta.proteinas).toBe(150);
    expect($('mProt').textContent).toContain('/150g');
    expect($('panelMetas').style.display).toBe('none');

    b.metasSonFormulas = true;
    tocar(enZona('tarjetaResumen', 'metas'));
    $('metaProt').value = '160';
    tocar($('btnMetas'));
    await esperar();
    expect(b.meta.proteinas).toBe(150);
    expect(alertas.some(a => a.includes('fórmulas'))).toBe(true);
    b.metasSonFormulas = false;
    tocar(enZona('tarjetaResumen', 'metas'));
  });

  it('alimento nuevo: desde la búsqueda, con números, controles y sin duplicados', async () => {
    buscar('yogur griego');
    tocar(document.querySelector('#resultados .resultado.nuevo'));
    expect($('panelAlimento').style.display).toBe('block');
    expect($('aNombre').value).toBe('yogur griego');
    expect($('listaCategorias').querySelectorAll('option').length).toBeGreaterThanOrEqual(5);

    Object.entries({ aNombre: 'Yogur griego natural', aEstado: 'Envasado', aCategoria: 'Lácteos', aPorcion: '100', aCasera: '1 pote', aKcal: '97', aProt: '9', aCarb: '4', aGras: '5', aFib: '' })
      .forEach(([id, v]) => { $(id).value = v; });
    const nAntes = b.posts.length;
    tocar($('btnAlimento'));
    await esperar();
    expect(b.posts.slice(nAntes).map(p => p.action)).toEqual(['addFood']);
    expect(ultimoPost().alimento.proteinas).toBe(9);
    expect(typeof ultimoPost().alimento.kcal).toBe('number');
    expect(elegido()).toBe('Yogur griego natural');
    expect($('panelAlimento').style.display).toBe('none');

    tocar(enZona('zonaAlimentoNuevo', 'abrir'));
    Object.entries({ aNombre: 'Raro', aPorcion: '100', aKcal: '100', aProt: '80', aCarb: '50', aGras: '0' }).forEach(([id, v]) => { $(id).value = v; });
    confirmar = false;
    const n = b.posts.length;
    tocar($('btnAlimento'));
    await esperar(50);
    expect(b.posts).toHaveLength(n);
    expect(confirmes.some(c => c.includes('suman'))).toBe(true);

    confirmar = true;
    $('aNombre').value = 'banana';
    tocar($('btnAlimento'));
    await esperar(50);
    expect(b.posts).toHaveLength(n);
    expect(alertas.some(a => a.includes('Ya existe'))).toBe(true);
    tocar(enZona('zonaAlimentoNuevo', 'abrir'));
  });

  it('avisa cuando un alimento tiene datos inválidos en la planilla', () => {
    buscar('cortado');
    tocar(document.querySelector('#resultados .resultado[data-nombre="Café cortado"]'));
    expect($('previewBox').textContent).toContain('proteínas, carbos');
  });

  it('borrar con deshacer no envía nada', async () => {
    const n = b.posts.length;
    tocar(document.querySelector('#listaRegistros .btn-del'));
    expect($('toast').style.display).toBe('flex');
    tocar($('toast').querySelector('button'));
    await esperar(80);
    expect(b.posts).toHaveLength(n);
    expect($('toast').style.display).toBe('none');
  });

  it('editar: cambia la cantidad y mueve a otra comida', async () => {
    tocar(editable('Arroz blanco'));
    expect($('hojaEditar').style.display).toBe('flex');
    expect($('edCantidad').value).toBe('200');
    expect($('edComida').value).toBe('Almuerzo');

    $('edCantidad').value = '180';
    $('edComida').value = 'Merienda';
    tocar(enZona('hojaEditar', 'guardar'));
    expect($('hojaEditar').style.display).toBe('none');
    expect(lista()).toContain('Arroz blanco (180) [PEND]');

    await esperar();
    const arroz = b.vivas().find(f => f.alimento === 'Arroz blanco');
    expect(arroz.cantidad).toBe(180);
    expect(arroz.comida).toBe('Merienda');
    expect(grupo('Merienda').textContent).toContain('Arroz blanco');

    const n = b.posts.length;
    tocar(editable('Arroz blanco'));
    tocar(enZona('hojaEditar', 'guardar'));
    expect(b.posts).toHaveLength(n);
    expect(estado.cola).toHaveLength(0);
  });

  it('combos: guardar una comida, cargarla en otra y borrarla', async () => {
    respuestaPrompt = 'Mi desayuno';
    tocar(grupo('Desayuno').querySelector('.btn-mini'));
    const combos = JSON.parse(localStorage.getItem('combos_Sole'));
    expect(combos).toHaveLength(1);
    expect(combos[0].nombre).toBe('Mi desayuno');
    expect(combos[0].items.length).toBeGreaterThanOrEqual(2);
    expect(document.querySelector('.fav-chip.combo').textContent).toContain('Mi desayuno');

    cambiar($('comida'), 'Cena');
    const antes = b.vivas().length;
    // Puede haber algo en Cena de pruebas anteriores (la comida por defecto depende de la hora): se cuenta la diferencia
    const cenaAntes = b.vivas().filter(f => f.comida === 'Cena').length;
    tocar(document.querySelector('.fav-chip.combo'));
    for (let i = 0; i < 20 && estado.cola.length; i++) await esperar(100);
    expect(b.vivas().filter(f => f.comida === 'Cena')).toHaveLength(cenaAntes + combos[0].items.length);
    expect(b.vivas()).toHaveLength(antes + combos[0].items.length);

    tocar($('linkCombos'));
    expect(document.querySelectorAll('#panelCombos .combo-fila')).toHaveLength(1);
    tocar(document.querySelector('#panelCombos .btn-del'));
    expect(JSON.parse(localStorage.getItem('combos_Sole'))).toHaveLength(0);
    expect(document.querySelector('.fav-chip.combo')).toBeNull();
    expect($('linkCombos').style.display).toBe('none');
  });

  it('sugerencias de proteína: sin inválidos y listas para agregar', () => {
    const sug = $('sugerencia');
    expect(sug.textContent).toContain('Ideas para sumar proteína');
    expect(sug.querySelectorAll('.sug').length).toBeGreaterThanOrEqual(1);
    expect(sug.textContent).not.toContain('Café cortado');
    expect(sug.textContent).not.toContain('Te con leche');
    const s = sug.querySelector('.sug');
    const { nombre, valor } = s.dataset;
    tocar(s);
    expect(elegido()).toBe(nombre);
    expect($('cantidad').value).toBe(valor);
  });

  it('peso: último valor, cambio semanal, gráfico y guardado', async () => {
    expect($('pesoInfo').textContent).toContain('72,6 kg');
    expect($('pesoInfo').textContent).toContain('−0,8 kg');
    expect($('pesoInfo').textContent).toContain('Calorías promedio de la última semana');
    expect(document.querySelectorAll('#pesoGrafico circle.g-punto')).toHaveLength(3);
    expect(document.querySelector('#pesoGrafico polyline.g-linea')).not.toBeNull();

    $('pesoInput').value = '15';
    tocar($('btnPeso'));
    expect(alertas.some(a => a.includes('Ingresá el peso'))).toBe(true);

    $('pesoInput').value = '72.2';
    tocar($('btnPeso'));
    await esperar();
    expect(ultimoPost()).toMatchObject({ action: 'addWeight', peso: 72.2 });
    expect($('pesoInfo').textContent).toContain('72,2 kg');
  });

  it('resumen semanal para compartir', async () => {
    expect($('btnSemana').style.display).toBe('block');
    tocar($('btnSemana'));
    await esperar(50);
    expect(copiado.startsWith('Resumen semanal de Sole')).toBe(true);
    expect(copiado).toContain('Promedio: 1.900 kcal');
    // la meta de proteína ya es 150 (paso de metas): de 150, 145 y 100 cumple uno
    expect(copiado).toContain('Días cumpliendo proteína: 1 de 3');
    expect(copiado).toContain('  Desayuno: Huevo entero (100g)');
    expect(copiado).toContain('Peso: 72,6 kg');
  });

  it('código de barras: completa desde Open Food Facts y avisa errores', async () => {
    tocar(enZona('zonaAlimentoNuevo', 'abrir'));
    respuestaPrompt = '7790000000001';   // en jsdom no hay cámara: se escribe el número
    tocar(enZona('zonaAlimentoNuevo', 'escanear'));
    await esperar(100);
    expect($('aNombre').value).toBe('Yogur bebible - Marca X');
    expect($('aKcal').value).toBe('62.4');
    expect($('aCarb').value).toBe('9.9');
    expect($('aCasera').value).toBe('200 ml');
    expect($('aPorcion').value).toBe('100');
    expect($('avisoEscaneo').textContent).toContain('Revisalos');

    respuestaPrompt = '7790000000999';
    tocar(enZona('zonaAlimentoNuevo', 'escanear'));
    await esperar(100);
    expect($('avisoEscaneo').textContent).toContain('No encontré');

    respuestaPrompt = '123';
    tocar(enZona('zonaAlimentoNuevo', 'escanear'));
    await esperar(20);
    expect(alertas.some(a => a.includes('entre 8 y 14'))).toBe(true);
    tocar(enZona('zonaAlimentoNuevo', 'abrir'));
  });

  it('corregir un alimento inválido desde la app (sin cambiarle el nombre)', async () => {
    buscar('cortado');
    tocar(document.querySelector('#resultados .resultado[data-nombre="Café cortado"]'));
    tocar($('previewBox').querySelector('[data-accion="corregir"]'));
    expect($('panelAlimento').style.display).not.toBe('none');
    expect($('tituloAlimento').textContent).toBe('Corregir alimento');
    expect($('aNombre').value).toBe('Café cortado');
    expect($('aNombre').readOnly).toBe(true);
    expect($('aProt').value).toBe('');
    expect($('aKcal').value).toBe('48');
    escribir($('aProt'), '3');
    escribir($('aCarb'), '5');
    const n = b.posts.length;
    tocar($('btnAlimento'));
    await esperar();
    expect(b.posts.slice(n)).toEqual([expect.objectContaining({
      action: 'updateFood', nombre: 'Café cortado',
      alimento: expect.objectContaining({ proteinas: 3, carbos: 5, kcal: 48, porcionBase: 250 })
    })]);
    expect($('panelAlimento').style.display).toBe('none');
    expect(elegido()).toBe('Café cortado');
    expect($('previewBox').textContent).not.toContain('mal cargado');
    // El botón de abajo vuelve a abrir el formulario de alimento nuevo
    tocar(enZona('zonaAlimentoNuevo', 'abrir'));
    expect($('tituloAlimento').textContent).toBe('Alimento nuevo');
    expect($('aNombre').readOnly).toBe(false);
    tocar(enZona('zonaAlimentoNuevo', 'abrir'));
  });

  it('cargar un alimento para los dos usuarios a la vez', async () => {
    expect($('nombreOtro').textContent).toBe('Iván');
    buscar('banana');
    tocar(document.querySelector('#resultados .resultado[data-nombre="Banana"]'));
    escribir($('cantidad'), porUnidad() ? '1' : '120');
    $('paraAmbos').checked = true;
    const n = b.posts.length;
    tocar($('btnAdd'));
    await esperar(300);
    const altas = b.posts.slice(n).filter(p => p.action === 'addEntry');
    expect(altas.map(p => p.usuario)).toEqual(['Sole', 'Ivan']);
    expect(altas[0].cantidad).toBe(altas[1].cantidad);
    expect($('paraAmbos').checked).toBe(false);
  });

  it('receta casera: suma ingredientes y la guarda por porción', async () => {
    tocar(enZona('zonaReceta', 'abrir'));
    escribir($('rNombre'), 'Budín de banana');
    escribir($('rBuscar'), 'banana');
    tocar($('rResultados').querySelector('[data-nombre="Banana"]'));
    escribir($('rBuscar'), 'huevo');
    tocar($('rResultados').querySelector('[data-nombre="Huevo entero"]'));
    escribir(document.querySelectorAll('.ingrediente-gramos')[1], '100');
    escribir($('rPorciones'), '2');
    expect($('rTotal').textContent).toContain('220 g');
    expect($('rTotal').textContent).toContain('399 kcal');
    const n = b.posts.length;
    tocar($('btnReceta'));
    await esperar();
    expect(b.posts.slice(n)[0]).toMatchObject({
      action: 'addFood',
      alimento: { nombre: 'Budín de banana', estado: 'Receta casera', porcionBase: 110, kcal: 199.5, proteinas: 13.5, carbos: 12.5, grasas: 11 }
    });
    expect($('panelReceta').style.display).toBe('none');
    expect(elegido()).toBe('Budín de banana');
    expect(porUnidad()).toBe(true);
  });

  it('copiar a hoy una comida de otro día', async () => {
    const merienda = $('historial').querySelector('[data-accion="copiarComida"][data-comida="Merienda"]');
    expect(merienda).toBeTruthy();
    // La cena tiene un alimento que ya no está en la tabla: no se ofrece copiarla
    expect($('historial').querySelector('[data-accion="copiarComida"][data-comida="Cena"]')).toBeNull();
    const n = b.posts.length;
    tocar(merienda);
    await esperar(300);
    expect(confirmes[confirmes.length - 1]).toContain('Merienda');
    expect(b.posts.slice(n).map(p => [p.action, p.alimento, p.comida])).toEqual([['addEntry', 'Banana', 'Merienda']]);
  });

  it('calendario: marca cada día y muestra su detalle', () => {
    const cal = $('calendario');
    const celda = (n) => cal.querySelector(`[data-fecha="${isoHace(n)}"]`);
    if (!celda(3)) tocar(cal.querySelector('[data-accion="mes"][data-delta="-1"]'));
    expect(celda(1).classList.contains('ok')).toBe(true);       // proteína cumplida
    expect(celda(2).classList.contains('parcial')).toBe(true);
    expect(celda(3).classList.contains('alto')).toBe(true);     // más de 10% sobre las calorías
    expect(celda(3).textContent).toContain('↑');
    tocar(celda(1));
    expect($('calDetalle').textContent).toContain('Pizza <script>');
    expect($('calDetalle').querySelector('details').open).toBe(true);
    tocar(celda(1));
    expect($('calDetalle').textContent).toBe('');
    const mesActual = cal.querySelector('.cal-mes').textContent;
    expect(cal.querySelector('[data-accion="mes"][data-delta="1"]').disabled).toBe(cal.querySelector('.cal-dia.hoy') !== null);
    tocar(cal.querySelector('[data-accion="mes"][data-delta="-1"]'));
    expect(cal.querySelector('.cal-mes').textContent).not.toBe(mesActual);
  });

  it('metas por tipo de día: se guardan y se cambian con un toque', async () => {
    tocar(enZona('tarjetaResumen', 'metas'));
    cambiar($('metaPerfil'), 'entreno');
    $('metaProt').value = '170';
    tocar($('btnMetas'));
    await esperar();
    expect(b.meta.proteinas).toBe(170);
    let chips = [...$('tipoDia').querySelectorAll('.chip-tipo')];
    expect(chips.map(c => c.textContent.trim())).toEqual(['🏋️ Entreno']);
    expect(chips[0].classList.contains('active')).toBe(true);

    tocar(enZona('tarjetaResumen', 'metas'));
    cambiar($('metaPerfil'), 'descanso');
    $('metaProt').value = '130';
    tocar($('btnMetas'));
    await esperar();
    expect(b.meta.proteinas).toBe(130);

    tocar($('tipoDia').querySelector('[data-tipo="entreno"]'));
    await esperar();
    expect(b.meta.proteinas).toBe(170);
    expect($('tipoDia').querySelector('[data-tipo="entreno"]').classList.contains('active')).toBe(true);

    tocar(enZona('tarjetaResumen', 'metas'));
    cambiar($('metaPerfil'), 'descanso');
    expect($('metaProt').value).toBe('130');
    tocar(enZona('tarjetaResumen', 'metas'));
  });

  it('modo oscuro: alterna, lo recuerda y cambia el color de la barra', () => {
    const antes = document.body.classList.contains('dark');
    tocar($('btnOscuro'));
    expect(document.body.classList.contains('dark')).toBe(!antes);
    expect(localStorage.getItem('modoOscuro')).toBe(antes ? 'no' : 'si');
    expect($('btnOscuro').textContent).toBe(antes ? '🌙' : '☀️');
    expect(document.querySelector('meta[name=theme-color]').content).toBe(antes ? '#d96b93' : '#2a2327');
    tocar($('btnOscuro'));
  });

  it('cambiar de usuario aplica su tema y carga sus datos', async () => {
    tocar($('btnIvan'));
    expect($('titulo').textContent).toBe('Registro de Iván');
    expect(document.body.classList.contains('theme-ivan')).toBe(true);
    await esperar(250);
    expect(b.gets.some(g => g.includes('usuario=Ivan'))).toBe(true);
    tocar($('btnSole'));
    expect(document.body.classList.contains('theme-sole')).toBe(true);
    await esperar(250);
  });

  it('foto con Gemini: el CSV pegado se carga como platos en la comida elegida', async () => {
    cambiar($('comida'), 'Almuerzo');
    tocar(document.querySelector('#zonaFoto [data-accion="abrir"]'));
    const txt = $('csvTexto');
    txt.value = 'alimento;gramos;kcal;proteinas;carbos;grasas;fibra\nMilanesa de pollo;180;380;40;20;15;1\nBanana;60;55;0.6;14;0.2;1.5';
    txt.dispatchEvent(new Event('input', { bubbles: true }));
    expect($('csvVista').textContent).toContain('Milanesa de pollo');
    expect($('btnCsv').disabled).toBe(false);
    tocar($('btnCsv'));
    for (let i = 0; i < 20 && estado.cola.length; i++) await esperar(100);
    // Por gramos: la milanesa se crea con lo estimado (porción = 180 g); la banana usa la de la tabla
    const filas = b.vivas().filter(f => f.comida === 'Almuerzo' && ['Milanesa de pollo', 'Banana'].includes(f.alimento));
    expect(filas.map(f => [f.alimento, f.cantidad])).toEqual([['Milanesa de pollo', 180], ['Banana', 60]]);
    expect(b.alimentos.find(a => a.nombre === 'Milanesa de pollo')).toMatchObject({ porcionBase: 180, kcal: 380 });
    expect(b.alimentos.filter(a => a.nombre === 'Banana')).toHaveLength(1);
    expect($('csvVista').textContent).toBe('');
  });

  it('gemini en la app: describir, ajustar gramos, quitar una fila y cargar', async () => {
    cambiar($('comida'), 'Merienda');
    const panel = $('panelFoto');
    if (panel.style.display === 'none') tocar(document.querySelector('#zonaFoto [data-accion="abrir"]'));
    $('fotoTexto').value = 'tostada con queso y un huevo';
    tocar($('btnAnalizar'));
    for (let i = 0; i < 20 && !$('csvVista').textContent.trim(); i++) await esperar(50);
    expect(b.posts[b.posts.length - 1]).toMatchObject({ action: 'analizarComida', texto: 'tostada con queso y un huevo' });
    expect($('csvVista').textContent).toContain('Tostada con queso crema');
    expect($('csvVista').textContent).toContain('(de la tabla)');    // el huevo ya existe
    const g = document.querySelector('.csv-gramos[data-indice="0"]');
    g.value = '120';
    g.dispatchEvent(new Event('input', { bubbles: true }));
    expect(g.closest('.csv-fila').textContent).toContain('360 kcal');   // 180 kcal × 2
    tocar(document.querySelector('#csvVista [data-accion="quitar"][data-indice="1"]'));
    tocar($('btnCsv'));
    for (let i = 0; i < 20 && estado.cola.length; i++) await esperar(100);
    expect(b.vivas().filter(f => f.comida === 'Merienda').map(f => [f.alimento, f.cantidad])).toContainEqual(['Tostada con queso crema', 120]);
    expect(b.vivas().some(f => f.comida === 'Merienda' && f.alimento === 'Huevo entero')).toBe(false);
    expect(b.alimentos.find(a => a.nombre === 'Tostada con queso crema')).toMatchObject({ porcionBase: 60, kcal: 180 });
  });

  it('plan de mañana: se arma desde Más y suma totales', () => {
    const buscar = document.querySelector('#zonaPlan #planBuscar');
    buscar.value = 'banana';
    buscar.dispatchEvent(new Event('input', { bubbles: true }));
    tocar(document.querySelector('#zonaPlan [data-accion="agregar"]'));
    const plan = JSON.parse(localStorage.getItem('plan_Sole'));
    expect(plan.items).toEqual([{ comida: 'Desayuno', nombre: 'Banana', gramos: 120 }]);
    expect(document.querySelector('#zonaPlan').textContent).toContain('Plan para mañana');
    tocar(document.querySelector('#zonaCompras [data-accion="desdePlan"]'));
    expect(JSON.parse(localStorage.getItem('compras'))[0].texto).toBe('Banana (120 g)');
  });

  it('gasto real: con pocos datos explica cuánto falta', () => {
    const t = $('tarjetaGasto').textContent;
    expect(t).toContain('Tu gasto real');
    expect(t).toContain('Faltan');
    expect(t).toMatch(/pesos? más/);
  });

  it('días pasados: agregar un alimento a un día cerrado, cambiar la cantidad y borrarlo', async () => {
    const fecha = isoHace(2);
    const dia = () => document.querySelector(`#tarjetaHistorial details[data-fecha="${fecha}"]`);
    const items = () => [...dia().querySelectorAll('.hist-item')].map(x => x.textContent).join(' ');
    const ultimo = () => b.posts[b.posts.length - 1].action;
    tocar(dia().querySelector('[data-accion="abrirPasado"]'));
    const form = dia().querySelector('.form-pasado');
    expect(form.hidden).toBe(false);
    cambiar(form.querySelector('.pasado-comida'), 'Cena');
    const buscar = form.querySelector('.pasado-buscar');
    buscar.value = 'banana';
    buscar.dispatchEvent(new Event('input', { bubbles: true }));
    tocar(form.querySelector('[data-accion="elegirPasado"]'));
    expect(form.querySelector('.pasado-gramos').value).toBe('120');
    tocar(form.querySelector('[data-accion="guardarPasado"]'));
    for (let i = 0; i < 20 && !items().includes('Banana'); i++) await esperar(50);
    expect(b.posts[b.posts.length - 1]).toMatchObject({ action: 'addPastEntry', fecha, comida: 'Cena', alimento: 'Banana', cantidad: 120 });
    expect(items()).toContain('Banana');

    respuestaPrompt = '60';
    tocar(dia().querySelector('[data-accion="editarPasado"]'));
    for (let i = 0; i < 20 && !items().includes('(60)'); i++) await esperar(50);
    expect(b.posts[b.posts.length - 1]).toMatchObject({ action: 'updatePastEntry', cantidad: 60, esperado: { fecha, alimento: 'Banana' } });
    expect(items()).toContain('(60)');

    tocar(dia().querySelector('[data-accion="borrarPasado"]'));
    for (let i = 0; i < 20 && ultimo() !== 'deletePastEntry'; i++) await esperar(50);
    await esperar(20);
    expect(ultimo()).toBe('deletePastEntry');
    expect(items()).not.toContain('Banana');
  });

  it('lo de siempre: propone la comida habitual de esta hora y la carga con un toque', async () => {
    const { emitir } = await import('../src/estado.js');
    const { comidaPorHora } = await import('../src/lib/fechas.js');
    const comida = comidaPorHora();
    const guardado = estado.historial;
    estado.historial = { ...guardado, dias: [...guardado.dias,
      ...[11, 12, 13, 14].map(n => ({ fecha: isoHace(n), kcal: 1500, proteinas: 100, registros: [{ comida, alimento: 'Banana', cantidad: 120 }] }))] };
    emitir('historial');
    const caja = $('loDeSiempre');
    const yaCargada = [...document.querySelectorAll('#listaRegistros .meal-title')].some(x => x.textContent.startsWith(comida));
    if (yaCargada) {
      expect(caja.textContent.trim()).toBe('');
    } else {
      expect(caja.textContent).toContain('de siempre');
      expect(caja.textContent).toContain('Banana');
      const n = b.posts.length;
      tocar(caja.querySelector('[data-accion="habitual"]'));
      for (let i = 0; i < 20 && estado.cola.length; i++) await esperar(100);
      expect(b.posts.slice(n).some(x => x.action === 'addEntry' && x.comida === comida && x.alimento === 'Banana' && x.cantidad === 120)).toBe(true);
      expect(caja.textContent.trim()).toBe('');   // ya se cargó esa comida
    }
    estado.historial = guardado;
    emitir('historial');
  });

  it('navegación: pestañas, botón ＋, cerrar con ✕ o atrás, y se cierra al cargar', async () => {
    const pestaña = (v) => $('barraNav').querySelector(`[data-vista="${v}"]`);
    const hojaAbierta = () => !$('hojaAgregar').hidden;
    tocar(pestaña('hoy'));
    expect($('vistaHoy').hidden).toBe(false);
    expect($('vistaPeso').hidden).toBe(true);

    tocar(pestaña('progreso'));
    expect($('vistaProgreso').hidden).toBe(false);
    expect($('vistaHoy').hidden).toBe(true);
    expect(sessionStorage.getItem('vista')).toBe('progreso');
    expect(pestaña('progreso').getAttribute('aria-current')).toBe('page');
    tocar(pestaña('mas'));
    expect($('tarjetaMas').textContent).toContain('Recetas caseras');
    tocar(pestaña('hoy'));

    tocar($('btnAgregar'));
    expect(hojaAbierta()).toBe(true);
    tocar($('hojaAgregar').querySelector('[data-accion="cerrarHoja"]'));
    expect(hojaAbierta()).toBe(false);
    await esperar(50);

    tocar($('btnAgregar'));
    history.back();
    await esperar(50);
    expect(hojaAbierta()).toBe(false);

    tocar($('btnAgregar'));
    tocar(chip('Banana'));
    tocar($('btnAdd'));
    expect(hojaAbierta()).toBe(false);
    await esperar();
  });

  it('clave: la pide, la manda y no pierde cargas si es incorrecta', async () => {
    const { cargarDatos } = await import('../src/servicios/dia.js');
    const { procesarCola } = await import('../src/servicios/cola.js');
    b.claveRequerida = 'secreta';
    respuestaPrompt = 'secreta';
    await cargarDatos();
    expect(localStorage.getItem('claveApp')).toBe('secreta');
    expect(b.gets[b.gets.length - 1]).toContain('clave=secreta');

    tocar(chip('Banana'));
    tocar($('btnAdd'));
    await esperar();
    expect(ultimoPost().clave).toBe('secreta');

    localStorage.setItem('claveApp', 'mala');
    respuestaPrompt = null;
    tocar(chip('Banana'));
    tocar($('btnAdd'));
    await esperar();
    expect(estado.cola).toHaveLength(1);
    expect(lista().some(t => t.includes('[PEND]'))).toBe(true);

    respuestaPrompt = 'secreta';
    await procesarCola();
    expect(estado.cola).toHaveLength(0);
  });
});

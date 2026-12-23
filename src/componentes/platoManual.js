// Plato completo cargado a mano (se guarda también en la Tabla de Alimentos como 1 porción)
import { delegar, mostrar, visible } from '../lib/dom.js';
import { estado, emitir } from '../estado.js';
import { encolar } from '../servicios/cola.js';
import { horaActual } from '../lib/fechas.js';

const CAMPOS = [
  { id: 'mKcal', clave: 'kcal', etiqueta: 'Calorías (kcal)', ejemplo: 620 },
  { id: 'mProtIn', clave: 'proteinas', etiqueta: 'Proteínas (g)', ejemplo: 28 },
  { id: 'mCarbIn', clave: 'carbos', etiqueta: 'Carbos (g)', ejemplo: 75 },
  { id: 'mGrasIn', clave: 'grasas', etiqueta: 'Grasas (g)', ejemplo: 22 }
];

const plantilla = () => `
  <button type="button" class="btn-toggle" style="margin-top:0;" data-accion="abrir">+ Cargar plato completo manualmente</button>
  <div id="panelManual" class="panel" style="display:none;">
    <label for="mNombre">Nombre del plato</label>
    <input type="text" id="mNombre" placeholder="Ej: Ñoquis con estofado (1 plato)">
    <div class="grid-2">
      ${CAMPOS.map(c => `<div><label for="${c.id}">${c.etiqueta}</label><input type="number" id="${c.id}" placeholder="Ej: ${c.ejemplo}" inputmode="decimal"></div>`).join('')}
    </div>
    <label for="mFibIn">Fibra (g) — opcional</label>
    <input type="number" id="mFibIn" placeholder="Ej: 5" inputmode="decimal">
    <button type="button" class="btn-add btn-acento" id="btnManual" data-accion="guardar">Guardar plato y sumar a hoy</button>
  </div>
`;

// comidaElegida: función que devuelve la comida seleccionada en la tarjeta
export function montarPlatoManual(raiz, comidaElegida) {
  raiz.innerHTML = plantilla();
  const panel = raiz.querySelector('#panelManual');
  const valor = (id) => Number(raiz.querySelector('#' + id).value) || 0;

  function guardar() {
    const comida = comidaElegida();
    const nombrePlato = raiz.querySelector('#mNombre').value.trim();
    const m = { fibra: valor('mFibIn') };
    CAMPOS.forEach(c => { m[c.clave] = valor(c.id); });
    if (!nombrePlato || m.kcal <= 0) return alert('Ingresá al menos el nombre del plato y las calorías estimadas.');

    encolar({
      tipo: 'add',
      usuario: estado.usuario,
      descripcion: nombrePlato,
      payload: { action: 'addManualDish', usuario: estado.usuario, comida, nombrePlato, ...m, hora: horaActual() },
      preview: { comida, alimento: nombrePlato, cantidad: '1 plato', kcal: m.kcal, proteinas: m.proteinas, carbos: m.carbos, grasas: m.grasas }
    });
    raiz.querySelectorAll('input').forEach(i => { i.value = ''; });
    mostrar(panel, false);
    emitir('agregado');
  }

  delegar(raiz, 'click', {
    abrir: () => mostrar(panel, !visible(panel)),
    guardar
  });
}

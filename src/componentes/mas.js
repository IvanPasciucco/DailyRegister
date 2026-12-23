// Vista "Más": herramientas que no se usan todos los días
import { montarReceta } from './receta.js';
import { montarPlan } from './plan.js';
import { montarCompras } from './compras.js';
import { montarRespaldo } from './respaldo.js';

const plantilla = () => `
  <h2><span class="icono" aria-hidden="true">🧰</span>Herramientas</h2>
  <div class="mas-seccion">
    <div class="mas-titulo">🥘 Recetas caseras</div>
    <div class="aviso-chico" style="margin-top:0;">Armá una receta con ingredientes de la tabla y guardala para cargarla por porción.</div>
    <div id="zonaReceta"></div>
  </div>
  <div class="mas-seccion">
    <div class="mas-titulo">📋 Plan de mañana</div>
    <div id="zonaPlan"></div>
  </div>
  <div class="mas-seccion">
    <div class="mas-titulo">🛒 Lista de compras</div>
    <div id="zonaCompras"></div>
  </div>
  <div class="mas-seccion">
    <div class="mas-titulo">💾 Copia de seguridad</div>
    <div id="zonaRespaldo"></div>
  </div>
`;

export function montarMas(raiz) {
  raiz.innerHTML = plantilla();
  montarReceta(raiz.querySelector('#zonaReceta'));
  montarPlan(raiz.querySelector('#zonaPlan'));
  montarCompras(raiz.querySelector('#zonaCompras'));
  montarRespaldo(raiz.querySelector('#zonaRespaldo'));
}

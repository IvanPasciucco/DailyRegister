// Vista "Más": herramientas que no se usan todos los días (por ahora, recetas caseras)
import { montarReceta } from './receta.js';

const plantilla = () => `
  <h2><span class="icono" aria-hidden="true">🧰</span>Herramientas</h2>
  <div class="mas-seccion">
    <div class="mas-titulo">🥘 Recetas caseras</div>
    <div class="aviso-chico" style="margin-top:0;">Armá una receta con ingredientes de la tabla y guardala para cargarla por porción.</div>
    <div id="zonaReceta"></div>
  </div>
`;

export function montarMas(raiz) {
  raiz.innerHTML = plantilla();
  montarReceta(raiz.querySelector('#zonaReceta'));
}

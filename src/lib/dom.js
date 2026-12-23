// Ayudas mínimas para el DOM

export const $ = (id) => document.getElementById(id);

export function mostrar(el, visible, display = 'block') {
  if (el) el.style.display = visible ? display : 'none';
}

export const visible = (el) => !!el && el.style.display !== 'none';

// Eventos por delegación: los botones llevan data-accion="nombre" y se resuelven acá,
// así los componentes no dependen de funciones globales (onclick="...") en el HTML.
// Con componentes anidados, cada botón lo atiende solo el componente más cercano.
export function delegar(raiz, tipo, acciones) {
  raiz.dataset.delegado = '';
  raiz.addEventListener(tipo, (ev) => {
    const el = ev.target.closest('[data-accion]');
    if (!el || el.closest('[data-delegado]') !== raiz) return;
    const accion = acciones[el.dataset.accion];
    if (accion) accion(el, ev);
  });
}

// Cambia el texto de un botón por un momento ("Copiado ✓") y lo vuelve al original
export function confirmarEnBoton(btn, texto, ms = 1500, deshabilitar = false) {
  const original = btn.dataset.textoOriginal || btn.textContent;
  btn.dataset.textoOriginal = original;
  btn.textContent = texto;
  if (deshabilitar) btn.disabled = true;
  setTimeout(() => {
    btn.textContent = original;
    if (deshabilitar) btn.disabled = false;
  }, ms);
}

// Deshabilita un botón con un texto mientras corre una tarea asíncrona
export async function conBotonOcupado(btn, texto, tarea) {
  const original = btn.textContent;
  btn.disabled = true;
  btn.textContent = texto;
  try {
    return await tarea();
  } finally {
    btn.disabled = false;
    btn.textContent = original;
  }
}

export function desplazarA(el) {
  if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

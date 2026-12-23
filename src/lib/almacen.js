// Lectura y escritura de JSON en localStorage sin romper la app si falla (modo privado, sin espacio, etc.)

export function leerJSON(clave, defecto) {
  try {
    const v = localStorage.getItem(clave);
    return v ? JSON.parse(v) : defecto;
  } catch (e) {
    return defecto;
  }
}

export function guardarJSON(clave, valor) {
  try {
    localStorage.setItem(clave, JSON.stringify(valor));
  } catch (e) {
    // sin espacio o almacenamiento bloqueado: se sigue sin guardar
  }
}

export function leerTexto(clave) {
  try {
    return localStorage.getItem(clave);
  } catch (e) {
    return null;
  }
}

export function guardarTexto(clave, valor) {
  try {
    localStorage.setItem(clave, valor);
  } catch (e) {
    // idem guardarJSON
  }
}

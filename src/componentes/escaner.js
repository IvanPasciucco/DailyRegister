// Lector de código de barras con la cámara (BarcodeDetector, disponible en Android/Chrome).
// Donde no existe (iPhone y otros) o no se puede usar la cámara, pide escribir el número.
// abrirEscaner() devuelve el código leído o null si se canceló.

let activo = null;

function capa() {
  let el = document.getElementById('escaner');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'escaner';
  el.className = 'escaner';
  el.style.display = 'none';
  el.innerHTML = `
    <video id="escanerVideo" playsinline muted></video>
    <p>Apuntá al código de barras del envase</p>
    <button type="button" class="btn-secondary btn-cancelar-escaner">Cancelar</button>`;
  el.querySelector('button').addEventListener('click', () => cerrar(null));
  document.body.appendChild(el);
  return el;
}

// Apaga la cámara y oculta la capa; devuelve la función que resuelve la promesa pendiente
function detener() {
  if (!activo) return null;
  const { stream, timer, resolver } = activo;
  activo = null;
  clearTimeout(timer);
  stream.getTracks().forEach(t => t.stop());
  capa().style.display = 'none';
  return resolver;
}

function cerrar(codigo) {
  const resolver = detener();
  if (resolver) resolver(codigo);
}

const pedirNumero = (motivo) => prompt(`${motivo}\nEscribí el número del código de barras (debajo de las barras):`) || null;

export async function abrirEscaner() {
  const puede = 'BarcodeDetector' in window && navigator.mediaDevices && navigator.mediaDevices.getUserMedia;
  if (!puede) return pedirNumero('Este navegador no puede leer códigos con la cámara.');

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
  } catch (err) {
    return pedirNumero('No se pudo usar la cámara.');
  }

  const el = capa();
  const video = el.querySelector('video');
  video.srcObject = stream;
  el.style.display = 'flex';

  return new Promise((resolver) => {
    activo = { stream, timer: null, resolver };
    const detector = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
    const buscar = async () => {
      if (!activo) return;
      try {
        const res = await detector.detect(video);
        if (res.length) return cerrar(res[0].rawValue);
      } catch (e) {
        // cuadro sin código: se sigue intentando
      }
      if (activo) activo.timer = setTimeout(buscar, 300);
    };
    video.play().then(buscar).catch(() => {
      if (detener()) resolver(pedirNumero('No se pudo usar la cámara.'));
    });
  });
}

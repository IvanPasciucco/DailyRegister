// Guarda la app (no los datos) para que abra sin señal.
// Estrategia "red primero": con conexión siempre trae la versión nueva; sin conexión usa la guardada.
// Este archivo es una plantilla: al compilar (vite.config.js) se completan la versión y la lista de archivos,
// así cada publicación tiene su propia caché y la app abierta muestra "Hay una versión nueva".
const CACHE = 'dailyregister-__VERSION__';
const ARCHIVOS = __ARCHIVOS__;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  // Solo archivos propios por GET; las llamadas a Google Apps Script van directo a la red
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  // cache: 'no-cache' le pregunta siempre al servidor si cambió (evita los 10 minutos de caché de GitHub Pages)
  event.respondWith(
    fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
      .then((res) => {
        if (res.ok) {
          const copia = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copia));
        }
        return res;
      })
      .catch(() =>
        caches.match(req, { ignoreSearch: true })
          .then((r) => r || (req.mode === 'navigate' ? caches.match('./index.html') : undefined))
          .then((r) => r || Response.error())
      )
  );
});

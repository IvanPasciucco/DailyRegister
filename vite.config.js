import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { defineConfig } from 'vite';

// Genera dist/sw.js a partir de src/sw.js con la lista de archivos compilados y una versión
// calculada sobre su contenido: si algo cambia, cambia la caché y los teléfonos se actualizan.
function serviceWorker() {
  let outDir;
  return {
    name: 'service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const archivos = [];
      const recorrer = (dir) => readdirSync(dir, { withFileTypes: true }).forEach((e) => {
        const ruta = join(dir, e.name);
        if (e.isDirectory()) recorrer(ruta);
        else archivos.push(ruta);
      });
      recorrer(outDir);

      const hash = createHash('sha256');
      const lista = archivos
        .map((f) => relative(outDir, f).split('\\').join('/'))
        .filter((f) => f !== 'sw.js')
        .sort();
      lista.forEach((f) => hash.update(f).update(readFileSync(join(outDir, f))));

      const plantilla = readFileSync(resolve('src/sw.js'), 'utf8');
      const sw = plantilla
        .replace('__VERSION__', hash.digest('hex').slice(0, 10))
        .replace('__ARCHIVOS__', JSON.stringify(['./', ...lista.map((f) => './' + f)]));
      writeFileSync(join(outDir, 'sw.js'), sw);
    }
  };
}

// Versión visible al pie de la app: fecha de compilación (Argentina) y commit publicado
const fechaBuild = new Intl.DateTimeFormat('es-AR', {
  timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
}).format(new Date()).replace(',', '');
const commit = (process.env.GITHUB_SHA || '').slice(0, 7) || 'local';

export default defineConfig({
  define: {
    __VERSION_APP__: JSON.stringify(`${fechaBuild} · ${commit}`)
  },
  // Rutas relativas: GitHub Pages sirve la app en /DailyRegister/
  base: './',
  plugins: [serviceWorker()],
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.js']
  }
});

# DailyRegister

Registro diario de comidas para Sole e Iván. Es una PWA (se instala en el teléfono y funciona sin señal) que usa una planilla de Google como base de datos, a través de un Apps Script publicado como API.

- App: https://ivanpasciucco.github.io/DailyRegister/
- Front: JavaScript sin frameworks, compilado con [Vite](https://vite.dev).
- API: Google Apps Script, subido desde el repo con [clasp](https://github.com/google/clasp).

## Estructura

```
index.html              Esqueleto: cada sección la arma un componente
public/                 Archivos que se copian tal cual (manifest, íconos)
src/
  main.js               Arranque: monta componentes, service worker y eventos globales
  config.js             URL de la API, usuarios, comidas y constantes
  estado.js             Estado compartido y bus de eventos (escuchar / emitir)
  tema.js               Tema de cada usuario y modo oscuro
  sw.js                 Plantilla del service worker (el build completa versión y archivos)
  lib/                  Utilidades puras: fechas, texto, localStorage, DOM
  servicios/            Lógica y datos: API, cola sin conexión, día, historial, peso, alimentos...
  componentes/          Cada tarjeta de la pantalla: arma su HTML y maneja sus eventos
  estilos/              base.css, componentes.css, temas.css
apps-script/            API en Apps Script (un archivo por tema) + appsscript.json
tests/                  Pruebas con Vitest (app de punta a punta, funciones y Apps Script)
```

Cómo se conectan las partes:

- Los **servicios** cambian el `estado` y avisan con `emitir('datos')`, `emitir('cola')`, etc.
- Los **componentes** escuchan esos eventos y se vuelven a pintar. No se llaman entre sí: si uno necesita algo de otro, emite un evento (por ejemplo `elegir-alimento`).
- Los botones llevan `data-accion="..."` y cada componente los atiende con `delegar()`: no hay `onclick` en el HTML.

## Desarrollo

Requiere Node 20 o más nuevo.

```bash
npm install
npm run dev        # servidor local con recarga automática
npm test           # todas las pruebas
npm run build      # compila en dist/
npm run preview    # sirve dist/ para probar la versión compilada
```

Las pruebas no tocan la planilla real: usan un backend falso (`tests/backend-falso.js`) y una planilla simulada para el Apps Script.

## Publicar la app

Cada push a `main` corre las pruebas, compila y publica en GitHub Pages (`.github/workflows/publicar.yml`). En los pull requests solo corren las pruebas.

Configuración necesaria, una sola vez: en GitHub, **Settings → Pages → Source: GitHub Actions**.

El service worker se genera en cada build con una versión nueva, así que la app abierta muestra "Hay una versión nueva" sin tener que cambiar nada a mano.

## Publicar el Apps Script (clasp)

Configuración, una sola vez:

1. Activar la API de Apps Script en https://script.google.com/home/usersettings (es gratis).
2. Iniciar sesión: `npx clasp login`
3. Copiar `.clasp.json.example` como `.clasp.json` y poner el ID del script (en el editor de Apps Script: ⚙️ Configuración del proyecto → IDs → ID de secuencia de comandos). `.clasp.json` no se sube al repo.

Después, para cada cambio:

```bash
npm run gas:push     # sube el código al proyecto (sin publicar)
npm run gas:deploy   # sube y publica una versión nueva en la misma URL de la API
```

`clasp push` reemplaza todos los archivos del proyecto en Google por los de `apps-script/`.

Funciones para ejecutar a mano desde el editor:

- `instalarDisparador`: crea el cierre diario a las 00 (hora Argentina), que archiva el día en "Historial" y limpia las pestañas de registro.
- `instalarRecordatorio`: crea el recordatorio por mail de las 22 (hora Argentina). Le llega a cada usuario si no cargó la cena o le falta proteína; si el día está completo, no se manda nada. Los mails se configuran en Propiedades del script: `EMAIL_SOLE` y `EMAIL_IVAN` (si falta uno, a ese usuario no se le envía). La primera vez Google pide permiso para enviar mails.
- `instalarResumenSemanal`: crea el resumen semanal por mail de los lunes a las 8 (semana anterior, de lunes a domingo): días cargados y en meta, promedios contra la meta, cambio de peso, mejor día, día para mejorar y resultado del desafío. Usa los mismos `EMAIL_SOLE` y `EMAIL_IVAN`. Para ver cómo queda sin enviar nada: `probarResumenSemanal` (lo muestra en el registro de ejecución).
- `instalarRespaldo`: crea el respaldo semanal (lunes 03:00) y hace la primera copia en el momento. Cada copia es la planilla completa en la carpeta de Drive "DailyRegister - Copias"; se guardan las últimas 8 y las más viejas van a la papelera de Drive. La primera vez Google pide permiso para usar Drive. `probarRespaldo` hace una copia en el momento y muestra el link.

Si un cambio del script usa un permiso nuevo de Google (por ejemplo, enviar mails), el orden es: `npm run gas:push`, ejecutar desde el editor la función que lo usa y aceptar el permiso, y recién después `npm run gas:deploy`. Así la API publicada no queda esperando una autorización.

Clave de acceso (**obligatoria**): en el editor, Configuración del proyecto → Propiedades del script → `CLAVE_APP`. La app la pide una vez por teléfono. Como la URL de la API está en este repo público, sin `CLAVE_APP` la API no responde a nada.

Seguridad básica:
- Todo texto que llega a la planilla pasa por `textoSeguro` (Util.js): si empieza con `=`, `+`, `-` o `@` se guarda como texto y no como fórmula. Lo mismo en los CSV de la copia de seguridad.
- Cantidades y macros se validan en el script (números entre 0 y 10.000, nombres de hasta 100 caracteres).
- La página tiene Content-Security-Policy: solo ejecuta sus propios scripts y solo se conecta a la API (Apps Script), a Open Food Facts y a sí misma.
- Las claves (`CLAVE_APP`, `GEMINI_API_KEY`) están solo en las propiedades del script, nunca en el código.

## Columnas que agrega el Apps Script

- **Tabla de Alimentos:** `Código de barras`, `Azúcares` y `Sodio (mg)` se crean solas al final del encabezado la primera vez que se guarda uno de esos datos. Si ya existen (con esos nombres), se usan.
- **Pestañas de registro:** la hora de cada carga va en la columna **L**, solo si su encabezado (fila 11) está vacío o dice `Hora` y la columna no tiene otros datos. Si L ya se usa para otra cosa, la hora no se guarda y no se toca nada.
- **Historial:** se suma la columna `Hora` (K) y `Origen` (L). Los registros cargados o corregidos desde la app para un día pasado (hasta 62 días atrás) llevan `app` en Origen: el cierre diario no los toma como un día ya archivado. En Historial los valores son fijos (no fórmulas): al cargar se calculan con la Tabla de Alimentos y al cambiar la cantidad se escalan.

## Carga con Gemini (foto o descripción)

En la hoja de agregar, "📷 Cargar con foto o descripción" manda la foto (achicada a ~200 KB) o el texto al Apps Script, que consulta a Gemini y devuelve los alimentos estimados. La app muestra la lista para ajustar gramos o quitar filas antes de cargar. Cada alimento se carga por gramos: si ya está en la tabla se usan sus valores; si no, se agrega con lo estimado.

Configuración (una sola vez):

1. Crear una clave en [Google AI Studio](https://aistudio.google.com/apikey).
2. En el editor de Apps Script: **Configuración del proyecto → Propiedades del script → Agregar propiedad**: `GEMINI_API_KEY` con la clave. La clave queda en el servidor; nunca va en el código (el repo es público).
3. Opcional: `GEMINI_MODELO` (por ejemplo `gemini-2.5-flash`). Si no está, se usa el modelo Flash estable más nuevo disponible.
4. `npm run gas:push`, abrir `Gemini.js` en el editor y ejecutar `probarGemini` (pide autorizar la conexión externa y muestra el resultado en el registro). Después `npm run gas:deploy`.

Sin la clave (o sin conexión con Gemini) sigue funcionando la alternativa manual: copiar el pedido, pegarlo en Gemini con la foto y pegar en la app el CSV que devuelve (`alimento;gramos;kcal;proteinas;carbos;grasas;fibra`, valores para la cantidad del plato).

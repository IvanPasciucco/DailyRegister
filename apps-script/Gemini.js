// Análisis de comidas con Gemini: una foto del plato o una descripción ("2 huevos y una tostada")
// se convierte en una lista de alimentos con gramos y macros estimados. La app muestra la lista para
// confirmar antes de cargar nada.
//
// Configuración (Configuración del proyecto → Propiedades del script):
//   GEMINI_API_KEY  clave de Google AI Studio (obligatoria; nunca va en el código, que es público)
//   GEMINI_MODELO   opcional, por ejemplo "gemini-2.5-flash". Si no está, se usa el Flash más nuevo disponible.

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/';
const GEMINI_MAX_IMAGEN = 4 * 1024 * 1024;   // base64 de la foto ya achicada por la app (~200 KB normalmente)

const GEMINI_INSTRUCCIONES = [
  'Sos un nutricionista. Estimá cada alimento de la comida (foto o descripción) por separado.',
  'Para cada uno: nombre corto en español rioplatense, gramos estimados de lo que se ve o se describe,',
  'y kcal, proteinas, carbos, grasas y fibra en gramos para ESA cantidad (no por 100 g).',
  'Si hay una referencia de tamaño (plato, cubiertos, mano) usala para estimar las porciones.',
  'Si no es comida, devolvé una lista vacía.'
].join(' ');

const GEMINI_ESQUEMA = {
  type: 'OBJECT',
  properties: {
    alimentos: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          alimento: { type: 'STRING' },
          gramos: { type: 'NUMBER' },
          kcal: { type: 'NUMBER' },
          proteinas: { type: 'NUMBER' },
          carbos: { type: 'NUMBER' },
          grasas: { type: 'NUMBER' },
          fibra: { type: 'NUMBER' }
        },
        required: ['alimento', 'gramos', 'kcal', 'proteinas', 'carbos', 'grasas', 'fibra']
      }
    }
  },
  required: ['alimentos']
};

function claveGemini() {
  const k = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!k) throw new Error('Falta configurar GEMINI_API_KEY en las propiedades del script.');
  return k;
}

// Modelo a usar: el configurado, o el Flash estable más nuevo que acepte generateContent (se recuerda 6 horas)
function modeloGemini() {
  const fijo = PropertiesService.getScriptProperties().getProperty('GEMINI_MODELO');
  if (fijo) return fijo.replace(/^models\//, '');
  const cache = CacheService.getScriptCache();
  const guardado = cache.get('gemini_modelo');
  if (guardado) return guardado;

  const res = UrlFetchApp.fetch(GEMINI_URL + 'models?pageSize=200', {
    headers: { 'x-goog-api-key': claveGemini() }, muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) throw new Error('Gemini: no se pudo leer la lista de modelos (' + res.getResponseCode() + ').');
  const nombres = (JSON.parse(res.getContentText()).models || [])
    .filter(m => (m.supportedGenerationMethods || []).indexOf('generateContent') !== -1)
    .map(m => String(m.name).replace(/^models\//, ''));
  const modelo = elegirModeloFlash(nombres);
  if (!modelo) throw new Error('Gemini: no hay un modelo Flash disponible. Configurá GEMINI_MODELO.');
  cache.put('gemini_modelo', modelo, 6 * 3600);
  return modelo;
}

// "gemini-2.5-flash" antes que "gemini-2.0-flash"; sin variantes lite, preview, experimentales, de imagen o audio
function elegirModeloFlash(nombres) {
  const version = n => { const m = n.match(/gemini-(\d+(?:\.\d+)?)/); return m ? Number(m[1]) : 0; };
  const candidatos = nombres.filter(n => /^gemini-\d+(\.\d+)?-flash$/.test(n));
  candidatos.sort((a, b) => version(b) - version(a));
  return candidatos[0] || null;
}

// datos: { imagen: base64 (sin "data:..."), mimeType, texto }. Devuelve { alimentos: [...], modelo }
function analizarComida(usuario, datos) {
  const d = datos || {};
  const texto = String(d.texto || '').trim().slice(0, 1000);
  const imagen = d.imagen ? String(d.imagen) : '';
  if (!imagen && !texto) throw new Error('Mandá una foto o una descripción de la comida.');
  if (imagen.length > GEMINI_MAX_IMAGEN) throw new Error('La foto es demasiado grande.');
  const mime = /^image\/(jpeg|png|webp)$/.test(d.mimeType) ? d.mimeType : 'image/jpeg';

  const partes = [];
  if (imagen) partes.push({ inline_data: { mime_type: mime, data: imagen } });
  partes.push({ text: GEMINI_INSTRUCCIONES + (texto ? '\nDescripción o aclaración: ' + texto : '') });

  const modelo = modeloGemini();
  const res = UrlFetchApp.fetch(GEMINI_URL + 'models/' + modelo + ':generateContent', {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-goog-api-key': claveGemini() },
    payload: JSON.stringify({
      contents: [{ parts: partes }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: GEMINI_ESQUEMA, temperature: 0.2 }
    }),
    muteHttpExceptions: true
  });
  const codigo = res.getResponseCode();
  if (codigo === 404) CacheService.getScriptCache().remove('gemini_modelo');   // el modelo dejó de existir
  if (codigo === 429) throw new Error('Gemini está ocupado o se llegó al límite gratuito. Probá en un rato.');
  if (codigo !== 200) throw new Error('Gemini respondió ' + codigo + ': ' + mensajeGemini(res.getContentText()));

  return { alimentos: leerRespuestaGemini(res.getContentText()), modelo: modelo };
}

function mensajeGemini(txt) {
  try { return JSON.parse(txt).error.message; } catch (e) { return String(txt).slice(0, 200); }
}

// Saca la lista de la respuesta de Gemini y descarta lo que no tenga sentido
function leerRespuestaGemini(txt) {
  const json = JSON.parse(txt);
  const cand = json.candidates && json.candidates[0];
  const partes = (cand && cand.content && cand.content.parts) || [];
  const texto = partes.map(p => p.text || '').join('');
  if (!texto) throw new Error('Gemini no devolvió resultados' + (cand && cand.finishReason ? ' (' + cand.finishReason + ')' : '') + '.');
  let datos;
  try { datos = JSON.parse(texto.replace(/^```(json)?|```$/g, '').trim()); } catch (e) { throw new Error('Gemini devolvió algo que no se pudo leer.'); }
  const n = v => { const x = Number(v); return isFinite(x) && x >= 0 ? Math.round(x * 10) / 10 : 0; };
  return (datos.alimentos || [])
    .map(a => ({
      alimento: String(a.alimento || '').trim().slice(0, 80),
      gramos: n(a.gramos), kcal: n(a.kcal), proteinas: n(a.proteinas), carbos: n(a.carbos), grasas: n(a.grasas), fibra: n(a.fibra)
    }))
    .filter(a => a.alimento && a.gramos > 0 && a.kcal > 0 && a.kcal <= 5000);
}

// Para ejecutar desde el editor: autoriza la conexión externa y prueba la clave con una descripción
function probarGemini() {
  const r = analizarComida(USUARIO_POR_DEFECTO, { texto: '2 huevos revueltos y una tostada de pan blanco con manteca' });
  Logger.log('Modelo: ' + r.modelo);
  Logger.log(JSON.stringify(r.alimentos, null, 2));
}

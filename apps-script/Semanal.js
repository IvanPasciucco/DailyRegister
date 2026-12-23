// Resumen semanal por mail: los lunes a la mañana, a cada uno, cómo le fue de lunes a domingo:
// promedios contra la meta, días en meta, cambio de peso, resultado del desafío y su mejor y peor día.
// Usa los mismos mails que el recordatorio (EMAIL_SOLE y EMAIL_IVAN en las propiedades del script).
// Configuración: ejecutar instalarResumenSemanal una vez desde el editor.

const HORA_RESUMEN_SEMANAL = 8;
const DIAS_SEMANA_LARGO = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

function instalarResumenSemanal() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'enviarResumenesSemanales')
    .forEach(t => ScriptApp.deleteTrigger(t));

  ScriptApp.newTrigger('enviarResumenesSemanales')
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay.MONDAY)
    .atHour(HORA_RESUMEN_SEMANAL)
    .inTimezone(ZONA_HORARIA)
    .create();
}

function enviarResumenesSemanales() {
  const props = PropertiesService.getScriptProperties();
  const semana = semanaAnterior();
  const datos = {};
  Object.keys(SHEETS_POR_USUARIO).forEach(u => { datos[u] = datosSemana(u, semana); });
  Object.keys(SHEETS_POR_USUARIO).forEach(usuario => {
    const email = props.getProperty('EMAIL_' + usuario.toUpperCase());
    if (!email) return;
    const m = mensajeSemanal(usuario, semana, datos);
    if (m) MailApp.sendEmail(email, m.asunto, m.cuerpo);
  });
}

// Última semana completa (lunes a domingo) antes de hoy, en Argentina
function semanaAnterior() {
  const hoy = fechaArgentina(0);
  const d = new Date(hoy + 'T12:00:00');
  const atras = ((d.getDay() + 6) % 7) + 7;   // días desde el lunes de la semana pasada
  const iso = n => Utilities.formatDate(new Date(d.getTime() - n * 86400000), ZONA_HORARIA, 'yyyy-MM-dd');
  return { desde: iso(atras), hasta: iso(atras - 6) };
}

// Un día "en meta": proteína cumplida sin pasarse más del 10% de calorías (igual que en la app)
function enMetaSemanal(d, meta) {
  return meta.proteinas > 0 && d.proteinas >= meta.proteinas && !(meta.kcal > 0 && d.kcal > meta.kcal * 1.1);
}

function datosSemana(usuario, semana) {
  const h = getHistorial(usuario, 21);
  const dias = h.dias.filter(d => d.fecha >= semana.desde && d.fecha <= semana.hasta && d.kcal > 0);
  const pesos = getPesos(usuario, 30).pesos;
  return { meta: h.meta, dias: dias, pesos: pesos };
}

function mensajeSemanal(usuario, semana, datos) {
  const yo = datos[usuario];
  const nombre = usuario === 'Ivan' ? 'Iván' : usuario;
  const fmt = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');   // 1.850 (sin depender de Intl)
  const fechaCorta = iso => iso.slice(8, 10) + '/' + iso.slice(5, 7);
  const titulo = 'semana del ' + fechaCorta(semana.desde) + ' al ' + fechaCorta(semana.hasta);
  const pie = '\n\nVer en la app: ' + URL_APP;

  if (!yo.dias.length) {
    return {
      asunto: 'DailyRegister: tu ' + titulo,
      cuerpo: 'Hola ' + nombre + ', la ' + titulo + ' no tuvo días cargados. ¡Esta semana arrancamos de nuevo!' + pie
    };
  }

  const n = yo.dias.length;
  const prom = k => yo.dias.reduce((s, d) => s + d[k], 0) / n;
  const enMeta = yo.dias.filter(d => enMetaSemanal(d, yo.meta)).length;
  const lineas = ['Hola ' + nombre + ', así te fue la ' + titulo + ':', ''];
  lineas.push('• Días cargados: ' + n + ' de 7');
  lineas.push('• Días en meta: ' + enMeta + (enMeta === n && n >= 5 ? ' 🎉' : ''));
  lineas.push('• Calorías promedio: ' + fmt(prom('kcal')) + ' (meta ' + fmt(yo.meta.kcal) + ')');
  lineas.push('• Proteína promedio: ' + fmt(prom('proteinas')) + ' g (meta ' + fmt(yo.meta.proteinas) + ' g)');

  // Peso: último de la semana contra el último de antes de la semana
  const hasta = yo.pesos.filter(p => p.fecha <= semana.hasta);
  const antes = yo.pesos.filter(p => p.fecha < semana.desde);
  if (hasta.length && antes.length && hasta[hasta.length - 1].fecha >= semana.desde) {
    const dif = hasta[hasta.length - 1].peso - antes[antes.length - 1].peso;
    const kg = Math.abs(dif).toFixed(1).replace('.', ',');
    lineas.push('• Peso: ' + String(hasta[hasta.length - 1].peso).replace('.', ',') + ' kg (' +
      (Math.abs(dif) < 0.05 ? 'igual que la semana anterior' : (dif < 0 ? '−' : '+') + kg + ' kg') + ')');
  }

  // Mejor día: en meta y con más proteína; peor: el que más se pasó de calorías (o el de menos proteína)
  const nombreDia = iso => DIAS_SEMANA_LARGO[new Date(iso + 'T12:00:00').getDay()] + ' ' + fechaCorta(iso);
  const ordenados = yo.dias.slice().sort((a, b) => (enMetaSemanal(b, yo.meta) - enMetaSemanal(a, yo.meta)) || (b.proteinas - a.proteinas));
  const mejor = ordenados[0];
  if (enMetaSemanal(mejor, yo.meta)) lineas.push('• Mejor día: ' + nombreDia(mejor.fecha) + ' (' + fmt(mejor.kcal) + ' kcal · ' + fmt(mejor.proteinas) + ' g de proteína)');
  const pasados = yo.dias.filter(d => yo.meta.kcal > 0 && d.kcal > yo.meta.kcal * 1.1).sort((a, b) => b.kcal - a.kcal);
  const peor = pasados[0] || yo.dias.slice().sort((a, b) => a.proteinas - b.proteinas)[0];
  if (n > 1 && peor !== mejor && !enMetaSemanal(peor, yo.meta)) {
    lineas.push('• Para mejorar: ' + nombreDia(peor.fecha) + ' (' + fmt(peor.kcal) + ' kcal · ' + fmt(peor.proteinas) + ' g de proteína)');
  }

  // Desafío contra el otro
  const otro = Object.keys(datos).find(u => u !== usuario);
  if (otro) {
    const suyo = datos[otro].dias.filter(d => enMetaSemanal(d, datos[otro].meta)).length;
    const nombreOtro = otro === 'Ivan' ? 'Iván' : otro;
    const resultado = enMeta > suyo ? '¡Ganaste! 🏆' : enMeta < suyo ? 'Ganó ' + nombreOtro + '.' : 'Empate.';
    lineas.push('', 'Desafío: ' + nombre + ' ' + enMeta + ' – ' + suyo + ' ' + nombreOtro + '. ' + resultado);
  }

  return { asunto: 'DailyRegister: tu ' + titulo, cuerpo: lineas.join('\n') + pie };
}

// Para probar desde el editor: arma (sin enviar) el resumen de cada uno y lo muestra en el registro
function probarResumenSemanal() {
  const semana = semanaAnterior();
  const datos = {};
  Object.keys(SHEETS_POR_USUARIO).forEach(u => { datos[u] = datosSemana(u, semana); });
  Object.keys(SHEETS_POR_USUARIO).forEach(u => {
    const m = mensajeSemanal(u, semana, datos);
    Logger.log(m.asunto + '\n' + m.cuerpo);
  });
}

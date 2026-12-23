// Recordatorio nocturno por mail: si al usuario le falta cargar la cena o la proteína del día, le llega un aviso.
// Configuración (una vez):
//   1. Propiedades del script: EMAIL_SOLE y EMAIL_IVAN con el mail de cada uno (si falta, a ese usuario no se le envía).
//   2. Ejecutar instalarRecordatorio desde el editor y aceptar el permiso para enviar mails.

function instalarRecordatorio() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'enviarRecordatorios')
    .forEach(t => ScriptApp.deleteTrigger(t));

  ScriptApp.newTrigger('enviarRecordatorios')
    .timeBased()
    .everyDays(1)
    .atHour(HORA_RECORDATORIO)
    .inTimezone(ZONA_HORARIA)
    .create();
}

function enviarRecordatorios() {
  const props = PropertiesService.getScriptProperties();
  Object.keys(SHEETS_POR_USUARIO).forEach(usuario => {
    const email = props.getProperty('EMAIL_' + usuario.toUpperCase());
    if (!email) return;
    const mensaje = mensajeRecordatorio(usuario);
    if (mensaje) MailApp.sendEmail(email, mensaje.asunto, mensaje.cuerpo);
  });
}

// null si el día está completo (cena cargada y proteína cumplida): en ese caso no se manda nada
function mensajeRecordatorio(usuario) {
  const sh = getSheetForUser(usuario);
  const registros = leerRegistros(sh);
  const r = leerResumen(sh);
  const nombre = usuario === 'Ivan' ? 'Iván' : usuario;
  const pie = '\n\nCargalo en ' + URL_APP;

  if (!registros.length) {
    return {
      asunto: 'DailyRegister: ¿cargaste lo de hoy?',
      cuerpo: 'Hola ' + nombre + ', todavía no hay nada cargado hoy.' + pie
    };
  }

  const faltaProteina = Math.round(r.meta.proteinas - r.consumido.proteinas);
  const sinCena = !registros.some(x => x.comida === 'Cena');
  if (!sinCena && faltaProteina <= 0) return null;

  const lineas = ['Hola ' + nombre + ', así va el día:',
    '• ' + Math.round(r.consumido.kcal) + ' de ' + Math.round(r.meta.kcal) + ' kcal'];
  if (faltaProteina > 0) lineas.push('• Te faltan ' + faltaProteina + ' g de proteína');
  if (sinCena) lineas.push('• Todavía no cargaste la cena');
  return { asunto: 'DailyRegister: recordatorio del día', cuerpo: lineas.join('\n') + pie };
}

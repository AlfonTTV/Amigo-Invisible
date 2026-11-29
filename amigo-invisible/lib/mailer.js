// Envío de correos. Elige el proveedor según las variables de entorno:
//   RESEND_API_KEY  -> Resend (necesita un dominio verificado para escribir a otras personas)
//   BREVO_API_KEY   -> Brevo (basta con verificar tu propio correo como remitente)
//   MAIL_PROVIDER=console -> no envía nada, solo lo muestra en la consola (para pruebas)
// MAIL_FROM es la dirección remitente y MAIL_FROM_NAME el nombre que se ve.

function provider() {
  if (process.env.MAIL_PROVIDER === 'console') return 'console';
  if (process.env.RESEND_API_KEY) return 'resend';
  if (process.env.BREVO_API_KEY) return 'brevo';
  return null;
}

async function sendMail({ to, toName, subject, html, text }) {
  const p = provider();
  const from = process.env.MAIL_FROM;
  const fromName = process.env.MAIL_FROM_NAME || 'Amigo invisible';

  if (p === 'console') {
    console.log(`\n--- CORREO (simulado) para ${toName} <${to}> ---\n${subject}\n${text}\n`);
    return;
  }
  if (!p) throw new Error('No hay ningún servicio de correo configurado.');
  if (!from) throw new Error('Falta la variable MAIL_FROM (correo remitente).');

  let res;
  if (p === 'resend') {
    res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: `${fromName} <${from}>`, to: [to], subject, html, text }),
    });
  } else {
    res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: { name: fromName, email: from },
        to: [{ email: to, name: toName }],
        subject,
        htmlContent: html,
        textContent: text,
      }),
    });
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`El servicio de correo respondió ${res.status}: ${body.slice(0, 300)}`);
  }
}

module.exports = { sendMail, provider };

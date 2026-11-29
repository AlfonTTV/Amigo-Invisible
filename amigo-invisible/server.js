const express = require('express');
const crypto = require('crypto');
const path = require('path');
const { createStore } = require('./lib/store');
const { makeAssignments } = require('./lib/draw');
const { sendMail, provider } = require('./lib/mailer');

const PORT = process.env.PORT || 3000;
const MAX_PARTICIPANTS = 200;

let ADMIN_KEY = process.env.ADMIN_KEY;
if (!ADMIN_KEY) {
  ADMIN_KEY = crypto.randomBytes(9).toString('base64url');
  console.log(`\n⚠️  No has definido ADMIN_KEY. Clave temporal de administración: ${ADMIN_KEY}\n`);
}

const store = createStore();
const app = express();
app.use(express.json({ limit: '20kb' }));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

// ---------- utilidades ----------
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const clean = (v, max) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function isAdmin(req) {
  const given = Buffer.from(String(req.get('x-admin-key') || ''));
  const real = Buffer.from(ADMIN_KEY);
  return given.length === real.length && crypto.timingSafeEqual(given, real);
}
function requireAdmin(req, res, next) {
  if (!isAdmin(req)) return res.status(401).json({ error: 'Clave de administración incorrecta.' });
  next();
}
const wrap = (fn) => (req, res) =>
  fn(req, res).catch((e) => {
    if (!e.expose) console.error(e);
    res.status(e.status || 500).json({ error: e.expose ? e.message : 'Error interno del servidor.' });
  });
const fail = (status, message) => Object.assign(new Error(message), { status, expose: true });

function buildEmail(settings, giver, receiver) {
  const ev = settings.eventName || 'Amigo invisible';
  const lines = [];
  if (settings.budget) lines.push(['Presupuesto', settings.budget]);
  if (settings.date) lines.push(['Fecha del intercambio', settings.date]);

  const text =
    `¡Hola ${giver.name}!\n\n` +
    `Ya se ha hecho el sorteo de "${ev}".\n` +
    `Te ha tocado regalar a: ${receiver.name}\n\n` +
    lines.map(([k, v]) => `${k}: ${v}`).join('\n') +
    (settings.message ? `\n\n${settings.message}` : '') +
    `\n\n¡Shhh! No se lo cuentes a nadie 🤫`;

  const html = `<!doctype html><html><body style="margin:0;background:#f6f1ea;font-family:Georgia,'Times New Roman',serif;color:#2b2420">
  <div style="max-width:520px;margin:0 auto;padding:32px 20px">
    <div style="background:#fffdf9;border:1px solid #e8dccb;border-radius:14px;padding:32px 28px">
      <p style="margin:0 0 4px;font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:#a3402f">${esc(ev)}</p>
      <h1 style="margin:0 0 20px;font-size:26px;font-weight:normal">¡Hola, ${esc(giver.name)}!</h1>
      <p style="margin:0 0 8px;font-size:16px">Ya se ha hecho el sorteo. Te ha tocado regalar a…</p>
      <p style="margin:0 0 24px;font-size:32px;color:#a3402f">${esc(receiver.name)}</p>
      ${lines
        .map(
          ([k, v]) =>
            `<p style="margin:0 0 6px;font-size:15px"><span style="color:#7a6d62">${esc(k)}:</span> ${esc(v)}</p>`
        )
        .join('')}
      ${settings.message ? `<p style="margin:18px 0 0;font-size:15px;white-space:pre-line">${esc(settings.message)}</p>` : ''}
      <p style="margin:26px 0 0;font-size:14px;color:#7a6d62">¡Shhh! No se lo cuentes a nadie 🤫</p>
    </div>
  </div></body></html>`;

  return { subject: `🎁 ${ev}: ya sabes a quién regalas`, html, text };
}

async function emailGiver(state, giverId) {
  const giver = state.participants.find((p) => p.id === giverId);
  const receiver = state.participants.find((p) => p.id === state.draw.assignments[giverId]);
  try {
    await sendMail({ to: giver.email, toName: giver.name, ...buildEmail(state.settings, giver, receiver) });
    state.draw.emails[giverId] = { status: 'sent', at: new Date().toISOString() };
  } catch (e) {
    console.error(`Fallo enviando a ${giver.email}:`, e.message);
    state.draw.emails[giverId] = { status: 'error', error: e.message, at: new Date().toISOString() };
  }
}

// ---------- API pública ----------
app.get(
  '/api/info',
  wrap(async (req, res) => {
    const s = await store.read();
    res.json({
      settings: { eventName: s.settings.eventName, budget: s.settings.budget, date: s.settings.date },
      names: s.participants.map((p) => p.name),
      closed: !!s.draw,
    });
  })
);

app.post(
  '/api/register',
  wrap(async (req, res) => {
    const name = clean(req.body.name, 60);
    const email = clean(req.body.email, 120).toLowerCase();
    if (name.length < 2) throw fail(400, 'Escribe tu nombre.');
    if (!EMAIL_RE.test(email)) throw fail(400, 'Ese correo no parece válido.');

    await store.update((s) => {
      if (s.draw) throw fail(409, 'El sorteo ya se ha hecho, la inscripción está cerrada.');
      if (s.participants.length >= MAX_PARTICIPANTS) throw fail(409, 'Se ha alcanzado el máximo de participantes.');
      if (s.participants.some((p) => p.email === email))
        throw fail(409, 'Ese correo ya está apuntado. ¡No hace falta que te registres otra vez!');
      if (s.participants.some((p) => p.name.toLowerCase() === name.toLowerCase()))
        throw fail(409, 'Ya hay alguien con ese nombre. Añade tu apellido o una inicial para distinguiros.');
      s.participants.push({ id: crypto.randomUUID(), name, email, createdAt: new Date().toISOString() });
    });
    res.json({ ok: true });
  })
);

// ---------- API de administración ----------
app.post('/api/admin/login', requireAdmin, (req, res) => res.json({ ok: true }));

app.get(
  '/api/admin/state',
  requireAdmin,
  wrap(async (req, res) => {
    const s = await store.read();
    // Nunca se envían las parejas: así el organizador también puede jugar.
    res.json({
      settings: s.settings,
      participants: s.participants.map((p) => ({
        id: p.id,
        name: p.name,
        email: p.email,
        email_status: s.draw ? s.draw.emails[p.id] || null : null,
      })),
      draw: s.draw ? { doneAt: s.draw.doneAt } : null,
      mailProvider: provider(),
      storage: store.kind,
    });
  })
);

app.put(
  '/api/admin/settings',
  requireAdmin,
  wrap(async (req, res) => {
    await store.update((s) => {
      s.settings = {
        eventName: clean(req.body.eventName, 80) || 'Amigo invisible',
        budget: clean(req.body.budget, 60),
        date: clean(req.body.date, 80),
        message: String(req.body.message ?? '').trim().slice(0, 1000),
      };
    });
    res.json({ ok: true });
  })
);

app.delete(
  '/api/admin/participants/:id',
  requireAdmin,
  wrap(async (req, res) => {
    await store.update((s) => {
      if (s.draw) throw fail(409, 'No se puede quitar a nadie después del sorteo. Reinicia el sorteo primero.');
      s.participants = s.participants.filter((p) => p.id !== req.params.id);
    });
    res.json({ ok: true });
  })
);

app.post(
  '/api/admin/test-email',
  requireAdmin,
  wrap(async (req, res) => {
    const to = clean(req.body.to, 120);
    if (!EMAIL_RE.test(to)) throw fail(400, 'Correo de prueba no válido.');
    const s = await store.read();
    const mail = buildEmail(s.settings, { name: 'Prueba' }, { name: 'Persona de ejemplo' });
    try {
      await sendMail({ to, toName: 'Prueba', ...mail, subject: '[PRUEBA] ' + mail.subject });
    } catch (e) {
      throw fail(502, e.message);
    }
    res.json({ ok: true });
  })
);

app.post(
  '/api/admin/draw',
  requireAdmin,
  wrap(async (req, res) => {
    if (!provider()) throw fail(400, 'Configura primero el servicio de correo (mira el README).');
    const result = await store.update(async (s) => {
      if (s.draw) throw fail(409, 'El sorteo ya está hecho.');
      if (s.participants.length < 3) throw fail(400, 'Hacen falta al menos 3 participantes.');
      s.draw = {
        doneAt: new Date().toISOString(),
        assignments: makeAssignments(s.participants.map((p) => p.id)),
        emails: {},
      };
      for (const p of s.participants) await emailGiver(s, p.id);
      const errors = Object.values(s.draw.emails).filter((e) => e.status !== 'sent').length;
      return { sent: s.participants.length - errors, errors };
    });
    res.json(result);
  })
);

app.post(
  '/api/admin/resend/:id',
  requireAdmin,
  wrap(async (req, res) => {
    const status = await store.update(async (s) => {
      if (!s.draw) throw fail(409, 'Todavía no se ha hecho el sorteo.');
      if (!s.draw.assignments[req.params.id]) throw fail(404, 'Participante no encontrado.');
      await emailGiver(s, req.params.id);
      return s.draw.emails[req.params.id];
    });
    res.json(status);
  })
);

app.post(
  '/api/admin/reset',
  requireAdmin,
  wrap(async (req, res) => {
    await store.update((s) => {
      if (req.body.mode === 'all') s.participants = [];
      s.draw = null;
    });
    res.json({ ok: true });
  })
);

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Amigo invisible en http://localhost:${PORT}  (admin: /admin)`);
    console.log(`Almacenamiento: ${store.kind} · Correo: ${provider() || 'SIN CONFIGURAR'}`);
  });
}

module.exports = { app };

// Pruebas: el sorteo y el flujo completo de la web (con correos simulados).
const assert = require('assert');
const os = require('os');
const path = require('path');
const fs = require('fs');

const { makeAssignments } = require('./lib/draw');

// 1) El sorteo: nadie se toca a sí mismo y nadie se repite.
for (let n = 3; n <= 40; n++) {
  for (let t = 0; t < 300; t++) {
    const ids = Array.from({ length: n }, (_, i) => 'p' + i);
    const a = makeAssignments(ids);
    assert.strictEqual(Object.keys(a).length, n);
    const receivers = new Set(Object.values(a));
    assert.strictEqual(receivers.size, n, 'alguien recibe dos veces');
    for (const id of ids) {
      assert.ok(a[id], 'alguien no regala');
      assert.notStrictEqual(a[id], id, 'alguien se toca a sí mismo');
    }
  }
}
assert.throws(() => makeAssignments(['a', 'b']));
console.log('✓ Sorteo correcto en 11.400 pruebas (de 3 a 40 personas)');

// 2) Flujo completo por HTTP.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'amigo-'));
process.env.DATA_FILE = path.join(dir, 'data.json');
process.env.ADMIN_KEY = 'clave-test';
process.env.MAIL_PROVIDER = 'console';
delete process.env.DATABASE_URL;

const sent = [];
const origLog = console.log;
console.log = (...args) => { if (String(args[0]).includes('CORREO (simulado)')) sent.push(args.join(' ')); else origLog(...args); };

const { app } = require('./server');
const server = app.listen(0, async () => {
  const base = `http://localhost:${server.address().port}`;
  const call = async (m, p, body, admin) => {
    const r = await fetch(base + p, {
      method: m,
      headers: { 'Content-Type': 'application/json', ...(admin ? { 'x-admin-key': 'clave-test' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: r.status, data: await r.json().catch(() => null) };
  };
  try {
    assert.strictEqual((await call('GET', '/api/admin/state')).status, 401);
    assert.strictEqual((await call('PUT', '/api/admin/settings', { eventName: 'Navidad <b>2026</b>', budget: '20 €', date: '24 dic' }, true)).status, 200);

    const people = ['Ana', 'Luis', 'Marta', 'Pedro', 'Sofía'];
    for (const n of people) {
      const r = await call('POST', '/api/register', { name: n, email: n.toLowerCase().replace('í', 'i') + '@example.com' });
      assert.strictEqual(r.status, 200, JSON.stringify(r.data));
    }
    assert.strictEqual((await call('POST', '/api/register', { name: 'Otra', email: 'ANA@example.com' })).status, 409);
    assert.strictEqual((await call('POST', '/api/register', { name: 'x', email: 'no-es-correo' })).status, 400);

    const info = await call('GET', '/api/info');
    assert.deepStrictEqual(info.data.names, people);
    assert.ok(!JSON.stringify(info.data).includes('@'), 'la API pública no debe mostrar correos');

    const draw = await call('POST', '/api/admin/draw', null, true);
    assert.deepStrictEqual(draw.data, { sent: 5, errors: 0 });
    assert.strictEqual(sent.length, 5);
    assert.ok(sent.every((m) => m.includes('Navidad <b>2026</b>') && m.includes('20 €')));

    const st = await call('GET', '/api/admin/state', null, true);
    assert.ok(!JSON.stringify(st.data).includes('assignments'), 'el admin no debe ver las parejas');
    assert.strictEqual((await call('POST', '/api/register', { name: 'Tarde', email: 'tarde@example.com' })).status, 409);
    assert.strictEqual((await call('POST', '/api/admin/draw', null, true)).status, 409);

    const pid = st.data.participants[0].id;
    assert.strictEqual((await call('POST', '/api/admin/resend/' + pid, null, true)).data.status, 'sent');

    // Comprueba los correos: cada uno recibe a otra persona y nadie se repite.
    const got = sent.slice(0, 5).map((m) => {
      const to = m.match(/para (\S+)/)[1];
      const gets = m.match(/regalar a: (.+)/)[1].trim();
      return [to, gets];
    });
    assert.strictEqual(new Set(got.map((g) => g[1])).size, 5);
    for (const [to, gets] of got) assert.notStrictEqual(to, gets);

    assert.strictEqual((await call('POST', '/api/admin/reset', { mode: 'draw' }, true)).status, 200);
    assert.strictEqual((await call('GET', '/api/info')).data.closed, false);
    origLog('✓ Flujo completo: registro, duplicados, sorteo, correos, reenvío, cierre y reinicio');
  } catch (e) {
    origLog('✗', e);
    process.exitCode = 1;
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

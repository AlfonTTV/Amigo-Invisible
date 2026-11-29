// Guarda todo el estado del sorteo como un único documento JSON.
// - Si existe DATABASE_URL (Postgres, p. ej. en Render) se guarda ahí.
// - Si no, en un archivo data.json local (útil para probar en tu ordenador).
const fs = require('fs');
const path = require('path');

const EMPTY = () => ({
  settings: { eventName: 'Amigo invisible', budget: '', date: '', message: '' },
  participants: [],
  draw: null,
});

function fileBackend(file) {
  return {
    async load() {
      try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch (e) {
        if (e.code === 'ENOENT') return EMPTY();
        throw e;
      }
    },
    async save(state) {
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
      fs.renameSync(tmp, file);
    },
  };
}

function pgBackend(url) {
  const { Pool } = require('pg');
  const local = /localhost|127\.0\.0\.1/.test(url);
  const pool = new Pool({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false } });
  const ready = pool.query(
    'CREATE TABLE IF NOT EXISTS app_state (id text PRIMARY KEY, data jsonb NOT NULL)'
  );
  return {
    async load() {
      await ready;
      const r = await pool.query("SELECT data FROM app_state WHERE id = 'main'");
      return r.rows[0] ? r.rows[0].data : EMPTY();
    },
    async save(state) {
      await ready;
      await pool.query(
        "INSERT INTO app_state (id, data) VALUES ('main', $1) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data",
        [JSON.stringify(state)]
      );
    },
  };
}

function createStore() {
  const backend = process.env.DATABASE_URL
    ? pgBackend(process.env.DATABASE_URL)
    : fileBackend(process.env.DATA_FILE || path.join(__dirname, '..', 'data.json'));

  // Cola para que dos cambios simultáneos no se pisen.
  let queue = Promise.resolve();
  function update(fn) {
    const run = queue.then(async () => {
      const state = await backend.load();
      const result = await fn(state);
      await backend.save(state);
      return result;
    });
    queue = run.catch(() => {});
    return run;
  }
  function read() {
    const run = queue.then(() => backend.load());
    queue = run.catch(() => {});
    return run;
  }
  return { read, update, kind: process.env.DATABASE_URL ? 'postgres' : 'archivo' };
}

module.exports = { createStore };

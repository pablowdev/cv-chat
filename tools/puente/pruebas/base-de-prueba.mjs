// Para las pruebas: una base SQLite en memoria (node:sqlite) con la forma de better-sqlite3, la que usa Haven
// (prepare().run/get/all, exec, transaction y pragma), y las tablas de Haven que usan los modulos del puente.
// No es una prueba (no termina en .test.mjs): la importan las pruebas. Hace falta Node 22.5 o mas (node:sqlite).
import { DatabaseSync } from 'node:sqlite';

export function baseDePrueba() {
  const raw = new DatabaseSync(':memory:');
  let nivel = 0;
  const db = {
    exec: (sql) => { raw.exec(sql); return db; },
    prepare: (sql) => {
      const st = raw.prepare(sql);
      return { run: (...a) => st.run(...a), get: (...a) => st.get(...a), all: (...a) => st.all(...a) };
    },
    // como better-sqlite3: todo junto o nada; una adentro de otra va con un SAVEPOINT (como better-sqlite3), y si falla
    // la de adentro se deshace solo lo suyo
    transaction: (fn) => (...a) => {
      if (raw.isTransaction) {
        const sp = 'sp' + (++nivel);
        raw.exec('SAVEPOINT ' + sp);
        try { const r = fn(...a); raw.exec('RELEASE ' + sp); return r; } catch (e) { raw.exec('ROLLBACK TO ' + sp); raw.exec('RELEASE ' + sp); throw e; } finally { nivel--; }
      }
      raw.exec('BEGIN');
      try { const r = fn(...a); raw.exec('COMMIT'); return r; } catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
    pragma: (p, o) => {
      const filas = raw.prepare('PRAGMA ' + p).all();
      return o && o.simple ? (filas[0] ? Object.values(filas[0])[0] : undefined) : filas;
    },
  };
  db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT NOT NULL, display_name TEXT, is_admin INTEGER DEFAULT 0,
             is_guest INTEGER DEFAULT 0, avatar_shape TEXT, avatar TEXT, password_version INTEGER DEFAULT 1);
           CREATE TABLE server_settings (key TEXT PRIMARY KEY, value TEXT);`);
  return db;
}

// Una cuenta de Haven
export function cuenta(db, id, username, o = {}) {
  db.prepare('INSERT INTO users (id, username, is_guest, is_admin, avatar_shape) VALUES (?, ?, ?, ?, ?)')
    .run(id, username, o.invitado ? 1 : 0, o.admin ? 1 : 0, o.forma || null);
}

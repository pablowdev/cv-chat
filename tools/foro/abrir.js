// Abre a todos los foros pasados del foro viejo (o los vuelve a cerrar). Corre adentro del contenedor de Haven:
//
//   docker exec -u node -e MODO=ver    haven node /tools/foro/abrir.js   (como estan: privados o no, cuantos miembros)
//   docker exec -u node -e MODO=abrir  haven node /tools/foro/abrir.js   (publicos y con todos adentro)
//   docker exec -u node -e MODO=cerrar haven node /tools/foro/abrir.js   (privados otra vez, solo los administradores)
//
// Abrir: cada foro pasa a publico (como los canales que se crean abiertos) y despues el administrador "agrega a todos"
// por el socket, como desde la app (Haven les manda el foro a la lista al instante). Las cuentas nuevas se suman solas
// a los canales publicos (default_join_channels vacio en la configuracion del servidor). La web del foro
// (src/foroWeb.js) muestra solo los foros publicos.
// Cerrar: privados otra vez y fuera todos los que no son administradores (por el socket: "sacar" de la app).
'use strict';
const fs = require('fs');
const Database = require('/app/node_modules/better-sqlite3');
const PORT = process.env.PORT || 3000;
const MODO = process.env.MODO || 'ver';
const db = new Database('/data/haven.db', { fileMustExist: true });

function conectar(u) {
  const env = require('/app/node_modules/dotenv').parse(fs.readFileSync('/data/.env'));
  const token = require('/app/node_modules/jsonwebtoken').sign({ id: u.id, username: u.username, isAdmin: true, displayName: u.display_name || u.username, pwv: u.password_version || 1 }, env.JWT_SECRET, { expiresIn: '1h' });
  const llave = (db.prepare('SELECT valor FROM puente_llave WHERE id = 1').get() || {}).valor;
  return new Promise((ok, mal) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/socket.io/?EIO=4&transport=websocket`);
    let id = 0; const acks = new Map(); const errores = [];
    const c = {
      errores,
      pedir: (ev, d, ms = 15000) => new Promise((res, rej) => { const k = ++id; const t = setTimeout(() => { acks.delete(k); rej(new Error('sin respuesta a ' + ev)); }, ms); acks.set(k, (r) => { clearTimeout(t); res(r); }); ws.send('42' + k + JSON.stringify([ev, d])); }),
      cerrar: () => { try { ws.close(); } catch { /* ya */ } },
    };
    ws.onmessage = (m) => {
      const s = typeof m.data === 'string' ? m.data : '';
      if (s === '2') return ws.send('3');
      if (s.startsWith('0')) return ws.send('40' + JSON.stringify({ token, ...(llave ? { puente: llave } : {}) }));
      if (s.startsWith('40')) return ok(c);
      if (s.startsWith('44')) return mal(new Error('rechazado: ' + s.slice(2)));
      if (s.startsWith('43')) { const x = s.slice(2).match(/^(\d+)(.*)$/); if (x && acks.has(Number(x[1]))) { let d = null; try { d = JSON.parse(x[2]); } catch { /* nada */ } acks.get(Number(x[1]))(Array.isArray(d) ? d[0] : d); acks.delete(Number(x[1])); } return; }
      if (s.startsWith('42')) { try { const p = JSON.parse(s.slice(2).replace(/^\d+/, '')); if (p[0] === 'error-msg') errores.push(p[1]); } catch { /* nada */ } }
    };
    ws.onerror = () => mal(new Error('no se pudo conectar'));
  });
}

const foros = () => db.prepare(`SELECT c.id, c.code, c.name, c.is_private, (SELECT COUNT(*) FROM channel_members m WHERE m.channel_id = c.id) AS miembros
  FROM foro_viejo_foros f JOIN channels c ON c.id = f.channel_id ORDER BY c.position, c.id`).all();
const ver = () => { for (const f of foros()) console.log(`#${f.name}: ${f.is_private ? 'privado' : 'publico'}, ${f.miembros} miembros`); };

(async () => {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'foro_viejo_foros'").get()) { console.log('no hay foros pasados'); return; }
  const djc = db.prepare("SELECT value FROM server_settings WHERE key = 'default_join_channels'").get();
  console.log(`modo ${MODO} · las cuentas nuevas se suman a: ${djc && djc.value ? 'los canales de la lista ' + djc.value : 'todos los canales publicos'}`);
  if (MODO === 'ver') { ver(); return; }
  if (MODO !== 'abrir' && MODO !== 'cerrar') throw new Error('MODO tiene que ser ver, abrir o cerrar');
  const admin = db.prepare('SELECT id, username, display_name, password_version FROM users WHERE is_admin = 1 ORDER BY id LIMIT 1').get();
  const lista = foros();
  if (MODO === 'abrir') db.prepare(`UPDATE channels SET is_private = 0 WHERE id IN (${lista.map(() => '?').join(',')})`).run(...lista.map((f) => f.id));
  const c = await conectar(admin);
  try {
    for (const f of lista) {
      if (MODO === 'abrir') {
        const r = await c.pedir('add-all-members', { code: f.code });
        console.log(`#${f.name}: ${r && r.success ? 'abierto, ' + (r.added || 0) + ' sumados' : 'ERROR ' + JSON.stringify(r)}`);
      } else {
        const fuera = db.prepare(`SELECT m.user_id FROM channel_members m JOIN users u ON u.id = m.user_id WHERE m.channel_id = ? AND IFNULL(u.is_admin, 0) = 0`).all(f.id).map((x) => x.user_id);
        const r = fuera.length ? await c.pedir('update-channel-members', { code: f.code, add: [], remove: fuera }) : { success: true, removed: 0 };
        db.prepare('UPDATE channels SET is_private = 1 WHERE id = ?').run(f.id);
        console.log(`#${f.name}: ${r && r.success ? 'cerrado, ' + (r.removed != null ? r.removed : fuera.length) + ' fuera' : 'ERROR ' + JSON.stringify(r)}`);
      }
    }
  } finally { c.cerrar(); }
  if (c.errores.length) console.log('avisos de Haven:', c.errores.join(' | '));
  ver();
})().catch((err) => { console.error('ERROR', err.message); process.exit(1); });

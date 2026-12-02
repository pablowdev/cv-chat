// Pasar el historial importado de Discord a la cuenta que lo vincula (vincular.js, link). Con pocos mensajes va en el
// momento, en la misma transaccion del vinculo. Con muchos (hay quien tiene 56.000) va en tandas en segundo plano,
// devolviendole el hilo a Haven entre una y otra: de una sola vez el chat entero se trababa (1,4 s con 56.000,
// 2/12/2026). Lo que queda por pasar se anota en puente_historial_pendiente, asi un reinicio en el medio sigue despues.

let db, log, warn;
let EN_EL_MOMENTO = 2000; // hasta tantos mensajes, en el momento (unos 30 ms)
let TANDA = 1000;          // de a tantos en segundo plano (unos 15 ms cada tanda)
let andando = null;

function setup(ctx) {
  ({ db, log, warn } = ctx);
  if (ctx.enElMomento != null) EN_EL_MOMENTO = ctx.enElMomento; // las pruebas, con historiales chicos
  if (ctx.tanda) TANDA = ctx.tanda;
  db.exec(`CREATE TABLE IF NOT EXISTS puente_historial_pendiente (
    discord_user_id TEXT PRIMARY KEY,
    haven_user_id INTEGER NOT NULL,
    desde INTEGER NOT NULL DEFAULT 0,
    creado INTEGER NOT NULL
  )`);
  // Lo que quedo a medio pasar antes de un reinicio
  if (!ctx.sinReloj) { const t = setTimeout(() => seguir(), 20000); if (t.unref) t.unref(); }
}

const PASAR = `UPDATE messages SET user_id = ?, imported_from = NULL, webhook_username = NULL
  WHERE id IN (SELECT message_id FROM puente_autores WHERE discord_user_id = ? AND message_id > ? AND message_id <= ?)
    AND imported_from = 'discord'`;

// Se llama adentro de la transaccion del vinculo. Devuelve cuantos mensajes pasan (o van a pasar, si van en tandas).
function mover(havenUserId, discordUserId) {
  discordUserId = String(discordUserId);
  const total = db.prepare('SELECT COUNT(*) n FROM puente_autores WHERE discord_user_id = ?').get(discordUserId).n;
  if (total <= EN_EL_MOMENTO) return db.prepare(PASAR).run(havenUserId, discordUserId, 0, Number.MAX_SAFE_INTEGER).changes;
  db.prepare('INSERT OR REPLACE INTO puente_historial_pendiente (discord_user_id, haven_user_id, desde, creado) VALUES (?, ?, 0, ?)')
    .run(discordUserId, havenUserId, Date.now());
  setImmediate(() => seguir()); // despues de la transaccion del vinculo
  return total;
}

// Lo de un Discord que estaba pasando en tandas se deja (por ejemplo, un admin lo pasa a otra cuenta)
function olvidar(discordUserId) {
  db.prepare('DELETE FROM puente_historial_pendiente WHERE discord_user_id = ?').run(String(discordUserId));
}

// Una tanda: los siguientes TANDA mensajes de ese Discord, por id. true cuando ya no queda nada.
function tanda(p) {
  if (!db.prepare('SELECT 1 FROM users WHERE id = ?').get(p.haven_user_id)) { olvidar(p.discord_user_id); return { listo: true, n: 0, sinCuenta: true }; }
  const ids = db.prepare('SELECT message_id id FROM puente_autores WHERE discord_user_id = ? AND message_id > ? ORDER BY message_id LIMIT ?')
    .all(p.discord_user_id, p.desde, TANDA).map((r) => r.id);
  if (!ids.length) { olvidar(p.discord_user_id); return { listo: true, n: 0 }; }
  const hasta = ids[ids.length - 1];
  const n = db.transaction(() => {
    const c = db.prepare(PASAR).run(p.haven_user_id, p.discord_user_id, p.desde, hasta).changes;
    db.prepare('UPDATE puente_historial_pendiente SET desde = ? WHERE discord_user_id = ?').run(hasta, p.discord_user_id);
    return c;
  })();
  p.desde = hasta;
  return { listo: false, n };
}

// Pasa todo lo anotado, de a una tanda por vuelta del hilo
function seguir() {
  if (andando) return andando;
  andando = (async () => {
    for (;;) {
      const p = db.prepare('SELECT discord_user_id, haven_user_id, desde FROM puente_historial_pendiente ORDER BY creado LIMIT 1').get();
      if (!p) break;
      let movidos = 0, r;
      do {
        r = tanda(p);
        movidos += r.n;
        if (!r.listo) await new Promise((ok) => setImmediate(ok));
      } while (!r.listo);
      if (r.sinCuenta) warn(`historial: la cuenta Haven #${p.haven_user_id} ya no esta; el resto del historial de Discord ${p.discord_user_id} queda como estaba`);
      else log(`historial: ${movidos} mensajes de Discord ${p.discord_user_id} pasados a Haven #${p.haven_user_id} (en tandas)`);
    }
  })().catch((err) => warn('historial:', err.message)).finally(() => { andando = null; });
  return andando;
}

module.exports = { setup, mover, olvidar, seguir };

// Las partidas nuevas de los Juegos, en #que-paso (JUEGOS_CANAL, o el canal de los avisos del foro): quien
// armo una mesa abierta, de que juego, y el enlace para entrar (/app?truco=<id> y los demas: aviso.js abre
// la mesa ahi mismo). Las de la compu y las de solo invitados no se avisan. Como mucho un aviso cada
// 10 minutos por persona y juego (armar y cancelar seguido no llena el canal). Se escribe como los avisos
// del Marketplace (mercado.js): un mensaje del canal a nombre de "Juegos".
// Un juego puede pedir otro canal (canal: 'do-jueguito', el de "Buscar rivales en CV Chat" del Cstrike); si no esta, va al
// de siempre. Devuelve { id, codigo, nuevo }: el mensaje publicado, o el de hace menos de 10 minutos (nuevo: false).

const CANAL = () => String(process.env.JUEGOS_CANAL || process.env.FORO_CANAL || 'que-paso').trim().toLowerCase();
const CADA = 10 * 60e3;
const ultimo = new Map(); // "juego:usuario" -> { cuando, id, codigo }
const canalPorNombre = (db, nombre) => db.prepare('SELECT id, code FROM channels WHERE LOWER(name) = ? AND is_dm = 0 ORDER BY id LIMIT 1').get(String(nombre || '').trim().toLowerCase());

// db, io: los de cada juego. quien: el id de quien armo la mesa. texto: lo que sigue a su nombre
// ("armó una partida de **Truco** (a 30)"). enlace: /app?truco=<id>
function anunciar(db, io, warn, { juego, quien, texto, enlace, canal }) {
  try {
    const k = juego + ':' + quien;
    const antes = ultimo.get(k);
    if (antes && Date.now() - antes.cuando < CADA) return { id: antes.id, codigo: antes.codigo, nuevo: false };
    const ch = (canal && canalPorNombre(db, canal)) || canalPorNombre(db, CANAL());
    const u = db.prepare('SELECT COALESCE(display_name, username) nombre, is_guest FROM users WHERE id = ?').get(quien);
    // (las mesas de los invitados, que juegan sin cuenta, no se avisan)
    if (!ch || !u || u.is_guest) return;
    const base = String(process.env.PUBLIC_URL || '').replace(/\/+$/, '');
    const nombre = String(u.nombre).replace(/[*_~`|[\]]/g, '');
    const content = `🎮 **${nombre}** ${texto}: [entrar a la partida](${base}${enlace})`;
    const r = db.prepare('INSERT INTO messages (channel_id, user_id, content, is_webhook, webhook_username) VALUES (?, NULL, ?, 1, ?)').run(ch.id, content, 'Juegos');
    ultimo.set(k, { cuando: Date.now(), id: Number(r.lastInsertRowid), codigo: ch.code });
    if (ultimo.size > 500) ultimo.delete(ultimo.keys().next().value);
    io.to(`channel:${ch.code}`).emit('new-message', { channelCode: ch.code, message: {
      id: r.lastInsertRowid, content, created_at: new Date().toISOString(), username: 'Juegos', user_id: null,
      is_webhook: 1, webhook_username: 'Juegos', reactions: [], reply_to: null, replyContext: null, edited_at: null, thread: null } });
    // y a quienes pidieron que les avisen de las mesas de este juego (busco-partida.js)
    try { require('./busco-partida.js').avisar({ juego, quien, nombre, texto, enlace }); } catch (err) { if (warn) warn('juegos: busco:', err.message); }
    return { id: Number(r.lastInsertRowid), codigo: ch.code, nuevo: true };
  } catch (err) { if (warn) warn(`juegos: aviso en #${CANAL()}:`, err.message); }
}

// Si en una partida jugo un invitado (sin cuenta: se borra al irse) o alguien que ya no esta: esas no
// cuentan para el ranking ni las estadisticas (la compu, BOT = -1, y los asientos vacios no cuentan)
function conInvitado(db, ids) {
  try { return ids.some(id => Number(id) > 0 && (db.prepare('SELECT is_guest FROM users WHERE id = ?').get(id) || { is_guest: 1 }).is_guest); } catch { return false; }
}

// Una partida en juego con alguien que ya no esta (el invitado que se fue: Haven borra su cuenta al
// desconectarse) no la puede seguir nadie. Cada juego la cierra en su barrido:
//   - si queda alguien del club, gana por abandono (amistosa por el invitado: finish lo marca solo)
//   - si solo quedaba la compu (o nadie), se borra
// Devuelve null (estan todos), { gana: asiento } o { borrar: true }.
function seFue(db, jugadores, bot) {
  try {
    const falta = jugadores.map(id => Number(id) > 0 && !db.prepare('SELECT 1 FROM users WHERE id = ?').get(id));
    if (!falta.some(Boolean)) return null;
    const quedan = jugadores.map((id, i) => i).filter(i => !falta[i] && jugadores[i] !== bot);
    return quedan.length === 1 ? { gana: quedan[0] } : { borrar: true };
  } catch { return null; }
}

module.exports = { anunciar, canalPorNombre, conInvitado, seFue };

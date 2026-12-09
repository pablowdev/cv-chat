// El foro adentro de CV Chat. Hasta el 10/12/2026 esto le preguntaba al lector del foro viejo (vBulletin,
// deploy/foro/lector); ese foro quedo apagado para siempre y todo sale del foro de CV Chat: sus temas y respuestas son
// mensajes de los canales is_forum (haven/src/foro.js y foroWeb.js, que se leen desde aca: los dos corren adentro del
// mismo contenedor).
//
//  - Los temas nuevos del foro, en #que-paso (FORO_CANAL): cada tema nuevo, un aviso con el webhook "Foro" del canal,
//    con el nombre y la foto de quien lo escribio, como avisaba los del foro viejo. Empieza desde lo que haya cuando se
//    prende (no avisa lo viejo), espera 2 minutos (un tema borrado enseguida no se avisa) y solo avisa temas de las
//    ultimas 24 horas (lo que entre con fecha vieja, por ejemplo una importacion, no).
//  - Debajo de un enlace viejo del foro en el chat (/node/123, /forum/.../123-titulo; ?p=456 o #post456, una
//    respuesta): el tema con su conversacion (web: haven/public/js/modules/cv-imagenes.js), con lo que quedo en el
//    foro nuevo. GET /puente/api/foro/vista?url=
//  - GET /puente/api/foro/buscar?q=  temas del foro (el "/foro <texto>" del chat), con el buscador del foro nuevo.
// (/puente/api/foro/vivo era para las paginas del foro viejo, y la imagen de sus vistas previas, vistas.js foroJpg,
// tambien: sin el foro viejo no contestan. Las direcciones viejas llevan al foro nuevo con un 301, foroWeb.js.)

const CADA_MS = 60 * 1000, POR_VUELTA = 20, ESPERA_MS = 2 * 60 * 1000, VIGENTE_MS = 24 * 60 * 60 * 1000;
let db, log, warn, h, canal = '', foroUrl = '';
let andando = false;

const foroDe = () => require('/app/src/foro.js');
const webDe = () => require('/app/src/foroWeb.js');

function setup(ctx) {
  ({ db, log, warn, helpers: h } = ctx);
  canal = String(process.env.FORO_CANAL || '').trim().toLowerCase();
  foroUrl = String(process.env.FORO_URL || '').replace(/\/+$/, '');
  db.exec('CREATE TABLE IF NOT EXISTS puente_foro_estado (clave TEXT PRIMARY KEY, valor TEXT)');
  if (!canal) { log('foro: sin canal para avisar los temas nuevos (FORO_CANAL)'); return; }
  log(`foro: los temas nuevos del foro se avisan en #${canal}`);
  setTimeout(vuelta, 15000);
  setInterval(vuelta, CADA_MS);
}
// El foro viejo esta apagado: nada pregunta por el (monedas-fuentes.js y vistas.js lo miran antes de pedirle algo)
const on = () => false;
async function lector() { return null; }

const estado = (k, v) => {
  if (v === undefined) { const r = db.prepare('SELECT valor FROM puente_foro_estado WHERE clave = ?').get(k); return r ? r.valor : null; }
  db.prepare('INSERT INTO puente_foro_estado (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor').run(k, String(v));
};

// El canal de los avisos y su webhook "Foro" (el mismo de los avisos del foro viejo; si no esta, se crea con un token al azar)
function webhook() {
  const ch = db.prepare('SELECT id, code FROM channels WHERE LOWER(name) = ? AND COALESCE(is_dm, 0) = 0 ORDER BY id LIMIT 1').get(canal);
  if (!ch) return null;
  let w = db.prepare("SELECT token FROM webhooks WHERE channel_id = ? AND name = 'Foro' AND is_active = 1").get(ch.id);
  if (!w) {
    const token = require('crypto').randomBytes(32).toString('hex');
    const admin = db.prepare('SELECT id FROM users WHERE is_admin = 1 ORDER BY id LIMIT 1').get();
    db.prepare("INSERT INTO webhooks (channel_id, name, token, created_by) VALUES (?, 'Foro', ?, ?)").run(ch.id, token, admin ? admin.id : null);
    log(`foro: webhook creado para #${canal}`);
    w = { token };
  }
  return { ...ch, token: w.token };
}
async function publicar(w, body) {
  const r = await fetch(`http://127.0.0.1:${process.env.PORT || 3000}/api/webhooks/${w.token}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`webhook ${r.status} ${d.error || ''}`);
  return d.message_id;
}
const corto = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const nombre = n => corto(`${n || 'Alguien'} · foro`, 32);
// Sin lo que rompe el aviso (negritas, enlaces) y sin menciones que avisen a alguien
const limpio = s => String(s || '').replace(/[*_~`|[\]]/g, '').replace(/@/g, '@\u200b').replace(/\s+/g, ' ').trim();
// Una fecha de la base ("2026-12-10 13:05:00", en UTC) en milisegundos; null si no se entiende
function enMs(s) {
  const t = String(s || '').trim();
  if (!t) return null;
  const ms = Date.parse(t.includes('T') || /[zZ]$|[+-]\d\d:?\d\d$/.test(t) ? t : t.replace(' ', 'T') + 'Z');
  return Number.isFinite(ms) ? ms : null;
}
// Un foro que se ve sin cuenta especial: ni privado ni para algunos roles (como los foros publicos de foroWeb.js)
function foroPublico(c) {
  if (!c || !c.is_forum || c.is_dm || c.privado) return false;
  try { const g = c.role_gate ? JSON.parse(c.role_gate) : null; return !(g && Array.isArray(g.roles) && g.roles.length); } catch { return false; }
}
// La foto de alguien como direccion entera (la vista del chat y Discord no toman /uploads/... suelta)
function fotoEntera(f) {
  const s = String(f || '');
  if (/^https:\/\//i.test(s)) return s;
  if (s.startsWith('/uploads/')) { try { return webDe().sitios().chat + s; } catch { return null; } }
  return null;
}

// ── Los temas nuevos del foro, en #que-paso ──
async function vuelta() {
  if (andando) return;
  andando = true;
  try {
    const w = webhook();
    if (!w) return; // (todavia no hay canal)
    const K = 'nativo:desde:' + canal;
    const desde = estado(K);
    if (desde == null) {
      const r = db.prepare('SELECT MAX(id) AS m FROM messages').get();
      estado(K, Number((r && r.m) || 0));
      log(`foro: #${canal} avisa los temas nuevos desde el mensaje ${estado(K)}`);
      return;
    }
    const F = foroDe(), W = webDe(), s = W.sitios();
    const hasta = Number((db.prepare('SELECT MAX(id) AS m FROM messages').get() || {}).m || 0);
    const temas = db.prepare(`SELECT m.id, m.channel_id, m.title, m.content, m.created_at, m.user_id, COALESCE(m.nsfw, 0) AS nsfw,
        COALESCE(u.display_name, u.username, 'Alguien') AS autor, u.avatar AS foto,
        c.name AS canal, c.is_forum, COALESCE(c.is_dm, 0) AS is_dm, COALESCE(c.is_private, 0) AS privado, c.role_gate
      FROM messages m JOIN channels c ON c.id = m.channel_id LEFT JOIN users u ON u.id = m.user_id
      WHERE m.id > ? AND m.id <= ? AND m.thread_id IS NULL AND c.is_forum = 1 ORDER BY m.id LIMIT ?`).all(Number(desde), hasta, POR_VUELTA);
    let corte = false;
    for (const t of temas) {
      const ms = enMs(t.created_at);
      if (ms && Date.now() - ms < ESPERA_MS) { corte = true; break; } // (muy nuevo: en la proxima vuelta)
      if (t.user_id && !t.nsfw && foroPublico(t) && ms && Date.now() - ms < VIGENTE_MS) {
        const titulo = limpio(F.tituloDe(t)) || 'Tema';
        const texto = limpio(F.resumenDe(t.content));
        const url = `${s.foro}/tema/${t.id}-${W.slug(F.tituloDe(t))}`;
        await publicar(w, { username: nombre(limpio(t.autor)), avatar_url: fotoEntera(t.foto) || undefined,
          content: `📝 **Tema nuevo en el foro: ${titulo}**\n${texto ? '> ' + texto + '\n' : ''}[Leelo en el foro](${url}) · ${limpio(t.canal)}` });
      }
      estado(K, t.id);
    }
    if (!corte && temas.length < POR_VUELTA) estado(K, Math.max(Number(estado(K)), hasta));
  } catch (err) {
    warn('foro: avisos en #' + canal + ':', err.message);
  } finally { andando = false; }
}

// ── Un enlace al foro viejo ──
// Que es el enlace: un tema o una respuesta (/node/123, /forum/.../123-titulo, con ?p=456 o #post456 la
// respuesta), un perfil (/member/12-nombre), o la portada o un foro (/, /forum, /forum/tech/hardware).
function nodoDe(enlace) {
  try {
    const u = new URL(enlace);
    if (!foroUrl || u.origin !== new URL(foroUrl).origin) return null;
    const p = u.pathname.replace(/\/+$/, '');
    const post = Number(u.searchParams.get('p')) || Number((u.hash.match(/^#post(\d+)$/) || [])[1]) || 0;
    let m = p.match(/^\/member\/(\d+)(?:-[^/]*)?$/);
    if (m) return { tipo: 'miembro', id: Number(m[1]) };
    if ((m = p.match(/^\/node\/(\d+)$/) || p.match(/^\/forum\/.*\/(\d+)-[^/]*$/))) return { tipo: 'tema', id: post || Number(m[1]) };
    if (p === '' || p === '/forum' || /^\/forum\/[^.]+$/.test(p)) return { tipo: 'canal', ruta: decodeURIComponent(p.slice(1)) };
    return null;
  } catch { return null; }
}
// (lo que daba el lector de un tema, un foro o un miembro para la imagen de vistas.js: sin el foro viejo, nada)
async function datos() { return null; }

// Debajo de un enlace a un tema o una respuesta del foro viejo: el tema y su conversacion en el foro nuevo (el primer
// mensaje y las ultimas 3 respuestas; o, si el enlace es a una respuesta, el primer mensaje, la respuesta de antes, esa
// respuesta marcada y la de despues), como la armaba el lector. null si no quedo en el foro nuevo o no es publico.
const COLS = `m.id, m.title, m.content, m.created_at, COALESCE(m.nsfw, 0) AS nsfw,
  COALESCE(m.persona_username, m.webhook_username, u.display_name, u.username, '[Deleted User]') AS autor,
  COALESCE(m.persona_avatar, m.webhook_avatar, u.avatar) AS foto`;
const VISIBLE = 'COALESCE(m.nsfw, 0) = 0 AND COALESCE(m.burn_seconds, 0) = 0 AND m.destruct_at IS NULL AND COALESCE(m.is_archived, 0) = 0';
function charla(nodo) {
  const F = foroDe();
  const lugar = F.donde(db, { nodo });
  if (!lugar || !lugar.tema) return null;
  const c = db.prepare(`SELECT name, is_forum, COALESCE(is_dm, 0) AS is_dm, COALESCE(is_private, 0) AS privado, role_gate
    FROM channels WHERE id = ?`).get(lugar.canalId);
  if (!foroPublico(c)) return null;
  const tema = db.prepare(`SELECT ${COLS} FROM messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.id = ? AND m.thread_id IS NULL`).get(lugar.tema);
  if (!tema || tema.nsfw) return null;
  const fila = (m, extra = {}) => ({ autor: m.autor, foto: fotoEntera(m.foto), texto: F.resumenDe(m.content), fecha: enMs(m.created_at), tema: !!extra.tema, marcado: !!extra.marcado });
  const respuestas = db.prepare('SELECT COUNT(*) AS n FROM messages WHERE thread_id = ?').get(tema.id).n;
  const filas = [fila(tema, { tema: true })];
  const de = `SELECT ${COLS} FROM messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.thread_id = ? AND ${VISIBLE}`;
  const r = lugar.respuesta ? db.prepare(`${de} AND m.id = ?`).get(tema.id, lugar.respuesta) : null;
  if (!r) {
    for (const x of db.prepare(`${de} ORDER BY m.created_at DESC, m.id DESC LIMIT 3`).all(tema.id).reverse()) filas.push(fila(x));
  } else {
    const antes = db.prepare(`${de} AND (m.created_at < ? OR (m.created_at = ? AND m.id < ?)) ORDER BY m.created_at DESC, m.id DESC LIMIT 1`).get(tema.id, r.created_at, r.created_at, r.id);
    const despues = db.prepare(`${de} AND (m.created_at > ? OR (m.created_at = ? AND m.id > ?)) ORDER BY m.created_at, m.id LIMIT 1`).get(tema.id, r.created_at, r.created_at, r.id);
    if (antes) filas.push(fila(antes));
    filas.push(fila(r, { marcado: true }));
    if (despues) filas.push(fila(despues));
  }
  return { tema: F.tituloDe(tema), canal: c.name, respuestas, filas };
}
// Guardada 2 minutos por enlace
const charlas = new Map();
async function contexto(enlace) {
  const d = nodoDe(enlace);
  if (!d || d.tipo !== 'tema') return null;
  const c = charlas.get(d.id);
  if (c && Date.now() - c.at < 2 * 60 * 1000) return c.data;
  const data = charla(d.id);
  charlas.set(d.id, { at: Date.now(), data });
  if (charlas.size > 500) charlas.delete(charlas.keys().next().value);
  return data;
}

async function handle(req, res, p, u) {
  if (p === '/puente/api/foro/vivo' && req.method === 'GET') {
    // (lo pedian las paginas del foro viejo para actualizarse solas)
    res.setHeader('Cache-Control', 'no-store');
    return h.json(res, 503, { error: 'no' });
  }
  if (p === '/puente/api/foro/vista' && req.method === 'GET') {
    const { json, sessionUser } = h;
    if (!sessionUser(req)) return json(res, 401, { error: 'sin sesion' });
    try {
      const d = await contexto(String(u.searchParams.get('url') || '').trim().slice(0, 500));
      return d ? json(res, 200, d) : json(res, 404, { error: 'no esta' });
    } catch (err) { warn('foro: vista:', err.message); return json(res, 503, { error: 'no' }); }
  }
  if (p !== '/puente/api/foro/buscar' || req.method !== 'GET') return false;
  const { json, sessionUser } = h;
  if (!sessionUser(req)) return json(res, 401, { error: 'sin sesion' });
  const q = String(u.searchParams.get('q') || '').trim().slice(0, 80);
  if (q.length < 2) return json(res, 200, { resultados: [] });
  // (con el buscador del foro nuevo: haven/src/foroBuscar.js, por foroWeb.js; hasta el 4/12/2026 buscaba en el viejo)
  try { return json(res, 200, { resultados: await webDe().buscarParaChat(db, q) }); }
  catch (err) { warn('foro: buscar:', err.message); return json(res, 500, { error: 'No se pudo buscar en el foro. Probá de nuevo.' }); }
}

module.exports = { setup, handle, nodoDe, on, datos, lector, _test: { charla, enMs, limpio, foroPublico, vuelta } };

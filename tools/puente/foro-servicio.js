// Los mensajes privados del foro viejo (vBulletin), en CV Chat. Hasta el 10/12/2026 este modulo hablaba con el servicio
// del foro (deploy/foro/servicio: el codigo del propio vBulletin) para pasar el avatar y el nombre de un lado al otro,
// traer las notificaciones del foro y avisar de sus privados nuevos. Ese foro quedo apagado para siempre (el foro es el
// de CV Chat desde el 3/12/2026), asi que eso ya no corre: queda solo leer los privados que se hablaron alla, guardados
// en la base del chat (tools/foro/importar-privados.js, tablas foro_viejo_privados*), con lo mismo que daba el foro.
// Con quien tiene solo cuenta del foro no hay mensajes privados nuevos: se lee lo que se hablaron.
//    GET  /puente/api/foro/privados?con=<cuenta>  los del foro con esa persona (en su conversacion de CV Chat)
//    GET  /puente/api/foro/privados               todas las conversaciones del foro (tambien con quien no tiene cuenta)

let db, log, h;

function setup(ctx) {
  ({ db, log, helpers: h } = ctx);
  log('foro: los privados del foro viejo se leen de la copia guardada');
}
// El servicio del foro viejo esta apagado (foro-mercado.js y foro.js lo miran antes de pedirle algo)
const on = () => false;
async function servicio() { throw new Error('el foro viejo esta apagado'); }
// (las cuentas unidas o separadas se le avisaban al foro: ya no hay a quien)
const unidasYa = () => {};

// Los privados del foro viejo guardados en la base del chat (tools/foro/importar-privados.js), con lo mismo que daba el
// foro ({ mensajes, nombres, fotos }). null si no estan guardados.
let privTablas = null, privTablasEn = 0;
function privadosGuardados(foroId) {
  if (privTablas === null || Date.now() - privTablasEn > 60000) {
    privTablasEn = Date.now();
    privTablas = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'foro_viejo_privados_para'").get();
  }
  if (!privTablas) return null;
  const mensajes = [];
  const gente = new Set();
  const destinatarios = db.prepare('SELECT userid FROM foro_viejo_privados_para WHERE nodeid = ? AND userid != ?');
  for (const m of db.prepare(`SELECT p.nodeid, p.conversacion, p.de, p.autor, p.titulo, p.texto, p.fecha FROM foro_viejo_privados p
      WHERE p.nodeid IN (SELECT nodeid FROM foro_viejo_privados_para WHERE userid = ?) ORDER BY p.fecha, p.nodeid`).all(foroId)) {
    const para = destinatarios.all(m.nodeid, m.de).map(r => r.userid);
    mensajes.push({ nodo: m.nodeid, conversacion: m.conversacion, de: m.de, de_nombre: m.autor || '', para, titulo: m.titulo || '', texto: m.texto || '', fecha: Number(m.fecha) * 1000 });
    gente.add(m.de); for (const u of para) gente.add(u);
  }
  const nombres = {}, fotos = {};
  const persona = db.prepare('SELECT usuario, nombre, avatar FROM foro_viejo_personas WHERE userid = ?');
  for (const u of gente) { const p = persona.get(u); if (p) { nombres[u] = p.nombre || p.usuario; if (p.avatar) fotos[u] = p.avatar; } }
  return { mensajes, nombres, fotos };
}
// La cuenta del foro de una cuenta de CV Chat (y al reves): la union de siempre (puente_foro) o la del foro pasado
// (foro_viejo_personas: la habilitada, la del mismo mail)
function foroDe(havenUserId) {
  const r = db.prepare('SELECT foro_user_id FROM puente_foro WHERE haven_user_id = ?').get(havenUserId);
  if (r) return r.foro_user_id;
  try { const p = db.prepare('SELECT userid FROM foro_viejo_personas WHERE haven_user_id = ?').get(havenUserId); return p ? p.userid : null; } catch { return null; }
}
function cuentaDe(foroUserId) {
  const r = db.prepare('SELECT haven_user_id FROM puente_foro WHERE foro_user_id = ?').get(foroUserId);
  if (r) return r.haven_user_id;
  try { const p = db.prepare('SELECT haven_user_id FROM foro_viejo_personas WHERE userid = ?').get(foroUserId); return p ? p.haven_user_id || null : null; } catch { return null; }
}

// El texto del foro sin BBCode (las citas quedan como "> ")
function plano(raw) {
  let s = String(raw || '');
  s = s.replace(/\[quote[^\]]*\]([\s\S]*?)\[\/quote\]/gi, (m, t) => t.trim().split('\n').map(l => '> ' + l).join('\n') + '\n');
  s = s.replace(/\[img[^\]]*\]\s*(https?:\/\/[^\[\s]+)\s*\[\/img\]/gi, '$1');
  s = s.replace(/\[url=([^\]]*)\]([\s\S]*?)\[\/url\]/gi, (m, u, t) => (t.trim() && t.trim() !== u ? `${t} (${u})` : u));
  s = s.replace(/\[\/?[a-z*]+(?:=[^\]]*)?\]/gi, '');
  return s.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#0?39;/g, "'").replace(/\n{3,}/g, '\n\n').trim();
}
async function handle(req, res, p, u) {
  if (p !== '/puente/api/foro/privados' || req.method !== 'GET') return false;
  const { json, sessionUser } = h;
  const yo = sessionUser(req);
  if (!yo) return json(res, 401, { error: 'sin sesion' });
  const mio = foroDe(yo.id);
  const d = mio ? privadosGuardados(mio) : null;
  if (!d) return json(res, 200, { unida: !!mio, mensajes: [], conversaciones: [] });
  const nombre = id => d.nombres[id] || 'Alguien';
  const foto = id => (d.fotos && d.fotos[id]) || null;
  const armar = m => ({ mio: m.de === mio, de: nombre(m.de), foto: foto(m.de), texto: plano(m.texto), titulo: m.titulo || null, fecha: m.fecha });
  const con = Number(u.searchParams.get('con')) || 0;
  if (con) {
    // Con esa persona: solo lo que se hablaron de a dos
    const suyo = foroDe(con);
    if (!suyo) return json(res, 200, { unida: true, mensajes: [] });
    const dos = d.mensajes.filter(m => { const g = new Set([m.de, ...m.para]); return g.size === 2 && g.has(mio) && g.has(suyo); });
    return json(res, 200, { unida: true, con: nombre(suyo), mensajes: dos.map(armar) });
  }
  // Todas las conversaciones, por con quienes
  const grupos = new Map();
  for (const m of d.mensajes) {
    const otros = [...new Set([m.de, ...m.para])].filter(x => x !== mio).sort((a, b) => a - b);
    const k = otros.join(',');
    if (!grupos.has(k)) grupos.set(k, { clave: k, con: otros.map(nombre), fotos: otros.map(foto), cuentas: otros.map(x => cuentaDe(x)), mensajes: [] });
    grupos.get(k).mensajes.push(armar(m));
  }
  const conversaciones = [...grupos.values()].sort((a, b) => b.mensajes[b.mensajes.length - 1].fecha - a.mensajes[a.mensajes.length - 1].fecha);
  return json(res, 200, { unida: true, conversaciones });
}

module.exports = { setup, on, servicio, handle, unidasYa };

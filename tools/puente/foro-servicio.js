// Los mensajes privados del foro viejo (el de antes del 3/12/2026), en CV Chat: los que se hablaron alla se leen aca,
// guardados en la base del chat (tablas foro_viejo_privados*). Con quien tiene solo cuenta de ese foro no hay mensajes
// privados nuevos: se lee lo que se hablaron.
//    GET  /puente/api/foro/privados?con=<cuenta>  los del foro con esa persona (en su conversacion de CV Chat)
//    GET  /puente/api/foro/privados               todas las conversaciones del foro (tambien con quien no tiene cuenta)

let db, h;

function setup(ctx) {
  ({ db, helpers: h } = ctx);
  ctx.log('foro: los privados del foro viejo se leen de la copia guardada');
}

// Los privados del foro viejo de una persona: { mensajes, nombres, fotos }. null si no estan guardados.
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
// La cuenta del foro de una cuenta de CV Chat (y al reves): la persona del foro que ya es parte de la suya
// (foro_viejo_personas) o, si no, la union de antes (puente_foro). En ese orden: a quien entraba al foro viejo con su
// cuenta de CV Chat se le creaba una sola, vacia, que quedo en puente_foro; si despues recupera la suya, vale esa
function foroDe(havenUserId) {
  try { const p = db.prepare('SELECT userid FROM foro_viejo_personas WHERE haven_user_id = ?').get(havenUserId); if (p) return p.userid; } catch { /* sin el foro viejo */ }
  const r = db.prepare('SELECT foro_user_id FROM puente_foro WHERE haven_user_id = ?').get(havenUserId);
  return r ? r.foro_user_id : null;
}
function cuentaDe(foroUserId) {
  try { const p = db.prepare('SELECT haven_user_id FROM foro_viejo_personas WHERE userid = ?').get(foroUserId); if (p && p.haven_user_id) return p.haven_user_id; } catch { /* sin el foro viejo */ }
  const r = db.prepare('SELECT haven_user_id FROM puente_foro WHERE foro_user_id = ?').get(foroUserId);
  return r ? r.haven_user_id : null;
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

module.exports = { setup, handle };

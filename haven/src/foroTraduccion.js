'use strict';

// CV Chat: el foro en ingles (el dueño, 1/1/2027: "quisiera que estos posts que están escritos en español aparezcan en
// inglés para la gente que entra desde lugares donde no se habla español, traducido automáticamente, como Reddit").
// Aca esta lo guardado y las dos decisiones: en que idioma esta escrito un mensaje y en que idioma le toca a cada persona.
// El texto en ingles lo escribe foroTraductor.js; las paginas (/en/...) las arma foroWeb.js.
//
// Una traduccion vale mientras el original no cambie (la huella): si alguien edita lo suyo para sacar algo, lo de antes
// deja de verse en el momento, tambien en ingles. Si se borra el mensaje, se borra su traduccion.

const crypto = require('crypto');

const IDIOMA = 'en';

// (una sola tabla para todo lo que se traduce en CV Chat: cada cosa con su tipo)
function tabla(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS cv_traducciones (
    tipo TEXT NOT NULL,      -- 'm': un mensaje (un tema o una respuesta); 'c': una categoria (un canal)
    id INTEGER NOT NULL,
    idioma TEXT NOT NULL,    -- a que idioma
    de TEXT NOT NULL,        -- en que idioma estaba: 'es'; 'en' o 'nada' (sin palabras) se muestran como son
    huella TEXT NOT NULL,    -- del original
    editado TEXT,            -- la ultima edicion del original (para encontrar rapido lo que cambio)
    palabras INTEGER NOT NULL DEFAULT 0, -- cuantas tiene el original
    titulo TEXT, texto TEXT, -- en ingles (texto sin nada: no se pudo traducir, se ve el original)
    encuesta TEXT,           -- { h, pregunta, opciones } (h: la huella de la encuesta)
    motor TEXT, en INTEGER NOT NULL,
    PRIMARY KEY (tipo, id, idioma))`);
}
const hayTabla = new WeakSet();
function conTabla(db) {
  if (hayTabla.has(db)) return true;
  try { tabla(db); hayTabla.add(db); return true; } catch (err) { console.warn('[foro ingles] tabla:', err.message); return false; }
}

const md5 = (...partes) => crypto.createHash('md5').update(partes.map((p) => String(p == null ? '' : p)).join('\u0000')).digest('hex').slice(0, 16);
const huellaDe = (m) => md5(String(m.title || '').trim(), m.content);
// Una encuesta (poll_data) -> { pregunta, opciones, h }, o null
function encuestaDe(datos) {
  if (!datos) return null;
  try {
    const p = typeof datos === 'string' ? JSON.parse(datos) : datos;
    if (!p || !Array.isArray(p.options)) return null;
    const pregunta = String(p.question || ''), opciones = p.options.map((o) => String(typeof o === 'string' ? o : (o && o.text) || ''));
    return { pregunta, opciones, h: md5(pregunta, ...opciones) };
  } catch { return null; }
}

// ── En que idioma esta escrito ───────────────────────────────

// Lo que queda de un texto sin lo que no se traduce: fotos, archivos, enlaces, menciones, emojis y codigo
const cuantasPalabras = (t) => (soloPalabras(t).match(/[\p{L}\p{N}][\p{L}\p{N}'’]*/gu) || []).length;
const soloPalabras = (t) => String(t || '')
  .replace(/```[\s\S]*?(?:```|$)/g, ' ').replace(/`[^`\n]*`/g, ' ')
  .replace(/^\s*(?:spoiler-img:)?\/uploads\/\S+\s*$/gm, ' ').replace(/\[file:[^\]\n]*\]\([^)\n]*\)/g, ' ')
  .replace(/\]\((?:https?:\/\/|\/)[^)\s]*\)/g, ' ').replace(/https?:\/\/\S+/g, ' ')
  .replace(/\[\/?color(?:=#[0-9a-f]{3,6})?\]/gi, ' ').replace(/(^|[^\w])@[\w-]+/g, '$1 ').replace(/:[a-zA-Z0-9_-]{1,30}:/g, ' ');
// Palabras muy comunes que solo estan en uno de los dos idiomas
const COMUNES = {
  es: new Set('de la que el en los se del las un por con una su para es al lo como más pero sus le ya este sí porque esta entre cuando muy sin sobre también hasta hay donde quien desde todo nos todos uno les ni otros ese eso ellos esto mí antes qué yo otro otra él tanto esa mucho nada algo nosotros mi te ti tu vos sos che está están era fue son ser tiene tengo hola gracias buenas bueno buen gente saludos y o a'.split(' ')),
  en: new Set('the of and to in is you that it was for on are with they at be this have from or had by but not what all were we when your can there an which do how their if will about out then them these so some would like has more see could my than been who its now did get it\'s i\'m don\'t i'.split(' ')),
};
function comunes(texto) {
  const palabras = soloPalabras(texto).toLowerCase().match(/[\p{L}][\p{L}'’]*/gu) || [];
  let es = 0, en = 0;
  for (const p of palabras) { const w = p.replace(/’/g, "'"); if (COMUNES.es.has(w)) es++; else if (COMUNES.en.has(w)) en++; }
  return { es, en, total: palabras.length };
}
// 'es' (o cualquier otro: se traduce), 'en', o 'nada' (sin palabras)
function idiomaDe(texto) {
  const { es, en, total } = comunes(texto);
  return !total ? 'nada' : en >= 2 && en > es * 3 ? 'en' : 'es';
}

// ── Lo guardado ──────────────────────────────────────────────

function guardar(db, { tipo = 'm', id, de = 'es', huella, editado = null, palabras = 0, titulo = null, texto = null, encuesta = null, motor = null }) {
  if (!conTabla(db)) return;
  db.prepare(`INSERT INTO cv_traducciones (tipo, id, idioma, de, huella, editado, palabras, titulo, texto, encuesta, motor, en) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(tipo, id, idioma) DO UPDATE SET de = excluded.de, huella = excluded.huella, editado = excluded.editado, palabras = excluded.palabras,
      titulo = excluded.titulo, texto = excluded.texto, encuesta = excluded.encuesta, motor = excluded.motor, en = excluded.en`)
    .run(tipo, id, IDIOMA, de, huella, editado, palabras, titulo, texto, encuesta ? JSON.stringify(encuesta) : null, motor, Date.now());
}
function leer(db, tipo, ids) {
  const out = new Map();
  if (!ids.length || !conTabla(db)) return out;
  for (let i = 0; i < ids.length; i += 500) {
    const parte = ids.slice(i, i + 500);
    for (const r of db.prepare(`SELECT * FROM cv_traducciones WHERE tipo = ? AND idioma = ? AND id IN (${parte.map(() => '?').join(',')})`).all(tipo, IDIOMA, ...parte)) out.set(r.id, r);
  }
  return out;
}

// Cambia cada vez que se guarda o se borra una traduccion (para saber si hay algo nuevo sin leer todo)
function marca(db) {
  if (!conTabla(db)) return '';
  const r = db.prepare(`SELECT COUNT(*) AS n, MAX(en) AS u FROM cv_traducciones WHERE tipo = 'm' AND idioma = '${IDIOMA}'`).get();
  return `${r.n}|${r.u || 0}`;
}

// Pone en ingles esos mensajes (id, title, content y, si esta, poll_data), en el lugar, y anota como quedo cada uno en
// .tr: 'si' (traducido), 'igual' (ya estaba en ingles o no tiene palabras) o 'falta' (todavia no: queda el original). tipo: los
// del foro o, con la misma forma, lo de otra parte de CV Chat (tools/puente/traducciones.js)
function enIngles(db, filas, tipo = 'm') {
  const guardadas = leer(db, tipo, filas.map((f) => f.id));
  for (const f of filas) {
    const r = guardadas.get(f.id);
    if (!r || r.huella !== huellaDe(f)) { f.tr = idiomaDe(`${f.title || ''}\n${f.content || ''}`) === 'es' ? 'falta' : 'igual'; continue; }
    if (r.de !== 'es') { f.tr = 'igual'; continue; }
    if (r.texto == null) { f.tr = 'falta'; continue; } // (no se pudo)
    f.tr = 'si';
    if (String(f.title || '').trim() && r.titulo) f.title = r.titulo;
    f.content = r.texto;
  }
  return filas;
}
// La encuesta de un tema, en ingles si esta traducida: { pregunta, opciones }
function encuestaEnIngles(db, id, datos) {
  const original = encuestaDe(datos);
  const r = original && leer(db, 'm', [id]).get(id);
  if (!r || !r.encuesta) return original;
  try { const t = JSON.parse(r.encuesta); return t.h === original.h && t.opciones.length === original.opciones.length ? t : original; } catch { return original; }
}
// Las categorias ({ id, nombre, descripcion }) en ingles -> Map(id -> { nombre, descripcion })
const huellaCanal = (c) => md5(c.nombre, c.descripcion);
function categoriasEnIngles(db, lista) {
  const out = new Map(), guardadas = leer(db, 'c', lista.map((c) => c.id));
  for (const c of lista) {
    const r = guardadas.get(c.id);
    if (r && r.huella === huellaCanal(c)) out.set(c.id, { nombre: r.titulo || c.nombre, descripcion: r.texto || '' });
  }
  return out;
}

// Lo que falta traducir en esas categorias, en el orden en que conviene: las categorias; los temas con algo de los ultimos
// tres dias; y los demas, del mas leido al menos. De cada tema, primero el tema y despues sus respuestas, para que cada
// pagina quede entera. Es una lista liviana (unos milisegundos: el chat no se traba), con lo que no esta o se edito desde
// que se tradujo; con todo, van todos (preparar compara cada texto con su huella). -> [{ tipo, id, tema }]
function pendientes(db, foros, { todo = false } = {}) {
  if (!foros.length || !conTabla(db)) return [];
  const canales = leer(db, 'c', foros.map((f) => f.id));
  const out = foros.filter((f) => (canales.get(f.id) || {}).huella !== huellaCanal(f)).map((f) => ({ tipo: 'c', id: f.id, tema: 0 }));
  const ids = foros.map((f) => f.id), en = ids.map(() => '?').join(',');
  const filas = db.prepare(`SELECT m.id, COALESCE(m.thread_id, m.id) AS tema, m.created_at >= datetime('now', '-3 days') AS nuevo
    FROM messages m LEFT JOIN cv_traducciones t ON t.tipo = 'm' AND t.id = m.id AND t.idioma = '${IDIOMA}'
    WHERE m.channel_id IN (${en})${todo ? '' : " AND (t.id IS NULL OR COALESCE(t.editado, '') <> COALESCE(m.edited_at, ''))"}`).all(...ids);
  if (!filas.length) return out;
  // (los temas +18 no se ven en la web: no se traducen)
  const tapados = new Set(db.prepare(`SELECT id FROM messages WHERE channel_id IN (${en}) AND thread_id IS NULL AND COALESCE(nsfw, 0) = 1`).all(...ids).map((r) => r.id));
  let lecturas = new Map();
  try { lecturas = new Map(db.prepare('SELECT message_id, n FROM foro_lecturas').all().map((r) => [r.message_id, r.n])); } catch { /* sin esa tabla */ }
  const temas = new Map();
  for (const m of filas) {
    if (tapados.has(m.tema)) continue;
    if (!temas.has(m.tema)) temas.set(m.tema, { id: m.tema, nuevo: 0, falta: [] });
    const t = temas.get(m.tema);
    if (m.nuevo) t.nuevo = 1;
    t.falta.push(m.id);
  }
  const orden = [...temas.values()].sort((a, b) => b.nuevo - a.nuevo || (lecturas.get(b.id) || 0) - (lecturas.get(a.id) || 0) || b.id - a.id);
  for (const t of orden) for (const id of t.falta.sort((a, b) => Number(b === t.id) - Number(a === t.id) || a - b)) out.push({ tipo: 'm', id, tema: t.id, ...(t.nuevo ? { nuevo: 1 } : {}) });
  return out;
}
// Uno de la lista, con su texto: { tipo, id, tema, huella, editado, palabras, title, content, encuesta, foro, del }; o null si
// no hay nada que traducir (ya esta hecho, se borro, esta en ingles o no tiene palabras: queda anotado). del: el tema al que
// responde ({ title, content }), para que se entienda de que habla
function preparar(db, foros, x) {
  const foroDe = (id) => foros.find((f) => f.id === id) || null;
  if (x.tipo === 'c') {
    const f = foroDe(x.id);
    return f ? { ...x, huella: huellaCanal(f), title: f.nombre, content: f.descripcion, encuesta: null, foro: f.nombre, del: null } : null;
  }
  const m = db.prepare('SELECT id, thread_id, channel_id, title, content, poll_data, edited_at FROM messages WHERE id = ?').get(x.id);
  const f = m && foroDe(m.channel_id);
  if (!f) return null;
  const e = encuestaDe(m.poll_data), huella = huellaDe(m), editado = m.edited_at || null, hecha = leer(db, 'm', [m.id]).get(m.id);
  let h2 = null; try { h2 = hecha && hecha.encuesta ? JSON.parse(hecha.encuesta).h : null; } catch { /* se hace de nuevo */ }
  if (hecha && hecha.huella === huella && (!e || h2 === e.h)) { // (se edito y quedo igual)
    if ((hecha.editado || null) !== editado) db.prepare(`UPDATE cv_traducciones SET editado = ? WHERE tipo = 'm' AND id = ? AND idioma = '${IDIOMA}'`).run(editado, m.id);
    return null;
  }
  const junto = [m.title, m.content, e ? [e.pregunta, ...e.opciones].join('\n') : ''].filter(Boolean).join('\n');
  const de = idiomaDe(junto), palabras = cuantasPalabras(junto);
  if (de !== 'es') { guardar(db, { id: m.id, de, huella, editado, palabras, encuesta: e }); return null; }
  const del = m.thread_id ? db.prepare('SELECT title, content FROM messages WHERE id = ?').get(m.thread_id) || null : null;
  return { ...x, huella, editado, palabras, title: m.title ? String(m.title).trim() : '', content: m.content || '', encuesta: e, foro: f.nombre, del };
}

// Los temas que ya estan en ingles (traducidos, o escritos en ingles) -> Map(tema -> { en, leer }). en: cuando fue su ultima
// traduccion (ms); leer: si tiene algo para leer, 50 palabras entre el tema y sus respuestas. Las paginas en ingles con menos no
// van a los buscadores: Google no quiere muchas paginas traducidas casi vacias
const PARA_LEER = 50;
function listos(db) {
  if (!conTabla(db)) return new Map();
  return new Map(db.prepare(`SELECT COALESCE(m.thread_id, m.id) AS tema, SUM(t.palabras) AS palabras, MAX(t.en) AS en,
      MAX(CASE WHEN m.thread_id IS NULL AND (t.de <> 'es' OR t.texto IS NOT NULL) THEN 1 ELSE 0 END) AS esta
    FROM cv_traducciones t CROSS JOIN messages m ON m.id = t.id
    WHERE t.tipo = 'm' AND t.idioma = '${IDIOMA}' GROUP BY 1`).all().filter((r) => r.esta).map((r) => [r.tema, { en: r.en, leer: r.palabras >= PARA_LEER }]));
}

// Las traducciones de lo que ya no esta (un mensaje borrado, una categoria que se cerro), fuera -> cuantas
// (otras: las demas partes de CV Chat, con lo que tienen a la vista. Nada si no dicen nada: pudo fallar)
function limpiar(db, foros, otras = []) {
  if (!conTabla(db)) return 0;
  let n = 0;
  for (const f of otras) { const hay = new Set(f.vigentes(db)); if (hay.size) for (const r of db.prepare('SELECT id FROM cv_traducciones WHERE tipo = ?').all(f.tipo)) if (!hay.has(r.id)) n += db.prepare('DELETE FROM cv_traducciones WHERE tipo = ? AND id = ?').run(f.tipo, r.id).changes; }
  const ids = foros.map((f) => f.id), en = ids.map(() => '?').join(',') || 'NULL';
  return n + db.prepare(`DELETE FROM cv_traducciones WHERE (tipo = 'c' AND id NOT IN (${en}))
    OR (tipo = 'm' AND id NOT IN (SELECT m.id FROM messages m WHERE m.channel_id IN (${en})))`).run(...ids, ...ids).changes;
}

// ── A quien le toca cada idioma ──────────────────────────────

// Los paises donde se habla castellano (y Puerto Rico)
const HISPANOS = new Set('AR BO CL CO CR CU DO EC ES GQ GT HN MX NI PA PE PR PY SV UY VE'.split(' '));
// (catalan, gallego y vasco: quien tiene el navegador en esos idiomas lee castellano)
const LEEN_CASTELLANO = new Set(['es', 'ca', 'gl', 'eu']);
const idiomasDe = (acepta) => String(acepta || '').split(',').map((x) => {
  const [cual, ...op] = x.trim().toLowerCase().split(';');
  const q = op.map((o) => /^\s*q=([\d.]+)/.exec(o)).find(Boolean);
  return { l: cual.split('-')[0], q: q ? Number(q[1]) : 1 };
}).filter((x) => /^[a-z]{2,3}$/.test(x.l) && x.q > 0).sort((a, b) => b.q - a.q).map((x) => x.l);

// 'es', 'en' o null (la pagina que pidio, en el idioma que sea). En orden: lo que eligio la persona (la galleta cv_lang de
// todo el club); con cuenta, castellano, como siempre; el navegador en castellano, castellano; y si no, segun se hable
// castellano o no en su pais. Google no dice su idioma: ve cada pagina como es, igual que cualquiera que no lo diga.
// conCuenta y pais son funciones: se preguntan solo si hacen falta (pais: dos letras, o null si no se sabe)
function idiomaPara({ elegido, acepta, conCuenta, pais }) {
  if (elegido === 'es' || elegido === 'en') return elegido;
  const suyos = idiomasDe(acepta);
  if (!suyos.length) return null;
  if (LEEN_CASTELLANO.has(suyos[0]) || conCuenta()) return 'es';
  const p = pais();
  if (p) return HISPANOS.has(p) ? 'es' : 'en';
  return suyos.some((l) => LEEN_CASTELLANO.has(l)) ? 'es' : 'en';
}

// El idioma de un pedido a una pagina del club. Los buscadores y los que arman vistas previas (ROBOT) leen la que pidieron, tal
// cual. conCuenta: si entro con su cuenta; pais(ip): dos letras, o null (las dos, del puente: cuenta.js y geo.js)
const ROBOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|twitter|embedly|quora|pinterest|vkshare|skype|slack|headless|curl|wget|python|go-http|java\/|libwww|httpclient|axios|node-fetch|lighthouse|google(?:-|other)|feedfetcher|mediapartners|chatgpt|claude-|perplexity|meta-external/i;
const elegido = (req) => { const m = /(?:^|;\s*)cv_lang=([a-z]{2})/i.exec(String(req.headers.cookie || '')); return m ? m[1].toLowerCase() : null; };
const ipDe = (req) => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '';
function idiomaDelPedido(req, { conCuenta, pais }) {
  if (ROBOT.test(String(req.headers['user-agent'] || ''))) return null;
  return idiomaPara({ elegido: elegido(req), acepta: req.headers['accept-language'], conCuenta, pais: () => pais(ipDe(req)) });
}

// Si esa persona lee castellano, por su pais o por cualquiera de los idiomas de su navegador (los mensajes del chat: a quien usa el
// chat en ingles desde la Argentina no se le traduce a su propia gente; tools/puente/chat-en.js)
const leeCastellano = (req, pais) => idiomasDe(req.headers['accept-language']).some((l) => LEEN_CASTELLANO.has(l)) || HISPANOS.has(pais(ipDe(req)));

module.exports = { ROBOT, elegido, ipDe, leeCastellano, idiomaDelPedido, leer, guardar, marca, enIngles, encuestaEnIngles, categoriasEnIngles, pendientes, preparar, listos, limpiar, idiomaDe, soloPalabras, cuantasPalabras, idiomaPara, huellaDe, huellaCanal, encuestaDe, comunes };

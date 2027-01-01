'use strict';

// CV Chat: el buscador del foro (el dueño, 4/12/2026: "quiero que haya un buscador para el foro"). Busca en los
// titulos y los textos de los temas y de las respuestas de los foros abiertos, y en las personas con cuenta que
// escribieron en el foro:
//   - sin tildes ni mayusculas ("cancion" encuentra "Canción") y cada palabra como comienzo de una palabra ("cult"
//     encuentra "cultivo"); tienen que estar todas las palabras (las muy comunes, como "de" o "la", no cuentan)
//   - primero lo que tiene las palabras en el titulo y despues lo que mas las nombra; "Más nuevos" ordena por fecha
// Es un indice en memoria solo del foro (unos miles de mensajes, no todo el chat): se arma la primera vez de a
// pedazos (sin trabar el chat) y despues se pone al dia con lo nuevo, lo editado y lo borrado, sin leer todo de nuevo.
// src/foroWeb.js arma las paginas (/buscar) y las sugerencias mientras se escribe (/buscar/sugerencias).
// El foro en ingles tiene su propio indice, con los textos traducidos (foroTraduccion.js).

const foro = require('./foro');
const traduccion = require('./foroTraduccion');
const { utcStamp } = require('./socketHandlers/helpers');

const LETRA = /[\p{L}\p{N}]/u;
const COMUNES = {
  es: new Set(['de', 'la', 'el', 'los', 'las', 'del', 'al', 'lo', 'le', 'un', 'una', 'que', 'en', 'por', 'con', 'para', 'se', 'es', 'mi', 'tu', 'su', 'y', 'o', 'a']),
  en: new Set(['the', 'of', 'and', 'to', 'in', 'is', 'it', 'for', 'on', 'with', 'an', 'or', 'at', 'by', 'from', 'my', 'your', 'be', 'are', 'that', 'this']),
};
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ms = (v) => { if (!v) return 0; const d = new Date(String(v).endsWith('Z') ? v : utcStamp(v)); return isNaN(d) ? 0 : d.getTime(); };
const pausa = () => new Promise((r) => setImmediate(r));

// Sin tildes y en minusculas, con el mismo largo que el original (cada posicion es la misma letra: asi se puede
// resaltar lo encontrado en el texto de verdad)
function normal(s) {
  const t = String(s || '');
  const n = t.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();
  if (n.length === t.length) return n;
  // (raro: una letra que se descompone en mas de una; de a una, recortada o rellenada a su largo)
  let out = '';
  for (const ch of t) {
    let x = ch.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();
    if (x.length > ch.length) x = x.slice(0, ch.length); else while (x.length < ch.length) x += ' ';
    out += x;
  }
  return out;
}

// Las palabras de lo que se busca (hasta 8), normalizadas. Sin las de una letra (salvo numeros) ni las muy comunes, a
// menos que sean lo unico que se busca
function palabras(q, idioma = 'es') {
  const todas = [];
  for (const w of normal(String(q || '').slice(0, 120)).split(/[^\p{L}\p{N}]+/u)) {
    if (!w || (w.length < 2 && !/\d/.test(w)) || todas.includes(w)) continue;
    todas.push(w);
  }
  const utiles = todas.filter((w) => !COMUNES[idioma].has(w));
  return (utiles.length ? utiles : todas).slice(0, 8);
}

// Cuantas veces esta w al comienzo de una palabra en t (hasta max)
function contar(t, w, max) {
  let n = 0, i = t.indexOf(w);
  while (i !== -1 && n < max) {
    if (i === 0 || !LETRA.test(t[i - 1])) n++;
    i = t.indexOf(w, i + 1);
  }
  return n;
}
function primera(t, w) {
  let i = t.indexOf(w);
  while (i !== -1 && i > 0 && LETRA.test(t[i - 1])) i = t.indexOf(w, i + 1);
  return i;
}

// El texto de un mensaje para buscar y mostrar: sin las fotos, con el texto de los enlaces (de los sueltos, el sitio)
// y sin las marcas de formato
function planoDe(content) {
  return String(content || '')
    .split('\n').filter((l) => !/^\s*(?:spoiler-img:)?\/uploads\/\S+\s*$/.test(l)).join('\n')
    .replace(/\[file:([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/!?\[([^\]]*)\]\((?:https?:\/\/|\/)[^)]*\)/g, '$1')
    .replace(/https?:\/\/(?:www\.)?([^\s/?#]+)\S*/g, '$1')
    .replace(/\[\/?color(?:=#[0-9a-f]{3,6})?\]/gi, '')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '').replace(/^\s*>\s?/gm, '').replace(/^\s*[-*+]\s+/gm, '')
    .replace(/\*\*|__|~~|\|\||`+/g, '')
    .replace(/\s+/g, ' ').trim();
}

// ── El indice ──
// docs: id -> { id, tema, canal, esTema, creado, uid, ed, lt, nsfw, titulo, tituloN, plano, planoN }
const nuevoIndice = () => ({ docs: new Map(), foros: '', firma: '', revisado: 0, andando: null });
const indices = { es: nuevoIndice(), en: nuevoIndice() };

function doc(m) {
  const esTema = !m.thread_id;
  const titulo = esTema ? foro.tituloDe(m) || '' : '';
  const plano = planoDe(m.content);
  return {
    id: m.id, tema: esTema ? m.id : m.thread_id, canal: m.channel_id, esTema, creado: ms(m.created_at), uid: m.user_id || null,
    ed: m.ed, lt: m.lt, nsfw: m.nsfw, titulo, tituloN: normal(titulo), plano, planoN: normal(plano),
  };
}

// Pone el indice al dia con los foros de ahora (lo nuevo, lo editado y lo borrado). Mira primero una firma barata
// (cuantos hay, el ultimo y la ultima edicion) y cada dos minutos repasa todo igual (un titulo cambiado, un +18)
async function repasar(db, foros, idioma) {
  const idx = indices[idioma], enIngles = idioma === 'en';
  const ids = foros.map((f) => f.id);
  const clave = ids.join(',');
  if (clave !== idx.foros) { idx.docs.clear(); idx.foros = clave; idx.firma = ''; }
  if (!ids.length) return;
  const ph = ids.map(() => '?').join(',');
  const f = db.prepare(`SELECT COUNT(*) AS n, MAX(id) AS mx, MAX(COALESCE(edited_at, '')) AS ed FROM messages WHERE channel_id IN (${ph})`).get(...ids);
  const firma = `${f.n}|${f.mx}|${f.ed}${enIngles ? '|' + traduccion.marca(db) : ''}`;
  if (firma === idx.firma && Date.now() - idx.revisado < 120000) return;
  // (en ingles, tambien cambia cuando se traduce)
  const ED = enIngles ? "COALESCE(m.edited_at, '') || '|' || COALESCE((SELECT t.en FROM foro_traducciones t WHERE t.tipo = 'm' AND t.id = m.id AND t.idioma = 'en'), '')" : "COALESCE(m.edited_at, '')";
  const filas = db.prepare(`SELECT m.id, ${ED} AS ed, LENGTH(COALESCE(m.title, '')) AS lt, COALESCE(m.nsfw, 0) AS nsfw
    FROM messages m WHERE m.channel_id IN (${ph})`).all(...ids);
  const vivos = new Set(), traer = [];
  for (const r of filas) {
    vivos.add(r.id);
    const d = idx.docs.get(r.id);
    if (!d || d.ed !== r.ed || d.lt !== r.lt || d.nsfw !== r.nsfw) traer.push(r.id);
  }
  for (const id of [...idx.docs.keys()]) if (!vivos.has(id)) idx.docs.delete(id);
  for (let i = 0; i < traer.length; i += 250) {
    if (i) await pausa();
    const parte = traer.slice(i, i + 250);
    const ms2 = db.prepare(`SELECT m.id, m.channel_id, m.thread_id, m.title, m.content, m.created_at, m.user_id, ${ED} AS ed,
        LENGTH(COALESCE(m.title, '')) AS lt, COALESCE(m.nsfw, 0) AS nsfw FROM messages m WHERE m.id IN (${parte.map(() => '?').join(',')})`).all(...parte);
    if (enIngles) traduccion.enIngles(db, ms2);
    for (const m of ms2) if (ids.includes(m.channel_id)) idx.docs.set(m.id, doc(m));
  }
  idx.firma = firma;
  idx.revisado = Date.now();
}
// (uno a la vez: los que piden mientras tanto esperan el mismo)
function alDia(db, foros, idioma = 'es') {
  const idx = indices[idioma];
  if (!idx.andando) idx.andando = repasar(db, foros, idioma).finally(() => { idx.andando = null; });
  return idx.andando;
}

// Cuanto vale un mensaje para esas palabras (0: no estan todas). frase: todo lo buscado junto
function puntaje(d, ws, frase) {
  let p = 0;
  for (const w of ws) {
    const enTit = d.esTema && d.tituloN.indexOf(w) !== -1 && contar(d.tituloN, w, 1) > 0;
    const n = d.planoN.indexOf(w) === -1 ? 0 : contar(d.planoN, w, 6);
    if (!enTit && !n) return 0;
    p += (enTit ? 12 : 0) + n;
  }
  if (frase && ws.length > 1) {
    if (d.esTema && d.tituloN.includes(frase)) p += 20;
    else if (d.planoN.includes(frase)) p += 5;
  }
  return p;
}

// Lo encontrado entre los mensajes del indice: { temas: [{ d, p }], respuestas: [{ d, p }] }, ya ordenado.
// canales: los ids de los foros donde buscar (una categoria o todos)
function encontrar(q, canales, orden = 'relevancia', idioma = 'es') {
  const ws = palabras(q, idioma), idx = indices[idioma];
  if (!ws.length) return { ws, temas: [], respuestas: [] };
  const frase = ws.join(' ');
  const en = new Set(canales);
  const temas = [], respuestas = [];
  for (const d of idx.docs.values()) {
    if (!en.has(d.canal)) continue;
    if (d.esTema ? d.nsfw : (idx.docs.get(d.tema) || { nsfw: 1 }).nsfw) continue;
    const p = puntaje(d, ws, frase);
    if (p) (d.esTema ? temas : respuestas).push({ d, p });
  }
  const porFecha = (a, b) => b.d.creado - a.d.creado || b.d.id - a.d.id;
  const cmp = orden === 'nuevos' ? porFecha : (a, b) => b.p - a.p || porFecha(a, b);
  temas.sort(cmp);
  respuestas.sort(cmp);
  return { ws, temas, respuestas };
}

// Las personas con cuenta que escribieron en esos foros (temas o respuestas, no personajes ni lo del foro viejo sin
// cuenta), con su nombre o su usuario que empiecen con las palabras. Las que mas temas escribieron primero
let gente = { en: 0, clave: '', filas: [] };
function personas(db, canales, ws) {
  if (!ws.length || !canales.length) return [];
  const clave = canales.join(',');
  if (gente.clave !== clave || Date.now() - gente.en > 60000) {
    const filas = db.prepare(`SELECT u.id, u.username, COALESCE(u.display_name, u.username) AS nombre, u.avatar,
        SUM(CASE WHEN m.thread_id IS NULL THEN 1 ELSE 0 END) AS temas, COUNT(*) AS mensajes
      FROM messages m JOIN users u ON u.id = m.user_id
      WHERE m.channel_id IN (${canales.map(() => '?').join(',')}) AND +m.persona_username IS NULL AND +m.webhook_username IS NULL
        AND IFNULL(u.is_guest, 0) = 0
      -- (el + adelante: que no use el indice de webhook_username del puente, que hace recorrer todos los mensajes)
      GROUP BY u.id`).all(...canales);
    for (const f of filas) f.n = normal(`${f.nombre} ${f.username}`);
    gente = { en: Date.now(), clave, filas };
  }
  return gente.filas.filter((f) => ws.every((w) => contar(f.n, w, 1) > 0))
    .sort((a, b) => b.temas - a.temas || b.mensajes - a.mensajes || a.nombre.localeCompare(b.nombre, 'es'));
}

// El texto (ya escapado) con lo encontrado marcado: cada palabra buscada al comienzo de una palabra, hasta el final de
// esa palabra ("cult" marca "cultivo" entero)
function marcar(orig, norm, ws) {
  const tramos = [];
  for (const w of ws) {
    let i = norm.indexOf(w);
    while (i !== -1) {
      if (i === 0 || !LETRA.test(norm[i - 1])) {
        let fin = i + w.length;
        while (fin < norm.length && LETRA.test(norm[fin])) fin++;
        tramos.push([i, fin]);
      }
      i = norm.indexOf(w, i + 1);
    }
  }
  tramos.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  let out = '', k = 0;
  for (const [a, b] of tramos) {
    if (a < k) continue;
    out += esc(orig.slice(k, a)) + '<mark>' + esc(orig.slice(a, b)) + '</mark>';
    k = b;
  }
  return out + esc(orig.slice(k));
}
// El pedazo del texto alrededor de lo primero que se encontro: [desde, hasta)
function ventana(d, ws, largo) {
  const { plano, planoN } = d;
  let pos = -1;
  for (const w of ws) { const i = primera(planoN, w); if (i !== -1 && (pos === -1 || i < pos)) pos = i; }
  let ini = 0;
  if (pos > 70) {
    const sp = plano.lastIndexOf(' ', pos - 50);
    ini = sp > 0 && pos - sp < 100 ? sp + 1 : pos - 50;
  }
  let fin = Math.min(plano.length, ini + largo);
  if (fin < plano.length) { const sp = plano.lastIndexOf(' ', fin); if (sp > ini + largo * 0.6) fin = sp; }
  return [ini, fin];
}
// Ese pedazo (con … si sigue), con lo encontrado marcado (HTML ya escapado)
function fragmento(d, ws, largo = 230) {
  if (!d.plano) return '';
  const [ini, fin] = ventana(d, ws, largo);
  return (ini > 0 ? '…' : '') + marcar(d.plano.slice(ini, fin), d.planoN.slice(ini, fin), ws) + (fin < d.plano.length ? '…' : '');
}
// Ese pedazo como texto (la busqueda del chat lo pone con textContent)
function fragmentoPlano(d, ws, largo = 200) {
  if (!d.plano) return '';
  const [ini, fin] = ventana(d, ws, largo);
  return (ini > 0 ? '…' : '') + d.plano.slice(ini, fin) + (fin < d.plano.length ? '…' : '');
}
const tituloMarcado = (d, ws) => marcar(d.titulo, d.tituloN, ws);
// Si todas las palabras estan en el titulo (de un tema)
const enTitulo = (d, ws) => d.esTema && ws.every((w) => contar(d.tituloN, w, 1) > 0);

module.exports = { alDia, encontrar, personas, palabras, normal, marcar, fragmento, fragmentoPlano, tituloMarcado, enTitulo, planoDe, _idx: indices.es };

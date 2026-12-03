// Pasa a la base del chat los mensajes privados del foro viejo (la exportacion de deploy/foro/migrar/exportar-privados.sh),
// para que se sigan leyendo en CV Chat cuando el vBulletin se apague: tools/puente/foro-servicio.js los lee de aca (como
// antes del foro, con la misma respuesta). Corre adentro del contenedor de Haven, con la exportacion en DIR:
//
//   docker exec -u node -e DIR=/data/foro-privados-v1 -e MODO=probar   haven node /tools/foro/importar-privados.js
//   docker exec -u node -e DIR=/data/foro-privados-v1 -e MODO=hacer    haven node /tools/foro/importar-privados.js
//   docker exec -u node -e DIR=/data/foro-privados-v1 -e MODO=deshacer haven node /tools/foro/importar-privados.js
//
// Las personas de los privados que no estaban en el foro pasado se suman a foro_viejo_personas (dormidas, como las demas,
// o unidas si ya lo estaban en puente_foro o, con UNIR_EMAIL=1, si tienen el mismo mail confirmado en CV Chat), con su
// foto. Se puede correr de nuevo: lo que ya esta no se repite.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Database = require('/app/node_modules/better-sqlite3');
const DIR = process.env.DIR || '/data/foro-privados-v1';
const MODO = process.env.MODO || 'probar';
const SUBIDAS = process.env.SUBIDAS || '/data/uploads';
const UNIR_EMAIL = process.env.UNIR_EMAIL === '1';
const db = new Database('/data/haven.db', { fileMustExist: true });
const leer = (f) => fs.readFileSync(path.join(DIR, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const md5 = (s) => crypto.createHash('md5').update(String(s == null ? '' : s), 'utf8').digest('hex');
const tabla = (n) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n);

if (MODO === 'deshacer') {
  if (tabla('foro_viejo_privados_agregadas')) {
    const ids = db.prepare('SELECT userid FROM foro_viejo_privados_agregadas').all().map((r) => r.userid);
    const quitar = db.prepare('DELETE FROM foro_viejo_personas WHERE userid = ? AND haven_user_id IS NULL');
    let n = 0;
    for (const id of ids) n += quitar.run(id).changes;
    console.log('personas que habia sumado (y seguian sin cuenta) quitadas:', n);
  }
  for (const t of ['foro_viejo_privados', 'foro_viejo_privados_para', 'foro_viejo_privados_agregadas']) db.exec(`DROP TABLE IF EXISTS ${t}`);
  console.log('deshecho: los privados del foro viejo ya no estan en la base del chat');
  process.exit(0);
}

const privados = leer('privados.jsonl');
const para = leer('privados-para.jsonl');
const gente = leer('privados-personas.jsonl');
// (sin titulo o sin texto, MySQL da la huella vacia: null)
const igual = (v, h) => (v == null ? h == null : md5(v) === h);
const malos = privados.filter((p) => !igual(p.rawtext, p.rawtext_md5) || !igual(p.title, p.title_md5));
const conversaciones = new Set(privados.map((p) => p.starter));
console.log(`privados: ${privados.length} mensajes en ${conversaciones.size} conversaciones · destinatarios: ${para.length} · personas: ${gente.length} · textos con otra huella: ${malos.length}`);
if (malos.length) { console.log('ERROR: hay textos que no salieron iguales de la base del foro:', malos.slice(0, 5).map((p) => p.nodeid).join(',')); process.exit(1); }
const yaPersonas = tabla('foro_viejo_personas') ? new Set(db.prepare('SELECT userid FROM foro_viejo_personas').all().map((r) => r.userid)) : new Set();
const nuevas = gente.filter((g) => !yaPersonas.has(g.userid));
console.log(`personas que no estaban en el foro pasado: ${nuevas.length}`);
if (MODO !== 'hacer') process.exit(0);
if (!tabla('foro_viejo_personas')) { console.log('ERROR: primero hay que pasar el foro (importar.js)'); process.exit(1); }

db.exec(`
  CREATE TABLE IF NOT EXISTS foro_viejo_privados (nodeid INTEGER PRIMARY KEY, conversacion INTEGER, de INTEGER, autor TEXT, titulo TEXT, texto TEXT, fecha INTEGER);
  CREATE INDEX IF NOT EXISTS idx_foro_viejo_privados_conv ON foro_viejo_privados(conversacion);
  CREATE TABLE IF NOT EXISTS foro_viejo_privados_para (nodeid INTEGER NOT NULL, userid INTEGER NOT NULL, carpeta INTEGER, borrado INTEGER, leido INTEGER, PRIMARY KEY (nodeid, userid));
  CREATE INDEX IF NOT EXISTS idx_foro_viejo_privados_para_user ON foro_viejo_privados_para(userid);
  CREATE TABLE IF NOT EXISTS foro_viejo_privados_agregadas (userid INTEGER PRIMARY KEY);
`);

// Las cuentas de CV Chat de las personas nuevas: la union de siempre (puente_foro) o, con UNIR_EMAIL, el mismo mail
const unidas = tabla('puente_foro') ? new Map(db.prepare('SELECT foro_user_id, haven_user_id FROM puente_foro').all().map((r) => [r.foro_user_id, r.haven_user_id])) : new Map();
const usadas = new Set(db.prepare('SELECT haven_user_id FROM foro_viejo_personas WHERE haven_user_id IS NOT NULL').all().map((r) => r.haven_user_id));
const porEmail = new Map();
if (UNIR_EMAIL && tabla('puente_emails')) for (const r of db.prepare('SELECT haven_user_id, lower(trim(email)) AS email FROM puente_emails WHERE confirmado = 1').all()) if (!porEmail.has(r.email)) porEmail.set(r.email, r.haven_user_id);

const avDir = path.join(SUBIDAS, 'foro', 'avatares');
fs.mkdirSync(avDir, { recursive: true });
const avataresExport = new Map(fs.readdirSync(path.join(DIR, 'avatares')).map((f) => [Number(f.split('.')[0]), f]));
let fotos = 0;
db.transaction(() => {
  const insP = db.prepare(`INSERT OR IGNORE INTO foro_viejo_personas (userid, usuario, nombre, email, grupo, alta, ultima_actividad, mensajes, temas, avatar, haven_user_id, unida_por)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const insA = db.prepare('INSERT OR IGNORE INTO foro_viejo_privados_agregadas (userid) VALUES (?)');
  for (const g of nuevas) {
    let avatar = null;
    const f = avataresExport.get(g.userid);
    if (f) {
      const destino = path.join(avDir, f);
      if (!fs.existsSync(destino)) { fs.copyFileSync(path.join(DIR, 'avatares', f), destino); fotos++; }
      avatar = '/uploads/foro/avatares/' + f;
    }
    let cuenta = unidas.get(g.userid) || null;
    let como = cuenta ? 'cuenta unida' : null;
    if (!cuenta && UNIR_EMAIL) { const e = String(g.email || '').trim().toLowerCase(); const u = porEmail.get(e); if (u && !usadas.has(u)) { cuenta = u; como = 'mismo email'; } }
    if (cuenta && usadas.has(cuenta)) { cuenta = null; como = null; }
    if (cuenta) usadas.add(cuenta);
    insP.run(g.userid, g.username, g.displayname || null, g.email || null, g.usergrupo || null, g.joindate || null, g.lastactivity || null, g.posts || 0, g.startedtopics || 0, avatar, cuenta, como);
    insA.run(g.userid);
  }
  const insM = db.prepare('INSERT OR IGNORE INTO foro_viejo_privados (nodeid, conversacion, de, autor, titulo, texto, fecha) VALUES (?, ?, ?, ?, ?, ?, ?)');
  for (const p of privados) insM.run(p.nodeid, p.starter, p.userid, p.authorname || null, p.title || null, p.rawtext || '', p.publishdate || 0);
  const insD = db.prepare('INSERT OR IGNORE INTO foro_viejo_privados_para (nodeid, userid, carpeta, borrado, leido) VALUES (?, ?, ?, ?, ?)');
  for (const s of para) insD.run(s.nodeid, s.userid, s.folderid == null ? null : s.folderid, s.deleted ? 1 : 0, s.msgread ? 1 : 0);
})();
const n = db.prepare('SELECT COUNT(*) AS n FROM foro_viejo_privados').get().n;
const d = db.prepare('SELECT COUNT(*) AS n FROM foro_viejo_privados_para').get().n;
console.log(`listo: ${n} privados, ${d} destinatarios, ${nuevas.length} personas sumadas (${fotos} fotos copiadas)`);

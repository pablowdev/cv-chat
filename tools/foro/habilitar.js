// Une a mano una cuenta del foro viejo a una cuenta de CV Chat (para quien ya no tiene el mail del foro y lo pide a los
// administradores). Corre adentro del contenedor de Haven:
//
//   docker exec -u node -e FORO=<usuario o mail o numero del foro> haven node /tools/foro/habilitar.js
//        (solo muestra quien es y que pasaria)
//   docker exec -u node -e FORO=... -e CUENTA=<usuario de CV Chat> -e SI=1 haven node /tools/foro/habilitar.js
//        (todo lo suyo del foro pasa a esa cuenta: mensajes, me gusta, votos y foto si no tiene; haven/src/foro.js)
'use strict';
const Database = require('/app/node_modules/better-sqlite3');
const foro = require('/app/src/foro.js');
const db = new Database('/data/haven.db', { fileMustExist: true });
const dato = String(process.env.FORO || '').trim();
if (!dato) { console.log('Falta FORO (usuario, mail o numero de la persona del foro).'); process.exit(1); }
const p = /^\d+$/.test(dato)
  ? db.prepare('SELECT userid, usuario, nombre, email, haven_user_id, unida_por FROM foro_viejo_personas WHERE userid = ?').get(Number(dato))
  : db.prepare('SELECT userid, usuario, nombre, email, haven_user_id, unida_por FROM foro_viejo_personas WHERE lower(usuario) = lower(?) OR lower(nombre) = lower(?) OR lower(email) = lower(?)').get(dato, dato, dato);
if (!p) { console.log('No hay nadie asi en el foro viejo.'); process.exit(1); }
const mensajes = db.prepare("SELECT COUNT(DISTINCT n.message_id) AS n FROM foro_viejo_nodos n JOIN messages m ON m.id = n.message_id WHERE n.userid = ? AND n.tipo NOT IN ('Attach', 'Photo')").get(p.userid).n;
const tapar = (e) => { const [u, d] = String(e || '').split('@'); return d ? u.slice(0, 2) + '***@' + d : '(sin mail)'; };
console.log(`foro #${p.userid}: ${p.usuario}${p.nombre && p.nombre !== p.usuario ? ' (' + p.nombre + ')' : ''}, ${tapar(p.email)}, ${mensajes} mensajes`);
if (p.haven_user_id) {
  const u = db.prepare('SELECT username FROM users WHERE id = ?').get(p.haven_user_id);
  console.log(`ya esta unida a ${u ? u.username : '?'} (Haven #${p.haven_user_id}, ${p.unida_por || ''})`);
  process.exit(0);
}
const cuenta = String(process.env.CUENTA || '').trim();
if (!cuenta) { console.log('Sin unir. Para unirla: CUENTA=<usuario de CV Chat> y SI=1.'); process.exit(0); }
const u = db.prepare('SELECT id, username FROM users WHERE lower(username) = lower(?) AND IFNULL(is_guest, 0) = 0').get(cuenta);
if (!u) { console.log('No hay una cuenta de CV Chat con ese usuario.'); process.exit(1); }
const ya = db.prepare('SELECT userid FROM foro_viejo_personas WHERE haven_user_id = ?').get(u.id);
if (ya) { console.log(`${u.username} ya tiene unida otra cuenta del foro (#${ya.userid}).`); process.exit(1); }
if (process.env.SI !== '1') { console.log(`Se uniria a ${u.username} (Haven #${u.id}). Para hacerlo: SI=1.`); process.exit(0); }
const r = foro.habilitar(db, p.userid, u.id, 'administrador');
if (r.error) { console.log('ERROR', r.error); process.exit(1); }
console.log(`unida a ${u.username} (Haven #${u.id}): ${r.mensajes} mensajes, ${r.megusta} me gusta, ${r.votos} votos${r.foto ? ', con su foto del foro' : ''}`);

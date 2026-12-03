#!/bin/sh
# Exporta del foro viejo (la copia aislada foro-migra-db, cargada con el respaldo del 29/11 07:06) lo que pasa al foro
# de CV Chat: los 11 foros con temas, sus mensajes, adjuntos y fotos, encuestas, me gusta, etiquetas, suscripciones,
# ediciones y los datos publicos de los autores (mas el email, para reclamar la cuenta). Sin contraseñas, IP ni
# cumpleaños. Corre en el servidor como root. Deja todo en /opt/foro-migra/export/foro-v1 (root 700).
set -eu
OUT=/opt/foro-migra/export/foro-v1
C=foro-migra-db
FOROS='3,21,23,27,31,32,34,38,22,39,47'
rm -rf "$OUT"
install -d -o 999 -g 999 -m 700 "$OUT" "$OUT/archivos" "$OUT/avatares"
q() { docker exec -i "$C" sh -c 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" mariadb -uroot foro -N -B -r --default-character-set=utf8mb4'; }

# Los nodos de esos foros: los temas, sus respuestas, los comentarios y los hijos (adjuntos, fotos)
NODOS="SELECT n.nodeid FROM node n JOIN node s ON s.nodeid = n.starter WHERE FIND_IN_SET(s.parentid, '$FOROS')"

echo "SELECT JSON_OBJECT('nodeid', n.nodeid, 'parentid', n.parentid, 'title', n.title, 'description', n.description,
  'displayorder', n.displayorder, 'urlident', n.urlident, 'created', n.created, 'padre', (SELECT p.title FROM node p WHERE p.nodeid = n.parentid))
  FROM node n WHERE FIND_IN_SET(n.nodeid, '$FOROS') ORDER BY n.displayorder, n.nodeid;" | q > "$OUT/foros.jsonl"

echo "SELECT JSON_OBJECT('nodeid', n.nodeid, 'parentid', n.parentid, 'starter', n.starter, 'tipo', CONVERT(ct.class USING utf8mb4),
  'userid', n.userid, 'authorname', n.authorname, 'publishdate', n.publishdate, 'created', n.created, 'lastupdate', n.lastupdate,
  'title', n.title, 'urlident', n.urlident, 'showpublished', n.showpublished, 'approved', n.approved, 'deleteuserid', n.deleteuserid,
  'deletereason', n.deletereason, 'open', n.open, 'sticky', n.sticky, 'prefixid', n.prefixid, 'iconid', n.iconid, 'votes', n.votes,
  'taglist', n.taglist, 'textcount', n.textcount, 'totalcount', n.totalcount, 'lastcontent', n.lastcontent,
  'rawtext', t.rawtext, 'rawtext_md5', MD5(t.rawtext), 'title_md5', MD5(n.title), 'htmlstate', t.htmlstate, 'allowsmilie', t.allowsmilie, 'showsignature', t.showsignature,
  'vistas', (SELECT v.count FROM nodeview v WHERE v.nodeid = n.nodeid))
  FROM node n JOIN contenttype ct ON ct.contenttypeid = n.contenttypeid LEFT JOIN text t ON t.nodeid = n.nodeid
  WHERE n.nodeid IN ($NODOS) ORDER BY n.nodeid;" | q > "$OUT/nodos.jsonl"

echo "SELECT JSON_OBJECT('nodeid', a.nodeid, 'filedataid', a.filedataid, 'visible', a.visible, 'counter', a.counter,
  'filename', a.filename, 'caption', a.caption, 'settings', a.settings) FROM attach a WHERE a.nodeid IN ($NODOS);" | q > "$OUT/attach.jsonl"
echo "SELECT JSON_OBJECT('nodeid', p.nodeid, 'filedataid', p.filedataid, 'caption', p.caption, 'height', p.height, 'width', p.width,
  'style', p.style) FROM photo p WHERE p.nodeid IN ($NODOS);" | q > "$OUT/photo.jsonl"
echo "SELECT JSON_OBJECT('nodeid', g.nodeid, 'caption', g.caption) FROM gallery g WHERE g.nodeid IN ($NODOS);" | q > "$OUT/gallery.jsonl"
echo "SELECT JSON_OBJECT('nodeid', l.nodeid, 'filedataid', l.filedataid, 'url', l.url, 'url_title', l.url_title, 'meta', l.meta)
  FROM link l WHERE l.nodeid IN ($NODOS);" | q > "$OUT/link.jsonl"
echo "SELECT JSON_OBJECT('nodeid', v.nodeid, 'url', v.url, 'url_title', v.url_title, 'meta', v.meta, 'thumbnail', v.thumbnail)
  FROM video v WHERE v.nodeid IN ($NODOS);" | q > "$OUT/video.jsonl"
echo "SELECT JSON_OBJECT('videoitemid', i.videoitemid, 'nodeid', i.nodeid, 'provider', i.provider, 'code', i.code, 'url', i.url)
  FROM videoitem i WHERE i.nodeid IN ($NODOS);" | q > "$OUT/videoitem.jsonl"
echo "SELECT JSON_OBJECT('nodeid', p.nodeid, 'options', CONVERT(p.options USING utf8mb4), 'active', p.active, 'numberoptions', p.numberoptions, 'timeout', p.timeout,
  'multiple', p.multiple, 'votes', p.votes, 'public', p.public, 'lastvote', p.lastvote) FROM poll p WHERE p.nodeid IN ($NODOS);" | q > "$OUT/poll.jsonl"
echo "SELECT JSON_OBJECT('polloptionid', o.polloptionid, 'nodeid', o.nodeid, 'title', o.title, 'votes', o.votes, 'voters', o.voters)
  FROM polloption o WHERE o.nodeid IN ($NODOS) ORDER BY o.polloptionid;" | q > "$OUT/polloption.jsonl"
echo "SELECT JSON_OBJECT('pollvoteid', v.pollvoteid, 'nodeid', v.nodeid, 'polloptionid', v.polloptionid, 'userid', v.userid,
  'votedate', v.votedate, 'voteoption', v.voteoption) FROM pollvote v WHERE v.nodeid IN ($NODOS);" | q > "$OUT/pollvote.jsonl"
echo "SELECT JSON_OBJECT('nodeid', e.nodeid, 'eventstartdate', e.eventstartdate, 'eventenddate', e.eventenddate, 'location', e.location,
  'allday', e.allday) FROM event e WHERE e.nodeid IN ($NODOS);" | q > "$OUT/event.jsonl"
echo "SELECT JSON_OBJECT('reputationid', r.reputationid, 'nodeid', r.nodeid, 'userid', r.userid, 'whoadded', r.whoadded,
  'reputation', r.reputation, 'dateline', r.dateline) FROM reputation r WHERE r.nodeid IN ($NODOS) ORDER BY r.reputationid;" | q > "$OUT/megusta.jsonl"
echo "SELECT JSON_OBJECT('tagid', g.tagid, 'tagtext', g.tagtext, 'nodeid', tn.nodeid, 'userid', tn.userid, 'dateline', tn.dateline)
  FROM tagnode tn JOIN tag g ON g.tagid = tn.tagid WHERE tn.nodeid IN ($NODOS);" | q > "$OUT/etiquetas.jsonl"
echo "SELECT JSON_OBJECT('userid', s.userid, 'discussionid', s.discussionid, 'emailupdate', s.emailupdate)
  FROM subscribediscussion s WHERE s.discussionid IN ($NODOS);" | q > "$OUT/suscripciones.jsonl"
echo "SELECT JSON_OBJECT('nodeid', e.nodeid, 'userid', e.userid, 'username', e.username, 'dateline', e.dateline, 'reason', e.reason)
  FROM editlog e WHERE e.nodeid IN ($NODOS);" | q > "$OUT/ediciones.jsonl"

# Las personas: autores, quienes dieron me gusta, votaron, se suscribieron o editaron
GENTE="SELECT userid FROM node WHERE nodeid IN ($NODOS) UNION SELECT whoadded FROM reputation WHERE nodeid IN ($NODOS)
  UNION SELECT userid FROM reputation WHERE nodeid IN ($NODOS) UNION SELECT userid FROM pollvote WHERE nodeid IN ($NODOS)
  UNION SELECT userid FROM subscribediscussion WHERE discussionid IN ($NODOS) UNION SELECT userid FROM editlog WHERE nodeid IN ($NODOS)"
echo "SELECT JSON_OBJECT('userid', u.userid, 'username', u.username, 'displayname', u.displayname, 'email', u.email,
  'usergroupid', u.usergroupid, 'membergroupids', u.membergroupids, 'usergrupo', (SELECT CONVERT(g.title USING utf8mb4) FROM usergroup g WHERE g.usergroupid = u.usergroupid),
  'joindate', u.joindate, 'lastactivity', u.lastactivity, 'lastpost', u.lastpost, 'posts', u.posts, 'startedtopics', u.startedtopics,
  'totallikes', u.totallikes, 'usertitle', u.usertitle, 'customtitle', u.customtitle, 'homepage', u.homepage, 'location', u.location,
  'firma', tf.signature, 'firma_md5', MD5(tf.signature), 'avatar_ext', CONVERT(ca.extension USING utf8mb4), 'avatar_fecha', ca.dateline, 'avatar_w', ca.width, 'avatar_h', ca.height)
  FROM user u LEFT JOIN usertextfield tf ON tf.userid = u.userid LEFT JOIN customavatar ca ON ca.userid = u.userid
  WHERE u.userid IN ($GENTE) ORDER BY u.userid;" | q > "$OUT/personas.jsonl"

# Los archivos (adjuntos, fotos y miniaturas de enlaces) y los avatares, tal cual estan guardados
echo "SELECT CONCAT('SELECT filedata INTO DUMPFILE ''/export/foro-v1/archivos/', f.filedataid, '.', REPLACE(LOWER(f.extension), '/', ''),
  ''' FROM filedata WHERE filedataid = ', f.filedataid, ';') FROM filedata f WHERE f.filedataid IN (
  SELECT filedataid FROM attach WHERE nodeid IN ($NODOS) UNION SELECT filedataid FROM photo WHERE nodeid IN ($NODOS)
  UNION SELECT filedataid FROM link WHERE nodeid IN ($NODOS) AND filedataid > 0);" | q | q
echo "SELECT CONCAT('SELECT filedata INTO DUMPFILE ''/export/foro-v1/avatares/', c.userid, '.', REPLACE(LOWER(IFNULL(NULLIF(c.extension, ''), 'jpg')), '/', ''),
  ''' FROM customavatar WHERE userid = ', c.userid, ';') FROM customavatar c WHERE c.userid IN ($GENTE) AND LENGTH(c.filedata) > 0;" | q | q
echo "SELECT JSON_OBJECT('filedataid', f.filedataid, 'userid', f.userid, 'dateline', f.dateline, 'filesize', f.filesize, 'filehash', CONVERT(f.filehash USING utf8mb4),
  'extension', CONVERT(f.extension USING utf8mb4), 'width', f.width, 'height', f.height) FROM filedata f WHERE f.filedataid IN (
  SELECT filedataid FROM attach WHERE nodeid IN ($NODOS) UNION SELECT filedataid FROM photo WHERE nodeid IN ($NODOS)
  UNION SELECT filedataid FROM link WHERE nodeid IN ($NODOS) AND filedataid > 0);" | q > "$OUT/archivos.jsonl"

chown -R root:root "$OUT"; chmod -R go-rwx "$OUT"
cd "$OUT" && wc -l *.jsonl && echo "archivos: $(ls archivos | wc -l) ($(du -sh archivos | cut -f1)), avatares: $(ls avatares | wc -l)"

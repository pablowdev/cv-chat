#!/bin/sh
# Exporta del foro viejo (la copia aislada foro-migra-db, la del respaldo del 29/11 07:06) los mensajes privados, para
# que se sigan leyendo en CV Chat cuando el vBulletin se apague (hoy CV Chat los lee en vivo del foro:
# tools/puente/foro-servicio.js). Cada mensaje con su conversacion, quien lo mando, a quienes y cuando, y las personas
# que aparecen (nombre, mail para habilitar su cuenta y su foto). Sin contraseñas, IP ni cumpleaños. Corre en el
# servidor como root. Deja todo en /opt/foro-migra/export/foro-privados-v1 (root 700).
set -eu
OUT=/opt/foro-migra/export/foro-privados-v1
C=foro-migra-db
rm -rf "$OUT"
install -d -o 999 -g 999 -m 700 "$OUT" "$OUT/avatares"
q() { docker exec -i "$C" sh -c 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" mariadb -uroot foro -N -B -r --default-character-set=utf8mb4'; }

PMS="SELECT pm.nodeid FROM privatemessage pm WHERE pm.msgtype = 'message'"

echo "SELECT JSON_OBJECT('nodeid', n.nodeid, 'starter', n.starter, 'userid', n.userid, 'authorname', n.authorname,
  'title', n.title, 'publishdate', n.publishdate, 'rawtext', t.rawtext, 'rawtext_md5', MD5(t.rawtext), 'title_md5', MD5(n.title))
  FROM node n LEFT JOIN text t ON t.nodeid = n.nodeid WHERE n.nodeid IN ($PMS) ORDER BY n.publishdate, n.nodeid;" | q > "$OUT/privados.jsonl"

echo "SELECT JSON_OBJECT('nodeid', s.nodeid, 'userid', s.userid, 'folderid', s.folderid, 'deleted', s.deleted, 'msgread', s.msgread)
  FROM sentto s WHERE s.nodeid IN ($PMS) ORDER BY s.nodeid, s.userid;" | q > "$OUT/privados-para.jsonl"

GENTE="SELECT userid FROM node WHERE nodeid IN ($PMS) UNION SELECT userid FROM sentto WHERE nodeid IN ($PMS)"
echo "SELECT JSON_OBJECT('userid', u.userid, 'username', u.username, 'displayname', u.displayname, 'email', u.email,
  'usergroupid', u.usergroupid, 'usergrupo', (SELECT CONVERT(g.title USING utf8mb4) FROM usergroup g WHERE g.usergroupid = u.usergroupid),
  'joindate', u.joindate, 'lastactivity', u.lastactivity, 'posts', u.posts, 'startedtopics', u.startedtopics,
  'avatar_ext', CONVERT(ca.extension USING utf8mb4))
  FROM user u LEFT JOIN customavatar ca ON ca.userid = u.userid WHERE u.userid IN ($GENTE) ORDER BY u.userid;" | q > "$OUT/privados-personas.jsonl"

echo "SELECT CONCAT('SELECT filedata INTO DUMPFILE ''/export/foro-privados-v1/avatares/', c.userid, '.', REPLACE(LOWER(IFNULL(NULLIF(c.extension, ''), 'jpg')), '/', ''),
  ''' FROM customavatar WHERE userid = ', c.userid, ';') FROM customavatar c WHERE c.userid IN ($GENTE) AND LENGTH(c.filedata) > 0;" | q | q

chown -R root:root "$OUT"; chmod -R go-rwx "$OUT"
cd "$OUT" && wc -l *.jsonl && echo "avatares: $(ls avatares | wc -l)"

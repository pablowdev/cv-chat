#!/bin/sh
# Prueba de restauracion del respaldo (conviene correrla una vez por mes): baja de Drive el ultimo respaldo cifrado, lo
# descifra y levanta con eso una copia aparte del chat (contenedor haven-restaurar, en una red sin internet y con su
# propia clave de sesiones). No toca produccion: de /opt/haven solo lee, para comparar la base y para elegir archivos
# subidos de muestra.
# Lo corre root (lo instala deploy/servidor/instalar.sh):
#   sudo CLAVE=<archivo con la clave privada de age> haven-probar-restauracion.sh
# Al terminar borra todo. Con DEJAR=1 deja la copia andando para mirarla; despues se borra con
#   docker rm -f haven-restaurar; docker network rm haven-restaurar-red; rm -rf /opt/haven-restaurar
# Como restaurar de verdad: deploy/servidor/RESTAURAR.md.
set -eu
umask 077
: "${CLAVE:?falta CLAVE=<archivo con la clave privada de age>}"
[ -r "$CLAVE" ] || { echo "no puedo leer $CLAVE"; exit 1; }
REMOTE=${BACKUP_REMOTE:-personal2:CV-respaldo-2}
RCLONE_CONF=/etc/haven/rclone.conf
UPLOADS_REMOTE=${BACKUP_UPLOADS_REMOTE:-respaldo-cifrado:}
R=/opt/haven-restaurar
H=$R/haven                     # (lo que en un servidor nuevo seria /opt/haven)
C=haven-restaurar
RED=haven-restaurar-red
paso() { echo; echo "== $*"; }
falla() { echo "!! FALLA: $*"; exit 1; }
limpiar() { docker rm -f $C >/dev/null 2>&1 || true; docker network rm $RED >/dev/null 2>&1 || true; rm -rf "$R"; }
[ "${DEJAR:-}" = 1 ] || trap limpiar EXIT
limpiar
[ "$(df -Pk /opt | awk 'NR == 2 { print $4 }')" -gt 10485760 ] || falla "hacen falta 10 GB libres en /opt"
mkdir -p "$R/bajado" "$H"

paso "1. El ultimo respaldo en Drive ($REMOTE)"
DB=$(rclone lsf "$REMOTE" --config "$RCLONE_CONF" --max-depth 1 --files-only --include 'haven-db_*.db.zst.age' | sort | tail -n 1)
[ -n "$DB" ] || falla "en Drive no hay copias de la base"
STAMP=${DB#haven-db_}; STAMP=${STAMP%.db.zst.age}
CFG=haven-config_$STAMP.tar.zst.age
FDB=foro-db_$STAMP.sql.zst.age
echo "el mas nuevo: $STAMP (hora UTC)"
rclone copy "$REMOTE" "$R/bajado" --config "$RCLONE_CONF" --max-depth 1 --include "$DB" --include "$CFG" --include "$FDB"
[ -s "$R/bajado/$CFG" ] || falla "en Drive falta $CFG"
( cd "$R/bajado" && du -h -- * )

paso "2. Descifrar y abrir"
age -d -i "$CLAVE" "$R/bajado/$CFG" | tar --zstd -xf - -C "$H"
age -d -i "$CLAVE" "$R/bajado/$DB" | zstd -q -d -o "$H/haven-data/haven.db"
chown "$(stat -c %u:%g "$H/haven-data")" "$H/haven-data/haven.db"
for x in docker-compose.yml Caddyfile .env tools/puente/puente.js haven-data/.env caddy-data \
         bacity-datos bacity.env apps-firma; do
  [ -e "$H/$x" ] || falla "el respaldo no tiene $x"
done
echo "estan todos: docker-compose.yml, Caddyfile, .env, herramientas y puente, certificados, Capa 2 y firma de Android"
# (hasta el 4/12/2026 el aspecto era un tema montado desde tema/: los respaldos de antes lo traen y su compose lo monta)
if grep -q "tema/discord-plus.theme.css" "$H/docker-compose.yml"; then
  for x in tema/discord-plus.theme.css tema/inter-latin-wght-normal.woff2 tema/inter-latin-ext-wght-normal.woff2; do
    [ -e "$H/$x" ] || falla "el respaldo no tiene $x"
  done
fi
( cd "$H/haven-data" && du -sh haven.db uploads )
if [ -s "$R/bajado/$FDB" ]; then
  fin=$(age -d -i "$CLAVE" "$R/bajado/$FDB" | zstd -q -d -c | tail -n 1)
  case "$fin" in "-- Dump completed"*) echo "foro: la copia de la base se abre y esta completa";; *) falla "foro: la copia de la base no termina bien";; esac
fi
rm -rf "$R/bajado"

paso "3. La base de datos"
# La linea image: del servicio haven. Desde el 2/12/2026 es la imagen propia (cv-chat/haven:...), que se arma desde el
# repositorio con deploy/armar-imagen.mjs: no se puede bajar de ningun lado
IMG=$(awk '/^  [A-Za-z0-9_-]+:[ \t]*$/ { s = ($1 == "haven:") } /^[^ \t#]/ { s = 0 } s && $1 == "image:" { print $2; exit }' "$H/docker-compose.yml")
[ -n "$IMG" ] || falla "no encuentro la imagen de Haven en docker-compose.yml"
if ! docker image inspect "$IMG" >/dev/null 2>&1; then
  case "$IMG" in
    cv-chat/*) falla "la imagen $IMG no esta en este servidor (se arma con deploy/armar-imagen.mjs)";;
    *) docker pull -q "$IMG" >/dev/null;;
  esac
fi
echo "imagen: $IMG"
CUENTA=$(docker run --rm --network none -u "$(stat -c %u:%g "$H/haven-data")" -v "$H/haven-data:/data" --entrypoint node "$IMG" -e '
const db = require("/app/node_modules/better-sqlite3")("/data/haven.db");
const integridad = db.pragma("integrity_check", { simple: true });
const t = {};
for (const x of ["users", "messages", "channels", "puente_monedas_mov"]) {
  try { t[x] = db.prepare("SELECT COUNT(*) n, MAX(id) m FROM " + x).get(); } catch { t[x] = null; }
}
console.log(JSON.stringify({ integridad, t }));')
case "$CUENTA" in *'"integridad":"ok"'*) echo "integrity_check: ok";; *) falla "integrity_check no dio ok: $CUENTA";; esac
# Lo mismo en produccion, hasta el mismo id (lo nuevo despues del respaldo no cuenta; algo borrado despues, poco)
docker exec -u node haven node -e '
const db = require("/app/node_modules/better-sqlite3")("/data/haven.db", { readonly: true, fileMustExist: true });
const { t } = JSON.parse(process.argv[1]);
let mal = 0;
for (const [x, v] of Object.entries(t)) {
  if (!v) { console.log(x + ": no esta en la copia"); mal++; continue; }
  const p = db.prepare("SELECT COUNT(*) n FROM " + x + " WHERE id <= ?").get(v.m).n;
  const hoy = db.prepare("SELECT COUNT(*) n FROM " + x).get().n;
  console.log(x + ": " + v.n + " en la copia | en produccion, hasta el mismo id: " + p + " (hoy: " + hoy + ")");
  if (Math.abs(p - v.n) > Math.max(5, p * 0.001)) mal++;
}
process.exit(mal ? 1 : 0);' "$CUENTA" || falla "la copia no coincide con produccion"

paso "4. Levantar la copia (red sin internet, clave de sesiones propia)"
K=$(openssl rand -hex 32); n=0
for f in "$H/.env" "$H/haven-data/.env"; do
  if grep -q '^JWT_SECRET=' "$f"; then sed -i "s/^JWT_SECRET=.*/JWT_SECRET=$K/" "$f"; n=$((n + 1)); fi
done
[ $n -gt 0 ] && grep -q "^JWT_SECRET=$K\$" "$H/haven-data/.env" || falla "no pude cambiar la clave de sesiones"
unset K
docker network create --internal $RED >/dev/null
# Hasta el 2/12/2026 el puente se cargaba desde afuera (NODE_OPTIONS=--require, con el parche del importador); desde
# entonces Haven lo arranca solo. Si el docker-compose.yml restaurado todavia tiene NODE_OPTIONS en haven, se usa igual
set --
NOPT=$(awk '/^  [A-Za-z0-9_-]+:[ \t]*$/ { s = ($1 == "haven:") } /^[^ \t#]/ { s = 0 } s && /^ *- NODE_OPTIONS=/ { sub(/^ *- NODE_OPTIONS=/, ""); print; exit }' "$H/docker-compose.yml")
if [ -n "$NOPT" ]; then set -- -e "NODE_OPTIONS=$NOPT"; fi
if [ -n "$NOPT" ] && [ -f "$H/patches/import-timeout.js" ]; then set -- "$@" -v "$H/patches/import-timeout.js:/patches/import-timeout.js:ro"; fi
# El tema montado, solo si el compose restaurado lo monta (respaldos de antes del 4/12/2026)
if grep -q "tema/discord-plus.theme.css" "$H/docker-compose.yml"; then
  set -- "$@" -v "$H/tema/discord-plus.theme.css:/app/themes/discord-plus.theme.css:ro" \
    -v "$H/tema/inter-latin-wght-normal.woff2:/app/themes/inter-latin-wght-normal.woff2:ro" \
    -v "$H/tema/inter-latin-ext-wght-normal.woff2:/app/themes/inter-latin-ext-wght-normal.woff2:ro"
fi
docker run -d --name $C --network $RED --env-file "$H/.env" -e PUENTE_PRUEBA=1 -e PORT=3000 -e HOST=0.0.0.0 -e FORCE_HTTP=true \
  "$@" -v "$H/haven-data:/data" -v "$H/tools:/tools" \
  "$IMG" >/dev/null
i=0
until [ "$(docker inspect -f '{{.State.Health.Status}}' $C 2>/dev/null)" = healthy ]; do
  [ "$(docker inspect -f '{{.State.Running}}' $C 2>/dev/null)" = true ] || { docker logs --tail 30 $C 2>&1; falla "la copia se cayo al arrancar"; }
  i=$((i + 1)); [ $i -le 36 ] || { docker logs --tail 30 $C 2>&1; falla "la copia no quedo healthy en 6 minutos"; }
  sleep 10
done
echo "healthy (en unos $((i * 10)) segundos)"

paso "5. Los modulos del puente (los que dicen \"listo\" al arrancar, comparados con produccion)"
listos() { docker logs "$@" 2>&1 | grep -o '[[:alpha:]][[:alpha:] ]*: listo' | sed 's/: listo$//' | sort -u; }
listos --since "$(docker inspect -f '{{.State.StartedAt}}' haven)" haven > "$R/listos-produccion.txt"
FALTAN=x; j=0
while [ -n "$FALTAN" ] && [ $j -lt 12 ]; do
  sleep 10; j=$((j + 1))
  listos $C > "$R/listos-copia.txt"
  FALTAN=$(comm -23 "$R/listos-produccion.txt" "$R/listos-copia.txt" | tr '\n' ',' | sed 's/,$//')
done
echo "listos en la copia: $(wc -l < "$R/listos-copia.txt") (en produccion: $(wc -l < "$R/listos-produccion.txt"))"
[ -z "$FALTAN" ] || falla "en la copia no arrancaron: $FALTAN"
[ "$(wc -l < "$R/listos-copia.txt")" -ge 8 ] || falla "en la copia arrancaron muy pocos modulos"
echo "errores en el registro de la copia (sin internet hay algunos esperables):"
docker logs $C 2>&1 | grep -iE "error|fallo|failed" | grep -viE "ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ENETUNREACH|fetch failed|getaddrinfo|discord|socket hang up|timeout" | tail -n 10 || true

paso "6. Que responda (desde adentro de la copia)"
docker exec -w /app $C node -e '
const fs = require("fs");
for (const l of fs.readFileSync("/data/.env", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["\x27]|["\x27]$/g, "");
}
const B = "http://127.0.0.1:3000";
let mal = 0;
const ver = async (p, h, bien) => {
  const r = await fetch(B + p, { headers: h || {}, redirect: "manual" });
  const txt = await r.text();
  const ok = bien(r, txt);
  if (!ok) mal++;
  console.log((ok ? "ok   " : "MAL  ") + p + " -> " + r.status + " (" + txt.length + " bytes)");
  return txt;
};
(async () => {
  await ver("/api/health", null, (r) => r.status === 200);
  await ver("/app", null, (r, t) => r.status === 200 && /<html/i.test(t));
  // El aspecto del chat: css/cv-chat.css (desde el 4/12/2026); en una imagen de antes, el tema montado
  { const a = await fetch(B + "/css/cv-chat.css"); const t = a.status === 200 ? await a.text() : "";
    if (t.length > 10000) console.log("ok   /css/cv-chat.css -> 200 (" + t.length + " bytes)");
    else await ver("/themes/discord-plus.theme.css", null, (r, t2) => r.status === 200 && t2.length > 10000); }
  await ver("/puente/salud-respaldo", null, (r, t) => r.status === 200 && /respaldo/.test(t));
  const db = require("/app/node_modules/better-sqlite3")("/data/haven.db", { readonly: true });
  const u = db.prepare("SELECT id, username, display_name, password_version v FROM users WHERE is_admin = 1 ORDER BY id LIMIT 1").get();
  const { generateToken } = require("/app/src/auth");
  const tk = generateToken({ id: u.id, username: u.username, isAdmin: true, displayName: u.display_name || u.username, pwv: u.v || 1 });
  const r = await fetch(B + "/puente/api/admin/monedas", { headers: { Authorization: "Bearer " + tk } });
  const d = await r.json().catch(() => ({}));
  const ok = r.status === 200 && typeof d.cuentas === "number";
  if (!ok) mal++;
  console.log((ok ? "ok   " : "MAL  ") + "economia con sesion de admin -> " + r.status + " (" + d.cuentas + " cuentas con monedas)");
  await ver("/puente/api/admin/monedas", { Authorization: "Bearer x" }, (r) => r.status === 401 || r.status === 403);
  process.exit(mal > 0 ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });' || falla "la copia no responde bien"

paso "7. Los archivos subidos (en Drive, cifrados en $UPLOADS_REMOTE): 20 al azar, comparados por contenido"
( cd /opt/haven/haven-data/uploads && find . -type f -mtime +1 ! -name '*.part' | shuf -n 20 | sed 's|^\./||' ) > "$R/muestra.txt"
rclone cryptcheck /opt/haven/haven-data/uploads "$UPLOADS_REMOTE" --config "$RCLONE_CONF" --files-from "$R/muestra.txt" --one-way > "$R/check.txt" 2>&1 \
  || { tail -n 25 "$R/check.txt"; falla "hay archivos subidos que en Drive faltan o son distintos"; }
grep -E "differences found|matching files" "$R/check.txt" | sed 's/^.*NOTICE: *//'

paso "Bien: el respaldo $STAMP se pudo bajar, descifrar y levantar"
if [ "${DEJAR:-}" = 1 ]; then echo "(la copia sigue andando; para borrarla: docker rm -f $C; docker network rm $RED; rm -rf $R)"; fi

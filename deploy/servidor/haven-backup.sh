#!/bin/sh
# Copia de seguridad diaria de Haven, subida con rclone (por ejemplo a Google Drive).
# BACKUP_REMOTE: destino rclone (por defecto personal2:CV-respaldo-2, el Drive personal).
#  - Base de datos: copia en caliente con la API de backup de SQLite (consistente
#    aunque Haven este funcionando), comprimida con zstd.
#  - Configuracion: docker-compose.yml, Caddyfile, .env, parches, herramientas, el tema,
#    certificados de Caddy y archivos subidos a Haven.
#  - Sitio principal (/opt/sitio), en foro-config (el nombre es de cuando tambien traia /opt/foro).
#    El foro viejo (vBulletin) se apago el 9/12/2026 y se borro del servidor el 10/12/2026: lo que queda (las dos ultimas
#    copias de su base y un archivo final con su codigo y sus archivos) esta cifrado en <remoto>/foro-archivo, que no se
#    borra nunca.
# Guarda las 3 ultimas en el servidor y 30 dias en Google Drive (menos los archivos subidos, sus claves y foro-archivo/, que
# quedan).
# Ademas, todos los archivos subidos (uploads/, con el historial de Discord) van cifrados al remoto BACKUP_UPLOADS_REMOTE
# (por defecto respaldo-cifrado:, un remoto crypt de rclone sobre <remoto>/uploads-cifrado: el contenido y los nombres
# van cifrados) y se suman cada noche solo los nuevos: rclone copy, que nunca borra alla lo que ya subio. La primera vez
# son unos 70 GB. Las dos claves de ese remoto estan en <remoto>/claves/uploads-cifrado.txt.age, cifradas con age como
# lo demas. Hasta el 18/12/2026 iban sin cifrar a <remoto>/uploads. Si falta el remoto cifrado, no se suben: nunca sin
# cifrar.
# Como salio la ultima copia: haven-data/puente-respaldo.json ({ ok, fecha, error }).
# Lo corre root: vive en /usr/local/sbin, fuera de /opt/haven/tools (Haven monta esa carpeta y puede escribirla).
# Se instala con deploy/servidor/instalar.sh.
# El registro va a /var/log/haven/backup.log (haven-backup.service) y la configuracion de rclone esta en
# /etc/haven/rclone.conf (solo root).
# Desde el 30/11/2026 lo que sube a Drive va cifrado con age para la clave publica /etc/haven/respaldo-age.pub: la
# privada no va a Drive y sin ella no se puede abrir. En el servidor quedan tambien las copias sin cifrar
# (backup-local, solo root). La configuracion lleva la firma de Android (apps-firma).
# Como restaurar: deploy/servidor/RESTAURAR.md.
set -eu
umask 077
cd /opt/haven
STAMP=$(date -u +%Y-%m-%d_%H%M)
# (personal2: el Drive personal con el cliente de Google del club, que no comparte el limite con todos
# los que usan rclone y solo ve lo que crea; la carpeta de antes, personal:CV-respaldo, se borro el 13/11/2026)
REMOTE=${BACKUP_REMOTE:-personal2:CV-respaldo-2}
RCLONE_CONF=/etc/haven/rclone.conf
CLAVE_AGE=/etc/haven/respaldo-age.pub
UPLOADS_REMOTE=${BACKUP_UPLOADS_REMOTE:-respaldo-cifrado:}
ESTADO=/opt/haven/haven-data/puente-respaldo.json
# El estado va en haven-data, que el contenedor puede escribir: se escribe aparte (mktemp) y se cambia de un saque
# (mv reemplaza un enlace que alguien haya dejado con ese nombre, no escribe adonde apunta). Lo lee el chat (644).
anotar() { t=$(mktemp "$ESTADO.XXXXXX") && printf '%s\n' "$1" > "$t" && chmod 644 "$t" && mv -f "$t" "$ESTADO"; }
# Si algo falla, queda anotado (el estado se pisa con "ok" al final)
al_salir() { [ "$1" -eq 0 ] || anotar "{\"ok\":false,\"fecha\":\"$(date -u +%FT%TZ)\",\"error\":\"la copia termino con error $1 (ver /var/log/haven/backup.log)\"}" || true; }
trap 'al_salir $?' EXIT
OUT=/opt/haven/backup-local
TMPDB=haven-data/backup-en-curso.db

echo "== $(date -u '+%F %T') inicio"
# Despues de un reinicio del servidor el timer (Persistent) larga la copia enseguida: esperar a que Haven termine de
# arrancar (hasta 5 minutos; si no, se intenta igual)
i=0
while [ "$(docker inspect -f '{{.State.Health.Status}}' haven 2>/dev/null)" != healthy ] && [ $i -lt 30 ]; do i=$((i + 1)); sleep 10; done
rm -f "$TMPDB"
docker exec -u node haven node -e "require('/app/node_modules/better-sqlite3')('/data/haven.db').backup('/data/backup-en-curso.db').then(()=>process.exit(0),e=>{console.error(e);process.exit(1)})"
zstd -q -T0 -10 --rm "$TMPDB" -o "$OUT/haven-db_$STAMP.db.zst"

tar --zstd -cf "$OUT/haven-config_$STAMP.tar.zst" \
  --exclude='haven-data/haven.db*' --exclude='haven-data/backups' --exclude='haven-data/backup-en-curso.db*' \
  --exclude='haven-data/media-cache' --exclude='haven-data/tmp-restore' --exclude='haven-data/uploads/discord' --exclude='haven-data/traductor' \
  docker-compose.yml Caddyfile .env tools haven-data caddy-data \
  $( [ -d patches ] && echo patches ) \
  $( [ -d tema ] && echo tema ) \
  $( [ -d bacity-datos ] && echo bacity-datos bacity.env ) \
  $( [ -d apps-firma ] && echo apps-firma )  # (el tema y su fuente; BACITY: las cuentas del juego y su clave; la firma de Android)
# (patches: los parches viejos de Haven; desde el 4/12/2026 no estan, el codigo es todo propio, y por faltar esa carpeta la
# copia del 5/12 fallo: por eso va solo si existe)

# (hasta el 9/12/2026 tambien la base del foro viejo, con mariadb-dump desde su contenedor foro-db; desde que esta apagado,
# no: ver <remoto>/foro-archivo)
if [ -d /opt/sitio ]; then
  tar --zstd -cf "$OUT/foro-config_$STAMP.tar.zst" -C /opt --exclude=foro/db --exclude=foro/paquete --exclude=foro/escribible \
    $( [ -d /opt/foro ] && echo foro ) sitio
fi

# Cifrar lo de hoy para Drive (age); si falta la clave publica, no se sube nada sin cifrar
CIFRADO=""
if [ -s "$CLAVE_AGE" ]; then
  for f in "$OUT"/haven-db_$STAMP.db.zst "$OUT"/haven-config_$STAMP.tar.zst "$OUT"/foro-db_$STAMP.sql.zst "$OUT"/foro-config_$STAMP.tar.zst; do
    if [ -f "$f" ]; then age -R "$CLAVE_AGE" -o "$f.age" "$f"; fi
  done
  CIFRADO=1
fi
# Mantener solo las 3 copias locales mas recientes de cada tipo (sin cifrar y cifradas, por separado)
for p in haven-db_ haven-config_ foro-db_ foro-config_; do
  for suf in .zst .age; do ls -1t "$OUT"/$p*$suf 2>/dev/null | tail -n +4 | xargs -r rm -f; done
done

# Sube las copias locales que todavia no estan en Drive (no solo las de hoy): si una noche Google
# no dejo subir alguna, se completa sola la noche siguiente. Si falla, se sigue igual con lo demas
# (la segunda copia sobre todo) y al final queda anotado como error.
ERROR1=""
if [ -z "$CIFRADO" ]; then
  ERROR1="falta la clave publica para cifrar ($CLAVE_AGE): no se subio nada a Drive"
  echo "!! $ERROR1"
elif ! timeout 1h rclone copy "$OUT" "$REMOTE" --max-depth 1 --include "haven-db_*.age" --include "haven-config_*.age" --include "foro-config_*.age" \
     --config "$RCLONE_CONF" --drive-chunk-size 16M --timeout 2m --retries 5; then
  ERROR1="la subida a Drive no termino (Google limito la cantidad de pedidos); lo que falto se sube la noche siguiente"
  echo "!! $ERROR1"
fi
# (foro-archivo/: las ultimas copias del foro viejo, para siempre; uploads-cifrado/ y claves/: los archivos subidos y sus
# claves, que tampoco se borran)
rclone delete "$REMOTE" --min-age 30d --exclude "uploads/**" --exclude "uploads-cifrado/**" --exclude "claves/**" --exclude "foro-archivo/**" --config "$RCLONE_CONF" || echo "!! no pude borrar las copias viejas de Drive"
# Los archivos subidos (fotos, videos, el historial de Discord): solo los que faltan.
# Mientras corre la subida inicial (cv-respaldo-inicial) no: dos copias a la vez duplican archivos en Drive
if systemctl is-active -q cv-respaldo-inicial 2>/dev/null; then
  echo "archivos subidos: los esta copiando la subida inicial"
elif ! rclone listremotes --config "$RCLONE_CONF" | grep -qx "${UPLOADS_REMOTE%%:*}:"; then
  echo "!! falta el remoto cifrado $UPLOADS_REMOTE: los archivos subidos no se copian (nunca sin cifrar)"
else
  timeout 80m rclone copy haven-data/uploads "$UPLOADS_REMOTE" --config "$RCLONE_CONF" \
    --transfers 4 --checkers 8 --bwlimit 12M --drive-chunk-size 16M --timeout 2m --retries 5 --exclude "*.part" \
    || echo "!! los archivos subidos no terminaron de copiarse; siguen la noche siguiente"
fi
# Segunda copia: desde el 18/11/2026 no hay (el dueno pidio que la cuenta del club no guarde mas
# respaldos; todo va a su Drive personal). Solo se hace si alguien pone BACKUP_REMOTE2 a proposito, y
# ahi lo viejo se borra sin pasar por la papelera, que tambien ocupa lugar.
REMOTE2=${BACKUP_REMOTE2:-}
AVISO2=""
if [ -n "$REMOTE2" ] && ! { timeout 30m rclone copy "$OUT" "$REMOTE2" --include "haven-db_$STAMP.*.age" --config "$RCLONE_CONF" --drive-chunk-size 16M --timeout 2m --retries 5 \
       && rclone delete "$REMOTE2" --min-age 7d --drive-use-trash=false --config "$RCLONE_CONF"; }; then
  AVISO2=',"aviso":"la segunda copia no se pudo subir"'
fi
if [ -n "$ERROR1" ]; then
  anotar "$(printf '{"ok":false,"fecha":"%s","error":"%s"%s}' "$(date -u +%FT%TZ)" "$ERROR1" "$AVISO2")"
else
  anotar "$(printf '{"ok":true,"fecha":"%s"%s}' "$(date -u +%FT%TZ)" "$AVISO2")"
fi
echo "== $(date -u '+%F %T') ok: $(du -h "$OUT"/haven-db_$STAMP.db.zst | cut -f1) base de datos, $(du -h "$OUT"/haven-config_$STAMP.tar.zst | cut -f1) configuracion$( [ -f "$OUT/foro-db_$STAMP.sql.zst" ] && echo ", foro $(du -h "$OUT"/foro-db_$STAMP.sql.zst | cut -f1)")"

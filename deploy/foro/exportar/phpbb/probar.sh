#!/bin/sh
# Prueba la exportacion del foro de CV Chat cargandola en un phpBB descartable: lo baja (y compara su huella con la
# publicada), lo instala en dos contenedores en una red interna (sin salida a internet ni puertos publicados), carga el
# paquete con cargar.php y compara los numeros. Corre en el servidor como root.
#
#   sh probar.sh armar <carpeta del paquete>   (baja, instala y carga)
#   sh probar.sh ver                           (los numeros del phpBB contra los del paquete)
#   sh probar.sh borrar                        (saca todo: contenedores, red, imagen y la carpeta)
set -eu
V=3.3.19
D=/opt/phpbb-prueba
RED=phpbb-prueba-red
DB=phpbb-prueba-db
WEB=phpbb-prueba-web
IMG=phpbb-prueba-php
AQUI=$(cd "$(dirname "$0")" && pwd)

sql() { docker exec -i "$DB" sh -c 'MYSQL_PWD="$MARIADB_PASSWORD" mariadb -uphpbb phpbb -N -B'; }

case "${1:-}" in
armar)
  PAQ="${2:?falta la carpeta del paquete}"
  [ -f "$PAQ/mensajes.jsonl" ] || { echo "no es un paquete: $PAQ"; exit 1; }
  install -d -m 700 "$D"
  cd "$D"
  if [ ! -d phpBB3 ]; then
    curl -fsSLO "https://download.phpbb.com/pub/release/3.3/$V/phpBB-$V.tar.bz2"
    curl -fsSLO "https://download.phpbb.com/pub/release/3.3/$V/phpBB-$V.tar.bz2.sha256"
    sha256sum -c "phpBB-$V.tar.bz2.sha256"
    tar -xjf "phpBB-$V.tar.bz2"
  fi
  rm -rf paquete && cp -a "$PAQ" paquete && cp "$AQUI/cargar.php" paquete/cargar.php
  printf 'FROM php:8.2-apache\nRUN docker-php-ext-install mysqli\n' | docker build -q -t "$IMG" - >/dev/null
  docker network inspect "$RED" >/dev/null 2>&1 || docker network create --internal "$RED" >/dev/null
  CLAVE_DB=$(head -c 18 /dev/urandom | base64 | tr -dc 'A-Za-z0-9')
  CLAVE_ADMIN=$(head -c 18 /dev/urandom | base64 | tr -dc 'A-Za-z0-9')
  echo "$CLAVE_ADMIN" > clave-admin && chmod 600 clave-admin
  docker run -d --name "$DB" --network "$RED" -e MARIADB_RANDOM_ROOT_PASSWORD=1 -e MARIADB_DATABASE=phpbb -e MARIADB_USER=phpbb -e MARIADB_PASSWORD="$CLAVE_DB" mariadb:11.4 >/dev/null
  chown -R 33:33 phpBB3
  docker run -d --name "$WEB" --network "$RED" -v "$D/phpBB3:/var/www/html" -v "$D/paquete:/paquete:ro" "$IMG" >/dev/null
  for i in $(seq 1 60); do docker exec "$DB" sh -c 'MYSQL_PWD="$MARIADB_PASSWORD" mariadb -uphpbb phpbb -e "SELECT 1"' >/dev/null 2>&1 && break; sleep 1; done
  cat > phpBB3/install/config-prueba.yml <<EOF
installer:
    admin:
        name: admin
        password: $CLAVE_ADMIN
        email: admin@example.invalid
    board:
        lang: en
        name: Foro de Círculo Vicioso (prueba)
        description: La exportación del foro de CV Chat, cargada en phpBB
    database:
        dbms: mysqli
        dbhost: $DB
        dbport: ~
        dbuser: phpbb
        dbpasswd: $CLAVE_DB
        dbname: phpbb
        table_prefix: phpbb_
    email:
        enabled: false
        smtp_delivery: ~
        smtp_host: ~
        smtp_port: ~
        smtp_auth: ~
        smtp_user: ~
        smtp_pass: ~
    server:
        cookie_secure: false
        server_protocol: http://
        force_server_vars: false
        server_name: localhost
        server_port: 80
        script_path: /
    extensions: []
EOF
  docker exec -u 33 -w /var/www/html "$WEB" php install/phpbbcli.php install install/config-prueba.yml | tail -5
  rm -rf phpBB3/install
  docker exec -u 33 -w /var/www/html "$WEB" php /paquete/cargar.php /paquete
  ;;
ver)
  echo "phpBB: foros $(echo "SELECT COUNT(*) FROM phpbb_forums WHERE forum_type = 1 AND parent_id > 0 AND forum_id > 2;" | sql), temas $(echo "SELECT COUNT(*) FROM phpbb_topics;" | sql), mensajes $(echo "SELECT COUNT(*) FROM phpbb_posts;" | sql), personas $(echo "SELECT COUNT(*) FROM phpbb_users WHERE user_type = 0 AND user_id > 2;" | sql), opciones de encuestas $(echo "SELECT COUNT(*) FROM phpbb_poll_options;" | sql), votos $(echo "SELECT COUNT(*) FROM phpbb_poll_votes;" | sql)"
  echo "paquete: $(cat "$D/paquete/resumen.json" | tr -d '\n' | sed 's/  */ /g')"
  ;;
borrar)
  docker rm -f -v "$WEB" "$DB" >/dev/null 2>&1 || true
  docker network rm "$RED" >/dev/null 2>&1 || true
  docker rmi "$IMG" >/dev/null 2>&1 || true
  rm -rf "$D"
  echo "borrado"
  ;;
*) echo "uso: sh probar.sh armar <paquete> | ver | borrar"; exit 1 ;;
esac

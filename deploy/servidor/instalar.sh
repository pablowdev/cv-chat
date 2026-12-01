#!/bin/sh
# Instala lo que corre root en el servidor, fuera de /opt/haven/tools: Haven monta esa carpeta con escritura, asi que
# un script de root ahi (o un archivo que root ejecute o escriba) era una puerta para pasar del contenedor al servidor.
#   scp -r deploy/servidor deploy/systemd <usuario>@<servidor>:/tmp/cv-servidor/
#   ssh <usuario>@<servidor> 'sudo sh /tmp/cv-servidor/servidor/instalar.sh'
# Deja:
#   /usr/local/sbin/haven-backup.sh, haven-vigia.sh, haven-aviso-disco.sh   (root)
#   /usr/local/sbin/haven-probar-restauracion.sh   (a mano, una vez por mes: ver RESTAURAR.md)
#   /usr/local/lib/haven/haven-vivas.js   las partidas en juego (lo copian adentro del contenedor antes de reiniciar)
#   /var/lib/haven-host/   el estado de la vigia y del aviso de disco         (root, 700)
#   /var/log/haven/        backup.log, sincronizacion.log, registro.log      (root, 750)
#   /etc/haven/            rclone.conf, la configuracion del respaldo         (root, 700; se pone a mano)
#   /etc/systemd/system/haven-*.service y .timer (los de deploy/systemd)
set -eu
D=$(cd "$(dirname "$0")" && pwd)
U=$(cd "$D/../systemd" && pwd)
install -d -m 700 -o root -g root /var/lib/haven-host /etc/haven
install -d -m 750 -o root -g root /var/log/haven
install -m 755 -o root -g root "$D/haven-backup.sh" "$D/haven-vigia.sh" /usr/local/sbin/
install -m 700 -o root -g root "$D/haven-aviso-disco.sh" "$D/haven-probar-restauracion.sh" /usr/local/sbin/
install -d -m 755 -o root -g root /usr/local/lib/haven
install -m 644 -o root -g root "$D/haven-vivas.js" /usr/local/lib/haven/
for u in "$U"/haven-*.service "$U"/haven-*.timer; do install -m 644 -o root -g root "$u" /etc/systemd/system/; done
systemctl daemon-reload
# (la emulacion x86 de CS 1.6 tiene que correr en cada arranque: ver haven-binfmt.service)
systemctl enable haven-binfmt.service >/dev/null 2>&1 || true
[ -f /etc/haven/rclone.conf ] || echo "OJO: falta /etc/haven/rclone.conf (sin eso el respaldo no sube a Drive)"
echo "instalado"

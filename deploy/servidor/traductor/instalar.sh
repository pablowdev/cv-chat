#!/bin/sh
# Instala (o actualiza) el traductor del foro: el programa que corre el modelo (llama.cpp, licencia MIT) y el modelo de
# traduccion (Hy-MT3, de Tencent, licencia Apache 2.0). El chat lo encuentra solo: no hace falta reiniciarlo.
#   scp -r deploy/servidor/traductor <usuario>@<servidor>:/tmp/
#   ssh <usuario>@<servidor> 'sudo sh /tmp/traductor/instalar.sh'
# La primera vez baja 5,2 GB, de las paginas oficiales, y comprueba la huella de cada archivo antes de usarlo.
# Con --sacar lo desinstala entero (lo ya traducido queda guardado en la base del chat).
set -eu
D=$(cd "$(dirname "$0")" && pwd)
CASA=/opt/traductor
SOCKET=/opt/haven/haven-data/traductor/modelo.sock

VERSION=b13893
PROGRAMA=llama-$VERSION-bin-ubuntu-arm64.tar.gz
PROGRAMA_DE=https://github.com/ggml-org/llama.cpp/releases/download/$VERSION/$PROGRAMA
PROGRAMA_HUELLA=f42eca56a680a3540b5f7962d25cc7113d0a2d34ae22c362c182afce2c203582
MODELO=Hy-MT3-7B-Q4_K_M.gguf
MODELO_DE=https://huggingface.co/tencent/Hy-MT3-7B-GGUF/resolve/4447cb3fa166b0a9b7219fe942a7fa979ac46423/$MODELO
MODELO_HUELLA=e08a5098918c6615e1a84fbe714637237bfdc832e17761bdde4bb65878eb17c9

[ "$(id -u)" = 0 ] || { echo "hay que correrlo con sudo"; exit 1; }
if [ "${1:-}" = --sacar ]; then
  systemctl disable --now cv-traductor.service 2>/dev/null || true
  rm -f /etc/systemd/system/cv-traductor.service; systemctl daemon-reload
  rm -rf "$CASA" "$(dirname "$SOCKET")"
  echo "sacado"; exit 0
fi

id traductor >/dev/null 2>&1 || useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin traductor
install -d -m 755 -o root -g root "$CASA" "$CASA/bajadas"

# Baja un archivo, si no esta, y comprueba que sea el que tiene que ser
bajar() { # direccion, nombre, huella
  if [ -f "$CASA/bajadas/$2" ]; then echo "$2: ya esta"; else
    echo "$2: bajando"
    nice -n 19 ionice -c 3 curl -fL --proto '=https' --retry 5 --retry-delay 10 -C - --limit-rate 40M -sS -o "$CASA/bajadas/$2.parte" "$1"
    echo "$3  $CASA/bajadas/$2.parte" | nice -n 19 sha256sum -c --quiet - || { rm -f "$CASA/bajadas/$2.parte"; echo "$2: no es el archivo esperado, borrado"; exit 1; }
    mv "$CASA/bajadas/$2.parte" "$CASA/bajadas/$2"
  fi
}
bajar "$PROGRAMA_DE" "$PROGRAMA" "$PROGRAMA_HUELLA"
bajar "$MODELO_DE" "$MODELO" "$MODELO_HUELLA"

# El programa, en una carpeta por version (de root: el traductor lo puede leer, no cambiar)
if [ ! -d "$CASA/$VERSION" ]; then
  N=$(mktemp -d "$CASA/.nuevo.XXXXXX")
  tar -xzf "$CASA/bajadas/$PROGRAMA" -C "$N" --no-same-owner --no-same-permissions
  [ "$(find "$N" -name llama-server -type f | wc -l)" = 1 ] || { echo "el paquete no trae llama-server"; rm -rf "$N"; exit 1; }
  chmod -R u=rwX,go=rX "$N"; mv "$N" "$CASA/$VERSION"
fi
ln -sfn "$(dirname "$(find "$CASA/$VERSION" -name llama-server -type f)")" "$CASA/programa"
ln -sfn "$CASA/bajadas/$MODELO" "$CASA/modelo.gguf"

# (la carpeta donde atiende tiene que estar antes: el servicio arranca encerrado y solo ve esa)
install -d -m 2770 -o traductor -g 1000 "$(dirname "$SOCKET")"
install -m 644 -o root -g root "$D/cv-traductor.service" /etc/systemd/system/
systemctl daemon-reload
systemctl enable cv-traductor.service >/dev/null 2>&1
systemctl restart cv-traductor.service
i=0
until curl -fsS -m 5 --unix-socket "$SOCKET" http://traductor/health >/dev/null 2>&1; do
  i=$((i + 1)); [ "$i" -lt 60 ] || { echo "no arranco:"; journalctl -u cv-traductor.service -n 20 --no-pager; exit 1; }
  sleep 5
done
echo "andando"

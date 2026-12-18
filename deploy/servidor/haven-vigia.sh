#!/bin/sh
# Vigia de afuera: si el chat entero no contesta, Haven no puede mandar sus alertas (tools/puente/alertas.js), asi
# que esto corre en el servidor, fuera de Docker (haven-vigia.timer, cada 5 minutos), y avisa por mail.
#  - Pregunta /puente/api/juegos/registro (una respuesta liviana, sin sesion).
#  - Con 2 fallas seguidas (unos 10 minutos caido) manda "CV Chat no responde"; cuando vuelve, "CV Chat volvio".
#    Un solo mail por caida.
#  - El mail sale por Resend y, si falla, por Brevo (las claves de /opt/haven/.env, como email.js).
#  - A ALERTA_MAIL (en .env), o al mail publico del club si no esta.
#  - CV Worms (desde el 18/12/2026): su pantalla (/worms-stream/ del contenedor cv-worms, adentro del servidor, sin pasar
#    por Caddy ni por la cuenta). Mismo criterio: 2 fallas seguidas, un solo mail por caida y otro cuando vuelve. Si el chat
#    entero no contesta, no se avisa aparte por Worms. VIGIA_WORMS=0 en .env lo apaga (por ejemplo, si se apaga a proposito).
#   VIGIA_PRUEBA=1 /usr/local/sbin/haven-vigia.sh   -> manda un mail de prueba ahora
#   (para probar sin mandar nada: VIGIA_SIN_MAIL=1 VIGIA_ESTADO=/tmp/x [VIGIA_WORMS_URL=...] sh haven-vigia.sh)
# Lo corre root: vive en /usr/local/sbin, fuera de /opt/haven/tools (Haven monta esa carpeta y puede escribirla).
# Se instala con deploy/servidor/instalar.sh.
set -u
ENV=/opt/haven/.env
ESTADO=${VIGIA_ESTADO:-/var/lib/haven-host/vigia}
val() { grep "^$1=" "$ENV" 2>/dev/null | head -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//"; }
URL=$(val PUBLIC_URL); URL=${URL:-https://chat.circulovicioso.club}
PARA=$(val ALERTA_MAIL); PARA=${PARA:-pablowdev@gmail.com}
DE=$(val PUENTE_EMAIL_DE)
RESEND=$(val PUENTE_RESEND_KEY)
BREVO=$(val PUENTE_BREVO_KEY)

mandar() { # asunto, texto
  if [ "${VIGIA_SIN_MAIL:-0}" = "1" ]; then echo "MAIL (no se manda): $1 | $2"; return 0; fi
  cuerpo=$(jq -n --arg de "$DE" --arg para "$PARA" --arg s "$1" --arg t "$2" '{from:$de,to:[$para],subject:$s,text:$t}')
  if [ -n "$RESEND" ] && curl -fsS -m 20 -o /dev/null -X POST https://api.resend.com/emails \
       -H "Authorization: Bearer $RESEND" -H 'Content-Type: application/json' -d "$cuerpo"; then return 0; fi
  if [ -n "$BREVO" ]; then
    nombre=$(printf '%s' "$DE" | sed -n 's/^ *"\{0,1\}\([^"<]*\)"\{0,1\} *<.*$/\1/p'); dir=$(printf '%s' "$DE" | sed -n 's/^.*<\([^>]*\)>.*$/\1/p')
    cuerpo=$(jq -n --arg n "${nombre:-CV Chat}" --arg e "${dir:-$DE}" --arg para "$PARA" --arg s "$1" --arg t "$2" '{sender:{name:$n,email:$e},to:[{email:$para}],subject:$s,textContent:$t}')
    curl -fsS -m 20 -o /dev/null -X POST https://api.brevo.com/v3/smtp/email -H "api-key: $BREVO" -H 'Content-Type: application/json' -d "$cuerpo" && return 0
  fi
  echo "vigia: no pude mandar el mail" >&2; return 1
}

AHORA=$(date -u '+%Y-%m-%d %H:%M UTC')
if [ "${VIGIA_PRUEBA:-0}" = "1" ]; then
  mandar "CV Chat: prueba del vigia" "Esto es una prueba del vigia de CV Chat ($AHORA). Si te llego, cuando el chat deje de contestar te va a llegar un mail como este." && echo "mail de prueba mandado"
  exit 0
fi

FALLAS=0; AVISADO=0; FALLAS_W=0; AVISADO_W=0
# (el estado se lee, nunca se ejecuta)
if [ -f "$ESTADO" ]; then
  FALLAS=$(sed -n 's/^FALLAS=\([0-9]\{1,6\}\)$/\1/p' "$ESTADO" | head -1); FALLAS=${FALLAS:-0}
  AVISADO=$(sed -n 's/^AVISADO=\([01]\)$/\1/p' "$ESTADO" | head -1); AVISADO=${AVISADO:-0}
  FALLAS_W=$(sed -n 's/^FALLAS_W=\([0-9]\{1,6\}\)$/\1/p' "$ESTADO" | head -1); FALLAS_W=${FALLAS_W:-0}
  AVISADO_W=$(sed -n 's/^AVISADO_W=\([01]\)$/\1/p' "$ESTADO" | head -1); AVISADO_W=${AVISADO_W:-0}
fi
CODIGO=$(curl -s -o /dev/null -w '%{http_code}' -m 15 "$URL/puente/api/juegos/registro" || true)
if [ "$CODIGO" = "200" ]; then
  if [ "$AVISADO" = "1" ]; then mandar "CV Chat volvio" "CV Chat vuelve a contestar ($AHORA)."; fi
  FALLAS=0; AVISADO=0
else
  FALLAS=$((FALLAS + 1))
  if [ "$FALLAS" -ge 2 ] && [ "$AVISADO" = "0" ]; then
    ESTADO_HAVEN=$(docker inspect haven --format '{{.State.Status}} desde {{.State.StartedAt}}' 2>/dev/null || echo "no se pudo ver")
    if mandar "CV Chat no responde" "CV Chat no contesta desde hace unos 10 minutos ($AHORA; respuesta: ${CODIGO:-ninguna}).
Contenedor haven: $ESTADO_HAVEN.
Para mirar: docker logs --since 30m haven (nunca --tail: se cuelga)"; then AVISADO=1; fi
  fi
fi
# CV Worms: solo si el chat contesta (si no, ya salio el aviso del chat)
if [ "$CODIGO" = "200" ] && [ "$(val VIGIA_WORMS)" != "0" ]; then
  W_URL=${VIGIA_WORMS_URL:-}
  if [ -z "$W_URL" ]; then
    W_IP=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' cv-worms 2>/dev/null | head -1)
    [ -n "$W_IP" ] && W_URL="http://$W_IP:3000/worms-stream/"
  fi
  W_COD=000
  [ -n "$W_URL" ] && W_COD=$(curl -s -o /dev/null -w '%{http_code}' -m 10 "$W_URL" || true)
  if [ "$W_COD" = "200" ]; then
    if [ "$AVISADO_W" = "1" ]; then mandar "CV Worms volvio" "La pantalla de CV Worms vuelve a contestar ($AHORA)."; fi
    FALLAS_W=0; AVISADO_W=0
  else
    FALLAS_W=$((FALLAS_W + 1))
    if [ "$FALLAS_W" -ge 2 ] && [ "$AVISADO_W" = "0" ]; then
      W_EST=$(docker inspect cv-worms --format '{{.State.Status}} desde {{.State.StartedAt}}, reinicios {{.RestartCount}}' 2>/dev/null || echo "no existe")
      if mandar "CV Worms no responde" "La pantalla de CV Worms no contesta desde hace unos 10 minutos ($AHORA; respuesta: ${W_COD:-ninguna}).
Contenedor cv-worms: $W_EST.
Para mirar: docker logs --since 30m cv-worms (nunca --tail: se cuelga)"; then AVISADO_W=1; fi
    fi
  fi
fi
printf 'FALLAS=%s\nAVISADO=%s\nFALLAS_W=%s\nAVISADO_W=%s\n' "$FALLAS" "$AVISADO" "$FALLAS_W" "$AVISADO_W" > "$ESTADO"

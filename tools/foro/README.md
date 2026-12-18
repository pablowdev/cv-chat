# El foro de CV Chat

Desde diciembre de 2026 el foro es parte de CV Chat (`haven/src/foro.js`, `haven/src/foroWeb.js`), con las cuentas, las
monedas y los avisos del chat. El foro viejo (vBulletin 5, en foro.circulovicioso.club hasta el 30/11/2026) se pasó
entero a este foro con lo de esta carpeta, en diciembre de 2026. Lo que sigue explica cómo se hizo, y cómo se exporta
el foro para llevarlo a otro sistema ([EXPORTACION.md](EXPORTACION.md)).

## Qué se pasa

- Los 11 foros que tienen temas (sin las categorías vacías que solo ordenaban, sin la compra-venta vieja
  "tejemanejes", que ya está en el Marketplace, y sin blogs, grupos ni mensajes en perfiles).
- Cada tema con su título, sus etiquetas, su fecha, sus ediciones y sus votos de "me gusta"; cada respuesta en su tema;
  los comentarios a una respuesta, como respuestas que la citan.
- Las fotos, galerías y adjuntos (los mismos archivos; a las fotos se les sacan los datos de ubicación, como a cualquier
  foto que se sube al chat), los videos y enlaces, y las encuestas con sus votos.
- Quien tiene la cuenta del foro unida a la de CV Chat queda como autor de lo suyo, con su cuenta. Quien es solo del
  foro no se crea como usuario: sus mensajes se ven con su nombre y su avatar del foro hasta que habilite su cuenta.

Lo original queda guardado tal cual en las tablas `foro_viejo_*` de la base del chat (el texto con su BBCode, los
números del foro viejo, los me gusta, los votos, las etiquetas, las suscripciones, las ediciones y las personas). Sirve
para exportar el foro entero a otro sistema, para que los enlaces viejos lleven a su tema nuevo y para que cada persona
reclame lo suyo.

## Cómo se hace

1. **La base del foro viejo, aislada.** Se carga un respaldo de la base del foro (`foro-db_<fecha>.sql.zst`, en el
   respaldo diario) en un MariaDB sin red (`foro-migra-db`). Se usa una copia de antes del 29/11/2026.
2. **La exportación** (`deploy/foro/migrar/exportar.sh`, como root en el servidor): deja en
   `/opt/foro-migra/export/foro-v1` un archivo JSON por línea de cada cosa, los archivos y los avatares, sin contraseñas,
   IP ni cumpleaños. Cada texto lleva su huella (MD5) para comprobar que salió idéntico.
3. **El pasaje** (`importar.js`, adentro del contenedor de Haven, con la exportación copiada a `/data/foro-v1`):

   ```sh
   docker exec -u node -e DIR=/data/foro-v1 -e MODO=probar haven node /tools/foro/importar.js
   docker exec -u node -e DIR=/data/foro-v1 -e MODO=hacer haven node /tools/foro/importar.js
   ```

   `MODO=probar` no escribe nada: arma todo, cuenta y muestra ejemplos (`VER=<números de nodo>`). `MODO=hacer` crea los
   foros (privados, solo para los admins, salvo `ABRIR=1`) y escribe todo. `MODO=deshacer` borra todo lo pasado (los
   mensajes, los foros, los archivos y las tablas `foro_viejo_*`) y deja el chat como estaba. Se puede correr de nuevo:
   lo que ya está no se repite.

El texto de cada mensaje pasa del formato del foro (BBCode) al del chat con `bbcode.js`: negritas, cursivas, citas con
quién las escribió, listas, tablas, enlaces, videos, menciones y los adjuntos donde estaban. Lo que el chat no tiene
(tamaños, fuentes, colores, centrado) se saca y queda el texto; el original está en `foro_viejo_nodos`.

## En la app

Los foros no se mezclan con los canales del chat: el botón "Foro" de la columna de la izquierda abre la portada del
foro (cada foro con sus números y lo último escrito, y los temas con actividad más reciente) y la lista de la izquierda
pasa a ser la de los foros (`haven/public/js/modules/cv-foro.js`, `haven/src/foro.js`). Un tema se lee desde el
principio, con su primer mensaje como una respuesta más. Las direcciones del foro viejo (`/node/123`,
`/forum/.../123-titulo`, `?p=456`) llevan a su tema y a su respuesta. Los me gusta y los votos de quien todavía no tiene
cuenta se ven igual que en el foro viejo: se suman al mostrarlos (`foro_viejo_megusta`, `foro_viejo_votos`).

## Abrirlo a todos

El pasaje crea los foros privados (solo los administradores los ven). Para abrirlos, `abrir.js` (`MODO=ver`, `abrir` o
`cerrar`, adentro del contenedor de Haven): públicos y con todos adentro (las cuentas nuevas se suman solas a los canales
públicos), o privados otra vez. La web pública del foro (`foro.<dominio>`, `haven/src/foroWeb.js`) muestra solo los foros
públicos; Caddy le pasa todo ese dominio al chat en `/cvforo` y las fotos en `/uploads`.

## Las cuentas del foro viejo

Quien escribió en el foro y no tiene cuenta de CV Chat queda "dormido": sus mensajes se ven con su nombre y su foto del
foro, no cuenta como usuario y sus nombres quedan reservados para esa persona (`tools/puente/identidad.js`). Su cuenta se
habilita (todo lo suyo pasa a la cuenta: mensajes, me gusta, votos y su foto si no tiene; `haven/src/foro.js`, `habilitar`):

- En el inicio de sesión, con "Entrar con el foro" o "Entrar con un código por mail": pone su mail o su usuario del foro,
  le llega un código a su mail del foro, elige su nombre de usuario y acepta los términos (`tools/puente/clave.js`).
- Si confirma ese mismo mail en una cuenta de CV Chat (`tools/puente/email.js`), se unen solas.
- Desde Mi cuenta, "Sumar" la cuenta del foro con un código a su mail del foro (para quien ya tiene CV Chat con otro mail).
- A mano, un administrador: `habilitar.js` (`FORO=<usuario, mail o número>`, `CUENTA=<usuario de CV Chat>`, `SI=1`).

## Los mensajes privados

Los privados del foro viejo se leían en vivo del vBulletin (`tools/puente/foro-servicio.js`, `/puente/api/foro/privados`).
Para apagarlo sin perderlos: `deploy/foro/migrar/exportar-privados.sh` los exporta de la copia aislada (con sus
destinatarios, las personas y sus fotos) e `importar-privados.js` (`MODO=probar`, `hacer` o `deshacer`, `UNIR_EMAIL=1`)
los guarda en `foro_viejo_privados` y `foro_viejo_privados_para`. Desde ahí se leen, con la misma respuesta: cada uno los
ve con la cuenta unida a la suya del foro. La copia se comparó con lo que daba el foro en vivo, persona por persona.

## Exportar el foro (para llevarlo a otro sistema)

`exportar.js` arma un paquete con el foro entero tal como está (lo del foro viejo y lo escrito después): foros, temas,
mensajes (en el formato del chat y en BBCode), personas, me gusta, encuestas y archivos, con un README que explica cada
campo (`EXPORTACION.md`). `deploy/foro/exportar/phpbb/cargar.php` lo carga en un phpBB 3.3, el formato que casi todos los
sistemas de foros saben importar, y `probar.sh` lo prueba en un phpBB descartable (bajado de phpbb.com con su huella
comprobada, en una red interna). Probado el 3/12/2026: los 11 foros, los 387 temas, los 2496 mensajes con sus autores y
fechas, las 502 personas y las 3 encuestas con sus 114 votos.

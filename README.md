# CV Chat

El chat de [Círculo Vicioso Club](https://circulovicioso.club): la casa propia de una comunidad argentina que nació en Discord en 2020. Una sola cuenta para el chat, el foro, la web, el Marketplace y los juegos.

| | |
|---|---|
| **Chat** | [chat.circulovicioso.club](https://chat.circulovicioso.club) |
| **Apps** | Android en [Google Play](https://play.google.com/store/apps/details?id=club.circulovicioso.chat) · Windows en la [Microsoft Store](https://apps.microsoft.com/detail/9P65MDQMNRRR) · iPhone y iPad desde Safari ("Agregar a inicio") |
| **Foro** | [foro.circulovicioso.club](https://foro.circulovicioso.club) |
| **Juegos** | [juegos.circulovicioso.club](https://juegos.circulovicioso.club) |
| **Marketplace** | [marketplace.circulovicioso.club](https://marketplace.circulovicioso.club) |

## Qué tiene

### El chat
- Canales, hilos, respuestas, reacciones, encuestas, GIFs y menciones, con un diseño parecido al de Discord, en la web, en Android y en Windows.
- **Mensajes directos cifrados de punta a punta para todos**, sin configurar nada ni poner contraseñas. Las claves de cada cuenta se crean en el dispositivo de la persona y quedan protegidas con un secreto que vive solo en sus dispositivos: uno nuevo recibe ese secreto de otro dispositivo abierto de la misma cuenta. El servidor no puede leer los mensajes.
- Los mensajes de alguien con quien nunca hablaste llegan como solicitud, y se puede bloquear a una persona.
- Emojis y pegatinas del club: cualquiera con una cuenta de 5 días o más puede sumar uno para todos, pagando con CV Coins.
- Del 24 de diciembre al 1 de enero cae una nieve suave en el chat, que se prende y se apaga sola todos los años.
- Vistas previas propias: los enlaces al foro, a los juegos, a los artículos del Marketplace (con su foto y su precio) y a los canales y mensajes del chat tienen su tarjeta, también al compartirlos afuera; los productos de Mercado Libre se ven con su nombre (y con foto y precio, en los enlaces meli.la); y las cotizaciones como `$BTC` o `$DÓLAR` (también las cripto chicas que no están en Yahoo Finanzas, con los precios de CoinGecko), con el precio del momento del mensaje.
- Guardados, búsqueda, la lista de miembros, "Ahora en el club" (quién está y a qué juega) y la Guía del club.
- Avisos al celular y a la PC, y una sola campanita para el chat, el foro y la wiki.
- En castellano y en inglés. La web, la wiki, el Marketplace, CV Juegos, la entrada de cada juego y las pantallas de entrar y de crear la cuenta tienen su versión en inglés, con su propia dirección para los buscadores.
- Quien usa el chat en inglés ve traducidos también los mensajes de los canales, con el original a un toque. Los traduce el mismo modelo del foro, en el servidor; los mensajes directos no, porque están cifrados.

### Una sola cuenta
- La misma para el chat, la web, el foro, la wiki, el Marketplace y los juegos. CV Hotel y Capa 2 tienen su botón "Entrar con CV Chat".
- Se entra con un código por mail, con contraseña o con Discord. Quien tenía cuenta en el foro anterior la habilita con "Entrar con el foro".
- Verificación en dos pasos y email confirmado obligatorio.
- Nadie puede ponerse el nombre de otra persona de la comunidad: se compara sin mayúsculas, tildes ni signos, y con números parecidos a letras.

### El foro
- Es parte de CV Chat: se lee dentro del chat y en la web, es público y Google lo encuentra.
- También está en inglés ([foro.circulovicioso.club/en/](https://foro.circulovicioso.club/en/)): quien entra desde un país donde no se habla castellano lo ve traducido, con el original a un toque. Lo traduce un modelo abierto que corre en el mismo servidor, cuando no hay nadie jugando ([deploy/servidor/traductor/](deploy/servidor/traductor/)).
- Tiene los temas y las respuestas del foro anterior (desde 2023), y los enlaces viejos llevan a su tema nuevo.
- Editor completo con fotos, videos y encuestas, me gusta, citas, menciones, búsqueda, y temas y personas que se siguen, con avisos a la campanita, al celular o por mail.
- Los artículos útiles se premian con CV Coins, siempre después de que un administrador los aprueba.
- Se puede exportar entero (textos, archivos y autores) en un paquete que se carga en un phpBB, para llevarlo a otro sistema de foros ([tools/foro/](tools/foro/), [deploy/foro/exportar/phpbb/](deploy/foro/exportar/phpbb/)).

### Marketplace
Para vender cosas y servicios entre la gente del club: fotos, precio en pesos, dólares o USDT, zona y reputación por ventas confirmadas por las dos partes. Las publicaciones duran 90 días. También tiene su propia página, que se ve sin cuenta. La app no cobra ni participa en las ventas.

### Juegos
- Truco, Pool, Ajedrez, GlobalSiege, Curveball, CV Hotel, Capa 2 y más, contra gente del chat o contra la compu.
- En la mayoría (Truco, Pool, Ajedrez, GlobalSiege y Curveball) se puede jugar como invitado, sin cuenta.
- Partidas para mirar en vivo, con chat de la partida.
- Un torneo cada fin de semana (Truco y Pool, alternados), noches de juego (Truco los martes y Pool los jueves, a las 22), rankings, medallas y un aviso al celular cuando alguien busca partida del juego que elegiste.
- Las salas de espera se cierran solas: como mucho, después de una hora sin movimiento.
- Cada juego vive en su propio repositorio. Este tiene la sala, el registro de juegos y lo que los une con el chat.

### CV Coins y CV Club
- **CV Coins** es la moneda del club: se gana participando en el chat, el foro y los juegos, y se usa en todo el club. La economía se puede ver en vivo en [circulovicioso.club/economia](https://circulovicioso.club/economia).
- **CV Club** es la suscripción, que se paga con CV Coins (200 cada 30 días): estilo del nombre, banner y tema del perfil, forma del avatar e insignia.

### Comunidad
- Una wiki con propuestas que revisa un administrador. Si la aprueba, a quien propuso le llega el aviso con el enlace a la entrada; si la rechaza, con el motivo.
- Medallas y rachas, "Tu historia" (tus números desde 2020, con una tarjeta para compartir), "Tu año en CV Chat", lo mejor de la semana y el ranking del mes.
- "La semana en CV Chat" por mail los domingos, con la baja en el mismo mail.
- Invitaciones con un enlace propio de cada cuenta.

### Para administrar
- Pendientes, miembros, moderación, denuncias y la economía, desde Admin.
- Estadísticas propias, sin servicios de afuera y sin leer lo que se escribe: uso, retención, de dónde llega la gente, países y juegos.
- Informe semanal por mail, alertas al celular (respaldo, disco, errores, juegos caídos) y un vigía que avisa por mail si el chat no contesta.
- Un respaldo diario fuera del servidor, todo cifrado: la base, la configuración y los archivos subidos.

### Discord
La comunidad vivió en Discord de 2020 a noviembre de 2026. Todo ese historial está en el chat, y quien vincula su cuenta de Discord recupera lo suyo. Desde la mudanza (21/11/2026), el Discord quedó en solo lectura: lo que se escribe en CV Chat se sigue viendo allá, por el puente (`tools/puente/puente.js`).

## Cómo está hecho

Node.js 22, Express, Socket.IO y SQLite (better-sqlite3), en Docker y detrás de Caddy. El chat y sus módulos corren en un solo proceso, con una sola base de datos; algunos juegos, como Capa 2, corren en su propio contenedor.

| Carpeta | Qué tiene |
|---|---|
| `haven/` | El servidor y la app web del chat: `server.js`, `src/` (el servidor), `public/` (la app) y `test/` (sus pruebas). La carpeta conserva el nombre del proyecto en el que se basó CV Chat (ver [Origen y licencia](#origen-y-licencia)). |
| `tools/puente/` | Los módulos de CV Chat que arranca el servidor (`haven/src/cvchat.js`), con la misma base y el mismo Socket.IO. Sus páginas están en `tools/puente/web/` y sus pruebas en `tools/puente/pruebas/`. |
| `tools/` | Scripts de mantenimiento: la sincronización con Discord, y la exportación del foro (`tools/foro/`). |
| `deploy/` | Docker Compose, Caddy, el armado de la imagen (`armar-imagen.mjs`), el despliegue con controles (`desplegar.mjs`), los scripts del servidor (`servidor/`, con cómo restaurar un respaldo en [RESTAURAR.md](deploy/servidor/RESTAURAR.md)) y la web del club (`sitio/`). |
| `apps/` | Las apps de Android y de Windows ([apps/README.md](apps/README.md)). |
| `scripts/` | El chequeo de los textos en castellano y en inglés. |

### Dónde está cada cosa

| Parte | Archivos |
|---|---|
| Cuenta única, "Entrar con CV Chat" y la barra común de todos los sitios | `tools/puente/cuenta.js`, `tools/puente/web/barra.js` |
| Entrar con código por mail, contraseña y dos pasos | `tools/puente/dospasos.js`, `tools/puente/clave.js`, `tools/puente/equipo.js` |
| Mails (Resend, con Brevo de respaldo) | `tools/puente/email.js` |
| Mensajes directos cifrados, solicitudes y bloqueos | `tools/puente/cifrado.js`, `tools/puente/solicitudes.js` |
| Foro | `haven/src/foro.js`, `haven/src/foroWeb.js`, `haven/src/foroBuscar.js`, `haven/src/foroVideo.js`, `tools/puente/seguir.js`; en inglés, `haven/src/foroTraduccion.js` y `haven/src/foroTraductor.js` |
| Marketplace | `tools/puente/mercado.js` |
| Juegos: registro, sala, invitados y torneo | `tools/puente/juegos-registro.js`, `haven/public/js/modules/cv-juegos.js`, `tools/puente/invitados.js`, `tools/puente/torneo.js` |
| Juegos: chat de la partida y quienes miran | `tools/puente/chat-partida.js` |
| CV Coins y CV Club | `tools/puente/monedas.js`, `tools/puente/monedas-fuentes.js`, `tools/puente/economia-publica.js`, `tools/puente/cvclub.js` |
| Emojis y pegatinas del club | `tools/puente/agregar.js` |
| Wiki | `tools/puente/wiki.js`, `tools/puente/web/wiki.js` |
| Lo demás en inglés | `tools/puente/traducciones.js` (wiki y Marketplace), `tools/puente/chat-en.js` (los mensajes de los canales), `tools/puente/juegos-en.js`, `tools/puente/entrada-juego.js` (la entrada de cada juego), `deploy/sitio/fuente/ingles.js` (la web) |
| Vistas previas | `tools/puente/vistas.js`, `tools/puente/previas.js`, `tools/puente/cotiza.js`, `haven/src/mercadoLibre.js` |
| Avisos (Web Push y Firebase) y campanita | `tools/puente/avisos.js`, `tools/puente/avisos-app.js`, `haven/src/fcm.js`, `tools/puente/campana.js` |
| Estadísticas, alertas e informes | `tools/puente/uso.js`, `tools/puente/panel-estadisticas.js`, `tools/puente/geo.js`, `tools/puente/alertas.js`, `tools/puente/informe.js` |
| Discord | `tools/puente/puente.js`, `tools/sincronizar-discord.js` |
| La app web | `haven/public/app.html`, `haven/public/js/modules/cv-*.js`, `haven/public/css/cv-chat.css`, `haven/public/js/cv-temas.js` |

## Pruebas

Desde la raíz del repositorio:

- **El servidor y la app:** `cd haven && npm install && npm test`.
- **Los módulos de CV Chat** (con Node 22.13 o más): `node --test tools/puente/pruebas/*.test.mjs tools/puente/*.test.mjs`.
- **Los textos de la app:** `node scripts/check-i18n.mjs`.

Cada cambio se prueba antes en una copia aislada del chat, con datos de prueba y sin salida a internet.

## Cómo se sube un cambio

1. La imagen del chat se arma en el servidor, desde `haven/`, con `deploy/armar-imagen.mjs`: no se baja de ningún registro. Su etiqueta es la huella de la carpeta `haven/` en git, así lo que corre es siempre lo que está en `main`.
2. `deploy/desplegar.mjs` copia los archivos de `tools/`, guarda un respaldo antes, se fija que lo que hay en el servidor sea lo que está en git y reinicia el chat solo si no hay partidas en juego. Si el chat no queda bien, vuelve atrás solo.

## Armar un servidor propio

CV Chat está hecho para Círculo Vicioso: lo de `deploy/` trae los valores del club y hay que adaptarlo. Lo básico:

1. Un servidor Linux con Docker y un dominio.
2. Este repositorio en `/opt/haven`, con `deploy/docker-compose.yml` y `deploy/Caddyfile` en esa carpeta. En el Caddyfile, tu dominio (atiende solo el del chat). En `docker-compose.yml`, sacá el servicio `bacity` (Capa 2 es otro proyecto) y creá la red que usa Caddy: `docker network create foro-frente`.
3. Un `.env` a partir de [deploy/env.example](deploy/env.example). Discord es opcional: sin el bot, el chat anda igual, sin el puente.
4. La primera imagen se arma a mano en el servidor, con la etiqueta de la línea `image:` de `docker-compose.yml` (los primeros 12 caracteres de `git rev-parse HEAD:haven`): `docker build -t cv-chat/haven:<etiqueta> haven/`. Después, `docker compose up -d`.
5. La primera cuenta que se registra con el nombre de `ADMIN_USERNAME` es la del administrador. Para seguir siéndolo, tiene que prender la verificación en dos pasos con una app de códigos: sin eso, en menos de un minuto queda como miembro común.
6. Las actualizaciones siguientes se arman desde una PC con este repositorio (sin cambios sin guardar e igual a `origin/main`) y acceso por SSH al servidor, con sudo sin contraseña: `CV_HOST=<usuario>@<servidor> CV_CLAVE=<archivo de la clave ssh> node deploy/armar-imagen.mjs --si`.
7. Los scripts que corre root (respaldo, vigía, aviso de disco) se instalan con `sudo sh deploy/servidor/instalar.sh`, que también copia los temporizadores de `deploy/systemd/`. Prende solo `haven-binfmt.service`, que es para CV Strike (sin ese juego, apagalo); los demás se prenden con `systemctl enable --now`. Revisá antes sus valores: adónde va el respaldo y a quién avisan.

Los juegos no están en este repositorio, y tampoco la mayoría de las imágenes del club (el logo, las tapas).

## Origen y licencia

CV Chat arrancó en octubre de 2026 sobre [Haven](https://github.com/ancsemi/Haven), un chat libre y autoalojado con licencia AGPL-3.0. Desde diciembre de 2026 ese código vive en este repositorio (`haven/`) y se fue convirtiendo, por etapas, en código propio de CV Chat. Qué vino de Haven, qué se cambió y cómo se pasan sus arreglos de seguridad está en [haven/ORIGEN.md](haven/ORIGEN.md).

El código es [AGPL-3.0](LICENSE), igual que el original. Como CV Chat es una versión modificada que la gente usa por internet, la licencia pide que su código esté a disposición de quien lo usa: este repositorio está para eso.

## English summary

CV Chat is the chat of Círculo Vicioso Club, an Argentine community that moved from Discord to its own platform in November 2026. One account covers the chat, the forum, the website, the Marketplace and the games, with apps on Google Play and the Microsoft Store. It has end-to-end encrypted direct messages for everyone, a public forum, a community currency (CV Coins) and a membership (CV Club). The website, the forum, the wiki, the Marketplace and the chat's channels can also be read in English: an open model running on the club's own server translates them.

It is a Node.js 22, Express, Socket.IO and SQLite app, running in Docker behind Caddy. It started from [Haven](https://github.com/ancsemi/Haven) (AGPL-3.0). Since December 2026 that code lives in `haven/` and has been turned into CV Chat's own code; `haven/ORIGEN.md` has the details. CV Chat's modules live in `tools/puente/` and start inside the same server process (`haven/src/cvchat.js`). Each game lives in its own repository. Licensed under the AGPL-3.0.

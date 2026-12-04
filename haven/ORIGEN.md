# Haven, la base de CV Chat

Esta carpeta tiene el código de **Haven 4.31.0**, el chat libre sobre el que está hecho CV Chat.

- Original: https://github.com/ancsemi/Haven, versión `v4.31.0` (commit `7880ba7814fd9a775b6845b7c4fdcea02be06dc1`).
- Licencia: AGPL-3.0 (el archivo `LICENSE` de esta carpeta). El código original es de los autores de Haven. Los cambios de CV Chat tienen la misma licencia.

## Por qué está acá

Hasta el 2/12/2026, CV Chat corría con la imagen oficial de Haven, y todo lo propio (el puente, el tema, `aviso.js`) se sumaba por encima. Cada versión nueva de Haven chocaba con algo de eso.

Ahora el código de Haven es parte de este repositorio, y la imagen con la que corre el chat se arma desde esta carpeta. De a poco, lo de CV Chat va a pasar a estar adentro de este código, en vez de taparlo desde afuera. Lo que no se usa se apaga o se saca: lo que puede servir más adelante (voz, llamadas, pantalla compartida, foros) se apaga sin borrarlo.

## Qué cambió respecto del original

Se trajo la versión 4.31.0 completa y sin tocar, menos `docs/` y `website/`, que son la documentación y la página de Haven y nunca formaron parte de su imagen. Los cambios propios están en el historial (`git log -- haven/`), y cada lugar cambiado dice "CV Chat:" en un comentario (`grep -rn "CV Chat:" haven/`).

| Desde | Qué | Dónde |
| --- | --- | --- |
| 2/12/2026 | La base de la imagen fijada por versión y digest | `Dockerfile` |
| 2/12/2026 | Haven arranca lo de CV Chat directamente (el puente con Discord y lo demás de `tools/puente`), en vez de que se enganche desde afuera con `NODE_OPTIONS=--require` | `src/cvchat.js`, `server.js` |
| 2/12/2026 | Nombres para mostrar como en Discord: de 1 a 32 caracteres, cualquiera (Haven: de 2 a 20, letras, números, espacios y "_") | `src/socketHandlers/helpers.js` |
| 2/12/2026 | Sin aviso al teléfono para quien tiene una solicitud de mensaje sin aceptar o bloqueó al que escribe | `src/pushMutes.js` |
| 2/12/2026 | El importador de Discord no se corta a los 2 minutos | `server.js` |
| 2/12/2026 | Fuentes para el texto de las imágenes (la base no trae ninguna) | `fuentes/`, `Dockerfile` |
| 2/12/2026 | Lo de CV Chat se atiende antes que todo lo de Haven en cada pedido (`/puente/*`, el aviso en `/app`, el inicio de sesión, las vistas previas...), como la primera parte de la app de Express, en vez de un enganche en `http.Server.prototype.emit` | `server.js`, `src/cvchat.js` |
| 2/12/2026 | Pasa al código de Haven lo que el puente le cambiaba a sus respuestas: los archivos con `?v=` se guardan un día, solo existen (y se listan) los temas publicados, y la app de códigos muestra "CV Chat: usuario" con el logo | `server.js`, `src/auth.js`, `src/cvchat.js` |
| 2/12/2026 | Iniciar sesión, crearse la cuenta y el código de la app de códigos llaman a CV Chat: el usuario como está guardado (o por su email), el email obligatorio y los nombres reservados, y el código por email en un dispositivo nuevo. Antes el puente leía y reescribía esos pedidos y respuestas | `src/auth.js`, `src/cvchat.js` |
| 2/12/2026 | Las páginas de inicio de sesión (`/`) y del chat (`/app`) salen ya con lo de CV Chat (el aviso, la pantalla de carga, el logo, las tarjetas para compartir), con la huella de la página armada para el 304 y la lista de páginas propias que pueden abrir el chat adentro. Antes el puente envolvía esas respuestas | `server.js`, `src/cvchat.js` |
| 2/12/2026 | Las vistas previas de los enlaces llaman a CV Chat antes que lo de Haven (las tarjetas del Marketplace, del foro y de los tuits, las ya guardadas, los enlaces a mensajes sin tarjeta, los de fxtwitter y parecidos como los de x.com), y lo que contesta Haven queda guardado. Antes el puente leía esos pedidos y envolvía las respuestas | `src/routes/link-preview.js`, `src/cvchat.js` |
| 2/12/2026 | El historial de un canal o de un hilo sale con lo de CV Chat (las reacciones de Discord persona por persona, sus embeds y las vistas previas ya guardadas), y las preferencias, sin las que fija el tema de CV Chat. Antes el puente reemplazaba `socket.emit` en cada conexión | `src/socketHandlers/messages.js`, `src/socketHandlers/users.js`, `src/cvchat.js` |
| 2/12/2026 | Lo que llega por el socket pasa por lo de CV Chat después de lo de Haven y antes de sus manejadores, en un solo lugar y en el mismo orden de antes (los permisos de los canales de Discord, los nombres reservados, las solicitudes de mensajes, el buscador, lo leído en los otros dispositivos...), y lo que encuentra el buscador queda anotado para las estadísticas. Antes cada parte del puente se enganchaba sola a cada conexión | `src/socketHandlers/index.js`, `src/socketHandlers/messages.js`, `src/cvchat.js` |
| 2/12/2026 | Lo que se manda a un canal entero (`io.to(sala).emit`) pasa por lo de CV Chat justo antes de salir: la copia a Discord de los mensajes nuevos, las ediciones, los borrados y las reacciones; las reacciones de Discord persona por persona; las vistas previas guardadas de un mensaje nuevo, y la campana. Es el adaptador de Socket.IO que se le da al servidor de sockets (todo envío a una sala pasa por ahí), solo para los envíos a una sala, como antes. Antes el puente reemplazaba `io.to` e `io.in` | `server.js`, `src/cvchat.js` |
| 2/12/2026 | Quién puede conectarse pasa por lo de CV Chat después de la sesión, en un solo `io.use` de Haven: la llave de la página de CV Chat (las apps de Haven y otras no entran). Antes cada parte del puente ponía su propio `io.use` | `src/socketHandlers/index.js`, `src/cvchat.js` |
| 2/12/2026 | Los hilos abren al instante: las respuestas se dibujan de una tanda (cada una por separado hacía recalcular el panel entero: un hilo de 500 respuestas tardaba medio minuto) y llegan de a 50, las anteriores al subir; un foro va entero, como antes. El hilo muestra su nombre y el mensaje que lo empezó con su formato, y las respuestas de Discord, su etiqueta | `src/db/messageThreads.js`, `src/socketHandlers/messages.js`, `public/js/modules/app-threads.js`, `public/js/modules/app-socket-events.js`, `public/js/modules/app-thread-scroll.js`, `test/threadScroll.test.js`, `test/threadRootPreview.test.js` |
| 2/12/2026 | La versión de los archivos del navegador (`?v=` en la página del chat) lleva una huella de su contenido: si cambian, ningún navegador se queda con los viejos | `server.js`, `public/js/app.js` |
| 3/12/2026 | Un invitado que se va tiene 30 minutos para volver: Haven, en vez de borrar su cuenta a los 5 segundos, le avisa a CV Chat, que la borra si no vuelve (y recién entonces sus mensajes protegidos quedan sin autor, como lo hace Haven). Antes el puente le cambiaba a Haven la consulta a la base que la borraba | `src/socketHandlers/index.js`, `src/cvchat.js` |
| 3/12/2026 | El foro de CV Chat, en su propia sección: los foros (los canales foro) no van en la lista de canales del chat; el botón "Foro" abre la portada del foro (cada foro con sus temas, sus respuestas y lo último escrito, y los temas con actividad más reciente) y la lista de la izquierda pasa a ser la de los foros, como otro servidor. Entrar a un foro es estar en la sección; ir a un canal o tocar el icono del servidor, salir. Las direcciones del foro viejo (vBulletin) llevan a su tema | `src/foro.js`, `src/socketHandlers/foro.js`, `src/socketHandlers/index.js`, `public/js/modules/cv-foro.js`, `public/css/cv-foro.css`, `public/css/style.css`, `public/js/app.js`, `public/js/modules/app-channels.js`, `public/js/modules/app-forum.js`, `public/locales/es.json`, `public/locales/en.json` |
| 3/12/2026 | Un tema del foro se lee desde el principio: se pide entero, abre arriba, su primer mensaje se ve como una respuesta más (foto, nombre y fecha, con su encuesta si tiene) en vez del resumen de los hilos, y siempre a lo ancho. En un foro no va el cuadro de escribir del canal (los temas se empiezan con "Nueva publicación") | `public/js/modules/app-threads.js`, `public/js/modules/app-socket-events.js`, `public/js/modules/app-forum.js`, `public/js/modules/app-channels.js`, `public/js/modules/cv-foro.js`, `public/css/cv-foro.css` |
| 3/12/2026 | Los me gusta y los votos de las encuestas del foro viejo de quien todavía no tiene cuenta de CV Chat se suman al mostrarlos: en la cuenta de cada tema, como 👍 con su nombre en las respuestas (como las reacciones de Discord) y en su opción de la encuesta | `src/foro.js`, `src/forumVotes.js`, `src/ferryReactions.js`, `src/socketHandlers/messages.js` |
| 3/12/2026 | La web pública del foro (foro.<dominio>, que Caddy pasa a `/cvforo`): la portada, cada foro y cada tema con el aspecto del chat, para leer sin cuenta y para los buscadores (mapa del sitio, robots.txt, datos estructurados), solo los foros abiertos y sin los temas NSFW; las direcciones del foro viejo y de su compra-venta (ahora en el Marketplace) llevan a lo de acá con un 301 | `src/foroWeb.js`, `src/foroWeb.css`, `server.js`, `public/js/modules/cv-foro.js` |
| 3/12/2026 | Las cuentas del foro viejo: quien escribió en el foro y no tiene cuenta queda dormido (no cuenta como usuario) y sus nombres reservados; al habilitarla con un código a su mail del foro, al confirmar ese mismo mail en una cuenta o al unirla un administrador, todo lo suyo (mensajes, me gusta, votos, foto) pasa a esa cuenta | `src/foro.js` |
| 3/12/2026 | Cambiar de canal sin que se note la carga: lo dibujado en los últimos 8 canales y mensajes directos se guarda 15 minutos y se pone al instante al volver; el historial de los canales a los que es probable ir (los de actividad más reciente al abrir, los de la lista al abrirla en el celular, primero los que tienen sin leer, y el que está bajo el mouse o el dedo) se pide de antemano y se dibuja al instante al entrar (los últimos 30; los anteriores al subir); si el historial que llega es lo mismo que ya se ve, no se dibuja de nuevo, y si cambió, las fotos que ya se veían pasan a lo nuevo sin parpadear | `public/js/modules/cv-cambio-rapido.js`, `public/js/app.js` |
| 3/12/2026 | La selección para mover o borrar varios (temas o mensajes) termina al irse a otro lado: la portada del foro, la otra sección, Juegos, el Marketplace o, en el celular, la lista de canales (su barra quedaba flotando encima de todo); y los textos de esa selección que faltaban en castellano | `public/js/modules/cv-foro.js`, `public/locales/es.json` |
| 3/12/2026 | Compartir un tema del foro: un botón en el tema (en el celular, el menú de compartir del teléfono; en la PC, copiar el enlace, X, WhatsApp, Telegram y Facebook) con la dirección del tema en la web del foro, que al compartirse se ve como un artículo con su propia tarjeta (la imagen la dibuja `tools/puente/vistas.js`: la categoría, el título, quién lo escribió, cuándo, las respuestas, el principio del texto y su primera foto). Leer el foro (la portada y adónde lleva una dirección) cuenta como abrir un canal para el límite de pedidos | `public/js/modules/cv-foro.js`, `public/css/cv-foro.css`, `public/css/style.css`, `public/js/app.js`, `public/locales/es.json`, `public/locales/en.json`, `src/foroWeb.js`, `src/socketHandlers/index.js` |
| 3/12/2026 | La web del foro rediseñada (aprobada por el dueño): un feed como el de Reddit y X con todos los temas (Nuevos, Activos y Populares), las categorías de colores a la izquierda (chips en el celular), las fotos grandes (de a una a cuatro, con "+N"), lo fijado en una sola línea y "Los más comentados"; cada tema como un artículo (portada, título grande, quién lo escribió, cuánto lleva leerlo y cuántas veces se leyó, compartir); la página de cada persona (`/u/usuario`); la misma barra de la página arriba. Publicar, responder y los me gusta desde la web con la cuenta de CV Chat, por una página puente del chat (`/foro-puente`) que usa la misma conexión que la app (mismos controles). La salida de la cuenta que todavía pasaba por el foro viejo (`/cvchat.php`) vuelve adonde estaba | `server.js`, `src/foroWeb.js`, `src/foroWeb.css`, `src/foroWeb.cliente.js` (nuevo), `src/foroPuente.cliente.js` (nuevo) |
| 3/12/2026 | Cada cuenta entra sola, una vez, a las categorías abiertas del foro (también a las que se agreguen después; si sale de una, no se la vuelve a meter): las cuentas nuevas entraban solo a los canales de Discord y no podían escribir en el foro | `src/foro.js`, `src/socketHandlers/channelList.js` |
| 3/12/2026 | Seguir a una persona en el foro: "Seguir" en cada tema, en la página de cada persona y en "Para seguir"; la sección "Siguiendo" (`/siguiendo`, con la cookie de la cuenta: es de cada uno y no se guarda). Los avisos (campanita, celular y mail) los manda `tools/puente/seguir.js` | `src/foroWeb.js`, `src/foroWeb.css`, `src/foroWeb.cliente.js` |
| 3/12/2026 | Citas de mensajes del chat en el foro: un enlace a un mensaje del chat (o de Discord) solo en su línea se ve como la cita del chat (completa si el canal es público, con la regla de `tools/puente/vistas.js` canalPublico; si no, "Un mensaje de CV Chat"); "Publicar en el foro" desde el menú de un mensaje abre el cuadro de publicar con el enlace puesto | `src/foroWeb.js`, `src/foroWeb.css`, `src/foroWeb.cliente.js` |

## La imagen

Se arma y se pone a andar con `deploy/armar-imagen.mjs`. Las instrucciones están al principio de ese archivo.

## Arreglos de Haven posteriores a la 4.31.0

Haven ya no se actualiza entero. Una vez por mes se leen las notas de seguridad de sus versiones nuevas y se traen solo los arreglos que corresponden.

Para tener las versiones de Haven en el repositorio local (no se suben a GitHub):

```sh
git remote add haven-original https://github.com/ancsemi/haven
git config remote.haven-original.fetch '+refs/tags/v*:refs/haven/v*'
git config remote.haven-original.tagOpt --no-tags
git fetch haven-original
```

Para traer un cambio puntual, por ejemplo el de `src/auth.js` entre la 4.31.0 y la 4.32.0:

```sh
git diff refs/haven/v4.31.0 refs/haven/v4.32.0 -- src/auth.js | git apply -3 --directory=haven
```

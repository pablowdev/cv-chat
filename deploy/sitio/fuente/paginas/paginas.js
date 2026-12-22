// Las paginas de la web: archivo -> titulo, la seccion del menu, estilos y scripts, y la imagen de la vista
// previa del enlace (tools/puente/vistas.js: un pedacito de la pagina; o la tarjeta de la seccion, images/<seccion>-tarjeta.jpg,
// que esta solo en el servidor)
const CHAT = 'https://chat.circulovicioso.club';
module.exports = {
  // La portada del club (desde la unificacion): una tarjeta viva por seccion (js/portada.js, con /puente/api/ahora del chat)
  'index.html': { fuente: 'inicio.html', titulo: 'Círculo Vicioso Club', actual: 'inicio', canonica: '/', css: ['/css/portada.css'], js: ['/js/portada.js'], imagen: `${CHAT}/puente/vista/web.jpg?p=inicio`,
    descripcion: 'Círculo Vicioso: el club. CV Chat, CV Foro, CV Juegos, CV Marketplace, CV Podcast y CV Wiki, con una sola cuenta.' },
  // CV Podcast (lo que era el inicio): en su propio dominio, podcast.circulovicioso.club (el Caddy le da esta pagina)
  'podcast.html': { fuente: 'podcast.html', titulo: 'CV Podcast - Círculo Vicioso Club', actual: 'podcast', canonica: 'https://podcast.circulovicioso.club/', css: ['/css/podcast.css'], imagen: 'https://circulovicioso.club/images/podcast-tarjeta.jpg?v=1',
    descripcion: 'Círculo Vicioso, el podcast: todos los episodios, el último y Full Fat Search para buscar lo que se dijo en el programa.' },
  'full-fat-search.html': { fuente: 'full-fat-search.html', titulo: 'Full Fat Search - Círculo Vicioso Club', actual: 'fullfat', canonica: '/full-fat-search', css: ['/css/ffs.css'],
    descripcion: 'Buscá cualquier palabra en todos los episodios de Círculo Vicioso y andá directo al momento del video.', imagen: `${CHAT}/puente/vista/web.jpg?p=full-fat-search` },
  'wiki.html': { fuente: 'wiki.html', titulo: 'Wiki - Círculo Vicioso Club', actual: 'wiki', css: [`${CHAT}/puente/wiki.css`], js: [`${CHAT}/puente/wiki.js`],
    descripcion: 'La wiki de Círculo Vicioso: el lore, los efectos y los personajes del club, escrita por la comunidad.', imagen: 'https://circulovicioso.club/images/wiki-tarjeta.jpg?v=1' },
  'marketplace.html': { fuente: 'marketplace.html', titulo: 'Marketplace - Círculo Vicioso Club', actual: 'marketplace', canonica: 'https://marketplace.circulovicioso.club/', css: ['/css/marketplace.css'], js: ['/js/marketplace.js'],
    descripcion: 'La compra, venta y servicios entre los miembros de Círculo Vicioso, sin comisiones: mirá lo que hay publicado.',
    // la vista previa del enlace: las ultimas publicaciones, con su foto y su precio (mercado.js, portadaJpg). El dueño la
    // prefiere a una tarjeta fija, que no atrae a nadie (22/12/2026). Esta es la de la pagina tal cual, cuando el chat no la
    // arma; si la arma (mercado.js, paginaWeb), va la misma con su version, o la foto de la publicacion compartida
    imagen: `${CHAT}/puente/api/mercado/portada.jpg?v=2` },
  'cuenta.html': { fuente: 'cuenta.html', titulo: 'Tu cuenta - Círculo Vicioso Club', actual: null, css: ['/css/paginas.css'], js: ['/js/cuenta.js'], sinIndice: true },
  'descargar.html': { fuente: 'descargar.html', titulo: 'Descargá la app - Círculo Vicioso Club', actual: null, canonica: '/descargar', css: ['/css/paginas.css'],
    descripcion: 'La app de CV Chat para Android, iPhone, Windows, Mac y Linux: el chat, el foro y los juegos del club.', imagen: `${CHAT}/puente/vista/web.jpg?p=descargar` },
  // La de los tuits y mensajes viejos que pedian testers: desde el 15/12/2026 la app está en Google Play y esta pagina
  // lleva directo a Play (18/12/2026)
  'tester.html': { fuente: 'tester.html', titulo: 'CV Chat para Android, en Google Play', actual: 'tester', canonica: '/tester', css: ['/css/paginas.css', '/css/tester.css'],
    descripcion: 'La app de CV Chat para Android ya está en Google Play: el chat, el foro y los juegos del club en tu celular, con avisos cuando te escriben.' },
  // Para compartir el torneo en X (5/12/2026; desde el 19/12 dura el sabado y el domingo): la tarjeta grande con la
  // portada del juego. Una pagina por juego y sin fecha ("Este sabado y domingo"): el boton Compartir de la tarjeta del torneo en Juegos (cv-juegos.js) lleva a la
  // del juego de esa semana, y el mismo enlace sirve todas las semanas de ese juego. /torneo (el primero, del 5/12)
  // queda como la de Truco. Las tarjetas (images/torneo-truco.jpg y torneo-pool.jpg) estan solo en el servidor
  'torneo.html': { fuente: 'torneo-truco.html', titulo: 'Torneo de Truco: este sábado y domingo - Círculo Vicioso Club', actual: null, canonica: '/torneo-truco', css: ['/css/paginas.css'],
    descripcion: 'El torneo de Truco de CV Juegos: este sábado y domingo, a la hora que quieras. Anotate por 20 CV Coins. Premios: 100 más el pozo, 50 y 25.',
    imagen: 'https://circulovicioso.club/images/torneo-truco.jpg?v=2' },
  'torneo-truco.html': { fuente: 'torneo-truco.html', titulo: 'Torneo de Truco: este sábado y domingo - Círculo Vicioso Club', actual: null, canonica: '/torneo-truco', css: ['/css/paginas.css'],
    descripcion: 'El torneo de Truco de CV Juegos: este sábado y domingo, a la hora que quieras. Anotate por 20 CV Coins. Premios: 100 más el pozo, 50 y 25.',
    imagen: 'https://circulovicioso.club/images/torneo-truco.jpg?v=2' },
  'torneo-pool.html': { fuente: 'torneo-pool.html', titulo: 'Torneo de Pool: este sábado y domingo - Círculo Vicioso Club', actual: null, canonica: '/torneo-pool', css: ['/css/paginas.css'],
    descripcion: 'El torneo de Pool de CV Juegos: este sábado y domingo, a la hora que quieras. Anotate por 20 CV Coins. Premios: 100 más el pozo, 50 y 25.',
    imagen: 'https://circulovicioso.club/images/torneo-pool.jpg?v=2' },
  // La economia del club, en vivo y sin cuenta (economia-publica.js: /puente/api/economia/resumen): los numeros grandes y el
  // semaforo; el panel completo esta en el chat (/puente/economia). La tarjeta (images/economia.jpg) esta solo en el servidor
  'economia.html': { fuente: 'economia.html', titulo: 'La economía del club - Círculo Vicioso Club', actual: null, canonica: '/economia', css: ['/css/paginas.css', '/css/economia.css'],
    descripcion: 'Las CV Coins del club en vivo: cuántas hay, cuántas se crearon y se gastaron esta semana, y cómo está la economía.',
    imagen: 'https://circulovicioso.club/images/economia.jpg?v=1' },
  'borrar-cuenta.html': { fuente: 'borrar-cuenta.html', titulo: 'Borrar tu cuenta - Círculo Vicioso Club', actual: null, canonica: '/borrar-cuenta', css: ['/css/paginas.css'],
    descripcion: 'Cómo borrar tu cuenta de CV Chat, o solo algunos datos, y qué se borra.', imagen: `${CHAT}/puente/vista/web.jpg?p=borrar-cuenta` },
  'seguridad-infantil.html': { fuente: 'seguridad-infantil.html', titulo: 'Protección infantil - Círculo Vicioso Club', actual: null, canonica: '/seguridad-infantil', css: ['/css/paginas.css'],
    descripcion: 'Las normas de CV Chat contra el abuso y la explotación sexual infantil, y cómo avisarnos.', imagen: `${CHAT}/puente/vista/web.jpg?p=seguridad-infantil` },
  'legal.html': { fuente: 'legal.html', titulo: 'Privacidad - Círculo Vicioso Club', actual: null, canonica: '/legal', css: ['/css/paginas.css'], imagen: `${CHAT}/puente/vista/web.jpg?p=legal` },
  '404.html': { fuente: '404.html', titulo: 'No está - Círculo Vicioso Club', actual: null, css: ['/css/paginas.css'], sinIndice: true },
};

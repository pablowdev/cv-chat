// La pagina de CV Juegos en ingles (juegos.<dominio>/en; el dueño, 1/1/2027: todo CV Chat en ingles y en Google): la misma de
// castellano (web/juegos.html, que arma vincular.js) con los textos de aca. Cada una tiene su direccion y le dice a los
// buscadores cual es la otra. Un juego nuevo que no este en SUBS sale con su descripcion en castellano: agregarlo.
'use strict';

const NOMBRES = { ajedrez: 'Chess' }; // (los demas se llaman igual)
const SUBS = {
  truco: 'Argentine card game, 1v1',
  pool: '8-ball, 1v1',
  ajedrez: '1v1, with or without clock',
  globalsiege: 'Classic world conquest strategy',
  curveball: 'Neon, solo or 1v1, 5 lives',
  cs16: 'CS 1.6 · up to 12 players',
  hotel: 'Rooms, Javos & furniture',
  bacity: 'Layer 1 of reality let you down. Time to move to Layer 2.',
  hanzi: 'Chinese from scratch · HSK 1 to 3',
  elasto: 'Elastic physics · levels & time ranking',
  worms: 'Turn-based battle · up to 6 players',
};
const TEXTOS = [
  ['Juegos de __APP__: jugá sin cuenta', 'CV Games: play free in your browser, no account needed'],
  ['. Contra la compu, contra la gente del club, online o de a varios en el mismo dispositivo. Gratis y sin registrarte: elegí un juego y un nombre para jugar.', '. Against the computer or club members, online or on the same device. Free and with no sign-up: pick a game and a nickname to play.'],
  ['. Contra la compu, contra la gente del club, online o de a varios en el mismo dispositivo. Gratis y sin registrarte.', '. Against the computer or club members, online or on the same device. Free and with no sign-up.'],
  ['<span>CV</span> Juegos', '<span>CV</span> Games'],
  ['Jugá ahora, sin cuenta', 'Play now, no account needed'],
  ['Contra la compu, contra la gente del club, online o de a varios en el mismo dispositivo. Elegí un juego y después un nombre para jugar: no hace falta registrarte.', 'Against the computer or club members, online or on the same device. Pick a game and then a nickname to play: no sign-up needed.'],
  ['Conocé el resto del club: CV Chat, CV Foro y CV Marketplace →', 'Explore the rest of the club: CV Chat, CV Forum and CV Marketplace →'],
];
const nombre = (j) => NOMBRES[j.id] || j.nombre;
const sub = (j) => SUBS[j.id] || j.sub;
const y = (n) => (n.length > 1 ? n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1] : n.join(''));
const boton = (cual) => ({ jugar: 'Play', prueba: 'Try as a guest', solo: 'Members only' })[cual];

// La pagina (con __CHAT__ y __ORIGEN__ todavia puestos) en el idioma que toca, con su direccion y la de la otra. app: el
// nombre del chat como ya esta escrito en la pagina
function pagina(html, en, app) {
  const aca = '__ORIGEN__/' + (en ? 'en' : ''), otra = '__ORIGEN__/' + (en ? '' : 'en');
  let t = html.replace('<html lang="es">', `<html lang="${en ? 'en' : 'es'}" data-otro="${otra}">`);
  if (en) for (const [de, b] of TEXTOS) { const a = de.replace('__APP__', () => app); if (!t.includes(a)) throw new Error('juegos-en: no está en la página: ' + a.slice(0, 60)); t = t.split(a).join(b); }
  return t.replace('<link rel="canonical" href="__ORIGEN__/">', `<link rel="canonical" href="${aca}">\n` + [['es', ''], ['en', 'en'], ['x-default', 'en']].map(([l, d]) => `<link rel="alternate" hreflang="${l}" href="__ORIGEN__/${d}">`).join('\n'))
    .replace('<meta property="og:url" content="__ORIGEN__/">', `<meta property="og:url" content="${aca}">`);
}
// Los datos para los buscadores: la lista de los juegos (sin los que se ofrecen solo como siempre: entrada-juego.js)
const SIN_DATOS = new Set(['cs16', 'worms', 'elasto']);
// (y los de la descripcion de la pagina en ingles: los que se juegan como invitado, sin esos)
const nombres = (juegos) => y(juegos.filter((j) => j.invitados && !SIN_DATOS.has(j.id)).map(nombre));
function datos(juegos, en, enlace) {
  return '<script type="application/ld+json">' + JSON.stringify({ '@context': 'https://schema.org', '@type': 'ItemList', name: en ? 'CV Games' : 'CV Juegos', inLanguage: en ? 'en' : 'es',
    itemListElement: juegos.filter((j) => !SIN_DATOS.has(j.id)).map((j, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@type': 'VideoGame', name: en ? nombre(j) : j.nombre, description: en ? sub(j) : j.sub, url: enlace(j), gamePlatform: 'Web browser', applicationCategory: 'Game', operatingSystem: 'Any' } })) }).replace(/</g, '\\u003c') + '</script>';
}

module.exports = { pagina, datos, nombres, nombre, sub, y, boton, NOMBRES, SUBS, TEXTOS };

// Arma la web: cada pagina (paginas/*.html, solo el contenido) con la misma cabecera, menu y pie.
// Cada una sale en castellano y, en /en/, en ingles (ingles.js), con su direccion propia en cada idioma.
// Uso: node armar.js <carpeta de salida>
const fs = require('fs'), path = require('path');
const { alIngles } = require('./ingles.js');
const CHAT = 'https://chat.circulovicioso.club', FORO = 'https://foro.circulovicioso.club';
// El Marketplace tiene su propio dominio (el Caddy principal manda ahi /marketplace): el menu y el logo van con
// la direccion entera de la web, asi desde ahi tambien llevan a la web
const WEB = 'https://circulovicioso.club', MK = 'https://marketplace.circulovicioso.club';
const out = process.argv[2] || path.join(__dirname, 'listo');
// Los estilos y scripts propios con su version (?v=): asi el navegador no se queda con uno viejo cuando cambian
const ver = u => {
  if (!u.startsWith('/')) return u;
  try { return u + '?v=' + require('crypto').createHash('sha1').update(fs.readFileSync(path.join(__dirname, u))).digest('hex').slice(0, 10); } catch { return u; }
};
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// (las secciones del club van en la barra de CV, arriba de todas las paginas: barra.js del chat; desde la unificacion
// la web no tiene menu propio ni la cabecera grande, y el cartel del club esta solo en el inicio)
void MK; void FORO;

// A quien entra a una pagina en el otro idioma se lo lleva a la misma en el suyo, antes de dibujar nada: el que eligio (la
// galleta cv_lang de todo el club) o, si no eligio, el de su navegador; con el navegador en otro idioma (portugues, frances...),
// castellano si esta en un pais donde se habla (lo dice su huso horario) y, si no, ingles. Los buscadores leen la que pidieron.
// (las del foro, la wiki y el Marketplace las arma el chat, que hace lo mismo: haven/src/foroTraduccion.js)
const GUION = (antes, despues) => '<script>' + `(function(){var d=document,h=d.documentElement,n=navigator,m=/(?:^|;\\s*)cv_lang=(es|en)/.exec(d.cookie),l=m?m[1]:((n.languages&&n.languages[0])||n.language||'').toLowerCase().split('-')[0],z='';
${antes}
if(!m&&l!=='es'&&l!=='en'){try{z=Intl.DateTimeFormat().resolvedOptions().timeZone||''}catch(_){}
l=/^(ca|gl|eu)$/.test(l)||/^(America\\/(Argentina\\/|Buenos_Aires|Montevideo|Santiago|Punta_Arenas|Coyhaique|Asuncion|La_Paz|Lima|Bogota|Caracas|Guayaquil|Panama|Costa_Rica|Managua|Tegucigalpa|El_Salvador|Guatemala|Mexico_City|Cancun|Merida|Monterrey|Matamoros|Chihuahua|Ciudad_Juarez|Ojinaga|Hermosillo|Mazatlan|Bahia_Banderas|Tijuana|Havana|Santo_Domingo|Puerto_Rico)|Europe\\/Madrid|Africa\\/(Ceuta|Malabo)|Atlantic\\/Canary|Pacific\\/(Easter|Galapagos))/.test(z)?'es':'en'}
${despues}})()`.replace(/\n/g, '') + '</script>\n';
const SALTO = GUION(`var o=h.getAttribute('data-otro');if(!o||/[?&]original=1/.test(location.search)||/bot|crawl|spider|slurp|preview|headless|lighthouse|google|facebookexternalhit|whatsapp/i.test(n.userAgent))return;`, 'if(l!==h.lang)location.replace(o+location.search+location.hash)');
// (lo que no existe muestra el 404 en la direccion que se pidio: no tiene otra. Lleva los dos idiomas y se ve el de cada persona)
const DOS = (titulo) => GUION('', `if(l==='en'){h.lang='en';d.title=${JSON.stringify(titulo)};var c=d.querySelectorAll('.no-esta');c[0].hidden=true;c[1].hidden=false}`);
// Las direcciones de la misma pagina en los dos idiomas, para los buscadores
const ENLACES = (es, en) => [['es', es], ['en', en], ['x-default', en]].map(([l, d]) => `<link rel="alternate" hreflang="${l}" href="${d}">\n`).join('');

// lengua: 'es' o 'en'; es, en: las direcciones enteras de la pagina en cada idioma
function pagina({ titulo, descripcion, actual, css = [], js = [], cuerpo, canonica, sinIndice, imagen, lengua = 'es', es, en, salto }) {
  const desc = descripcion || (lengua === 'en' ? 'Círculo Vicioso: an online community from Argentina, with a chat, a forum and games.' : 'Círculo Vicioso: club de amigos, comunidad online, rejunto de gordos.');
  return `<!DOCTYPE html>
<html lang="${lengua}"${en ? ` data-otro="${esc(lengua === 'en' ? es : en)}"` : ''}>
<head>
<meta charset="utf-8">
${en && salto ? SALTO : ''}<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(imagen || 'https://circulovicioso.club/images/social-img-3.png')}">${imagen ? '\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">' : ''}
<meta property="og:type" content="website">
<meta name="twitter:card" content="summary_large_image">
${canonica ? `<link rel="canonical" href="${lengua === 'en' ? en : es}">\n${ENLACES(es, en)}` : ''}${sinIndice ? '<meta name="robots" content="noindex">\n' : ''}<link rel="icon" href="/images/favicon.png">
<link rel="apple-touch-icon" href="/images/webclip.png">
<meta name="theme-color" content="#111214">
<link rel="preconnect" href="${CHAT}" crossorigin>
<link rel="preload" href="${CHAT}/puente/letras/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${ver('/css/cv.css')}">
${css.map(c => `<link rel="stylesheet" href="${ver(c)}">`).join('\n')}
<link rel="stylesheet" href="${CHAT}/puente/barra.css"><script src="${CHAT}/puente/barra.js" defer></script>
${js.map(j => `<script src="${ver(j)}" defer></script>`).join('\n')}
</head>
<body class="pag-${esc(actual || 'otra')}">
<a class="saltar" href="#contenido">${lengua === 'en' ? 'Skip to content' : 'Ir al contenido'}</a>
<div class="envoltura">
  <main id="contenido">
${cuerpo.trim()}
  </main>
  <footer class="pie">
    <span>Círculo Vicioso Club</span>
    <nav>${lengua === 'en' ? `<a href="${WEB}/en/descargar">The app</a><a href="${WEB}/en/legal">Privacy</a>` : `<a href="${WEB}/descargar">La app</a><a href="${WEB}/legal">Privacidad</a>`}<a href="mailto:circuloviciosomedia@gmail.com">${lengua === 'en' ? 'Contact' : 'Contacto'}</a></nav>
  </footer>
</div>
</body>
</html>
`;
}

// Las paginas de antes que ya no estan: van a donde corresponde
const redirige = (to, title) => `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>${title} - Círculo Vicioso Club</title>
<meta http-equiv="refresh" content="0;url=${to}"><script>location.replace(${JSON.stringify(to)} + (${JSON.stringify(to)}.indexOf('?') < 0 ? location.search : ''))</script></head>
<body style="background:#1a1a1e;color:#efeff1;font-family:system-ui,sans-serif;padding:2rem"><p><a href="${to}" style="color:#00a8fc">${title}</a></p></body></html>\n`;
const VIEJAS = {
  'log-in.html': [`${CHAT}/?volver=https%3A%2F%2Fcirculovicioso.club%2F`, 'Iniciar sesión'],
  'tu-cuenta/logueate.html': [`${CHAT}/?volver=https%3A%2F%2Fcirculovicioso.club%2F`, 'Iniciar sesión'],
  'sign-up.html': [`${CHAT}/?registro=1&volver=https%3A%2F%2Fcirculovicioso.club%2F`, 'Crear una cuenta'],
  'tu-cuenta/registrate.html': [`${CHAT}/?registro=1&volver=https%3A%2F%2Fcirculovicioso.club%2F`, 'Crear una cuenta'],
  'acceso-denegado.html': [`${CHAT}/?volver=https%3A%2F%2Fcirculovicioso.club%2F`, 'Iniciar sesión'],
  'user-account.html': ['/cuenta', 'Tu cuenta'], 'tu-cuenta/vos.html': ['/cuenta', 'Tu cuenta'], 'update-password.html': ['/cuenta', 'Tu cuenta'],
  'reset-password.html': [`${CHAT}/puente/olvide`, 'Recuperar la contraseña'],
  'aporta-un-articulo.html': ['/wiki?aportar=1', 'Aportar a la wiki'],
  'tienda.html': ['/', 'Círculo Vicioso'], 'comprar-merch.html': ['/', 'Círculo Vicioso'], 'detail_productos.html': ['/', 'Círculo Vicioso'],
};

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const d of ['css', 'js', 'images', 'fonts']) {
  // (las imagenes no estan en el repositorio: solo en el servidor. Sin esa carpeta, las paginas salen igual)
  if (!fs.existsSync(path.join(__dirname, d))) { console.warn('aviso: no esta la carpeta', d); continue; }
  fs.cpSync(path.join(__dirname, d), path.join(out, d), { recursive: true });
}
const PAGINAS = require('./paginas/paginas.js');
const faltan = [];
fs.mkdirSync(path.join(out, 'en'), { recursive: true });
for (const [archivo, p] of Object.entries(PAGINAS)) {
  const fuente = path.join(__dirname, 'paginas', p.fuente), suya = path.join(__dirname, 'paginas', 'en', p.fuente);
  const cuerpo = fs.readFileSync(fuente, 'utf8');
  // Las direcciones: la canonica o, sin ella, la del archivo. El 404 sale en cualquier direccion: no tiene otra
  const ruta = p.canonica || '/' + archivo.replace(/\.html$/, '');
  const es = /^https:/.test(ruta) ? ruta : WEB + ruta, en = archivo === '404.html' ? null : p.en.direccion || (/^https:/.test(ruta) ? ruta + 'en' : WEB + '/en' + ruta);
  // En ingles: su pagina entera, si la tiene, o la misma con los textos cambiados; y los enlaces a las otras, a las que estan en ingles
  const ingles = (fs.existsSync(suya) ? fs.readFileSync(suya, 'utf8') : alIngles(cuerpo, faltan)).replace(/href="\/(full-fat-search|wiki|descargar|legal|economia)?(\?[^"]*)?"/g, (x, r, q) => `href="/en/${r || ''}${q || ''}"`).replace(/href="(https:\/\/(foro|juegos|marketplace)\.circulovicioso\.club)\/"/g, (x, sitio, cual) => `href="${sitio}/en${cual === 'foro' ? '/' : ''}"`).replace('action="/full-fat-search"', 'action="/en/full-fat-search"').replace('circulovicioso.club/full-fat-search"', 'circulovicioso.club/en/full-fat-search"');
  if (archivo === '404.html') { fs.writeFileSync(path.join(out, archivo), pagina({ ...p, cuerpo: cuerpo + ingles.replace('<section ', '<section hidden ') + DOS(p.en.titulo), es, en })); continue; }
  fs.writeFileSync(path.join(out, archivo), pagina({ salto: true, ...p, cuerpo, es, en }));
  fs.writeFileSync(path.join(out, 'en', archivo), pagina({ salto: true, ...p, ...p.en, cuerpo: ingles, lengua: 'en', es, en }));
}
if (faltan.length) { console.error('falta el ingles de estos textos (ingles.js):\n' + [...new Set(faltan)].map((x) => '  ' + x).join('\n')); process.exit(1); }
for (const [archivo, [to, t]] of Object.entries(VIEJAS)) {
  fs.mkdirSync(path.dirname(path.join(out, archivo)), { recursive: true });
  fs.writeFileSync(path.join(out, archivo), redirige(to, t));
}
// ediciones.html?articulo=x -> /wiki/x?editar=1
fs.writeFileSync(path.join(out, 'ediciones.html'), `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Wiki - Círculo Vicioso Club</title>
<script>var a=new URLSearchParams(location.search).get('articulo');location.replace(a?'/wiki/'+encodeURIComponent(a)+'?editar=1':'/wiki')</script></head><body></body></html>\n`);
// Para los buscadores: todo a la vista menos la cuenta; el mapa del sitio lo arma el chat (vistas.js: las
// paginas, la wiki y las publicaciones del Marketplace), el Caddy principal lo manda ahi
// La verificacion de Google Search Console (la cuenta del proyecto): no se saca, o deja de estar verificada
for (const g of ['googleb5034ada7e99c577']) fs.writeFileSync(path.join(out, g + '.html'), 'google-site-verification: ' + g + '.html');
fs.writeFileSync(path.join(out, 'robots.txt'), 'User-agent: *\nAllow: /\nDisallow: /cuenta\nDisallow: /en/cuenta\n\nSitemap: https://circulovicioso.club/sitemap.xml\n');
console.log('listo:', Object.keys(PAGINAS).length, 'paginas y', Object.keys(VIEJAS).length + 1, 'direcciones viejas en', out);

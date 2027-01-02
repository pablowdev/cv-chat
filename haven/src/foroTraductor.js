'use strict';

// CV Chat: escribe el foro en ingles (el dueño, 1/1/2027: "que esté traducido automáticamente, de la misma manera que
// funciona en Reddit"). foroTraduccion.js guarda lo traducido y sabe que falta; foroWeb.js arma las paginas (/en/...).
//
// El texto lo traduce un programa que corre en el mismo servidor: no cuesta nada y nada de lo que se escribe sale de ahi (un
// modelo abierto de traduccion, Hy-MT3 de Tencent, con llama.cpp: deploy/servidor/traductor/). Atiende por un archivo de la
// carpeta de datos (un socket); si no esta, no se traduce y el foro anda igual. Va de a un mensaje y solo cuando no hay nadie
// jugando: si alguien entra a jugar, corta en el momento y sigue despues.
//
// Un texto nunca se guarda sin revisar: lo que no se traduce (fotos, archivos, enlaces, menciones, emojis, codigo) no se le
// da al modelo, o va tapado con un numero que tiene que volver; y la traduccion tiene que traer los mismos renglones y las
// mismas marcas (negrita, tachado...), un largo parecido y estar en ingles. Si no, se prueba de nuevo, despues renglon por
// renglon, y lo que aun asi no sale queda como lo escribieron.

const fs = require('fs');
const http = require('http');
const path = require('path');
const { DATA_DIR } = require('./paths');
const t = require('./foroTraduccion');

const SOCKET = () => process.env.CV_TRADUCTOR_SOCKET || path.join(DATA_DIR, 'traductor', 'modelo.sock');
const MOTOR = 'hy-mt3';
const LARGO_PARTE = 1500; // letras por pedido: un texto largo va de a varios parrafos
const PARAR = new Error('hay gente jugando');

// ── Las categorias, a mano: son chistes del club, y una traduccion literal no dice nada. Si se cambia una, la hace el modelo ──
const A_MANO = {
  'Circulo Vicioso': 'Círculo Vicioso', 'anuncios, foro, asuntos del club y episodios de yt': 'announcements, the forum, club business and YouTube episodes',
  'bla, bla, blah': 'blah, blah, blah', 'cualquier tema random que no entre en otra categoría': 'any random topic that doesn\'t fit anywhere else',
  'auto-cultivo': 'home growing', 'tips para sacar el mejor tomate': 'tips for growing the best tomato',
  'crypto & stock': 'crypto & stocks', 'bitcoin, moneditas y bolsa': 'bitcoin, little coins and the stock market',
  tech: 'tech', 'hard, soft, IA, VR, etc.': 'hardware, software, AI, VR, etc.',
  'programación': 'programming', 'gordos código': 'code nerds',
  'metal y música inferior': 'metal & lesser music', musiquita: 'little tunes',
  gordoteca: 'gordoteca', 'libros, películas y series': 'books, movies and series',
  'do jueguito': 'gaming', 'videojuegos y juegos de todo tipo': 'video games and games of every kind',
  'política y economía': 'politics & economics', 'civilización austral y el mundo': 'the far south and the world',
  'deportes y rocas pesadas': 'sports & heavy rocks', 'supervivencia física': 'physical survival',
};
const aMano = (s) => { const k = String(s || '').trim(); return !k ? '' : Object.hasOwn(A_MANO, k) ? A_MANO[k] : null; };

// ── Palabras de aca, con lo que quieren decir: se le mandan las que estan en el texto ──
// (probadas con el modelo el 1/1/2027: sin esto, "es una masa" y "un groso" los daba vuelta)
const GLOSARIO = [
  'foristas?=forum member|s', 'laburos?=job|s', 'laburar=to work', 'guita=money', 'quilombos?=mess|es', 'bardear=to insult', 'los pibes=the guys', 'pib[eo]s?=kid|s', 'piba=girl', 'pibas=girls', 'minas=girls',
  'birras?=beer|s', 'morfi=food', 'morfar=to eat', 'bondis?=bus|es', 'truch[oa]s?=fake', 'afano=rip-off', 'chamuyo=sweet talk', 'fiaca=laziness', 'yuta=cops',
  'ni en pedo(?!\\s+\\p{L})=no way', 'ni en pedo(?=\\s+\\p{L})=there\'s no way', 'al pedo=pointless', 'de pedo=by sheer luck', 'en pedo=drunk', 'gordo\\s?numerone=Gordo Numerone', 'liyos?|lillos=rolling papers', 'olfas?=suck-up|s', 'chup\\p{L}+ las medias=suck up to them', 'chup\\p{L}+ el culo=kiss ass', 'gord[oa]s? infartad[oa]s?=heart-attack fatso', 'infartad[oa]s?=heart-attack case', 'al toque=right away', 'un toque=a bit', 'una banda=a lot', 'ponele=let\'s say', 'posta=for real', 'la posta=the real deal', 'tira la posta=tells it like it is', 'tienen? la posta=has the real info', 'che=hey',
  'zurd[oa]s?=leftie|s', 'kukas?=Kirchnerist|s', 'planeros?=welfare recipient|s', 'fasos?=weed', 'porros?=joint|s', 'esquejes?=cutting|s', 'tejemanejes=Tejemanejes', 'mate=mate', 'asados?=asado|s', 'fernet=fernet',
  'aguante=long live', 'una masa=awesome', 'gros[oa]s?=legend|s', 'un capo=a legend', 'capos=legends', 'de una(?= *(?:[,.!\n]|$))=hell yeah', 'me prendo=I\'m in', 'hace una banda=for ages',
  'el blue=the blue dollar', 'garpa=it\'s worth it', 'garpar=to pay', 'bancar=to support', 'bancame=hang on',
  'flashear=to imagine things', 'flasheando=imagining things', 'flasheaste(?: cualquiera)?=you imagined that', 'ortivas?=killjoy|s', 'gil=idiot', 'giles=idiots', 'vende ?humos?=snake-oil salesman',
  'ni a palos(?!\\s+\\p{L})=no way', 'ni a palos(?=\\s+\\p{L})=there\'s no way', 'ni ahí=not even close', 'capaz que=maybe', 'quia=that guy', 'la rompi[óo]=killed it', 'la rompieron=killed it', 'la rompiste=you killed it', 'la rompe=kills it', 'qué garrón=what a bummer', 'qu[eé] paja=what a drag', 'me da paja=I can\'t be bothered to', 'una gauchada=a favor',
  'changas?=odd job|s', 'puchos?=cigarette|s', 'escabio=booze', 'fach[oa]s?=fascist|s', '(?:de )?trolos?=gay', 'ah,? no,? cierto=oh wait, that\'s right', '(?<=, )m[áa]quina(?=\\s*(?:[.!]|$))=champ', 'chinard[oa]s?=Chinese', 'el peluca=Milei', 'torneo de truco=Truco tournament', 'al truco=Truco (the card game)', 'lpm=damn it', 'hdp=son of a bitch',
  // ("terrible post" es un elogio; "es terrible ver que...", no)
  'terrible post=awesome post', 'terrible tema=awesome topic', 'terrible hilo=awesome thread', 'terrible aporte=awesome contribution', 'terrible dat[oa]=awesome info', 'terrible laburo=awesome work', 'terrible nivel=awesome level',
  'terrible [áa]lbum=awesome album', 'terrible disco=awesome record', 'terrible banda=awesome band', 'terrible pinta=awesome look', 'terrible juego=awesome game', 'terrible peli=awesome movie', 'terrible serie=awesome show', 'terrible video=awesome video', 'terrible foto=awesome photo', 'terrible gol=awesome goal', 'es terrible,? muy buen[oa]=is awesome, really good',
  'me di[óo] paja=I couldn\'t be bothered', 'te da (?:mucha )?paja=you can\'t be bothered', 'nos da paja=we can\'t be bothered', 'una paja=a pain', 'medio paja=kind of a pain', 'la paja(?! del trigo)=the annoying part', 'hac\\p{L}+ (?:una|la) paja=jerk off',
  'es al pedo=is pointless', 'estoy al pedo=I have nothing to do', 'cuando est[ée] al pedo=when I have nothing to do', 'estar al pedo=to have nothing to do', 'estaba al pedo=had nothing to do',
].map((x) => { const i = x.lastIndexOf('='), es = x.slice(0, i), [uno, s] = x.slice(i + 1).split('|'); return { re: new RegExp(`(?<![\\p{L}\\p{N}])(?:${es})(?![\\p{L}\\p{N}])`, 'iu'), uno, s }; });
function glosario(texto) {
  const bajo = texto.toLowerCase(), hay = [], out = [];
  for (const g of GLOSARIO) { const m = g.re.exec(bajo); if (m) hay.push([m[0], g]); }
  for (const [a, g] of hay) {
    // (si esta "hace una banda", sobra "una banda", salvo que tambien este suelta)
    const m = g.re.exec(hay.filter(([b]) => b !== a && b.includes(a)).reduce((resto, [b]) => resto.split(b).join(' · '), bajo));
    if (m) out.push(`${m[0]} translates to ${g.s && /s$/.test(m[0]) ? g.uno + g.s : g.uno}`);
  }
  return out.slice(0, 8);
}

// La plata, como se dice en cualquier lado: con "50 lucas", al modelo se le escapaba el numero ("5 thousand pesos")
const L = '(?![\\p{L}\\p{N}])', CUANTAS = '(\\d|(?<![\\p{L}\\p{N}])(?:un par de|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|quince|veinte|treinta|cuarenta|cincuenta|cien|doscient[oa]s|quinient[oa]s))';
const PLATA = [
  [`${CUANTAS}\\s?lucas verdes${L}`, '$1 mil dólares'], [`${CUANTAS}\\s?lucas${L}`, '$1 mil pesos'], [`(?<![\\p{L}\\p{N}])una luca${L}`, 'mil pesos'],
  [`${CUANTAS}\\s?palos verdes${L}`, '$1 millones de dólares'], [`${CUANTAS}\\s?mangos${L}`, '$1 pesos'],
].map(([re, x]) => [new RegExp(re, 'giu'), x]);
const plata = (texto) => PLATA.reduce((s, [re, x]) => s.replace(re, x), texto);

// ── Lo que no se toca adentro de un renglon: va tapado con un numero ──
// (de [un enlace](https://...) se traduce lo de adentro de los corchetes; las letras chinas, japonesas y coreanas quedan: en un
// tema para aprender chino, el modelo se las comia)
const NO_SE_TOCA = /`[^`\n]*`|\[(?=[^\]\n]*\]\((?:https?:\/\/|\/)[^)\s]*\))|\]\((?:https?:\/\/|\/)[^)\s]*\)|https?:\/\/[^\s)\]]+|\[\/?color(?:=#[0-9a-f]{3,6})?\]|\|\||(?<![\w@])@[\w.-]*\w|:[a-zA-Z0-9_-]{2,30}:|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+/giu;
const CON_PAR = /^(?:\[|\]\(|\[\/?color|\|\|)/i; // (los que abren y cierran: tienen que volver en el mismo orden)
const TAPAS = [['⟦', '⟧'], ['{{', '}}'], ['[#', ']']]; // (si con una no vuelve bien, se prueba con otra)
function tapar(texto, [a, b]) {
  const piezas = [];
  return { texto: texto.replace(NO_SE_TOCA, (x) => { piezas.push(x); return a + piezas.length + b; }), piezas };
}
const paraRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// -> el texto con cada cosa en su lugar, o null si falta, sobra o se dio vuelta alguna
function destapar(texto, piezas, [a, b]) {
  const vistas = [];
  const out = texto.replace(new RegExp(paraRegex(a) + '\\s*(\\d{1,4})\\s*' + paraRegex(b), 'g'), (x, n) => { vistas.push(Number(n)); return piezas[n - 1] === undefined ? x : piezas[n - 1]; });
  if (vistas.length !== piezas.length || new Set(vistas).size !== piezas.length || vistas.some((n) => n < 1 || n > piezas.length)) return null;
  const pares = vistas.filter((n) => CON_PAR.test(piezas[n - 1]));
  return pares.every((n, i) => !i || pares[i - 1] < n) ? out : null;
}

// ── La revision ──
const MARCAS = ['**', '__', '~~'];
const cuenta = (s, x) => s.split(x).length - 1;
const sinMarcas = (s) => s.replace(/(?<![\p{L}\p{N}])(?:\*\*|__|~~)|(?:\*\*|__|~~)(?![\p{L}\p{N}])/gu, ''); // (las de adentro de una palabra, no: f**k)
// El enfasis que agrego el modelo, si en el original no hay nada: "I'd *never* do it" -> "I'd never do it"
// (solo si abre y cierra en el borde de una palabra: en "f**k this s**t" no hay enfasis)
const ENFASIS = [['*', /(?<![\p{L}\p{N}*])(\*{1,3})(?=\S)([^*\n]+?)(?<=\S)\1(?![\p{L}\p{N}*])/gu], ['_', /(?<![\p{L}\p{N}_/])(_{1,3})(?=\S)([^_\n]+?)(?<=\S)\1(?![\p{L}\p{N}_])/gu]];
// Una mala palabra que el modelo tapo con asteriscos (f**k): entera, como el original. Si no es una de estas, no se toca
const MALAS = ['fuck', 'fucking', 'fucked', 'fucker', 'fuckers', 'shit', 'shitty', 'bullshit', 'bitch', 'bitches', 'asshole', 'assholes', 'dick', 'cock', 'cunt', 'pussy', 'whore', 'bastard'];
const sinTapar = (s) => s.replace(/(?<![\p{L}\p{N}*])(\p{L}+)\*+(\p{L}+)(?![\p{L}\p{N}*])/gu, (t, a, b) => {
  const van = MALAS.filter((m) => m.length > a.length + b.length && m.startsWith(a.toLowerCase()) && m.endsWith(b.toLowerCase())), m = van.find((x) => x.length === t.length) || van[0];
  return m ? a + m.slice(a.length) : t;
});
const sinAgregados = (original, s) => ENFASIS.reduce((x, [marca, re]) => (original.includes(marca) ? x : x.replace(re, '$2')), original.includes('*') ? s : sinTapar(s));
// Un pedazo que se repite sin parar (a veces un modelo se queda pegado)
const pegado = (s) => /(.{12,}?)\1{4,}/s.test(s);
const CHARLA = /^\s*(?:here(?:'s| is) (?:the|your)|(?:the )?translat(?:ion|ed text)\b.{0,20}:|sure[,!.]|\[?source text|\[?background)/i;
// -> por que no sirve ('renglones', 'marcas'...), o null si sirve
function revisar(original, salida) {
  const o = original.trim(), s = salida.trim();
  if (!s) return 'vacia';
  if (CHARLA.test(s) && !CHARLA.test(o)) return 'charla';
  if (pegado(s) && !pegado(o)) return 'pegada';
  if (o.length >= 40 && (s.length < o.length * 0.35 || s.length > o.length * 2.4)) return 'largo';
  // (que no haya quedado en castellano; con nombres de libros o de lugares alcanza con que gane el ingles)
  const c = t.comunes(s);
  if ((c.es >= 3 && c.es > c.en) || (c.es >= 2 && !c.en)) return 'idioma';
  if (MARCAS.some((m) => cuenta(o, m) !== cuenta(s, m)) || cuenta(sinMarcas(o), '*') !== cuenta(sinMarcas(s), '*')) return 'marcas';
  return null;
}

// Un numero cambiado es peor que un renglon sin traducir. Se miran los de dos cifras o mas, sin los puntos ni las comas (1.500 y
// 1,500); valen escritos con letras (10, ten), la hora de 12 (20:30, 8:30 PM) y el mes con su nombre (24/12, December 24)
const EN_LETRAS = { 10: 'ten', 11: 'eleven', 12: 'twelve', 13: 'thirteen', 14: 'fourteen', 15: 'fifteen', 16: 'sixteen', 17: 'seventeen', 18: 'eighteen', 19: 'nineteen', 20: 'twent', 30: 'thirt', 40: 'fort', 50: 'fift', 60: 'sixt', 70: 'sevent', 80: 'eight', 90: 'ninet', 100: 'hundred', 1000: 'thousand' };
const MESES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
function numerosMal(original, salida) {
  const junto = (x) => x.replace(/(\d)[.,](?=\d)/g, '$1'), s = junto(salida), bajo = s.toLowerCase();
  return [...junto(original).matchAll(/(\/?)(\d{2,})/g)].some(([, barra, n]) => {
    const v = Number(n);
    if (s.includes(n) || (EN_LETRAS[v] && bajo.includes(EN_LETRAS[v]))) return false;
    if (v > 12 && v < 24 && /\bp\.?m\b/.test(bajo) && new RegExp('(?<!\\d)' + (v - 12) + '(?!\\d)').test(s)) return false;
    return !(barra && v <= 12 && bajo.includes(MESES[v - 1]));
  });
}

// ── El pedido ──
// Las plantillas son las del modelo (las que trae su pagina): con lo que se sabe del tema, las palabras de aca y, si hay algo
// tapado, el aviso de no tocarlo. Lo que es siempre igual va primero y lo que cambia en cada mensaje, al final: el modelo se
// acuerda del comienzo del pedido anterior y no lo lee de nuevo (con un mensaje corto, leer el pedido es casi todo el tiempo)
const SIEMPRE = 'Please translate the source text at the end into English, taking the provided background information into consideration. Use natural, informal English. You should only output the translated result without any additional explanation.';
function pedido(texto, { fondo, conTapas, renglones }) {
  const de = glosario(texto);
  return [
    SIEMPRE + '\n',
    `[Background Information]\n${fondo}\n`,
    de.length ? `Reference the following translations:\n${de.join('\n')}\n` : '',
    renglones > 1 ? `Keep exactly the same ${renglones} lines, in the same order.\n` : '',
    conTapas ? `You must retain the exact same number of delimiters such as ${conTapas} in the translation. Strictly do not omit, escape, or translate these symbols, and pay close attention to their placement.\n` : '',
    `[Source Text]\n${plata(texto)}`,
  ].filter(Boolean).join('\n');
}
// Le pregunta al modelo por el socket. corte: una señal para dejarlo (cerrar la conexion frena al modelo)
function preguntar(contenido, { semilla = 1, corte, tope = 10 * 60e3, socket = SOCKET() } = {}) {
  return new Promise((ok, mal) => {
    if (corte && corte.aborted) { mal(PARAR); return; }
    const cuerpo = JSON.stringify({
      messages: [{ role: 'user', content: contenido }], stream: false, seed: semilla,
      temperature: semilla === 1 ? 0.3 : 0.7, top_p: 0.6, top_k: 20, repeat_penalty: 1.05, max_tokens: 3000,
    });
    const req = http.request({ socketPath: socket, path: '/v1/chat/completions', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(cuerpo) } }, (res) => {
      const partes = [];
      res.on('data', (x) => partes.push(x));
      res.on('error', listo);
      res.on('end', () => {
        try {
          const j = JSON.parse(Buffer.concat(partes).toString('utf8')), op = j.choices && j.choices[0];
          if (res.statusCode !== 200 || !op) throw new Error('el modelo contestó ' + res.statusCode);
          if (op.finish_reason === 'length') throw new Error('quedó cortado');
          listo(null, String((op.message && op.message.content) || '').replace(/\r\n?/g, '\n').trim());
        } catch (err) { listo(err); }
      });
    });
    let fin = false;
    const reloj = setTimeout(() => { req.destroy(); listo(new Error('tardó demasiado')); }, tope);
    const cortar = () => { req.destroy(); listo(PARAR); };
    function listo(err, r) { if (fin) return; fin = true; clearTimeout(reloj); if (corte) corte.removeEventListener('abort', cortar); if (err) mal(err); else ok(r); }
    if (corte) corte.addEventListener('abort', cortar, { once: true });
    req.on('error', listo);
    req.end(cuerpo);
  });
}

// ── Un texto entero ──
// Lo de adelante de un renglon (titulo, lista, cita) no se le da al modelo: se vuelve a poner como estaba
const ADELANTE = /^\s*(?:>\s?)*(?:#{1,6}\s+|-#\s+|[-*•+]\s+|\d{1,3}[.)]\s+)?/;
// Los renglones, con lo que se traduce de cada uno (null: queda como esta)
function renglonesDe(texto) {
  let enCodigo = false;
  return String(texto).replace(/\r\n?/g, '\n').split('\n').map((l) => {
    const cerco = /^\s*```/.test(l);
    if (cerco || enCodigo) { if (cerco && !/```.*```/.test(l)) enCodigo = !enCodigo; return { l, x: null }; }
    const antes = ADELANTE.exec(l)[0], x = l.slice(antes.length);
    return /\p{L}{2}/u.test(t.soloPalabras(x)) ? { l, antes, x: x.trim() } : { l, x: null };
  });
}
// De a partes: renglones seguidos (con los vacios en el medio) hasta LARGO_PARTE; una foto o un enlace solo la cortan
function partesDe(renglones) {
  const out = [];
  let actual = [], largo = 0;
  const cerrar = () => { if (actual.length) out.push(actual); actual = []; largo = 0; };
  for (const r of renglones) {
    if (r.x === null) { if (r.l.trim()) cerrar(); continue; }
    if (largo + r.x.length > LARGO_PARTE) cerrar();
    actual.push(r); largo += r.x.length;
  }
  cerrar();
  return out;
}
// Traduce unos renglones ([texto]) -> [texto en ingles] (null en los que no salieron), o null si no hubo forma. ctx.hechas: las partes ya traducidas de ese
// texto (de uno largo que se corto porque alguien entro a jugar: se sigue desde ahi)
async function traducirJuntos(lineas, ctx, intentos = 3) {
  const original = lineas.join('\n'), hecha = ctx.hechas && ctx.hechas.get(original);
  if (hecha !== undefined) return hecha;
  const r = await pedirJuntos(lineas, original, ctx, intentos);
  if (ctx.hechas) ctx.hechas.set(original, r);
  return r;
}
async function pedirJuntos(lineas, original, ctx, intentos) {
  let casi = null; // (bien en todo menos en las marcas: sirve sin ellas)
  for (let i = 0; i < intentos; i++) {
    const tapa = TAPAS[i % TAPAS.length], { texto, piezas } = tapar(original, tapa);
    const r = await ctx.preguntar(pedido(texto, { fondo: ctx.fondo, conTapas: piezas.length ? tapa[0] + '1' + tapa[1] : '', renglones: lineas.length }), { semilla: i + 1, corte: ctx.corte });
    const entera = destapar(r, piezas, tapa);
    if (entera === null) continue;
    let salen = sinAgregados(original, entera).split('\n').map((l) => l.trim()).filter(Boolean);
    if (lineas.length === 1) salen = [salen.join(' ')];
    if (salen.length !== lineas.length) continue;
    // (si le puso adelante un "- " o un "# " que no estaba, afuera)
    salen = salen.map((l, k) => (ADELANTE.exec(lineas[k])[0].trim() ? l : l.slice(ADELANTE.exec(l)[0].length)));
    const mal = revisar(original, salen.join('\n'));
    if (!mal) {
      const conMal = salen.map((l, k) => numerosMal(lineas[k], l));
      if (!conMal.includes(true)) return salen;
      if (lineas.length === 1) continue;
      // (los renglones con un numero cambiado, de nuevo y de a uno; los demas sirven)
      for (let k = 0; k < lineas.length; k++) if (conMal[k]) { const uno = await pedirJuntos([lineas[k]], lineas[k], ctx, 2); salen[k] = uno ? uno[0] : null; }
      return salen;
    }
    if (mal === 'marcas' && !casi && !revisar(sinMarcas(original), sinMarcas(salen.join('\n'))) && !salen.some((l, k) => numerosMal(lineas[k], l))) casi = salen.map(sinMarcas);
  }
  return casi;
}
// -> { texto, faltan } (faltan: cuantos renglones quedaron en castellano)
async function traducirTexto(texto, ctx) {
  const renglones = renglonesDe(texto);
  let faltan = 0, antes = '';
  for (const parte of partesDe(renglones)) {
    const c = { ...ctx, fondo: antes ? `${ctx.fondo}\nJust before this: ${antes}` : ctx.fondo };
    let r = await traducirJuntos(parte.map((x) => x.x), c);
    if (!r) { // (de a uno: se salva todo lo que se pueda)
      r = [];
      for (const x of parte) { const uno = parte.length > 1 ? await traducirJuntos([x.x], c, 2) : null; r.push(uno ? uno[0] : null); }
    }
    parte.forEach((x, i) => { if (r[i] == null) faltan++; else x.en = r[i]; });
    antes = parte[parte.length - 1].x.slice(-250);
  }
  return { texto: renglones.map((r) => (r.en === undefined ? r.l : r.antes + r.en)).join('\n'), total: renglones.filter((r) => r.x !== null).length, faltan };
}
// Algo de un solo renglon (un titulo, una opcion): sin comillas ni punto que no estaban
async function traducirCorto(texto, ctx) {
  const o = String(texto || '').trim();
  if (!/\p{L}{2}/u.test(t.soloPalabras(o))) return o;
  const r = await traducirJuntos([o.replace(/\s*\n\s*/g, ' ')], ctx);
  if (!r || r[0] === null) return null;
  let s = r[0];
  if (!/^["“«'‘]/.test(o)) s = s.replace(/^["“'‘](.*)["”'’]$/, '$1');
  if (!/[.。]$/.test(o)) s = s.replace(/(?<!\.)\.$/, '');
  return s.trim() || null;
}

const resumido = (s, n) => t.soloPalabras(s).replace(/[*_~|#>]+/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
// Uno de la lista (foroTraduccion.js preparar) -> lo que se guarda, o null si no se pudo
async function traducir(x, { preguntar: pregunta = preguntar, corte, hechas } = {}) {
  // (x.fondo: el de otra parte de CV Chat, que ya dice que es: tools/puente/traducciones.js)
  const fondo = (mas) => (x.fondo || `This is from Círculo Vicioso, an internet forum from Argentina. It is written in informal Argentine Spanish, with slang and jokes; members call each other "gordo" or "gordos" (dude, guys). Section: ${x.foro}.`) + mas;
  const tema = x.fondo ? 'text' : 'topic';
  const ctx = (mas) => ({ preguntar: pregunta, corte, hechas, fondo: fondo(mas) });
  if (x.tipo === 'c') {
    const nombre = aMano(x.title) ?? await traducirCorto(x.title, ctx('')), desc = aMano(x.content) ?? await traducirCorto(x.content, ctx(''));
    return nombre === null || desc === null ? null : { titulo: nombre, texto: desc };
  }
  const del = x.del ? ` It is a reply to the topic "${resumido(x.del.title || x.del.content, 120)}": ${resumido(x.del.content, 300)}` : '';
  const titulo = x.title ? await traducirCorto(x.title, ctx(x.content ? ` It is the title of this ${tema}: ${resumido(x.content, 400)}` : '')) : null;
  if (x.title && titulo === null) return null;
  const c = ctx(del || (x.title ? (x.fondo ? ` Its title: "${resumido(x.title, 120)}".` : ` Topic: "${resumido(x.title, 120)}".`) : ''));
  const cuerpo = await traducirTexto(x.content, c);
  if (cuerpo.faltan > cuerpo.total * 0.25) return null; // (casi todo en castellano: mejor el original entero)
  let encuesta = null;
  if (x.encuesta) {
    const r = await traducirJuntos([x.encuesta.pregunta || 'Encuesta', ...x.encuesta.opciones].map((o) => o.trim() || '-'), ctx(` It is a poll: the question and its options. Topic: "${resumido(x.title || x.content, 120)}".`), 4);
    encuesta = r && !r.includes(null) ? { h: x.encuesta.h, pregunta: x.encuesta.pregunta ? r[0] : '', opciones: r.slice(1) } : x.encuesta;
  }
  return { titulo, texto: cuerpo.texto, encuesta };
}

// ── El trabajo ──
// foros: las categorias que se ven en la web; hayJugando: si hay alguien en algun juego (tools/puente/club.js); otras: las
// demas partes de CV Chat (tools/puente/traducciones.js: { tipo, pendientes, preparar, vigentes }). Son mucho mas chicas que el
// foro entero: van primero
// -> la vuelta: una tanda, si no hay otra andando
const CADA = 30e3, MIRA = 4e3, FALLAS = 3;
const PACIENCIA = 20e3; // (lo que se sigue con algo que alguien miraba, si ya esta mirando otra cosa)
function trabajo(db, foros, hayJugando, mira = MIRA, otras = () => [], paciencia = PACIENCIA) {
  const fallas = new Map(); // (cuantas veces no salio cada uno)
  const aMedias = new Map(); // (las partes ya traducidas de los que se cortaron)
  let hechos = 0, limpio = 0;
  const jugando = async () => { try { return !!(await hayJugando()); } catch { return false; } };
  // -> true: hay algo que alguien tiene a la vista esperando (otra tanda, ya)
  async function tanda() {
    const base = db(), hayModelo = fs.existsSync(SOCKET()), partes = new Map(otras().map((f) => [f.tipo, f]));
    // (si alguien espera algo; o, con el numero de un pedido, si hay otro mas nuevo: lo ultimo que se mira va primero)
    const urge = (que) => [...partes.values()].some((f) => f.urge && f.urge(que));
    let lista = t.pendientes(base, foros());
    // (las categorias de la lista de arriba no necesitan al modelo)
    for (const uno of lista.filter((x) => x.tipo === 'c')) {
      const x = t.preparar(base, foros(), uno), titulo = aMano(x.title), texto = aMano(x.content);
      if (titulo === null || texto === null) continue;
      t.guardar(base, { tipo: 'c', id: x.id, huella: x.huella, titulo, texto, motor: 'a mano' });
      lista = lista.filter((y) => y !== uno);
    }
    if (!hayModelo) return;
    // (un mensaje borrado no deja su traduccion guardada: cada hora)
    if (Date.now() - limpio > 3600e3) { limpio = Date.now(); const n = t.limpiar(base, foros(), partes.values()); if (n) console.log('[foro ingles]', n, 'traducciones de lo que ya no está, borradas'); }
    // (primero lo que alguien tiene a la vista; las demas partes; lo de estos dias en el foro; lo que se deja listo por las dudas; y el resto del foro)
    const de = [...partes.values()].flatMap((f) => f.pendientes(base));
    lista = [...de.filter((x) => x.urge), ...de.filter((x) => !x.urge && !x.despues), ...lista.filter((x) => x.nuevo), ...de.filter((x) => x.despues && !x.urge), ...lista.filter((x) => !x.nuevo)];
    for (const uno of lista) {
      if (await jugando()) return;
      if (urge(uno.urge)) return true;
      const x = partes.has(uno.tipo) ? partes.get(uno.tipo).preparar(base, uno) : t.preparar(base, foros(), uno);
      if (!x) continue;
      // (mientras traduce, mira si alguien entro a jugar o espera algo)
      const corte = new AbortController(), desde = Date.now();
      const ojo = setInterval(async () => { if (((!uno.urge || Date.now() - desde >= paciencia) && urge(uno.urge)) || await jugando()) corte.abort(); }, mira);
      const clave = uno.tipo + uno.id;
      if (!aMedias.has(clave + x.huella)) { aMedias.set(clave + x.huella, new Map()); if (aMedias.size > 20) aMedias.delete(aMedias.keys().next().value); }
      let r = null;
      try { r = await traducir(x, { corte: corte.signal, hechas: aMedias.get(clave + x.huella) }); } catch (err) {
        if (err === PARAR) return urge();
        // (el programa no contesta o se esta prendiendo: se sigue en la proxima vuelta. Si es siempre con el mismo, cuenta)
        fallas.set(clave, (fallas.get(clave) || 0) + 1);
        if (fallas.get(clave) < FALLAS) { console.warn('[foro ingles]', err.message); return; }
      } finally { clearInterval(ojo); }
      aMedias.delete(clave + x.huella);
      const datos = { tipo: x.tipo, id: x.id, huella: x.huella, editado: x.editado, palabras: x.palabras, motor: MOTOR };
      if (r) { t.guardar(base, { ...datos, ...r }); hechos++; fallas.delete(clave); const f = partes.get(uno.tipo); if (f && f.hecho) f.hecho(x, r); }
      else { t.guardar(base, { ...datos, texto: null }); console.log('[foro ingles] no salió:', clave); }
      if (r && hechos % 50 === 0) console.log('[foro ingles]', hechos, 'traducidos');
      // (lo nuevo primero: cada tanto se mira si entro algo)
      if (hechos % 10 === 0 || x.tipo === 'c') return urge();
    }
  }
  let trabajando = false;
  return async () => {
    if (trabajando) return;
    trabajando = true;
    try { while (await tanda()); } catch (err) { console.warn('[foro ingles]', err.message); } finally { trabajando = false; }
  };
}
// Alguien pidio algo que tiene a la vista: sin esperar a la proxima vuelta (si ya esta trabajando, se entera solo)
let yaMismo = null;
const apurar = () => { if (yaMismo) yaMismo(); };
function arrancar(db, foros, hayJugando, otras) {
  if (process.env.CV_TRADUCTOR === '0') return;
  const vuelta = trabajo(db, foros, hayJugando, MIRA, otras);
  yaMismo = vuelta;
  setTimeout(() => { vuelta(); setInterval(vuelta, CADA).unref(); }, 2 * 60e3).unref();
}

module.exports = { numerosMal, plata, arrancar, apurar, resumido, trabajo, traducir, traducirTexto, traducirCorto, preguntar, revisar, tapar, destapar, renglonesDe, glosario, aMano, TAPAS };

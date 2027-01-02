'use strict';

// CV Chat: el que escribe el foro en ingles (src/foroTraductor.js), con un modelo de mentira que atiende por el mismo socket y
// se equivoca a proposito: se queda con una foto, pierde una negrita, contesta en castellano, habla de mas... Nada de eso
// puede llegar a una pagina.
//
//   node --test test/foroTraductor.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-foro-traductor-'));
process.env.HAVEN_DATA_DIR = DATA;
process.env.CV_TRADUCTOR_SOCKET = path.join(DATA, 'modelo.sock');
const traductor = require('../src/foroTraductor');

// El modelo: contesta lo que diga responder(texto, n) (texto: lo que hay despues de [Source Text]; n: que pedido es)
let responder, pedidos = [], cortados = 0, srv;
test.before(async () => {
  srv = http.createServer((req, res) => {
    let b = '';
    req.on('data', (x) => { b += x; });
    req.on('end', async () => {
      const j = JSON.parse(b), todo = j.messages[0].content;
      pedidos.push({ todo, semilla: j.seed, temperatura: j.temperature });
      res.on('close', () => { if (!res.writableFinished) cortados++; });
      const r = await responder(todo.split('[Source Text]\n').pop(), pedidos.length);
      const op = typeof r === 'string' ? { message: { content: r }, finish_reason: 'stop' } : r;
      if (!res.destroyed) res.setHeader('Content-Type', 'application/json').end(JSON.stringify({ choices: [op] }));
    });
  });
  await new Promise((ok) => srv.listen(process.env.CV_TRADUCTOR_SOCKET, ok));
});
test.after(() => { srv.closeAllConnections(); srv.close(); fs.rmSync(DATA, { recursive: true, force: true }); });
test.beforeEach(() => { pedidos = []; cortados = 0; });
// (el de mentira se entera un instante despues de que le cortaron)
const queCorte = async () => { for (let i = 0; i < 100 && !cortados; i++) await new Promise((ok) => setTimeout(ok, 10)); assert.equal(cortados, 1); };

// Un diccionario chico: lo que no esta, queda
const DICC = { hola: 'hello', gente: 'people', 'qué': 'what', tal: 'up', mi: 'my', compu: 'computer', nueva: 'new', es: 'is', muy: 'very', linda: 'nice', la: 'the', el: 'the', final: 'ending', malo: 'bad',
  miren: 'look at', esto: 'this', 'mirá': 'look at', 'acá': 'here', y: 'and', gracias: 'thanks', que: 'that', compré: 'bought', ayer: 'yesterday', una: 'a', uno: 'one', dos: 'two', tres: 'three', en: 'in', con: 'with' };
const traducido = (x) => x.replace(/[\p{L}]+/gu, (p) => { const t = DICC[p.toLowerCase()]; return t ? (p[0] === p[0].toUpperCase() ? t[0].toUpperCase() + t.slice(1) : t) : p; });
const TEMA = { tipo: 'm', id: 1, foro: 'tech', title: 'Mi compu nueva', content: 'Hola', encuesta: null, del: null };

test('un texto entero: se traduce lo que es texto, y lo demas vuelve igual y en su lugar', async () => {
  responder = (x) => traducido(x);
  const texto = [
    '## Mi compu nueva', '', '**Hola** gente, miren esto :rai: @Ana.b ||el final es malo||', '/uploads/foto.png', '',
    '- uno', '- [la compu](https://ejemplo.com/una_compu?a=1)', '> Muy linda', '```js', 'const hola = "gente";', '```',
    'https://ejemplo.com/hola', '[file:hola.pdf](/uploads/x.pdf|1 MB)', 'Gracias `hola` [color=#ff0000]gente[/color]',
  ].join('\n');
  const r = await traductor.traducir({ ...TEMA, content: texto });
  assert.equal(r.titulo, 'My computer new');
  assert.equal(r.texto, [
    '## My computer new', '', '**Hello** people, look at this :rai: @Ana.b ||the ending is bad||', '/uploads/foto.png', '',
    '- one', '- [the computer](https://ejemplo.com/una_compu?a=1)', '> Very nice', '```js', 'const hola = "gente";', '```',
    'https://ejemplo.com/hola', '[file:hola.pdf](/uploads/x.pdf|1 MB)', 'Thanks `hola` [color=#ff0000]people[/color]',
  ].join('\n'));
  // Al modelo no le llega nada de lo que no se traduce
  const todo = pedidos.map((p) => p.todo.split('[Source Text]\n').pop()).join('\n');
  for (const x of ['/uploads/', 'https://', 'const hola', ':rai:', '@Ana', '[color', '||', '`']) assert.ok(!todo.includes(x), 'le llegó ' + x);
  assert.match(pedidos[0].todo, /Círculo Vicioso/);
});

test('si se come una marca, da vuelta un enlace o junta renglones, prueba de nuevo', async () => {
  const malas = [
    (x) => traducido(x).replace(/⟦2⟧/, ''),                // pierde un emoji
    (x) => traducido(x).replace('{{1}}', '{{2}}').replace(/\{\{2\}\}(?!.*\{\{2\}\})/, '{{1}}'), // da vuelta los dos
    (x) => traducido(x),
  ];
  responder = (x, n) => malas[n - 1](x);
  const c = { preguntar: traductor.preguntar, fondo: '' };
  const r = await traductor.traducirTexto('Mirá [esto](https://a.com/b) gente :rai:', c);
  assert.equal(r.texto, 'Look at [this](https://a.com/b) people :rai:');
  assert.equal(pedidos.length, 3);
  assert.deepEqual(pedidos.map((p) => p.semilla), [1, 2, 3]);

  pedidos = [];
  responder = (x, n) => (n === 1 ? traducido(x).replace(/\n/g, ' ') : traducido(x));
  assert.equal((await traductor.traducirTexto('Hola gente\nMuy linda', c)).texto, 'Hello people\nVery nice');
  assert.equal(pedidos.length, 2);
});

test('lo que no sale queda como lo escribieron, renglon por renglon; una negrita perdida no voltea todo el texto', async () => {
  const c = { preguntar: traductor.preguntar, fondo: '' };
  // (nunca devuelve bien la mencion del segundo renglon)
  responder = (x) => traducido(x).replace(/⟦\d⟧|\{\{\d\}\}|\[#\d\]/g, '');
  const r = await traductor.traducirTexto('Hola gente\nGracias @beto\nMuy linda', c);
  assert.equal(r.texto, 'Hello people\nGracias @beto\nVery nice');
  assert.equal(r.faltan, 1);

  responder = (x) => traducido(x).replace(/\*\*/g, '');
  assert.equal((await traductor.traducirTexto('**Hola** gente', c)).texto, 'Hello people');
});

test('un mensaje casi entero sin traducir no se guarda a medias', async () => {
  responder = () => '';
  assert.equal(await traductor.traducir({ ...TEMA, title: '', content: 'Hola gente\nMuy linda' }), null);
  pedidos = [];
  responder = (x, n) => (n <= 3 ? '' : traducido(x));
  assert.equal(await traductor.traducir(TEMA), null, 'sin el titulo tampoco');
});

test('la revision: charla, castellano, largos raros y un modelo pegado', () => {
  const { revisar } = traductor;
  const o = 'Ayer me compré una compu nueva y todavía no sé bien qué hacer con ella, la verdad.';
  assert.equal(revisar(o, 'Yesterday I bought a new computer and I still don\'t know what to do with it, to be honest.'), null);
  assert.equal(revisar(o, ''), 'vacia');
  assert.equal(revisar(o, 'Here is the translation: Yesterday I bought a new computer and I still don\'t know.'), 'charla');
  assert.equal(revisar(o, o), 'idioma');
  assert.equal(revisar(o, 'I bought it.'), 'largo');
  assert.equal(revisar(o, 'This is the same thing. '.repeat(7)), 'pegada');
  assert.equal(revisar('**Hola** gente', 'Hello people'), 'marcas');
  assert.equal(revisar('2 * 3 * 4', '2 * 3 * 4'), null);
});

test('el enfasis que agrega el modelo, afuera; el que ya estaba, queda', async () => {
  const c = { preguntar: traductor.preguntar, fondo: '' }, va = async (o, s) => { pedidos = []; responder = () => s; const r = await traductor.traducirTexto(o, c); return [r.texto, r.faltan, pedidos.length]; };
  assert.deepEqual(await va('ni en pedo me pongo a programar con eso', 'I don\'t think I\'d *ever* start coding with that'), ['I don\'t think I\'d ever start coding with that', 0, 1]);
  assert.deepEqual(await va('es lo mejor que hay, posta', 'it\'s **the best** there is, _for real_'), ['it\'s the best there is, for real', 0, 1]);
  assert.deepEqual(await va('es *muy* lindo', 'it is *very* nice'), ['it is *very* nice', 0, 1]);
  assert.deepEqual(await va('mirá mi_archivo_nuevo.txt', 'look at mi_archivo_nuevo.txt'), ['look at mi_archivo_nuevo.txt', 0, 1]);
  // (una mala palabra tapada con asteriscos no es enfasis: va entera; si no es una de las que conoce, queda el original, nunca sin sus letras)
  assert.deepEqual(await va('a la mierda con esta porqueria', 'f**k this s**t, you a**hole, F***ing thing'), ['fuck this shit, you asshole, Fucking thing', 0, 1]);
  assert.deepEqual(await va('sos un zarpado, che', 'you are a z**bo, man'), ['sos un zarpado, che', 1, 3]);
  assert.deepEqual(await va('el **plan b** es una mierda', 'the **plan b** is s**t'), ['el **plan b** es una mierda', 1, 3]);
  assert.deepEqual(await va('el **plan b** es lindo', 'the **plan b** is nice'), ['the **plan b** is nice', 0, 1]);
});

test('titulos y opciones: sin las comillas ni el punto que agrega el modelo; los que no tienen palabras, igual', async () => {
  const c = { preguntar: traductor.preguntar, fondo: '' };
  responder = (x) => `"${traducido(x)}."`;
  assert.equal(await traductor.traducirCorto('Mi compu nueva', c), 'My computer new');
  pedidos = [];
  assert.equal(await traductor.traducirCorto('17/03/2023', c), '17/03/2023');
  assert.equal(pedidos.length, 0);
});

test('una encuesta: la pregunta y cada opcion, o la original si falta alguna', async () => {
  const e = { h: 'abc', pregunta: '¿Qué tal la compu?', opciones: ['Muy linda', 'Malo'] };
  responder = (x) => traducido(x);
  let r = await traductor.traducir({ ...TEMA, encuesta: e });
  assert.deepEqual(r.encuesta, { h: 'abc', pregunta: '¿What up the computer?', opciones: ['Very nice', 'Bad'] });
  responder = (x) => (x.includes('\n') ? traducido(x).split('\n').slice(0, 2).join('\n') : traducido(x));
  r = await traductor.traducir({ ...TEMA, encuesta: e });
  assert.deepEqual(r.encuesta, e);
});

test('una respuesta se traduce sabiendo de que tema es, con las palabras de aca', async () => {
  responder = (x) => traducido(x);
  await traductor.traducir({ ...TEMA, title: '', content: 'Gracias, una banda de laburo', del: { title: 'Mi compu nueva', content: 'La compré ayer' } });
  assert.match(pedidos[0].todo, /reply to the topic "Mi compu nueva": La compré ayer/);
  assert.match(pedidos[0].todo, /laburo translates to job/);
  assert.match(pedidos[0].todo, /una banda translates to a lot/);
});

test('las palabras de aca: solo las que estan, y sin confundirse', () => {
  assert.deepEqual(traductor.glosario('Tu novia no te mira más. Ah no, cierto'), ['ah no, cierto translates to oh wait, that\'s right']);
  const g = (x) => traductor.glosario(x);
  assert.deepEqual(g('Gordo Numerone'), ['gordo numerone translates to Gordo Numerone'], 'un nombre, no un gordo');
  assert.deepEqual(g('me robó los liyos'), ['liyos translates to rolling papers']);
  assert.deepEqual(g('no podés ser tan olfa con los jefes'), ['olfa translates to suck-up']);
  assert.deepEqual(g('nunca le voy a chupar las medias'), ['chupar las medias translates to suck up to them']);
  assert.deepEqual(g('ahora te defiende el gordo infartado'), ['gordo infartado translates to heart-attack fatso']);
  assert.deepEqual(g('Creo que ni en pedo me pondría a programar'), ['ni en pedo translates to there\'s no way'], 'en el medio de la frase');
  assert.deepEqual(g('¿Pagarías eso? Ni en pedo.'), ['ni en pedo translates to no way'], 'suelto');
  assert.deepEqual(g('Ni a palos, gordo'), ['ni a palos translates to no way']);
  assert.deepEqual(g('El disco es una masa y el tipo un groso'), ['una masa translates to awesome', 'groso translates to legend']);
  assert.deepEqual(g('Hace una banda que no juego'), ['hace una banda translates to for ages'], 'la mas larga, sola');
  assert.deepEqual(g('Lucas subió la foto de una persona con una capa'), [], 'un nombre, "de una" en el medio y una capa no son lunfardo');
  assert.deepEqual(g('De una, me prendo'), ['de una translates to hell yeah', 'me prendo translates to I\'m in']);
  assert.deepEqual(g('Hace una banda que no juego: tengo una banda de laburo'), ['laburo translates to job', 'una banda translates to a lot', 'hace una banda translates to for ages'], 'suelta tambien, las dos');
  assert.deepEqual(g('Terrible post'), ['terrible post translates to awesome post'], 'un elogio');
  assert.deepEqual(g('Es terrible ver eso, separando la paja del trigo'), [], 'tal cual');
  assert.ok(g('laburo guita quilombo birra morfi bondi trucho afano chamuyo fiaca').length <= 8);
});

test('las letras chinas, japonesas y coreanas vuelven como estaban; si se las come, prueba de nuevo', async () => {
  let n = 0;
  responder = (x) => { n++; return n === 1 ? 'zhǎo = look for' : traducido(x).replace('buscar', 'look for'); };
  const ctx = { preguntar: traductor.preguntar, fondo: '' };
  assert.deepEqual(await traductor.traducirTexto('找 zhǎo, buscar', ctx), { texto: '找 zhǎo, look for', total: 1, faltan: 0 });
  assert.equal(n, 2);
  assert.ok(!/找/.test(pedidos[0].todo), 'va tapada');
  responder = () => 'zhǎo = look for';
  assert.equal((await traductor.traducirTexto('找 zhǎo, buscar', ctx)).texto, '找 zhǎo, buscar', 'antes que perderla, como lo escribieron');
});

test('la plata y los numeros: un numero cambiado no pasa', async () => {
  for (const [a, b] of [['50 lucas', '50 mil pesos'], ['Diez lucas', 'Diez mil pesos'], ['una luca', 'mil pesos'], ['3 palos verdes', '3 millones de dólares'], ['100 mangos', '100 pesos'], ['Lucas comió mangos', 'Lucas comió mangos'], ['dos palos de golf', 'dos palos de golf']]) assert.equal(traductor.plata(a), b);
  for (const [a, b, mal] of [['50 lucas', '5 thousand pesos', true], ['50 lucas', '50 thousand pesos', false], ['1.500 pesos', '1,500 pesos', false], ['a las 20:30', 'at 8:30 PM', false], ['a las 20:30', 'at 9:30 PM', true],
    ['el 24/12', 'on December 24', false], ['hace 10 años', 'ten years ago', false], ['los 90', 'the nineties', false], ['en 2023', 'in 2024', true], ['5 amigos', 'five friends', false]]) assert.equal(traductor.numerosMal(a, b), mal, a + ' -> ' + b);
  // Con uno mal entre varios, se pide de nuevo solo ese. Si sigue mal, queda el original
  responder = (x) => traducido(x).replace('50', x.includes('\n') ? '5' : '50');
  let r = await traductor.traducir({ ...TEMA, title: '', content: 'Hola gente\nLa compu 50 mil\nGracias' });
  assert.equal(r.texto, 'Hello people\nThe computer 50 mil\nThanks');
  assert.deepEqual(pedidos.map((p) => p.todo.split('[Source Text]\n').pop()), ['Hola gente\nLa compu 50 mil\nGracias', 'La compu 50 mil']);
  responder = (x) => traducido(x).replace('50', '5');
  r = await traductor.traducir({ ...TEMA, title: '', content: 'Hola gente\nMiren esto\nGracias\nLa compu 50 mil\nMuy linda' });
  assert.equal(r.texto, 'Hello people\nLook at this\nThanks\nLa compu 50 mil\nVery nice');
});

test('una frase corta bien traducida sirve, y una que volvio en castellano no', () => {
  assert.equal(traductor.revisar('El tipo es un groso, un capo total.', 'That guy is a legend, a total legend.'), null);
  assert.equal(traductor.revisar('Mis favoritos deben ser Nadie Nada Nunca, El limonero real y Glosa.', 'My favorites have to be Nadie Nada Nunca, El limonero real, and Glosa.'), null);
  assert.equal(traductor.revisar('El tipo es un groso, un capo total.', 'El tipo es un groso, un capo total.'), 'idioma');
});

test('las categorias conocidas no necesitan al modelo', async () => {
  responder = () => { throw new Error('no habia que preguntar'); };
  assert.deepEqual(await traductor.traducir({ tipo: 'c', id: 9, foro: 'do jueguito', title: 'do jueguito', content: 'videojuegos y juegos de todo tipo' }), { titulo: 'gaming', texto: 'video games and games of every kind' });
  assert.equal(pedidos.length, 0);
});

test('si alguien entra a jugar, corta en el momento', async () => {
  const corte = new AbortController();
  responder = () => new Promise((ok) => { setTimeout(() => corte.abort(), 30); setTimeout(() => ok('tarde'), 400); });
  const antes = Date.now();
  await assert.rejects(traductor.traducir({ ...TEMA, title: '' }, { corte: corte.signal }), /jugando/);
  assert.ok(Date.now() - antes < 300, 'no esperó la respuesta');
  await queCorte(); // el modelo se entera (se corta la conexión)
});

test('si se corta a mitad de uno largo, despues sigue desde ahi', async () => {
  const x = { ...TEMA, title: '', content: ['Hola gente', '/uploads/a.png', 'Muy linda la compu', '/uploads/b.png', 'Gracias'].join('\n') };
  const corte = new AbortController(), hechas = new Map();
  responder = (y) => { if (y !== 'Gracias') return traducido(y); corte.abort(); return new Promise(() => {}); };
  await assert.rejects(traductor.traducir(x, { corte: corte.signal, hechas }), /jugando/);
  pedidos = [];
  responder = (y) => traducido(y);
  const r = await traductor.traducir(x, { hechas });
  assert.equal(r.texto, ['Hello people', '/uploads/a.png', 'Very nice the computer', '/uploads/b.png', 'Thanks'].join('\n'));
  assert.equal(pedidos.length, 1, 'pidió solo lo que faltaba');
});

test('el modelo apagado, una respuesta cortada o rota: avisa, no inventa', async () => {
  await assert.rejects(traductor.preguntar('x', { socket: path.join(DATA, 'no-esta.sock') }));
  responder = () => ({ message: { content: 'Hel' }, finish_reason: 'length' });
  await assert.rejects(traductor.preguntar('x'), /cortado/);
  responder = () => new Promise(() => {});
  await assert.rejects(traductor.preguntar('x', { tope: 60 }), /demasiado/);
});

test('las otras partes de CV Chat (wiki, Marketplace): van primero, con lo que el modelo tiene que saber de cada una', async () => {
  const db = require('../src/database').initDatabase(), t = require('../src/foroTraduccion');
  const ana = db.prepare("INSERT INTO users (username, password_hash) VALUES ('ana', 'x')").run().lastInsertRowid;
  const canal = db.prepare("INSERT INTO channels (name, code, created_by, is_forum, topic) VALUES ('tech', 'abcd1234', ?, 1, 'hard, soft, IA, VR, etc.')").run(ana).lastInsertRowid;
  const tema = db.prepare("INSERT INTO messages (channel_id, user_id, title, content) VALUES (?, ?, 'Mi compu nueva', 'Muy linda la compu')").run(canal, ana).lastInsertRowid;
  const cosas = new Map([[5, { id: 5, title: 'Compu nueva', content: 'Muy linda la compu', fondo: 'This is a classified ad.' }]]);
  const parte = { tipo: 'k', vigentes: () => [...cosas.keys()],
    pendientes: (base) => { const ya = t.leer(base, 'k', [...cosas.keys()]); return [...cosas.values()].filter((x) => (ya.get(x.id) || {}).huella !== t.huellaDe(x)).map((x) => ({ tipo: 'k', id: x.id, tema: 0 })); },
    preparar: (base, { id }) => { const x = cosas.get(id); return { tipo: 'k', id, tema: 0, huella: t.huellaDe(x), editado: null, palabras: 5, ...x, encuesta: null, del: null }; } };
  const de = (tipo) => db.prepare('SELECT id, titulo, texto FROM cv_traducciones WHERE tipo = ?').all(tipo);
  responder = traducido;
  const log = console.log; console.log = () => {};
  try {
    const vuelta = () => traductor.trabajo(() => db, () => [{ id: canal, nombre: 'tech', descripcion: 'hard, soft, IA, VR, etc.' }], () => false, 20, () => [parte])();
    await vuelta();
    assert.deepEqual(de('k'), [{ id: 5, titulo: 'Computer new', texto: 'Very nice the computer' }]);
    assert.deepEqual(de('m').map((x) => x.id), [tema]);
    assert.match(pedidos[0].todo, /This is a classified ad\./);
    assert.ok(!/classified ad/.test(pedidos[pedidos.length - 1].todo), 'lo del foro, con lo del foro');
    // Lo que ya no esta se borra; y si una parte no contesta nada, no se toca
    cosas.set(6, { id: 6, title: 'Compu', content: 'Hola gente' }); cosas.delete(5);
    await vuelta();
    assert.deepEqual(de('k').map((x) => x.id), [6]);
    cosas.clear();
    await vuelta();
    assert.deepEqual(de('k').map((x) => x.id), [6]);
  } finally { console.log = log; db.close(); for (const f of fs.readdirSync(DATA)) if (/\.db/.test(f)) fs.rmSync(path.join(DATA, f), { force: true }); }
});

test('lo que alguien tiene a la vista pasa adelante; y si ya esta mirando otra cosa, eso', async () => {
  const db = require('../src/database').initDatabase(), t = require('../src/foroTraduccion');
  const ana = db.prepare("INSERT INTO users (username, password_hash) VALUES ('ana', 'x')").run().lastInsertRowid;
  const canal = db.prepare("INSERT INTO channels (name, code, created_by, is_forum, topic) VALUES ('tech', 'abcd1234', ?, 1, 'hard, soft, IA, VR, etc.')").run(ana).lastInsertRowid;
  const tema = db.prepare("INSERT INTO messages (channel_id, user_id, title, content) VALUES (?, ?, 'Mi compu nueva', 'Hola')").run(canal, ana).lastInsertRowid;
  const textos = { 1: 'Hola gente', 2: 'Gracias gente', 3: 'Muy linda la compu', 4: 'Malo' }, ids = [1, 2, 3, 4], quieren = new Map();
  let avisos = [], n = 0;
  const pedir = (...l) => { n++; for (const id of l) { quieren.delete(id); quieren.set(id, n); } };
  const parte = { tipo: 'h', vigentes: () => ids, hecho: (x) => avisos.push(x.id), urge: (que = 0) => [...quieren.values()].some((x) => x > que),
    pendientes: (base) => { const ya = t.leer(base, 'h', ids); return [...[...quieren].reverse().map(([id, x]) => ({ tipo: 'h', id, tema: 0, urge: x })), ...ids.filter((id) => !ya.has(id) && !quieren.has(id)).map((id) => ({ tipo: 'h', id, tema: 0, despues: true }))]; },
    preparar: (base, { id }) => { quieren.delete(id); const x = { title: '', content: textos[id] }; return { tipo: 'h', id, tema: 0, huella: t.huellaDe(x), editado: null, palabras: 2, ...x, encuesta: null, del: null, fondo: 'This is from a chat.' }; } };
  const vuelta = (paciencia) => traductor.trabajo(() => db, () => [{ id: canal, nombre: 'tech', descripcion: 'hard, soft, IA, VR, etc.' }], () => false, 20, () => [parte], paciencia)();
  // (una vez, mientras traduce eso, alguien se pone a mirar otra cosa)
  const mientras = (texto, ...l) => { let ya = false; responder = (x) => { if (x !== texto || ya) return traducido(x); ya = true; pedir(...l); return new Promise((ok) => setTimeout(() => ok(traducido(x)), 300)); }; };
  const log = console.log; console.log = () => {};
  try {
    // Un tema del foro a medio hacer: se corta, va lo que se mira, y despues sigue
    mientras('Mi compu nueva', 2, 1);
    await vuelta();
    await queCorte();
    assert.deepEqual(avisos, [1, 2, 3, 4], 'primero los dos que se miran (el ultimo pedido, antes)');
    assert.equal(t.leer(db, 'm', [tema]).get(tema).titulo, 'My computer new');
    assert.ok(pedidos.findIndex((p) => p.todo.endsWith('Gracias gente')) < pedidos.findLastIndex((p) => p.todo.endsWith('Mi compu nueva')));
    // Algo que alguien miraba, y ya mira otra cosa: se termina si falta poco; si va para largo, se corta
    for (const [paciencia, va] of [[10e3, [3, 4]], [0, [4, 3]]]) {
      db.prepare("DELETE FROM cv_traducciones WHERE tipo = 'h' AND id IN (3, 4)").run();
      avisos = []; pedir(3); mientras('Muy linda la compu', 4);
      await vuelta(paciencia);
      assert.deepEqual(avisos, va);
    }
    assert.equal(quieren.size, 0);
  } finally { console.log = log; db.close(); for (const f of fs.readdirSync(DATA)) if (/\.db/.test(f)) fs.rmSync(path.join(DATA, f), { force: true }); }
});

test('el trabajo: categorias, temas y respuestas en orden; frena si hay gente jugando y lo que no sale queda anotado', async () => {
  const db = require('../src/database').initDatabase(), t = require('../src/foroTraduccion');
  const ana = db.prepare("INSERT INTO users (username, password_hash) VALUES ('ana', 'x')").run().lastInsertRowid;
  const canal = db.prepare("INSERT INTO channels (name, code, created_by, is_forum, topic) VALUES ('tech', 'abcd1234', ?, 1, 'hard, soft, IA, VR, etc.')").run(ana).lastInsertRowid;
  const mensaje = (titulo, texto, tema) => db.prepare('INSERT INTO messages (channel_id, user_id, title, content, thread_id) VALUES (?, ?, ?, ?, ?)').run(canal, ana, titulo, texto, tema || null).lastInsertRowid;
  const a = mensaje('Mi compu nueva', 'Muy linda la compu'), b = mensaje(null, 'Gracias gente', a), c = mensaje(null, '/uploads/foto.png', a), d = mensaje(null, 'Malo', a);
  const foros = () => [{ id: canal, nombre: 'tech', descripcion: 'hard, soft, IA, VR, etc.' }];
  const guardados = () => Object.fromEntries(db.prepare("SELECT tipo || id AS k, de, titulo, texto FROM cv_traducciones").all().map((r) => [r.k, r.texto == null ? r.de : [r.titulo, r.texto].filter(Boolean).join(' | ')]));
  let jugando = true;
  const vuelta = traductor.trabajo(() => db, foros, () => jugando, 20);
  const warn = console.warn, log = console.log; console.warn = console.log = () => {};
  try {
    // Con gente jugando: solo la categoria, que no necesita al modelo
    responder = (x) => (x === 'Malo' ? 'Malo malo malo malo malo malo malo malo malo malo' : traducido(x));
    await vuelta();
    assert.equal(pedidos.length, 0);
    assert.deepEqual(guardados(), { ['c' + canal]: 'tech | hardware, software, AI, VR, etc.' });
    // Entran a jugar a mitad de uno: ese no se guarda, y despues se hace
    jugando = false;
    responder = (x) => new Promise((ok) => { jugando = true; setTimeout(() => ok(traducido(x)), 200); });
    await vuelta();
    assert.equal(Object.keys(guardados()).length, 1);
    await queCorte();
    jugando = false; pedidos = [];
    responder = (x) => (x === 'Malo' ? 'Aquí está lo que dice el texto: que la compu es muy mala, dice que no le gusta' : traducido(x));
    await vuelta();
    assert.deepEqual(guardados(), { ['c' + canal]: 'tech | hardware, software, AI, VR, etc.', ['m' + a]: 'My computer new | Very nice the computer', ['m' + b]: 'Thanks people', ['m' + c]: 'nada', ['m' + d]: 'es' });
    assert.deepEqual(t.pendientes(db, foros()), [], 'no queda nada, ni insiste con el que no salió');
    // Todo hecho: no le pregunta mas. Si alguien edita, solo ese
    pedidos = []; await vuelta(); assert.equal(pedidos.length, 0);
    db.prepare("UPDATE messages SET content = 'Gracias', edited_at = '2027-01-01 10:00:00' WHERE id = ?").run(b);
    await vuelta();
    assert.equal(guardados()['m' + b], 'Thanks');
    // Con el modelo apagado no pasa nada
    db.prepare("UPDATE messages SET content = 'Hola', edited_at = '2027-01-01 11:00:00' WHERE id = ?").run(b);
    const antes = process.env.CV_TRADUCTOR_SOCKET; process.env.CV_TRADUCTOR_SOCKET = path.join(DATA, 'no-esta.sock');
    await vuelta();
    process.env.CV_TRADUCTOR_SOCKET = antes;
    assert.equal(guardados()['m' + b], 'Thanks');
  } finally { console.warn = warn; console.log = log; db.close(); }
});

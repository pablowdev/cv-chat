// La economía del club, en vivo (el panel /puente/economia, web/economia.*), para todas las cuentas. Lo pidió el dueño el
// 9/12/2026: "un panel público para todos los usuarios, en tiempo real, sin que comprometa la seguridad o cualquier abuso
// que se pueda hacer sobre la economía, que tenga en cuenta todos los estudios y teorías de cómo se cuida una economía".
// Desde acá salen también la versión chica sin cuenta (circulovicioso.club/economia), "tu semana" (el panel de CV Coins de
// cada uno: monedas.js mias) y lo que usan el informe del mes (economia-informe.js) y las alertas de ganancias raras
// (admin-pendientes.js).
//
// Lo que muestra, con lo que se usa para cuidar una economía virtual: las "canillas" que crean monedas contra los
// "desagües" que las sacan (Castronova; Lehdonvirta y Castronova, Virtual Economies); los informes económicos mensuales de
// EVE Online; la teoría cuantitativa del dinero (cuánto hay y cuántas veces circula); la desigualdad con el índice de Gini
// y la curva de Lorenz; y una regla monetaria fija y pública (el regulador, regulador.js):
//  - el semáforo (la misma regla del regulador), cuánto hay, cuánto se creó y se gastó hoy y en 7 días, cuánto crece por
//    semana y qué parte de lo que hay se gasta por semana;
//  - la última hora en bloques de 5 minutos y lo que pasó, agrupado y sin nombres;
//  - de dónde salen y en qué se gastan (24 horas, 7 y 30 días);
//  - el poder de compra: cuántas semanas de actividad típica cuesta una canasta fija del club, semana a semana;
//  - cómo se reparten: la cuenta del medio, cuánto tiene el 10% con más, Gini y la curva de Lorenz;
//  - el regulador (solo lo que ya decidió) y 90 días de historia.
// Cuidados, para que nadie saque ventaja ni pueda saber nada de otra persona (y la ley de Goodhart: lo que se puede
// "jugar" no se publica):
//  - solo totales: un renglón de menos de 5 cuentas distintas no se muestra solo (se suma a "Otros"); con menos de 50
//    cuentas no se muestra el reparto por partes;
//  - lo "en vivo" va en bloques de 5 minutos y con 5 minutos de demora; un tipo de movimiento aparece en "lo que pasó"
//    solo con 3 o más, de 2 o más cuentas;
//  - del regulador nunca lo que haría (alguien se adelantaría a un recorte); sin topes diarios ni señales antitrampas;
//  - se calcula a lo sumo una vez por minuto para todos (lo lento, cada 10; la versión sin cuenta, cada 5) y cada cuenta
//    puede pedirlo hasta 30 veces por minuto. Solo se mira: nada de acá mueve monedas.
// Lo que hace un administrador a mano (origen 'admin': correcciones) no es parte de la economía y no se cuenta; las
// devoluciones se descuentan de lo gastado (no son monedas nuevas).
//   GET /puente/api/economia            el panel (con sesión; los invitados no)
//   GET /puente/api/economia/resumen    los números grandes, sin sesión (la web, con CORS para circulovicioso.club)

const MIN = 60e3, HORA = 3600e3, DIA = 864e5, SEMANA = 7 * DIA, AR = -3 * HORA, BLOQUE = 5 * MIN;
const K = 5;
const WEB = /^https:\/\/(www\.)?circulovicioso\.club$/;

// De dónde salen, por lugar (el origen del movimiento)
const LUGARES = {
  chat: 'Charlando en CV Chat', juegos: 'Juegos', capa2: 'Capa 2', hotel: 'CV Hotel', foro: 'CV Foro', mercado: 'Marketplace',
  sistema: 'Bienvenidas y primeros pasos',
};
// En qué se gastan, por lo que se compra (el tipo del movimiento); una devolución descuenta de lo suyo
function gastoDe(tipo, origen) {
  const t = String(tipo || '');
  if (t.startsWith('capa2-')) {
    const k = t.slice(6);
    return 'Capa 2: ' + ({ propiedad: 'propiedades', armeria: 'armería', concesionaria: 'autos', taller: 'taller', multa: 'multas',
      ropa: 'ropa', boleto: 'boletos', comida: 'comida' }[k] || 'otras compras');
  }
  if (t === 'hotel-compra' || t === 'hotel-devolucion') return 'CV Hotel: muebles';
  if (t === 'hotel-pintura') return 'CV Hotel: pintura';
  if (t.startsWith('hotel')) return 'CV Hotel: otras compras';
  if (t === 'cvclub' || t === 'cvclub-regalo') return 'CV Club';
  if (t === 'color-semana' || t === 'color-semana-regalo' || t === 'color-regalo') return 'Color del nombre';
  if (t === 'torneo-inscripcion' || t === 'torneo-devolucion') return 'Inscripción a torneos';
  if (t === 'mercado-destacar') return 'Destacar en el Marketplace';
  if (t === 'meta-aporte' || t === 'meta-devolucion') return 'Metas del club';
  if (/pegatina|emoji/.test(t) || t === 'club-devolucion') return 'Emojis y pegatinas para todos';
  return LUGARES[origen] && origen !== 'sistema' ? LUGARES[origen] + ': otras compras' : 'Otras compras';
}
const esDevolucion = (t) => String(t || '').includes('devolucion');
// Lo que pasó en la última hora: los tipos que se cuentan, agrupados (sin nombres)
function grupoDe(tipo) {
  const t = String(tipo || '');
  if (t === 'hotel-compra') return ['hotel', 'compras en CV Hotel'];
  if (t === 'capa2-propiedad') return ['propiedad', 'propiedades compradas en Capa 2'];
  if (/^capa2-(armeria|concesionaria|taller|ropa|comida|boleto)$/.test(t)) return ['capa2c', 'compras en Capa 2'];
  if (/^capa2-(renta|taxi|reparto|colectivo|carrera|evento|encontrada|varios)$/.test(t)) return ['capa2t', 'pagos por trabajar en Capa 2'];
  if (t === 'cvclub' || t === 'cvclub-regalo') return ['cvclub', 'pagos de CV Club'];
  if (t.startsWith('color-semana') || t === 'color-regalo') return ['color', 'colores de nombre'];
  if (t === 'mercado-destacar') return ['destacar', 'publicaciones destacadas en el Marketplace'];
  if (t === 'torneo-inscripcion') return ['torneo', 'inscripciones al torneo'];
  if (t === 'meta-aporte') return ['meta', 'aportes a las Metas del club'];
  if (/pegatina|emoji/.test(t)) return ['emoji', 'emojis y pegatinas nuevos para todos'];
  if (t === 'dia-activo') return ['dia', 'días activos'];
  if (/^(partida|partida-ganada|compu|compu-ganada|desafio)$/.test(t)) return ['partida', 'partidas con premio'];
  if (/^foro-(tema|respuesta|respondido|megusta)$/.test(t)) return ['foro', 'pagos por escribir en el foro'];
  return null;
}
// La canasta del club: cosas que cualquiera compra, con el precio del último cobro de cada una (si nunca se cobró, el de hoy)
const CANASTA = [['cvclub', 'CV Club por 30 días', 200], ['color-semana', 'Color del nombre por 7 días', 40],
  ['mercado-destacar', 'Destacar una publicación', 30], ['torneo-inscripcion', 'Anotarse a un torneo', 20], ['club-emoji', 'Un emoji para todos', 50]];

let db = null;
const reg = () => require('./regulador.js');
const fechaDe = (ms) => new Date(ms + AR).toISOString().slice(0, 10);
const inicioDiaAR = (ms) => Math.floor((ms + AR) / DIA) * DIA - AR;
function lunesDe(ms) {
  const d = new Date(ms + AR);
  const dia = (d.getUTCDay() + 6) % 7;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dia) - AR;
}
const mediana = (a) => (a.length ? a[Math.floor((a.length - 1) / 2)] : 0);

// Creadas y gastadas entre dos momentos (sin lo de un administrador; las devoluciones descuentan de lo gastado), con los
// renglones de dónde salen y en qué se gastan (un renglón de menos de K cuentas va a "Otros")
function flujo(desde, hasta) {
  const filas = db.prepare(`SELECT origen, tipo, user_id, delta FROM puente_monedas_mov WHERE t >= ? AND t < ? AND origen != 'admin'`).all(desde, hasta);
  let creadas = 0, gastadas = 0;
  const salen = new Map(), van = new Map();
  const sumar = (m, k, n, u) => { const x = m.get(k) || { n: 0, cuentas: new Set() }; x.n += n; if (u != null) x.cuentas.add(u); m.set(k, x); };
  for (const f of filas) {
    if (f.delta > 0 && esDevolucion(f.tipo)) { gastadas -= f.delta; sumar(van, gastoDe(f.tipo, f.origen), -f.delta, null); }
    else if (f.delta > 0) { creadas += f.delta; sumar(salen, LUGARES[f.origen] || 'Otros', f.delta, f.user_id); }
    else if (f.delta < 0) { gastadas += -f.delta; sumar(van, gastoDe(f.tipo, f.origen), -f.delta, f.user_id); }
  }
  const lista = (m) => {
    const out = []; let otros = 0;
    for (const [nombre, x] of m) { if (x.n <= 0) continue; if (x.cuentas.size >= K) out.push({ nombre, n: x.n }); else otros += x.n; }
    out.sort((a, b) => b.n - a.n);
    if (otros > 0) out.push({ nombre: 'Otros', n: otros });
    return out;
  };
  return { creadas, gastadas: Math.max(0, gastadas), salen: lista(salen), van: lista(van), cuentas: new Set(filas.map((f) => f.user_id)).size };
}

// Cuánto hay y cómo se reparte (las cuentas, sin invitados)
function saldosOrdenados() {
  return db.prepare(`SELECT m.saldo FROM puente_monedas m JOIN users u ON u.id = m.user_id WHERE COALESCE(u.is_guest, 0) = 0 ORDER BY m.saldo`).all().map((r) => Math.max(0, r.saldo));
}
function reparto(saldos) {
  const n = saldos.length, total = saldos.reduce((s, x) => s + x, 0);
  if (n < 50 || total <= 0) return { cuentas: n, mediana: mediana(saldos), gini: null, lorenz: null, top10: null };
  let ponderada = 0;
  saldos.forEach((x, i) => { ponderada += (i + 1) * x; });
  const gini = (2 * ponderada) / (n * total) - (n + 1) / n;
  const lorenz = [[0, 0]];
  let acum = 0, i = 0;
  for (let d = 1; d <= 10; d++) {
    const hasta = Math.round((n * d) / 10);
    while (i < hasta) acum += saldos[i++];
    lorenz.push([d / 10, Math.round((acum / total) * 1000) / 1000]);
  }
  const diez = Math.max(1, Math.round(n / 10));
  const top10 = saldos.slice(-diez).reduce((s, x) => s + x, 0) / total;
  return { cuentas: n, mediana: mediana(saldos), gini: Math.round(gini * 100) / 100, lorenz, top10: Math.round(top10 * 1000) / 10 };
}

// Lo que gana cada cuenta por su actividad (sin bienvenidas, primeros pasos, premios ni devoluciones: lo que el regulador
// regula) entre dos momentos
function ganadoPorCuenta(desde, hasta) {
  const R = reg(), por = new Map();
  for (const f of db.prepare(`SELECT user_id, origen, tipo, SUM(delta) AS s FROM puente_monedas_mov WHERE t >= ? AND t < ? AND delta > 0 GROUP BY user_id, origen, tipo`).all(desde, hasta)) {
    if (!R.LUGARES.includes(f.origen) || R.exento(f.tipo)) continue;
    por.set(f.user_id, (por.get(f.user_id) || 0) + f.s);
  }
  return por;
}

// El poder de compra: la canasta y, para cada semana desde que hay CV Coins, cuántas semanas de actividad típica (lo que
// gana la cuenta del medio de las que ganaron algo) cuesta
function canasta() {
  const items = CANASTA.map(([tipo, nombre, def]) => {
    const r = db.prepare('SELECT -delta AS p FROM puente_monedas_mov WHERE tipo = ? AND delta < 0 ORDER BY id DESC LIMIT 1').get(tipo);
    return { nombre, precio: r && r.p > 0 ? r.p : def };
  });
  const total = items.reduce((s, x) => s + x.precio, 0);
  const primero = (db.prepare('SELECT MIN(t) AS t FROM puente_monedas_mov').get() || {}).t;
  const semanas = [];
  if (primero) {
    const hoy = lunesDe(Date.now());
    for (let l = Math.max(lunesDe(primero), hoy - 11 * SEMANA); l < hoy; l += SEMANA) {
      const g = [...ganadoPorCuenta(l, l + SEMANA).values()].sort((a, b) => a - b);
      if (g.length < K) continue;
      const tipico = mediana(g);
      semanas.push({ desde: l, ingreso: tipico, semanas: tipico > 0 ? Math.round((total / tipico) * 10) / 10 : null });
    }
  }
  return { items, total, semanas };
}

// 90 días: lo creado y lo gastado de cada día, y cuánto había al terminar el día (desde el primer día con CV Coins)
function historia(total) {
  const hoy = inicioDiaAR(Date.now()), desde = hoy - 89 * DIA;
  const filas = db.prepare(`SELECT t, origen, tipo, delta FROM puente_monedas_mov WHERE t >= ?`).all(desde);
  const dias = new Map();
  for (let d = desde; d <= hoy; d += DIA) dias.set(d, { dia: fechaDe(d), creadas: 0, gastadas: 0, neto: 0, hay: false });
  for (const f of filas) {
    const x = dias.get(inicioDiaAR(f.t));
    if (!x) continue;
    x.neto += f.delta; x.hay = true;
    if (f.origen === 'admin') continue;
    if (f.delta > 0 && esDevolucion(f.tipo)) x.gastadas -= f.delta;
    else if (f.delta > 0) x.creadas += f.delta;
    else x.gastadas += -f.delta;
  }
  const lista = [...dias.values()];
  let circ = total;
  for (let i = lista.length - 1; i >= 0; i--) { lista[i].circulacion = circ; circ -= lista[i].neto; }
  const primero = lista.findIndex((x) => x.hay);
  return (primero < 0 ? [] : lista.slice(primero)).map((x) => ({ dia: x.dia, creadas: x.creadas, gastadas: Math.max(0, x.gastadas), circulacion: Math.max(0, x.circulacion) }));
}

// La última hora, en bloques de 5 minutos y con 5 minutos de demora, y lo que pasó (agrupado: 3 o más de 2 o más cuentas)
function enVivo() {
  const hasta = Math.floor((Date.now() - BLOQUE) / BLOQUE) * BLOQUE, desde = hasta - 12 * BLOQUE;
  const filas = db.prepare(`SELECT t, origen, tipo, user_id, delta FROM puente_monedas_mov WHERE t >= ? AND t < ? AND origen != 'admin'`).all(desde, hasta);
  const bloques = [];
  for (let b = desde; b < hasta; b += BLOQUE) bloques.push({ t: b, creadas: 0, gastadas: 0 });
  const grupos = new Map();
  for (const f of filas) {
    const x = bloques[Math.floor((f.t - desde) / BLOQUE)];
    if (x) { if (f.delta > 0 && esDevolucion(f.tipo)) x.gastadas -= f.delta; else if (f.delta > 0) x.creadas += f.delta; else x.gastadas += -f.delta; }
    const g = grupoDe(f.tipo);
    if (!g) continue;
    const y = grupos.get(g[0]) || { texto: g[1], n: 0, cuentas: new Set() };
    y.n++; y.cuentas.add(f.user_id); grupos.set(g[0], y);
  }
  for (const b of bloques) b.gastadas = Math.max(0, b.gastadas);
  const paso = [...grupos.values()].filter((y) => y.n >= 3 && y.cuentas.size >= 2).sort((a, b) => b.n - a.n).map((y) => ({ texto: y.texto, n: y.n }));
  return { desde, hasta, bloques, paso };
}

// El semáforo: la regla del regulador (verde), un margen (amarillo) y lo demás (rojo)
function salud() {
  let m = null;
  try { m = reg().medir(Date.now()); } catch { m = null; }
  if (!m) return null;
  const R = reg().REGLAS;
  const color = m.sano ? 'verde' : (m.crece <= R.creceMax * 2 || m.gasto >= 30) ? 'amarillo' : 'rojo';
  const r1 = (x) => Math.round(x * 10) / 10;
  return { color, sano: m.sano, crece: r1(m.crece), gasto: r1(m.gasto), semanas: R.semanas, creceMax: R.creceMax, gastoMin: R.gastoMin };
}

// ── Lo que se arma, guardado: lo rápido un minuto, lo lento diez ──
let rapido = null, lento = null, resumenCache = null;
function datos() {
  const ahora = Date.now();
  if (!lento || ahora - lento.en > 10 * MIN) {
    const saldos = saldosOrdenados();
    const total = saldos.reduce((s, x) => s + x, 0);
    lento = { en: ahora, d: { reparto: reparto(saldos), canasta: canasta(), historia: historia(total), dias30: flujo(ahora - 30 * DIA, ahora) } };
  }
  if (!rapido || ahora - rapido.en > MIN) {
    const saldos = saldosOrdenados();
    const total = saldos.reduce((s, x) => s + x, 0);
    const semana = flujo(ahora - 7 * DIA, ahora);
    let regulador = null;
    try { regulador = reg().publico(); } catch { regulador = null; }
    rapido = { en: ahora, d: {
      total, cuentas: saldos.filter((x) => x > 0).length, hoy: flujo(inicioDiaAR(ahora), ahora), dia: flujo(ahora - DIA, ahora), semana,
      velocidad: total > 0 ? Math.round((semana.gastadas / total) * 1000) / 10 : 0, salud: salud(), vivo: enVivo(), regulador,
    } };
  }
  const r = rapido.d, l = lento.d;
  const corta = (f) => ({ creadas: f.creadas, gastadas: f.gastadas, salen: f.salen, van: f.van });
  return {
    actualizado: rapido.en, total: r.total, cuentas: r.cuentas, salud: r.salud, velocidad: r.velocidad, regulador: r.regulador,
    hoy: { creadas: r.hoy.creadas, gastadas: r.hoy.gastadas }, vivo: r.vivo,
    flujos: { '24h': corta(r.dia), '7d': corta(r.semana), '30d': corta(l.dias30) },
    reparto: l.reparto, canasta: l.canasta, historia: l.historia,
  };
}
// Los números grandes, para la web sin cuenta
function resumen() {
  if (resumenCache && Date.now() - resumenCache.en < 5 * MIN) return resumenCache.d;
  const d = datos();
  resumenCache = { en: Date.now(), d: {
    actualizado: d.actualizado, total: d.total, cuentas: d.cuentas, salud: d.salud ? { color: d.salud.color, sano: d.salud.sano } : null,
    semana: { creadas: d.flujos['7d'].creadas, gastadas: d.flujos['7d'].gastadas }, regulador: d.regulador ? d.regulador.estado : null,
  } };
  return resumenCache.d;
}

// "Tu semana" (monedas.js mias, solo para quien lo pide): lo que ganó por su actividad y gastó en 7 días, y a cuántas de
// las cuentas que ganaron algo superó (la lista de lo ganado por cuenta se guarda 10 minutos; no dice de quién es nada)
let distrib = null;
function tuSemana(uid) {
  const ahora = Date.now();
  if (!distrib || ahora - distrib.en > 10 * MIN) {
    const ganados = [...ganadoPorCuenta(ahora - 7 * DIA, ahora).values()].sort((a, b) => a - b);
    distrib = { en: ahora, ganados };
  }
  const g = distrib.ganados;
  // (lo de la cuenta, con su indice: no se recorre la semana de todos en cada pedido)
  const R = reg();
  let mio = 0;
  for (const f of db.prepare(`SELECT origen, tipo, SUM(delta) AS s FROM puente_monedas_mov WHERE user_id = ? AND t >= ? AND delta > 0 GROUP BY origen, tipo`).all(Number(uid), ahora - 7 * DIA)) {
    if (R.LUGARES.includes(f.origen) && !R.exento(f.tipo)) mio += f.s;
  }
  const filas = db.prepare(`SELECT tipo, delta FROM puente_monedas_mov WHERE user_id = ? AND t >= ? AND origen != 'admin'`).all(Number(uid), ahora - 7 * DIA);
  let gastado = 0;
  for (const f of filas) { if (f.delta < 0) gastado += -f.delta; else if (esDevolucion(f.tipo)) gastado -= f.delta; }
  let menos = 0, lo = 0, hi = g.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (g[mid] < mio) lo = mid + 1; else hi = mid; }
  menos = lo;
  return { ganado: mio, gastado: Math.max(0, gastado), mediana: mediana(g), personas: g.length,
    superaA: mio > 0 && g.length >= K ? Math.round((menos / g.length) * 100) : null };
}

// Para Admin → Pendientes (admin-pendientes.js): cuentas con ganancias raras en los últimos 7 días. En un lugar, más de 5
// veces lo que gana el 10% de arriba ahí (y al menos 300), o cuentas de menos de 7 días que ya ganaron 200 o más por su
// actividad. Solo avisa: nunca saca nada (lo ganado limpio no se quita).
function rarezas() {
  const ahora = Date.now(), R = reg();
  const por = new Map(); // origen -> Map(uid -> ganado)
  for (const f of db.prepare(`SELECT user_id, origen, tipo, SUM(delta) AS s FROM puente_monedas_mov WHERE t >= ? AND delta > 0 GROUP BY user_id, origen, tipo`).all(ahora - 7 * DIA)) {
    if (!R.LUGARES.includes(f.origen) || R.exento(f.tipo)) continue;
    const m = por.get(f.origen) || new Map(); m.set(f.user_id, (m.get(f.user_id) || 0) + f.s); por.set(f.origen, m);
  }
  const out = new Map();
  const anotar = (uid, x) => { const prev = out.get(uid); if (!prev || x.ganado > prev.ganado) out.set(uid, x); };
  const totales = new Map();
  for (const [origen, m] of por) {
    const a = [...m.values()].sort((x, y) => x - y);
    const p90 = a[Math.min(a.length - 1, Math.floor(0.9 * a.length))] || 0;
    const tope = Math.max(300, 5 * p90);
    for (const [uid, n] of m) {
      totales.set(uid, (totales.get(uid) || 0) + n);
      if (a.length >= K && n > tope) anotar(uid, { uid, lugar: LUGARES[origen] || origen, ganado: n, motivo: `Ganó ${n.toLocaleString('es-AR')} CV Coins en 7 días ${origen === 'chat' ? 'charlando' : 'en ' + (LUGARES[origen] || origen)}: más de 5 veces lo que gana el 10% que más gana ahí (${p90.toLocaleString('es-AR')}).` });
    }
  }
  const sqlMs = (s) => { const t = String(s || ''); const ms = Date.parse(t.includes('T') || /[zZ]$/.test(t) ? t : t.replace(' ', 'T') + 'Z'); return Number.isFinite(ms) ? ms : null; };
  for (const [uid, n] of totales) {
    if (n < 200) continue;
    const u = db.prepare('SELECT created_at FROM users WHERE id = ?').get(uid);
    const creada = u && sqlMs(u.created_at);
    if (creada && ahora - creada < 7 * DIA) anotar(uid, { uid, lugar: 'Cuenta nueva', ganado: n, motivo: `La cuenta tiene menos de 7 días y ya ganó ${n.toLocaleString('es-AR')} CV Coins por su actividad.` });
  }
  const lista = [...out.values()].sort((a, b) => b.ganado - a.ganado).slice(0, 30);
  const nombre = db.prepare('SELECT username, COALESCE(display_name, username) AS nombre FROM users WHERE id = ?');
  return lista.map((x) => ({ ...x, ...(nombre.get(x.uid) || { username: '?', nombre: '?' }) }));
}

// Cada cuenta, hasta 30 pedidos por minuto
const pedidos = new Map();
function demasiados(uid) {
  const ahora = Date.now(), x = pedidos.get(uid);
  if (!x || ahora - x.desde > MIN) { pedidos.set(uid, { desde: ahora, n: 1 }); if (pedidos.size > 5000) pedidos.clear(); return false; }
  x.n++;
  return x.n > 30;
}

function usar(base) { if (!db && base) db = base; }
async function handle(req, res, p, u, { db: base, sessionUser, json }) {
  if (p !== '/puente/api/economia' && p !== '/puente/api/economia/resumen') return false;
  usar(base);
  if (req.method === 'OPTIONS' && p === '/puente/api/economia/resumen') {
    const o = String(req.headers.origin || '');
    if (WEB.test(o)) { res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Vary', 'Origin'); res.setHeader('Access-Control-Allow-Methods', 'GET'); }
    res.statusCode = 204; return res.end();
  }
  if (req.method !== 'GET') return json(res, 405, { error: 'metodo' });
  if (p === '/puente/api/economia/resumen') {
    const o = String(req.headers.origin || '');
    if (WEB.test(o)) { res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Vary', 'Origin'); }
    res.setHeader('Cache-Control', 'public, max-age=60');
    try { return json(res, 200, resumen()); } catch { return json(res, 503, { error: 'No se pudo armar. Probá de nuevo en un rato.' }); }
  }
  const user = sessionUser(req);
  if (!user) return json(res, 401, { error: 'sin sesion' });
  const yo = db.prepare('SELECT COALESCE(is_guest, 0) AS g FROM users WHERE id = ?').get(user.id);
  if (!yo || yo.g) return json(res, 403, { error: 'Para ver la economía del club hace falta una cuenta.' });
  if (demasiados(user.id)) return json(res, 429, { error: 'Muchos pedidos seguidos: esperá un minuto.' });
  res.setHeader('Cache-Control', 'no-store');
  try { return json(res, 200, datos()); } catch (err) { return json(res, 500, { error: 'No se pudo armar. Probá de nuevo en un rato.' }); }
}

module.exports = { handle, tuSemana, rarezas, datos, usar, flujo, reparto, saldosOrdenados, _test: { flujo, reparto, canasta, historia, enVivo, salud, gastoDe, grupoDe, lunesDe, usar: (d) => { db = d; } } };

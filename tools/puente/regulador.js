// El regulador de las CV Coins: el motor automatico que pidio el dueño (18/11/2026: "que aprenda solo, que yo no tenga
// que aprobar nada, y que mover los precios casi nunca sea la respuesta") y que aprobo tal cual el 9/12/2026 ("ok si
// armalo asi"). Cada lunes mira las ultimas 4 semanas y, si se crean muchas mas CV Coins de las que se gastan, baja un
// poco lo que paga el lugar que mas crea; cuando vuelve a estar sano, lo sube de nuevo.
//
//  - Lo que mira (sin las bienvenidas, los primeros pasos, las conversiones ni las correcciones de un administrador):
//    cuantas se crearon y cuantas se gastaron por semana, y cuanto crece el total.
//  - Esta sano si el total crece 3% por semana o menos, o si se gasta al menos la mitad de lo que se crea.
//  - Si no esta sano: lo que paga el lugar que mas crea (de los que hacen mas de un cuarto de lo creado) baja 10%, nunca
//    por debajo del 60%. Si esta sano dos semanas seguidas, lo que esta por debajo del 100% sube 10%.
//  - Lo unico que toca es cuanto paga cada lugar (charla, juegos, Capa 2, CV Hotel, foro, Marketplace): se aplica en
//    monedas.dar() a cada pago nuevo (ajustar). Nunca toca precios, saldos ni lo ya ganado, ni las bienvenidas, los
//    primeros pasos, los premios, las devoluciones, las regalias ni las ventas de Capa 2.
//  - Las primeras 2 semanas solo mira: anota lo que haria, sin cambiar nada. Despues ajusta solo. Un interruptor en
//    Admin → Economía → Regulador lo apaga (todo se paga al 100%) y lo vuelve a prender.
//  - Cada decision queda con sus numeros y su motivo (frases fijas, no una IA): en Admin → Economía y, la ultima, en la
//    pagina publica de la economia (economia-publica.js).
//   GET  /puente/api/admin/monedas/regulador   el estado, como esta hoy y las ultimas decisiones (administradores)
//   POST /puente/api/admin/monedas/regulador   { modo: 'prendido' | 'apagado' }

const DIA = 864e5, SEMANA = 7 * DIA, AR = -3 * 3600e3;
const LUGARES = ['chat', 'juegos', 'capa2', 'hotel', 'foro', 'mercado'];
// "lo que se gana ..."
const DONDE = { chat: 'charlando', juegos: 'en los juegos', capa2: 'en Capa 2', hotel: 'en CV Hotel', foro: 'en el foro', mercado: 'en el Marketplace' };
// Lo que nunca toca: lo que se da una sola vez, los premios, las devoluciones, lo que paga otra persona (regalias) y las
// ventas de Capa 2 (devuelven lo que se pago)
const EXENTOS = new Set(['bienvenida', 'primer-paso', 'correccion', 'capa2-venta', 'hotel-regalia', 'podio', 'torneo-premio',
  'ranking-primero', 'cs16-semana', 'hanzi-semana', 'hotel-aprobacion', 'foro-articulo', 'foro-destacado']);
const exento = (tipo) => { const t = String(tipo || ''); return EXENTOS.has(t) || t.startsWith('conversion') || t.includes('devolucion'); };
const REGLAS = { paso: 0.1, piso: 0.6, creceMax: 3, gastoMin: 50, parteMin: 25, semanas: 4, mirandoDias: 14 };

let db = null, log = () => {}, warn = () => {};
let estado = null; // { modo, inicio, mult, sanas, ultima }

const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('es-AR');
const pct = (x) => (Math.round(x * 10) / 10).toLocaleString('es-AR');
const redondeo = (x) => Math.round(x * 10) / 10;
// El lunes a las 0 (hora de Argentina) de la semana de un momento
function lunesDe(ms) {
  const d = new Date(ms + AR);
  const dia = (d.getUTCDay() + 6) % 7;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dia) - AR;
}
const fechaDe = (ms) => new Date(ms + AR).toISOString().slice(0, 10);

function leer(k, def) {
  const r = db.prepare('SELECT valor FROM puente_regulador WHERE clave = ?').get(k);
  if (!r) return def;
  try { return JSON.parse(r.valor); } catch { return def; }
}
function poner(k, v) {
  db.prepare('INSERT INTO puente_regulador (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor').run(k, JSON.stringify(v));
}
function cargar() {
  const mult = {};
  const guardados = leer('mult', {}) || {};
  for (const l of LUGARES) { const m = Number(guardados[l]); mult[l] = m >= REGLAS.piso && m <= 1 ? m : 1; }
  estado = { modo: leer('modo', 'prendido') === 'apagado' ? 'apagado' : 'prendido', inicio: Number(leer('inicio', Date.now())), mult,
    sanas: Number(leer('sanas', 0)) || 0, ultima: Number(leer('ultima', 0)) || 0 };
}
// mirando (las primeras 2 semanas), ajustando o apagado
function efectivo(ahora = Date.now()) {
  if (!estado) return 'apagado';
  if (estado.modo === 'apagado') return 'apagado';
  return ahora < estado.inicio + REGLAS.mirandoDias * DIA ? 'mirando' : 'ajustando';
}

// Lo que se paga de verdad: lo pedido, por lo que paga ese lugar ahora (monedas.dar, con cada pago nuevo)
function ajustar(n, o = {}) {
  if (!estado || efectivo() !== 'ajustando') return n;
  if (!LUGARES.includes(o.origen) || exento(o.tipo)) return n;
  const m = estado.mult[o.origen];
  if (!(m < 1)) return n;
  return Math.max(1, Math.round(n * m));
}

// Las ultimas 4 semanas hasta "hasta": cuantas se crearon (sin lo que no cuenta) y se gastaron, por lugar, y el total
function medir(hasta) {
  const desde = hasta - REGLAS.semanas * SEMANA;
  const filas = db.prepare(`SELECT origen, tipo, SUM(CASE WHEN delta > 0 THEN delta ELSE 0 END) AS mas, SUM(CASE WHEN delta < 0 THEN -delta ELSE 0 END) AS menos
    FROM puente_monedas_mov WHERE t >= ? AND t < ? AND origen != 'admin' GROUP BY origen, tipo`).all(desde, hasta);
  let creadas = 0, gastadas = 0;
  const porLugar = {};
  for (const l of LUGARES) porLugar[l] = 0;
  for (const f of filas) {
    if (f.mas > 0 && LUGARES.includes(f.origen) && !exento(f.tipo)) { creadas += f.mas; porLugar[f.origen] += f.mas; }
    gastadas += f.menos || 0;
  }
  const total = Number((db.prepare(`SELECT SUM(m.saldo) AS s FROM puente_monedas m JOIN users u ON u.id = m.user_id WHERE COALESCE(u.is_guest, 0) = 0`).get() || {}).s || 0);
  const semC = creadas / REGLAS.semanas, semG = gastadas / REGLAS.semanas;
  const crece = total > 0 ? ((semC - semG) / total) * 100 : 0;
  const gasto = creadas > 0 ? (gastadas / creadas) * 100 : 100;
  const partes = {};
  for (const l of LUGARES) partes[l] = creadas > 0 ? (porLugar[l] / creadas) * 100 : 0;
  return { desde, hasta, creadas, gastadas, semC, semG, total, crece, gasto, porLugar, partes, sano: crece <= REGLAS.creceMax || gasto >= REGLAS.gastoMin };
}

// Que haria con esos numeros (sin cambiar nada): { decision, lugares, mult, sanas, motivo }
function pensar(med, mult, sanas) {
  const nuevo = { ...mult };
  const numeros = `se crearon ${fmt(med.semC)} CV Coins por semana y se gastaron ${fmt(med.semG)} (${pct(med.gasto)}%); el total crece ${pct(med.crece)}% por semana`;
  if (!med.sano) {
    const orden = LUGARES.filter((l) => med.porLugar[l] > 0).sort((a, b) => med.porLugar[b] - med.porLugar[a]);
    const grandes = orden.filter((l) => med.partes[l] > REGLAS.parteMin);
    const elegido = grandes.find((l) => nuevo[l] > REGLAS.piso + 1e-9);
    if (elegido) {
      nuevo[elegido] = Math.max(REGLAS.piso, redondeo(nuevo[elegido] - REGLAS.paso));
      return { decision: 'bajar', lugares: [elegido], mult: nuevo, sanas: 0,
        motivo: `Las últimas ${REGLAS.semanas} semanas ${numeros}. Lo que más crea es lo que se gana ${DONDE[elegido]} (${pct(med.partes[elegido])}%): pasa al ${Math.round(nuevo[elegido] * 100)}%.` };
    }
    return { decision: 'nada', lugares: [], mult: nuevo, sanas: 0,
      motivo: `Las últimas ${REGLAS.semanas} semanas ${numeros}. ` + (grandes.length
        ? `Lo que más crea ya está en el piso (${Math.round(REGLAS.piso * 100)}%): faltan cosas en qué gastar.`
        : 'Ningún lugar crea más de un cuarto del total: no se toca nada.') };
  }
  const n = sanas + 1;
  const bajos = LUGARES.filter((l) => nuevo[l] < 1);
  if (n >= 2 && bajos.length) {
    for (const l of bajos) nuevo[l] = Math.min(1, redondeo(nuevo[l] + REGLAS.paso));
    return { decision: 'subir', lugares: bajos, mult: nuevo, sanas: 0,
      motivo: `Dos semanas sanas seguidas (${numeros}): ` + bajos.map((l) => `lo que se gana ${DONDE[l]} vuelve al ${Math.round(nuevo[l] * 100)}%`).join(', ') + '.' };
  }
  return { decision: 'nada', lugares: [], mult: nuevo, sanas: n, motivo: `Está sano: ${numeros}.` };
}

// El lunes: mide las 4 semanas que terminan ahi, decide y lo anota (mirando o apagado, solo lo anota)
function decidir(hasta) {
  const med = medir(hasta);
  const ef = efectivo(hasta);
  const p = pensar(med, estado.mult, estado.sanas);
  const aplica = ef === 'ajustando';
  const motivo = (ef === 'mirando' ? 'Mirando (todavía no cambia nada): ' : ef === 'apagado' ? 'Apagado (no cambia nada): ' : '') + p.motivo;
  if (aplica) { estado.mult = p.mult; poner('mult', estado.mult); }
  estado.sanas = p.sanas; poner('sanas', estado.sanas);
  db.prepare(`INSERT OR REPLACE INTO puente_regulador_semanas (semana, t, estado, datos, decision, motivo, mult) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(fechaDe(hasta), Date.now(), ef, JSON.stringify({ creadas: med.creadas, gastadas: med.gastadas, semC: Math.round(med.semC), semG: Math.round(med.semG),
      total: med.total, crece: redondeo(med.crece), gasto: redondeo(med.gasto), partes: Object.fromEntries(LUGARES.map((l) => [l, redondeo(med.partes[l])])), sano: med.sano }),
    p.decision + (p.lugares.length ? ':' + p.lugares.join(',') : ''), motivo, JSON.stringify(aplica ? estado.mult : p.mult));
  log(`regulador: ${fechaDe(hasta)} ${ef}: ${p.decision}${p.lugares.length ? ' ' + p.lugares.join(',') : ''} (crece ${pct(med.crece)}%/semana, se gasta ${pct(med.gasto)}%)`);
  return { ef, ...p, motivo };
}
// Cada media hora: si empezo una semana nueva (el lunes, hora de Argentina), decide por la que termino
function vuelta() {
  try {
    const lunes = lunesDe(Date.now());
    if (estado.ultima >= lunes) return;
    estado.ultima = lunes; poner('ultima', lunes);
    decidir(lunes);
  } catch (err) { warn('regulador:', err.message); }
}

function setup(ctx) {
  ({ db, log, warn } = ctx);
  db.exec(`CREATE TABLE IF NOT EXISTS puente_regulador (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS puente_regulador_semanas (semana TEXT PRIMARY KEY, t INTEGER NOT NULL, estado TEXT NOT NULL, datos TEXT NOT NULL,
      decision TEXT NOT NULL, motivo TEXT NOT NULL, mult TEXT NOT NULL);`);
  // (la primera vez: empieza a mirar ahora; la primera decision, el lunes que viene)
  if (leer('inicio', null) == null) { poner('inicio', Date.now()); poner('ultima', lunesDe(Date.now())); }
  cargar();
  log(`regulador: ${efectivo()}` + (efectivo() === 'mirando' ? ` (ajusta desde el ${fechaDe(estado.inicio + REGLAS.mirandoDias * DIA)})` : ''));
  const t = setInterval(vuelta, 30 * 60e3); if (t.unref) t.unref();
  const t2 = setTimeout(vuelta, 60e3); if (t2.unref) t2.unref();
}

// Para la pagina publica (economia-publica.js): como esta, sin numeros de nadie
function publico() {
  if (!estado) return null;
  const ef = efectivo();
  const bajos = LUGARES.filter((l) => estado.mult[l] < 1).map((l) => ({ lugar: l, donde: DONDE[l], pct: Math.round(estado.mult[l] * 100) }));
  // (lo ultimo que anoto, solo si ya lo aplico: mientras mira o esta apagado, lo que haria no se publica, para que nadie se
  // adelante a un recorte)
  const u = db.prepare('SELECT semana, estado, motivo FROM puente_regulador_semanas ORDER BY semana DESC LIMIT 1').get();
  return { estado: ef, desde: ef === 'mirando' ? estado.inicio + REGLAS.mirandoDias * DIA : null, bajos: ef === 'ajustando' ? bajos : [],
    ultima: u ? { semana: u.semana, motivo: u.estado === 'ajustando' ? u.motivo : u.estado === 'mirando' ? 'Estuvo mirando: todavía no cambia nada.' : 'Estaba apagado: no cambió nada.' } : null };
}

let hoyCache = null;
async function handle(req, res, h) {
  const user = h.sessionUser(req);
  if (!user) return h.json(res, 401, { error: 'sin sesion' });
  const yo = db.prepare('SELECT is_admin FROM users WHERE id = ?').get(user.id);
  if (!yo || !yo.is_admin) return h.json(res, 403, { error: 'solo administradores' });
  res.setHeader('Cache-Control', 'no-store');
  if (!estado) return h.json(res, 503, { error: 'El regulador todavía no arrancó.' });
  if (req.method === 'POST') {
    const b = (await h.readJson(req)) || {};
    if (b.modo !== 'prendido' && b.modo !== 'apagado') return h.json(res, 400, { error: 'modo' });
    estado.modo = b.modo; poner('modo', b.modo);
    log(`regulador: ${b.modo} por Haven #${user.id}`);
  } else if (req.method !== 'GET') return h.json(res, 405, { error: 'metodo' });
  // Como esta hoy (las 4 semanas hasta ahora) y que haria con eso; se calcula a lo sumo cada 10 minutos
  if (!hoyCache || Date.now() - hoyCache.en > 10 * 60e3) {
    const med = medir(Date.now());
    hoyCache = { en: Date.now(), med, p: pensar(med, estado.mult, estado.sanas) };
  }
  const m = hoyCache.med;
  return h.json(res, 200, {
    modo: estado.modo, efectivo: efectivo(), inicio: estado.inicio, ajustaDesde: estado.inicio + REGLAS.mirandoDias * DIA,
    proximo: lunesDe(Date.now()) + SEMANA, mult: estado.mult, sanas: estado.sanas, reglas: REGLAS, donde: DONDE,
    hoy: { semC: Math.round(m.semC), semG: Math.round(m.semG), total: m.total, crece: redondeo(m.crece), gasto: redondeo(m.gasto), sano: m.sano,
      partes: Object.fromEntries(LUGARES.map((l) => [l, redondeo(m.partes[l])])), haria: hoyCache.p.motivo, decision: hoyCache.p.decision },
    semanas: db.prepare('SELECT semana, t, estado, datos, decision, motivo, mult FROM puente_regulador_semanas ORDER BY semana DESC LIMIT 12').all()
      .map((r) => ({ ...r, datos: JSON.parse(r.datos), mult: JSON.parse(r.mult) })),
  });
}

module.exports = { setup, ajustar, publico, handle, medir, exento, REGLAS, LUGARES, _test: { medir, pensar, decidir, efectivo, exento, lunesDe, estado: () => estado, REGLAS, LUGARES } };

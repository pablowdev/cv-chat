// "La economía del club" (/puente/economia, web/economia.*): la pagina que pidio el dueño (18/11/2026) para todas las
// cuentas, con los numeros de todas juntas y nada de nadie en particular. Cuantas CV Coins hay, cuantas se crearon y se
// gastaron en los ultimos 30 dias, de donde salen y en que se gastan, semana a semana y como se reparten.
//   GET /puente/api/economia   (con sesion; los invitados no: no tienen CV Coins)
// Se arma a lo sumo una vez por hora (monedas.js guarda cada movimiento en puente_monedas_mov). Lo que hace un
// administrador a mano (origen 'admin': correcciones) no es parte de la economia y no se cuenta.

const HORA = 3600e3, DIA = 864e5, AR = -3 * HORA;

// De donde salen, por lugar (el origen del movimiento)
const LUGARES = {
  chat: 'Charlando en CV Chat', juegos: 'Juegos', capa2: 'Capa 2', hotel: 'CV Hotel', foro: 'CV Foro', mercado: 'Marketplace',
  sistema: 'Bienvenidas y primeros pasos',
};
// En que se gastan, por lo que se compra (el tipo del movimiento)
function gastoDe(tipo, origen) {
  const t = String(tipo || '');
  if (t.startsWith('capa2-')) {
    const k = t.slice(6);
    return 'Capa 2: ' + ({ propiedad: 'propiedades', armeria: 'armería', concesionaria: 'autos', taller: 'taller', multa: 'multas',
      ropa: 'ropa', boleto: 'boletos', comida: 'comida' }[k] || 'otras compras');
  }
  if (t === 'hotel-compra') return 'CV Hotel: muebles';
  if (t === 'hotel-pintura') return 'CV Hotel: pintura';
  if (t.startsWith('hotel')) return 'CV Hotel: otras compras';
  if (t === 'cvclub' || t === 'cvclub-regalo') return 'CV Club';
  if (t === 'color-semana' || t === 'color-regalo') return 'Color del nombre';
  if (t === 'torneo-inscripcion') return 'Inscripción a torneos';
  if (t === 'mercado-destacar') return 'Destacar en el Marketplace';
  if (/pegatina|emoji/.test(t)) return 'Emojis y pegatinas para todos';
  return LUGARES[origen] ? LUGARES[origen] + ': otras compras' : 'Otras compras';
}
// El lunes (hora de Argentina) de la semana de un momento, como fecha
function lunesDe(ms) {
  const d = new Date(ms + AR);
  const dia = (d.getUTCDay() + 6) % 7;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dia) - AR;
}

let db = null, cache = null;
function datos() {
  if (cache && Date.now() - cache.en < HORA) return cache.d;
  const ahora = Date.now(), desde30 = ahora - 30 * DIA;
  const cuentas = db.prepare(`SELECT m.saldo FROM puente_monedas m JOIN users u ON u.id = m.user_id
    WHERE COALESCE(u.is_guest, 0) = 0 AND m.saldo > 0 ORDER BY m.saldo`).all().map((r) => r.saldo);
  const total = cuentas.reduce((s, x) => s + x, 0);
  const mediana = cuentas.length ? cuentas[Math.floor((cuentas.length - 1) / 2)] : 0;
  const diez = Math.max(1, Math.round(cuentas.length / 10));
  const delDiez = cuentas.slice(-diez).reduce((s, x) => s + x, 0);

  const movs = db.prepare(`SELECT origen, tipo, SUM(CASE WHEN delta > 0 THEN delta ELSE 0 END) AS creadas, SUM(CASE WHEN delta < 0 THEN -delta ELSE 0 END) AS gastadas
    FROM puente_monedas_mov WHERE t >= ? AND origen != 'admin' GROUP BY origen, tipo`).all(desde30);
  const salen = new Map(), van = new Map();
  let creadas = 0, gastadas = 0;
  for (const m of movs) {
    if (m.creadas > 0) { const k = LUGARES[m.origen] || 'Otros'; salen.set(k, (salen.get(k) || 0) + m.creadas); creadas += m.creadas; }
    if (m.gastadas > 0) { const k = gastoDe(m.tipo, m.origen); van.set(k, (van.get(k) || 0) + m.gastadas); gastadas += m.gastadas; }
  }
  const lista = (mapa) => [...mapa].map(([nombre, n]) => ({ nombre, n })).sort((a, b) => b.n - a.n);

  // Semana a semana: las ultimas 8 (la actual va incompleta)
  const inicio = lunesDe(ahora) - 7 * 7 * DIA;
  const semanas = [];
  for (let i = 0; i < 8; i++) semanas.push({ desde: inicio + i * 7 * DIA, creadas: 0, gastadas: 0 });
  for (const r of db.prepare(`SELECT t, delta FROM puente_monedas_mov WHERE t >= ? AND origen != 'admin'`).all(inicio)) {
    const i = Math.floor((r.t - inicio) / (7 * DIA));
    if (i < 0 || i > 7) continue;
    if (r.delta > 0) semanas[i].creadas += r.delta; else semanas[i].gastadas += -r.delta;
  }
  const d = {
    total, cuentas: cuentas.length, mediana, diezPorCiento: total ? Math.round((delDiez / total) * 100) : 0,
    dias30: { creadas, gastadas, salen: lista(salen), van: lista(van) },
    semanas, actualizado: ahora,
    // (el regulador, regulador.js: si esta mirando o ajustando y que lugar paga menos del 100%)
    regulador: (() => { try { return require('./regulador.js').publico(); } catch { return null; } })(),
  };
  cache = { en: ahora, d };
  return d;
}

async function handle(req, res, p, u, { db: base, sessionUser, json }) {
  if (p !== '/puente/api/economia') return false;
  db = db || base;
  if (req.method !== 'GET') return json(res, 405, { error: 'metodo' });
  const user = sessionUser(req);
  if (!user) return json(res, 401, { error: 'sin sesion' });
  const yo = db.prepare('SELECT COALESCE(is_guest, 0) AS g FROM users WHERE id = ?').get(user.id);
  if (!yo || yo.g) return json(res, 403, { error: 'Para ver la economía del club hace falta una cuenta.' });
  res.setHeader('Cache-Control', 'no-store');
  try { return json(res, 200, datos()); } catch (err) { return json(res, 500, { error: 'No se pudo armar. Probá de nuevo en un rato.' }); }
}

module.exports = { handle, _test: { datos, gastoDe, lunesDe, usar: (d) => { db = d; } } };

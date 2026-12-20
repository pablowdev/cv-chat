// Las tarjetas de las cripto que Yahoo no tiene (cotiza.js): salen de CoinGecko. El dueño, 20/12/2026: "$MAGAIBA
// deberia verse asi como se ve otras cripto y acciones. Ahora mismo no muestra nada" (Yahoo tiene MAGAIBA-USD, pero sin
// precios desde el 26/11). Sin red: fetch falso, con Yahoo y CoinGecko de mentira.
// Correr con: node --test tools/puente/pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { baseDePrueba } from './base-de-prueba.mjs';

process.env.PUENTE_COTIZA_GECKO_MIN = '1000'; // (aca se piden muchas seguidas; el limite de verdad es 5 por minuto)
const require = createRequire(import.meta.url);
const cotiza = require('../cotiza.js');

const DIA = 864e5, HORA = 3600e3, AHORA = Date.now();
const db = baseDePrueba();
cotiza.setup({ db, log: () => {}, warn: () => {} });

// CoinGecko de mentira: un precio por hora desde hace 40 dias hasta su ultimo negocio
const MONEDAS = {
  magaiba: { simbolo: 'MAGAIBA', nombre: 'MAGAIBA', puesto: 8473, base: 2e-5, ahora: 1.898e-5, ultimo: AHORA - 17 * HORA },
  quieto: { simbolo: 'QUIETO', nombre: 'Quieto Coin', puesto: 9000, base: 3e-4, ahora: 3.1e-4, ultimo: AHORA - 30 * HORA },
  // (como MAGAIBA del 3/12 al 16/12/2026: dos semanas sin ningun precio)
  hueco: { simbolo: 'HUECO', nombre: 'Hueco', puesto: 9200, base: 5e-6, ahora: 5.2e-6, ultimo: AHORA - 2 * HORA, sinPrecios: [AHORA - 18 * DIA, AHORA - 3 * DIA] },
  vieja: { simbolo: 'VIEJA', nombre: 'Vieja', puesto: 9500, base: 1, ahora: 1, ultimo: AHORA - 70 * DIA },
};
const DESDE = Math.floor((AHORA - 40 * DIA) / HORA) * HORA;
const precioEn = (id, ms) => MONEDAS[id].base * (1 + 0.05 * Math.sin(ms / HORA / 7));
const horaAntes = (ms) => Math.floor(ms / HORA) * HORA;

let gecko = 0, yahoo = 0, demasiados = false;
const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json' } });
const original = globalThis.fetch;
globalThis.fetch = async (url) => {
  const u = new URL(String(url));
  if (u.host === 'api.coingecko.com') {
    gecko++;
    if (demasiados) return new Response('Throttled', { status: 429 });
    const ruta = u.pathname.replace('/api/v3/', '');
    if (ruta === 'search') {
      const q = u.searchParams.get('query');
      const coins = Object.entries(MONEDAS).filter(([, m]) => m.simbolo === q).map(([id, m]) => ({ id, name: m.nombre, symbol: m.simbolo, market_cap_rank: m.puesto }));
      // (copias sin puesto en el ranking, con el mismo simbolo: no cuentan)
      coins.push({ id: 'copia-' + q.toLowerCase(), name: q + ' Copia', symbol: q, market_cap_rank: null });
      return json({ coins });
    }
    if (ruta === 'simple/price') {
      const id = u.searchParams.get('ids'), m = MONEDAS[id];
      return json(m ? { [id]: { usd: m.ahora, last_updated_at: Math.floor(m.ultimo / 1000) } } : {});
    }
    const r = /^coins\/([^/]+)\/market_chart\/range$/.exec(ruta);
    if (r && MONEDAS[r[1]]) {
      const desde = Number(u.searchParams.get('from')) * 1000, hasta = Number(u.searchParams.get('to')) * 1000;
      const prices = [];
      const m = MONEDAS[r[1]];
      for (let h = Math.max(Math.ceil(desde / HORA) * HORA, DESDE); h <= Math.min(hasta, m.ultimo); h += HORA) {
        if (!(m.sinPrecios && h >= m.sinPrecios[0] && h <= m.sinPrecios[1])) prices.push([h, precioEn(r[1], h)]);
      }
      // (CoinGecko da un precio por hora hasta 90 dias; con mas, uno por dia)
      assert.ok(hasta - desde <= 90 * DIA || hasta - desde > 300 * DIA, 'pedido de ' + Math.round((hasta - desde) / DIA) + ' dias');
      return json({ prices, market_caps: [], total_volumes: [] });
    }
    return json({ error: 'coin not found' }, 404);
  }
  if (u.host === 'query1.finance.yahoo.com' || u.host === 'query2.finance.yahoo.com') {
    yahoo++;
    if (u.pathname.endsWith('/search')) {
      const q = u.searchParams.get('q');
      return json({ quotes: q === 'MAGAIBA' ? [{ quoteType: 'CRYPTOCURRENCY', symbol: 'MAGAIBA-USD' }] : [] });
    }
    const sym = decodeURIComponent(u.pathname.split('/').pop());
    // MAGAIBA-USD existe, pero sin precios en los ultimos 5 dias (como en Yahoo desde el 26/11/2026)
    if (sym === 'MAGAIBA-USD') return json({ chart: { result: [{ meta: { currency: 'USD', symbol: sym, instrumentType: 'CRYPTOCURRENCY', regularMarketPrice: 0.0000237032 }, indicators: { quote: [{}] } }], error: null } });
    if (sym === 'BTC-USD') {
      const meta = { currency: 'USD', symbol: sym, instrumentType: 'CRYPTOCURRENCY', regularMarketPrice: 90000, chartPreviousClose: 89000, longName: 'Bitcoin USD', exchangeTimezoneName: 'UTC', fullExchangeName: 'CCC' };
      if (u.searchParams.get('range')) return json({ chart: { result: [{ meta, timestamp: [Math.floor(AHORA / 1000) - 3600], indicators: { quote: [{ close: [89500] }] } }], error: null } });
      const p1 = Number(u.searchParams.get('period1')), p2 = Number(u.searchParams.get('period2')), ts = [], cl = [];
      for (let s = p1; s <= p2; s += 900) { ts.push(s); cl.push(89000 + (s % 7)); }
      return json({ chart: { result: [{ meta, timestamp: ts, indicators: { quote: [{ close: cl }] } }], error: null } });
    }
    return json({ chart: { result: null, error: { code: 'Not Found', description: 'No data found, symbol may be delisted' } } }, 404);
  }
  throw new Error('sin red: ' + u.href);
};
test.after(() => { globalThis.fetch = original; });

test('$MAGAIBA: Yahoo no tiene precios recientes, sale de CoinGecko con precio, cambio y grafico de 24 h', async () => {
  const c = await cotiza.carta('MAGAIBA', AHORA, '1D');
  assert.ok(c, 'tiene tarjeta');
  assert.equal(c.fuente, 'CoinGecko');
  assert.equal(c.tipo, 'cripto');
  assert.equal(c.sitio, 'Cripto');
  assert.equal(c.nombre, 'MAGAIBA');
  assert.equal(c.moneda, 'USD');
  assert.equal(c.url, 'https://www.coingecko.com/es/monedas/magaiba');
  assert.deepEqual(c.periodos, ['1D', '1S', '1M', '1A']);
  assert.equal(c.periodo, '1D');
  assert.equal(c.etiqueta, 'en 24 h');
  // el precio de ahora, y queda guardado para ese mensaje
  assert.equal(c.precio, 1.898e-5);
  const f = db.prepare("SELECT precio FROM puente_cotiza_fotos WHERE clave = ?").get('MAGAIBA|' + Math.floor(AHORA / 1000));
  assert.equal(f.precio, 1.898e-5);
  // el grafico va de hace 24 h hasta el mensaje; empieza con el ultimo precio de antes de hace 24 h
  const ini = AHORA - DIA;
  assert.deepEqual(c.serie[0], [ini, precioEn('magaiba', horaAntes(ini))]);
  assert.equal(c.ref, precioEn('magaiba', horaAntes(ini)));
  assert.deepEqual(c.serie[c.serie.length - 1], [AHORA, 1.898e-5]);
  assert.ok(c.serie.length >= 8, 'tiene los precios de las horas en que se negocio');
  for (let i = 1; i < c.serie.length; i++) assert.ok(c.serie[i][0] > c.serie[i - 1][0], 'en orden');
});

test('$MAGAIBA en otros periodos: mismo precio del mensaje, grafico de la semana, el mes y el año', async () => {
  const s = await cotiza.carta('MAGAIBA', AHORA, '1S');
  assert.equal(s.periodo, '1S');
  assert.equal(s.etiqueta, 'en 1 semana');
  assert.equal(s.precio, 1.898e-5, 'el precio guardado del mensaje');
  assert.equal(s.serie[0][0], AHORA - 7 * DIA);
  assert.equal(s.ref, precioEn('magaiba', horaAntes(AHORA - 7 * DIA)));
  const m = await cotiza.carta('MAGAIBA', AHORA, '1M');
  assert.equal(m.serie[0][0], AHORA - 30 * DIA);
  // un año: la historia que hay (40 dias aca); el grafico empieza en el primer precio
  const a = await cotiza.carta('MAGAIBA', AHORA, '1A');
  assert.equal(a.periodo, '1A');
  assert.equal(a.serie[0][0], DESDE);
  assert.equal(a.ref, precioEn('magaiba', DESDE));
  // un periodo que no existe: 1D
  assert.equal((await cotiza.carta('MAGAIBA', AHORA, 'XX')).periodo, '1D');
});

test('un mensaje de hace 10 dias: el precio sale de la historia de ese momento', async () => {
  const t = AHORA - 10 * DIA + 1234;
  const c = await cotiza.carta('MAGAIBA', t, '1D');
  assert.equal(c.precio, precioEn('magaiba', horaAntes(t)));
  assert.equal(c.serie[c.serie.length - 1][1], c.precio);
  assert.ok(c.serie[c.serie.length - 1][0] <= t);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM puente_cotiza_fotos WHERE clave = ?").get('MAGAIBA|' + Math.floor(t / 1000)).n, 0, 'lo viejo no se guarda como foto');
  // de hace un año y pico: no hay historia gratis
  assert.equal(await cotiza.carta('MAGAIBA', AHORA - 400 * DIA, '1D'), null);
});

test('una que no se negocio en todo el dia: la tarjeta igual sale, con la linea desde su ultimo precio', async () => {
  const c = await cotiza.carta('QUIETO', AHORA, '1D');
  assert.ok(c, 'tiene tarjeta');
  assert.equal(c.fuente, 'CoinGecko');
  assert.equal(c.serie.length, 2);
  assert.deepEqual(c.serie[0], [AHORA - DIA, precioEn('quieto', horaAntes(MONEDAS.quieto.ultimo))]);
  assert.deepEqual(c.serie[1], [AHORA, 3.1e-4]);
});

test('dos semanas sin precios: un mensaje de esos dias tiene tarjeta, con el ultimo precio de antes', async () => {
  const t = AHORA - 5 * DIA, ultimo = horaAntes(MONEDAS.hueco.sinPrecios[0]);
  const c = await cotiza.carta('HUECO', t, '1D');
  assert.ok(c, 'tiene tarjeta');
  assert.equal(c.precio, precioEn('hueco', ultimo));
  assert.equal(c.ref, c.precio, 'no se movio en el dia');
  assert.deepEqual(c.serie, [[t - DIA, c.precio], [t, c.precio]]);
  // la semana y el mes salen del mismo pedido (no se le pide de nuevo a CoinGecko)
  const antes = gecko;
  assert.equal((await cotiza.carta('HUECO', t, '1S')).precio, c.precio);
  assert.equal((await cotiza.carta('HUECO', t, '1M')).serie[0][0], t - 30 * DIA);
  assert.equal(gecko, antes, 'sin pedidos nuevos');
  // y hoy, con precios nuevos
  const hoy = await cotiza.carta('HUECO', AHORA, '1D');
  assert.equal(hoy.precio, 5.2e-6);
  assert.ok(hoy.serie.length > 10);
});

test('sin puesto en el ranking, o sin precio de los ultimos 60 dias: no hay tarjeta', async () => {
  assert.equal(await cotiza.carta('ZZNADA', AHORA, '1D'), null, 'solo copias sin puesto');
  assert.equal(await cotiza.carta('VIEJA', AHORA, '1D'), null, 'precio de hace 70 dias');
  assert.equal(await cotiza.carta('magaiba', AHORA, '1D'), null, 'en minusculas no cuenta');
});

test('lo que tiene Yahoo sigue saliendo de Yahoo, sin preguntarle a CoinGecko', async () => {
  const antes = gecko;
  const c = await cotiza.carta('BTC', AHORA, '1D');
  assert.equal(c.fuente, 'Yahoo Finanzas');
  assert.equal(c.precio, 90000);
  assert.equal(gecko, antes, 'CoinGecko no se uso');
});

test('si CoinGecko contesta 429, falla (el chat lo vuelve a pedir) y durante un minuto no se le pide nada', async () => {
  demasiados = true;
  const antes = gecko;
  await assert.rejects(() => cotiza.carta('TOPE', AHORA, '1D'), /HTTP 429/);
  assert.equal(gecko, antes + 1);
  await assert.rejects(() => cotiza.carta('OTRA', AHORA, '1D'), /esperando/);
  assert.equal(gecko, antes + 1, 'en pausa: no se pidio nada');
  // lo ya guardado se sigue viendo
  const c = await cotiza.carta('MAGAIBA', AHORA, '1D');
  assert.equal(c.precio, 1.898e-5);
  assert.equal(gecko, antes + 1);
  assert.ok(yahoo > 0);
});

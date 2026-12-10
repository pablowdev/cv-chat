// El informe del mes de la economía (idea aprobada por el dueño el 9/12/2026, como los informes económicos mensuales de
// EVE Online): el día 1 de cada mes, desde las 10 de la mañana (hora de Argentina), CV Chat publica en #que-paso cómo le
// fue a la economía del club el mes que terminó, con un enlace al panel en vivo (/puente/economia). Una vez por mes
// (puente_informes). Solo totales, con los mismos cuidados del panel (economia-publica.js): nada de nadie en particular.

const DIA = 864e5, AR = -3 * 3600e3;
const CANAL = () => String(process.env.JUEGOS_CANAL || process.env.FORO_CANAL || 'que-paso').trim().toLowerCase();
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
let db = null, log = () => {}, warn = () => {};

const num = (n) => Math.round(Number(n) || 0).toLocaleString('es-AR');
const pct = (x) => Math.round(x).toLocaleString('es-AR') + '%';
// El mes (hora de Argentina) de un momento: { clave 'aaaa-mm', desde, hasta, nombre }
function mesDe(ms) {
  const d = new Date(ms + AR);
  const y = d.getUTCFullYear(), m = d.getUTCMonth();
  const desde = Date.UTC(y, m, 1) - AR, hasta = Date.UTC(y, m + 1, 1) - AR;
  return { clave: `${y}-${String(m + 1).padStart(2, '0')}`, desde, hasta, nombre: MESES[m], anio: y };
}

// El texto del informe de un mes (null si en ese mes no hubo CV Coins)
function armar(mes) {
  const E = require('./economia-publica.js');
  E.usar(db);
  const f = E.flujo(mes.desde, mes.hasta);
  if (!f.creadas && !f.gastadas) return null;
  const totalHoy = E.saldosOrdenados().reduce((s, x) => s + x, 0);
  const despues = (db.prepare('SELECT COALESCE(SUM(delta), 0) AS s FROM puente_monedas_mov WHERE t >= ?').get(mes.hasta) || {}).s || 0;
  const durante = (db.prepare('SELECT COALESCE(SUM(delta), 0) AS s FROM puente_monedas_mov WHERE t >= ? AND t < ?').get(mes.desde, mes.hasta) || {}).s || 0;
  const fin = totalHoy - despues, ini = fin - durante;
  const r = E.reparto(E.saldosOrdenados());
  const tres = (l, total) => l.filter((x) => x.nombre !== 'Otros').slice(0, 3).map((x) => `${x.nombre} (${pct((x.n / Math.max(1, total)) * 100)})`).join(', ');
  const lineas = [`📊 **La economía del club en ${mes.nombre}**`];
  lineas.push(ini > 0
    ? `• Había ${num(ini)} CV Coins al empezar el mes y ${num(fin)} al terminar (${fin >= ini ? '+' : '−'}${pct(Math.abs((fin - ini) / ini) * 100)}).`
    : `• Al terminar el mes había ${num(fin)} CV Coins.`);
  lineas.push(`• Se crearon ${num(f.creadas)} y se gastaron ${num(f.gastadas)}: por cada 100 que se crearon, se gastaron ${num((f.gastadas / Math.max(1, f.creadas)) * 100)}.`);
  if (f.salen.length) lineas.push(`• De dónde salieron: ${tres(f.salen, f.creadas)}.`);
  if (f.van.length) lineas.push(`• En qué se gastaron: ${tres(f.van, f.gastadas)}.`);
  if (r.top10 != null) lineas.push(`• La cuenta del medio tiene ${num(r.mediana)}; el 10% de las cuentas con más tiene el ${String(r.top10).replace('.', ',')}% de todas.`);
  // El regulador: lo que decidió los lunes de ese mes
  try {
    const desde = new Date(mes.desde + AR).toISOString().slice(0, 10), hasta = new Date(mes.hasta + AR).toISOString().slice(0, 10);
    const decisiones = db.prepare('SELECT estado, decision FROM puente_regulador_semanas WHERE semana >= ? AND semana < ? ORDER BY semana').all(desde, hasta);
    if (decisiones.length) {
      const bajo = decisiones.filter((d) => d.estado === 'ajustando' && d.decision.startsWith('bajar')).length;
      const subio = decisiones.filter((d) => d.estado === 'ajustando' && d.decision.startsWith('subir')).length;
      lineas.push('• El regulador: ' + (bajo || subio ? [bajo ? `bajó lo que paga un lugar ${bajo} ${bajo === 1 ? 'vez' : 'veces'}` : '', subio ? `lo volvió a subir ${subio} ${subio === 1 ? 'vez' : 'veces'}` : ''].filter(Boolean).join(' y ') + '.'
        : decisiones.every((d) => d.estado === 'mirando') ? 'estuvo mirando, sin cambiar nada.' : 'no tuvo que cambiar nada.'));
    }
  } catch { /* sin regulador */ }
  // Las Metas del club que se cumplieron
  try {
    const metas = db.prepare('SELECT icono, titulo FROM puente_metas WHERE cumplida_en >= ? AND cumplida_en < ?').all(mes.desde, mes.hasta);
    if (metas.length) lineas.push(`• Metas del club cumplidas: ${metas.map((m) => `${m.icono} ${String(m.titulo).replace(/[*_~\`|[\]]/g, '')}`).join(', ')}.`);
  } catch { /* sin metas */ }
  lineas.push(`Todo, en vivo: ${String(process.env.PUBLIC_URL || '').replace(/\/+$/, '')}/puente/economia`);
  return lineas.join('\n').replace(/@/g, '@\u200b');
}

// El día 1, desde las 10: el del mes anterior, una vez
function vuelta() {
  try {
    const ahora = Date.now(), hoy = new Date(ahora + AR);
    if (hoy.getUTCDate() !== 1 || hoy.getUTCHours() < 10) return;
    const mes = mesDe(ahora - 2 * DIA);
    if (db.prepare('SELECT 1 FROM puente_informes WHERE mes = ?').get(mes.clave)) return;
    db.prepare('INSERT INTO puente_informes (mes, t, mensaje_id) VALUES (?, ?, NULL)').run(mes.clave, ahora);
    const texto = armar(mes);
    if (!texto) { log(`informe: ${mes.clave} sin CV Coins, no se publica`); return; }
    const id = require('./anuncio.js').publicar(CANAL(), texto);
    db.prepare('UPDATE puente_informes SET mensaje_id = ? WHERE mes = ?').run(id || null, mes.clave);
    log(`informe: el de ${mes.nombre} ${mes.anio}, en #${CANAL()} (mensaje ${id})`);
  } catch (err) { warn('informe:', err.message); }
}

function setup(ctx) {
  ({ db, log, warn } = ctx);
  db.exec('CREATE TABLE IF NOT EXISTS puente_informes (mes TEXT PRIMARY KEY, t INTEGER NOT NULL, mensaje_id INTEGER)');
  const t = setInterval(vuelta, 30 * 60e3); if (t.unref) t.unref();
  const t2 = setTimeout(vuelta, 3 * 60e3); if (t2.unref) t2.unref();
}

module.exports = { setup, _test: { armar, mesDe, vuelta } };

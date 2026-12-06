// Avisos para la app de Android (desde la 1.1.0, con WebView): van por Firebase Cloud Messaging, cerrados para cada
// celular. El celular se anota con 'register-fcm-token' (Haven, socketHandlers/users.js) con su token y su clave publica
// (la misma forma que una suscripcion de Web Push: p256dh y auth); haven/src/fcm.js cierra cada aviso con esa clave
// antes de mandarlo, asi que Google lleva el aviso sin poder leerlo. La app lo abre y lo muestra (Avisos.java).
//
// Los avisos de los mensajes del chat ya los manda Haven (socketHandlers/index.js -> sendFcm). Aca:
//  - el filtro y la marca de CV Chat para esos, como hace avisos.js con los de web-push: solo a quien le corresponde
//    (mensajes directos, menciones, respuestas, @everyone/@here; avisos.quiere), "Fulano en #canal" y la imagen del club;
//  - los avisos propios del puente (los mensajes de Discord, el foro, juegos, la campanita...) tambien a la app
//    (aUsuario), con las mismas reglas que sus web-push (quien llama ya se fijo si tiene la app abierta).
// Sin la cuenta de servicio de Firebase en el servidor (haven-data/fcm-service-account.json) no sale nada.
'use strict';

const ICON = '/puente/icono-notificacion.png';
let db = null, warn = () => {}, fcm = null, avisos = null;

function cargarFcm() {
  if (fcm) return fcm;
  for (const ruta of ['/app/src/fcm.js', '../../haven/src/fcm.js']) {
    try { fcm = require(ruta); return fcm; } catch { /* la otra */ }
  }
  return null;
}

// ctx: { db, warn, fcm (para las pruebas), avisos (para las pruebas) }
function setup(ctx) {
  db = ctx.db;
  if (ctx.warn) warn = ctx.warn;
  if (ctx.fcm) fcm = ctx.fcm;
  if (ctx.avisos) avisos = ctx.avisos;
  const f = cargarFcm();
  if (f && typeof f.setFcmPreparar === 'function') f.setFcmPreparar(preparar);
}

// Como las notificaciones web (avisos.js brand): en castellano y con la imagen del club. Sin vacios (FCM los pasa a texto)
function marcar(p) {
  let q = {};
  for (const [k, v] of Object.entries(p || {})) if (v !== undefined && v !== null && k !== '__puente') q[k] = v;
  // (en castellano y un mensaje directo con el nombre de quien escribio: avisos.js enCastellano)
  try { q = (avisos || require('./avisos.js')).enCastellano(q); } catch { if (typeof q.title === 'string') q.title = q.title.replace(/^(.+) in #(.+)$/, '$1 en #$2'); }
  if (!q.icon) q.icon = ICON;
  if (!q.url) q.url = '/app';
  // Un foro: al post, no a la categoria (avisos.js alPost; la app abre la direccion si no hay channelCode)
  try { return (avisos || require('./avisos.js')).alPost(q, { sinCanal: true }); } catch { return q; }
}

// fcm.js -> antes de mandar. Lo del puente (__puente) ya viene filtrado; lo de Haven (los mensajes del chat), por persona
function preparar(devices, p) {
  if (!p || p.__puente) return { devices, payload: marcar(p) };
  if (!db) return { devices, payload: marcar(p) };
  const quien = db.prepare('SELECT user_id FROM fcm_tokens WHERE token = ?');
  const quiere = (avisos || require('./avisos.js')).quiere;
  const cache = new Map();
  const quedan = devices.filter((d) => {
    let fila = null;
    try { fila = quien.get(d.token); } catch { /* sin la tabla: como Haven */ }
    if (!fila) return true;
    if (!cache.has(fila.user_id)) {
      let si = true;
      try { si = quiere(fila.user_id, p); } catch { si = true; }
      cache.set(fila.user_id, si);
    }
    return cache.get(fila.user_id);
  });
  return { devices: quedan, payload: marcar(p) };
}

// Los celulares con la app de una persona (solo los que tienen clave: el aviso sale siempre cerrado)
function celulares(base, userId) {
  try {
    return base.prepare('SELECT token, push_p256dh, push_auth FROM fcm_tokens WHERE user_id = ?').all(Number(userId))
      .filter((r) => r.push_p256dh && r.push_auth)
      .map((r) => ({ token: r.token, p256dh: r.push_p256dh, auth: r.push_auth }));
  } catch {
    return [];
  }
}

// Un aviso del puente para una persona en sus celulares con la app. p: { title, body, url, tag, channelCode, icon }.
// base: la base (los que no pasaron por setup, como los juegos, mandan la suya). Devuelve la promesa del envio (o null)
function aUsuario(base, userId, p) {
  const f = cargarFcm();
  const b = base || db;
  if (!f || !b || typeof f.isFcmEnabled !== 'function' || !f.isFcmEnabled()) return null;
  const devices = celulares(b, userId);
  if (!devices.length) return null;
  const { title, body, ...resto } = marcar(p);
  return Promise.resolve(f.sendFcm(devices, title || 'CV Chat', body || '', { ...resto, __puente: 1 }))
    .then((res) => { limpiar(b, res); return res; })
    .catch((err) => { warn('avisos app:', err && err.message); return null; });
}

// Los tokens que Firebase dice que ya no existen (la app se desinstalo o se borraron sus datos)
function limpiar(b, res) {
  const malos = res && Array.isArray(res.failedTokens) ? res.failedTokens : [];
  if (!malos.length) return;
  try { b.prepare(`DELETE FROM fcm_tokens WHERE token IN (${malos.map(() => '?').join(',')})`).run(...malos); } catch { /* otra vez sera */ }
}

// Si una persona tiene la app con los avisos andando: Firebase prendido y algun celular suyo con su clave (avisos.js: a
// quien tiene la app no se le manda nada por el navegador)
function tieneApp(base, userId) {
  const f = cargarFcm();
  try { if (!f || typeof f.isFcmEnabled !== 'function' || !f.isFcmEnabled()) return false; } catch { return false; }
  return celulares(base || db, userId).length > 0;
}

module.exports = { setup, preparar, aUsuario, marcar, ICON, tieneApp };

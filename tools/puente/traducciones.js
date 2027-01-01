'use strict';

// CV Chat en ingles, afuera del foro (el dueño, 1/1/2027: "esto que hiciste quiero que funcione para todo el ecosistema de
// cv chat entero, todas las partes"). Lo del foro esta en haven/src: foroTraduccion.js (lo guardado y a quien le toca cada
// idioma) y foroTraductor.js (el que escribe el ingles, con un programa que corre en el mismo servidor). Aca se suman las
// otras partes con textos de la gente: cada una le da al traductor lo suyo (fuentes) y lee lo que ya esta (enIngles).
//
// Cada pagina tiene su direccion en ingles (/en/...), con el aviso a los buscadores de cual es la otra (hreflang), y a cada
// persona se la lleva a la de su idioma (alSuyo), igual que en el foro.

const path = require('path');

// (en el servidor, el del programa que esta andando; en las pruebas, el del repositorio)
let t = null;
function base() {
  if (t) return t;
  for (const d of ['/app/src', path.join(__dirname, '..', '..', 'haven', 'src')]) { try { t = require(path.join(d, 'foroTraduccion.js')); return t; } catch (err) { if (err.code !== 'MODULE_NOT_FOUND') throw err; } }
  throw new Error('no está foroTraduccion.js');
}

// ── Para el traductor ────────────────────────────────────────

// Una parte con textos para traducir. filas(db): todo lo que se ve hoy, [{ id, title, content, fondo }] (fondo: lo que el
// modelo tiene que saber, en ingles). Falta lo que no esta o cambio desde que se tradujo (su huella)
function fuente(tipo, filas) {
  return {
    tipo,
    pendientes(db) {
      const todas = filas(db), ya = base().leer(db, tipo, todas.map((x) => x.id));
      return todas.filter((x) => (ya.get(x.id) || {}).huella !== base().huellaDe(x)).map((x) => ({ tipo, id: x.id, tema: 0 }));
    },
    preparar(db, { id }) {
      const x = filas(db).find((y) => y.id === id);
      if (!x) return null;
      const junto = [x.title, x.content].filter(Boolean).join('\n'), huella = base().huellaDe(x), de = base().idiomaDe(junto), palabras = base().cuantasPalabras(junto);
      if (de !== 'es') { base().guardar(db, { tipo, id, de, huella, palabras }); return null; }
      return { tipo, id, tema: 0, huella, editado: null, palabras, title: x.title || '', content: x.content || '', encuesta: null, del: null, fondo: x.fondo };
    },
    vigentes: (db) => filas(db).map((x) => x.id),
  };
}
// Las de todo CV Chat (el traductor las pide en cada vuelta). Si una falla, las demas siguen
function fuentes() {
  const out = [];
  for (const f of ['wiki.js', 'mercado.js']) { try { out.push(...require('./' + f).fuentes); } catch (err) { console.warn('[en ingles]', f, err.message); } }
  return out;
}

// ── Lo que ya esta ───────────────────────────────────────────

// Esas cosas ({ id, title, content }) en ingles, con .tr: 'si' (traducida), 'igual' (ya estaba en ingles) o 'falta' (el original)
const enIngles = (db, tipo, filas) => base().enIngles(db, filas.map((f) => ({ ...f })), tipo);

// (la tabla la crea el foro al arrancar)
const hay = (db) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'cv_traducciones'").get();

// Una palabra o una frase suelta (el nombre de una categoria), que no tiene numero propio: es su huella
const idFrase = (s) => parseInt(base().huellaDe({ title: s, content: '' }).slice(0, 12), 16);
const FRASE = 'f';
const frases = (lista, fondo) => [...new Set(lista.filter(Boolean))].map((s) => ({ id: idFrase(s), title: s, content: '', fondo }));
const frase = (db, s) => (s ? enIngles(db, FRASE, [{ id: idFrase(s), title: s, content: '' }])[0].title : s);

// ── A cada persona, lo suyo ──────────────────────────────────

const idiomaDe = (req) => base().idiomaDelPedido(req, {
  conCuenta: () => { try { return !!require('./cuenta.js').userFromCookie(req); } catch { return false; } },
  pais: (ip) => { try { return require('./geo.js').paisDe(ip); } catch { return null; } },
});
// Si la pagina que pidio esta en el otro idioma, a la misma en el suyo -> si la mando. actual: el de la que pidio; otra: la
// direccion entera de la misma en el otro; lista: si la version en ingles ya esta. Como en el foro: nunca a los buscadores ni
// a quien pidio ver el original, y a la version en ingles solo si esta lista o si eligio el ingles. navegador: como en la
// portada del club, el navegador en ingles alcanza, tambien desde la Argentina y con la sesion abierta (CV Juegos; 22/12/2026)
function alSuyo(req, res, { actual, otra, lista, q, navegador }) {
  if (!otra || (q && q.has('original'))) return false;
  let suyo = idiomaDe(req);
  if (suyo && navegador && !base().elegido(req) && /^\s*en\b/i.test(String(req.headers['accept-language'] || ''))) suyo = 'en';
  if (!suyo || suyo === actual || (suyo === 'en' && base().elegido(req) !== 'en' && !lista)) return false;
  const mas = q && String(q) ? (otra.includes('?') ? '&' : '?') + q : '';
  res.writeHead(302, { Location: otra + mas, 'Cache-Control': 'private, no-store', Vary: 'Accept-Language, Cookie' });
  res.end();
  return true;
}
// Las direcciones de la misma pagina en los dos idiomas, para los buscadores. Van solo si las dos estan de verdad
const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const enlacesDeIdioma = (es, en) => [['es', es], ['en', en], ['x-default', en]].map(([l, d]) => `<link rel="alternate" hreflang="${l}" href="${escHtml(d)}">`).join('\n');

module.exports = { fuente, fuentes, hay, enIngles, frases, frase, FRASE, idiomaDe, alSuyo, enlacesDeIdioma };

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
const ya = new Map();
function del(archivo) {
  if (ya.has(archivo)) return ya.get(archivo);
  for (const d of ['/app/src', path.join(__dirname, '..', '..', 'haven', 'src')]) { try { const m = require(path.join(d, archivo)); ya.set(archivo, m); return m; } catch (err) { if (err.code !== 'MODULE_NOT_FOUND') throw err; } }
  throw new Error('no está ' + archivo);
}
const base = () => del('foroTraduccion.js');
// (alguien tiene algo a la vista que falta: el traductor, sin esperar; y un texto en una linea corta, para dar contexto)
const apurar = () => del('foroTraductor.js').apurar(), resumido = (s, n) => del('foroTraductor.js').resumido(s, n);

// ── Para el traductor ────────────────────────────────────────

// Lo que el modelo tiene que saber del club, en cada parte ("gordo" salia "fat person", y "CV Chat", "Círculo Vicioso Chat")
const CLUB = 'Members of the club call each other "gordo" or "gordos" (dude, guys): it is not about weight. These are names, keep them as they are: CV Chat, CV Coins, CV Club, CV Hotel, CV Strike, Capa 2.';

// Uno ({ id, title, content, fondo, editado }), como lo pide el traductor; o null si no hace falta (ya esta en ingles, no tiene
// palabras o ya se hizo: queda anotado)
function paraTraducir(db, tipo, x) {
  const t = base(), junto = [x.title, x.content].filter(Boolean).join('\n'), huella = t.huellaDe(x), editado = x.editado || null, hecha = t.leer(db, tipo, [x.id]).get(x.id);
  const de = t.idiomaDe(junto), palabras = t.cuantasPalabras(junto), datos = { tipo, id: x.id, huella, editado, palabras };
  if (hecha && hecha.huella === huella) { if ((hecha.editado || null) !== editado) t.guardar(db, { ...datos, de: hecha.de, titulo: hecha.titulo, texto: hecha.texto, motor: hecha.motor }); return null; }
  if (de !== 'es') { t.guardar(db, { ...datos, de }); return null; }
  return { ...datos, tema: 0, title: x.title || '', content: x.content || '', encuesta: null, del: null, fondo: x.fondo };
}
// Una parte con textos para traducir. filas(db): todo lo que se ve hoy, [{ id, title, content, fondo }] (fondo: lo que el
// modelo tiene que saber, en ingles). Falta lo que no esta o cambio desde que se tradujo (su huella)
function fuente(tipo, filas) {
  return {
    tipo,
    pendientes(db) {
      const todas = filas(db), ya = base().leer(db, tipo, todas.map((x) => x.id));
      return todas.filter((x) => (ya.get(x.id) || {}).huella !== base().huellaDe(x)).map((x) => ({ tipo, id: x.id, tema: 0 }));
    },
    preparar(db, { id }) { const x = filas(db).find((y) => y.id === id); return x ? paraTraducir(db, tipo, x) : null; },
    vigentes: (db) => filas(db).map((x) => x.id),
  };
}
// Las de todo CV Chat (el traductor las pide en cada vuelta). Si una falla, las demas siguen
function fuentes() {
  const out = [];
  for (const f of ['wiki.js', 'mercado.js', 'chat-en.js']) { try { out.push(...require('./' + f).fuentes); } catch (err) { console.warn('[en ingles]', f, err.message); } }
  return out;
}

// ── Lo que ya esta ───────────────────────────────────────────

// Esas cosas ({ id, title, content }) en ingles, con .tr: 'si' (traducida), 'igual' (ya estaba en ingles) o 'falta' (el original)
const enIngles = (db, tipo, filas) => base().enIngles(db, filas.map((f) => ({ ...f })), tipo);

// (lo guardado de esos numeros, tal cual; la huella de un texto; y si esta en castellano)
const leer = (db, tipo, ids) => base().leer(db, tipo, ids), huellaDe = (x) => base().huellaDe(x), esCastellano = (s) => base().idiomaDe(String(s || '')) === 'es';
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
  pais: (ip) => paisDe(ip),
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
// 'es' o 'en' por el idioma del navegador y el pais, sin mirar que eligio ni si tiene cuenta (la pantalla de entrar: entrar-en.js).
// null si el navegador no dice su idioma (los buscadores)
const segunElPais = (req) => base().idiomaPara({ acepta: req.headers['accept-language'], conCuenta: () => false, pais: () => paisDe(base().ipDe(req)) });
// Si esa persona lee castellano, por su pais o por su navegador (los mensajes del chat: chat-en.js)
const paisDe = (ip) => { try { return require('./geo.js').paisDe(ip); } catch { return null; } };
const leeCastellano = (req) => base().leeCastellano(req, paisDe);
// Las direcciones de la misma pagina en los dos idiomas, para los buscadores. Van solo si las dos estan de verdad
const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const enlacesDeIdioma = (es, en) => [['es', es], ['en', en], ['x-default', en]].map(([l, d]) => `<link rel="alternate" hreflang="${l}" href="${escHtml(d)}">`).join('\n');

module.exports = { CLUB, fuente, fuentes, paraTraducir, apurar, resumido, hay, leer, huellaDe, esCastellano, leeCastellano, enIngles, frases, frase, FRASE, idiomaDe, segunElPais, alSuyo, enlacesDeIdioma };

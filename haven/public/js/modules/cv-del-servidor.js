// CV Chat: los avisos que manda el servidor, en castellano. El servidor los manda en ingles ("You don't have permission to
// pin messages") y ahi quedan asi: los juegos, los bots y partes del propio chat los leen (/^Slow mode: wait/ en
// app-socket.js). Aca se cambian recien al mostrarlos, y solo para quien usa el chat en castellano. La lista completa esta en
// cv-del-servidor-es.js: se baja una vez, sin apuro, con el chat ya abierto. Lo que no esta en la lista sale tal cual.
let exactos = null;   // Map: texto del servidor -> castellano
let moldes = null;    // [{ re, es }]: los que tienen huecos ({0}, {1}…), del mas preciso al mas general
let bajando = null;

const enCastellano = () => typeof window !== 'undefined' && !!window.i18n && window.i18n.locale === 'es';
const HUECO = /\{\d\}/;

export function preparar(textos) {
  exactos = new Map(); moldes = [];
  for (const [en, es] of textos) {
    if (!HUECO.test(en)) { exactos.set(en, es); continue; }
    const partes = en.split(/\{\d\}/);
    const re = new RegExp('^' + partes.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([\\s\\S]+?)') + '$');
    moldes.push({ re, es, peso: partes.join('').length });
  }
  moldes.sort((a, b) => b.peso - a.peso);
}

export function traducir(texto) {
  if (!exactos || typeof texto !== 'string' || !texto) return texto;
  const directo = exactos.get(texto);
  if (directo) return directo;
  for (const { re, es } of moldes) {
    const m = re.exec(texto);
    if (m) return es.replace(/\{(\d)(:t)?\}/g, (_, n, t) => (t ? traducir(m[Number(n) + 1]) : m[Number(n) + 1]));
  }
  return texto;
}

function bajar() {
  if (!bajando) bajando = import('./cv-del-servidor-es.js?v=cvd604b0').then((m) => preparar(m.TEXTOS)).catch(() => { bajando = null; });
  return bajando;
}
if (typeof window !== 'undefined') {
  setTimeout(() => { if (enCastellano()) (window.requestIdleCallback || setTimeout)(() => bajar()); }, 8000);
}

export default {
  // El texto como se muestra. Si la lista todavia no bajo, el original (y la pide).
  _delServidor(texto) {
    if (!enCastellano()) return texto;
    if (!exactos) { bajar(); return texto; }
    return traducir(texto);
  },
  // Un aviso que salio antes de que bajara la lista: se corrige solo apenas llega.
  _delServidorTarde(texto, donde) {
    if (exactos || !enCastellano()) return;
    bajar().then(() => { const es = traducir(texto); if (es !== texto && donde.isConnected) donde.textContent = es; });
  },
};

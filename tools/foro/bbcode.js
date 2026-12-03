'use strict';
// El texto de un mensaje del foro viejo (vBulletin 5, BBCode) en el formato de los mensajes de CV Chat (el de Haven:
// **negrita**, *cursiva*, __subrayado__, > citas, listas con "- " o "1. ", tablas con |, [texto](enlace), y las fotos
// y archivos subidos en una linea propia). Lo que el chat no tiene (tamaños, fuentes, colores, centrado, sangria) se
// saca y queda el texto. El original se guarda aparte (foro_viejo_nodos), asi no se pierde nada.
//
// convertir(raw, ctx) -> texto
//   ctx.adjunto(id)       el adjunto con ese numero de nodo del foro: la linea que lo muestra ("/uploads/..." o
//                         "[file:nombre](/uploads/...|tamaño)"), o null si no esta
//   ctx.persona(id, nom)  una mencion [USER="id"]nombre[/USER]: el texto que va (por ejemplo "@nombre")
//   ctx.nodo(id, texto)   un enlace a otro tema [NODE="id"]texto[/NODE]: el texto que va (un enlace)
//   ctx.usados            (salida) un Set donde se anotan los adjuntos que aparecen en el texto

const MARCA = '\u0000';

function decodificar(s) {
  return s.replace(/&(#\d+|#x[0-9a-f]+|amp|lt|gt|quot|apos|nbsp);/gi, (m, e) => {
    const l = e.toLowerCase();
    if (l === 'amp') return '&';
    if (l === 'lt') return '<';
    if (l === 'gt') return '>';
    if (l === 'quot') return '"';
    if (l === 'apos') return "'";
    if (l === 'nbsp') return ' ';
    const n = l.startsWith('#x') ? parseInt(l.slice(2), 16) : parseInt(l.slice(1), 10);
    return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
  });
}

// Un enlace con esquema (el chat solo enlaza http y https)
function conEsquema(u) {
  u = String(u || '').trim().replace(/^["']|["']$/g, '');
  if (!u) return '';
  if (/^(https?|ftp):\/\//i.test(u)) return u;
  if (/^\/\//.test(u)) return 'https:' + u;
  if (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(u)) return 'http://' + u;
  return u;
}

function jsonDe(s) {
  try { return JSON.parse(s); } catch { return null; }
}

// Las lineas de un bloque como cita ("> "), con quien la escribio arriba
function citar(texto, quien) {
  // Adentro de una cita el chat no muestra fotos ni archivos subidos: quedan nombrados (estan en el mensaje citado)
  const pieza = (l) => (/^\/uploads\/\S+$/.test(l.trim()) ? '🖼️ imagen' : /^\[file:([^\]\n]+)\]\(\/uploads\//.test(l.trim()) ? '📎 ' + l.trim().match(/^\[file:([^\]\n]+)\]/)[1] : l);
  const cuerpo = texto.replace(/^\n+|\n+$/g, '').split('\n').map(pieza).map((l) => (l.trim() ? '> ' + l : '>'));
  for (let i = cuerpo.length - 1; i > 0; i--) if (cuerpo[i] === '>' && cuerpo[i - 1] === '>') cuerpo.splice(i, 1);
  if (quien) cuerpo.unshift(`> **${quien}** escribió:`);
  return '\n' + cuerpo.join('\n') + '\n';
}

function lista(cuerpo, numerada) {
  const items = cuerpo.split(/\[\*\]/i).slice(1).map((x) => x.replace(/\s+$/g, '').replace(/^\s+/, ''));
  if (!items.length) return cuerpo;
  return '\n' + items.map((x, i) => (numerada ? `${i + 1}. ` : '- ') + x.replace(/\n+/g, ' ')).join('\n') + '\n';
}

function tabla(cuerpo) {
  const filas = [];
  for (const tr of cuerpo.match(/\[tr\][\s\S]*?\[\/tr\]/gi) || []) {
    const celdas = (tr.match(/\[td(?:=[^\]]*)?\][\s\S]*?\[\/td\]/gi) || [])
      .map((td) => td.replace(/^\[td(?:=[^\]]*)?\]|\[\/td\]$/gi, '').replace(/\s*\n\s*/g, ' ').replace(/\|/g, '/').trim());
    if (celdas.length) filas.push(celdas);
  }
  if (!filas.length) return cuerpo;
  const ancho = Math.max(...filas.map((f) => f.length));
  const linea = (f) => '| ' + Array.from({ length: ancho }, (_, i) => f[i] || ' ').join(' | ') + ' |';
  return '\n' + [linea(filas[0]), '|' + ' --- |'.repeat(ancho), ...filas.slice(1).map(linea)].join('\n') + '\n';
}

function convertir(raw, ctx = {}) {
  let s = String(raw || '');
  const usados = ctx.usados instanceof Set ? ctx.usados : new Set();

  // Fuera los espacios invisibles y los retornos de carro
  s = s.replace(/\r\n?/g, '\n').replace(/[​‌‍﻿]/g, '');

  // El codigo queda tal cual (aparte, para que nada de adentro se tome como formato)
  const codigos = [];
  s = s.replace(/\[(code|php|html|noparse)\]([\s\S]*?)\[\/\1\]/gi, (m, tag, c) => {
    codigos.push(tag.toLowerCase() === 'noparse' ? decodificar(c) : '\n```\n' + decodificar(c).replace(/^\n+|\n+$/g, '') + '\n```\n');
    return MARCA + (codigos.length - 1) + MARCA;
  });

  // Adjuntos dentro del texto
  const adjunto = (id) => {
    id = Number(id);
    if (!id || typeof ctx.adjunto !== 'function') return '';
    const l = ctx.adjunto(id);
    if (!l) return '';
    usados.add(id);
    return '\n' + l + '\n';
  };
  s = s.replace(/\[attach=json\]([\s\S]*?)\[\/attach\]/gi, (m, j) => {
    const d = jsonDe(j) || {};
    const id = d['data-attachmentid'] || d.attachmentid;
    // Una foto que el foro nunca termino de guardar (quedo con un numero provisorio): su nombre, y que no esta
    if (!id && d['data-tempid']) return `\n📎 ${String(d.title || 'imagen').replace(/[[\]\n]/g, ' ')} (no quedó guardada en el foro)\n`;
    return adjunto(id);
  });
  s = s.replace(/\[attach(?:=(?:config|full|left|right|[^\]]*))?\]\s*(\d+)\s*\[\/attach\]/gi, (m, id) => adjunto(id));

  // Imagenes de afuera
  s = s.replace(/\[img2=json\]([\s\S]*?)\[\/img2\]/gi, (m, j) => {
    const d = jsonDe(j) || {};
    const u = conEsquema(d.src || '');
    return u ? '\n' + u + '\n' : '';
  });
  s = s.replace(/\[img(?:=[^\]]*)?\]\s*([\s\S]*?)\s*\[\/img\]/gi, (m, u) => (u.trim() ? '\n' + conEsquema(decodificar(u.trim())) + '\n' : ''));

  // Videos y tweets: el enlace, en su linea (el chat arma la vista previa)
  s = s.replace(/\[video(?:=[^\]]*)?\]\s*([\s\S]*?)\s*\[\/video\]/gi, (m, u) => (u.trim() ? '\n' + conEsquema(decodificar(u.trim())) + '\n' : ''));
  s = s.replace(/\[tweet\]\s*([\s\S]*?)\s*\[\/tweet\]/gi, (m, u) => {
    u = decodificar(u.trim());
    if (/^\d+$/.test(u)) u = 'https://x.com/i/status/' + u;
    return u ? '\n' + conEsquema(u) + '\n' : '';
  });

  // Menciones y enlaces a otros temas
  s = s.replace(/\[user=["']?(\d+)["']?\]([\s\S]*?)\[\/user\]/gi, (m, id, nom) => {
    nom = decodificar(nom).trim();
    return typeof ctx.persona === 'function' ? ctx.persona(Number(id), nom) : '@' + nom;
  });
  s = s.replace(/\[node=["']?(\d+)["']?\]([\s\S]*?)\[\/node\]/gi, (m, id, t) => {
    t = decodificar(t).trim();
    return typeof ctx.nodo === 'function' ? ctx.nodo(Number(id), t) : t;
  });

  // Enlaces
  s = s.replace(/\[url=([^\]]*)\]([\s\S]*?)\[\/url\]/gi, (m, u, t) => {
    u = conEsquema(decodificar(u));
    if (!u) return t;
    // Una foto adentro del enlace: queda la foto (en su linea) y el enlace se va
    if (/(^|\n)(\/uploads\/\S+|\[file:|https?:\/\/\S+\.(png|jpe?g|gif|webp)\b)/i.test(t.trim())) return t;
    // El texto del enlace, sin formato (el chat no lo tiene adentro de un enlace)
    const plano = decodificar(t.replace(/\[\/?[a-z0-9*]+(?:=[^\]]*)?\]/gi, '')).replace(/\s+/g, ' ').trim();
    if (!plano || plano === u) return u;
    if (!/^https?:\/\//i.test(u)) return `${plano} (${u})`;
    return `[${plano.replace(/\[/g, '(').replace(/\]/g, ')')}](${u.replace(/\)/g, '%29').replace(/\s/g, '%20')})`;
  });
  s = s.replace(/\[url\]\s*([\s\S]*?)\s*\[\/url\]/gi, (m, u) => conEsquema(decodificar(u)));
  s = s.replace(/\[email(?:=([^\]]*))?\]([\s\S]*?)\[\/email\]/gi, (m, e, t) => (e ? `${t} (${e})` : t));

  // Citas (de adentro hacia afuera). En el foro hay alguna cerrada sin el corchete final ("[/QUOTE" y fin de linea)
  s = s.replace(/\[\/quote(?=\s|$)/gi, '[/QUOTE]');
  const QUOTE = /\[quote(?:=([^\]]*))?\]((?:(?!\[quote(?:=[^\]]*)?\])[\s\S])*?)\[\/quote\]/i;
  for (let i = 0; i < 50 && QUOTE.test(s); i++) {
    s = s.replace(QUOTE, (m, quien, t) => citar(t, quien ? decodificar(quien.split(';')[0]).replace(/^["']|["']$/g, '').trim() : ''));
  }

  // Listas y tablas
  for (let i = 0; i < 20 && /\[list(?:=[^\]]*)?\][\s\S]*?\[\/list\]/i.test(s); i++) {
    s = s.replace(/\[list(=[^\]]*)?\]((?:(?!\[list(?:=[^\]]*)?\])[\s\S])*?)\[\/list\]/i, (m, tipo, cuerpo) => lista(cuerpo, !!tipo && /=\s*["']?(1|a|i)/i.test(tipo)));
  }
  s = s.replace(/\[table(?:=[^\]]*)?\]([\s\S]*?)\[\/table\]/gi, (m, c) => tabla(c));

  // Formato simple, de adentro hacia afuera (en el foro hay [B][B]...[/B][/B]); lo que ya tiene la marca no se repite
  const simple = (tag, marca) => {
    const re = new RegExp(`\\[${tag}\\]((?:(?!\\[${tag}\\])[\\s\\S])*?)\\[\\/${tag}\\]`, 'i');
    for (let i = 0; i < 200 && re.test(s); i++) {
      s = s.replace(re, (m, t) => {
        const x = t.trim();
        if (!x) return t;
        if (x.startsWith(marca) && x.endsWith(marca) && x.length > marca.length * 2) return t;
        return `${/^\s/.test(t) ? ' ' : ''}${marca}${x}${marca}${/\s$/.test(t) ? ' ' : ''}`;
      });
    }
  };
  simple('b', '**');
  simple('i', '*');
  simple('u', '__');
  simple('s', '~~');
  simple('strike', '~~');
  s = s.replace(/\[hr\](?:\s*\[\/hr\])?/gi, '\n---\n');
  s = s.replace(/\[spoiler(?:=[^\]]*)?\]([\s\S]*?)\[\/spoiler\]/gi, (m, t) => (t.trim() ? `||${t.trim()}||` : t));

  // Lo que el chat no tiene: se saca la etiqueta y queda el texto
  // (y las de formato que quedaron sin pareja en el original)
  s = s.replace(/\[\/?(size|font|color|center|left|right|justify|indent|sup|sub|highlight|h|heading|tr|td|table|list|\*|b|i|u|s|strike|quote|url|attach)(?:=[^\]]*)?\]/gi, '');

  // Sin espacios al principio de cada linea (las tablas y sangrias del foro los dejan; el chat los tomaria como formato)
  s = s.split('\n').map((l) => l.replace(/^[ \t]+/, '')).join('\n');

  // El codigo vuelve
  s = s.replace(new RegExp(MARCA + '(\\d+)' + MARCA, 'g'), (m, i) => codigos[Number(i)] || '');

  s = decodificar(s);
  // Espacios: sin espacios al final de cada linea, como mucho una linea en blanco seguida
  s = s.split('\n').map((l) => l.replace(/[ \t]+$/g, '')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return s;
}

module.exports = { convertir, conEsquema, decodificar };

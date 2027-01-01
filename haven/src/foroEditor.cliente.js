// CV Chat: el editor grande del foro ("Crear publicación" y "Editar" un tema). Una ventana flotante, como la de X
// pero mas ancha, que se agranda a toda la pantalla con un boton (en el celular ya ocupa toda la pantalla), para
// escribir un articulo largo: portada ("Añadir una portada": se ve arriba del tema, en la tarjeta del feed y en la
// vista previa cuando se comparte), titulo, categoria y el texto con sus herramientas (tamaños, negrita, italica,
// subrayado, tachado, colores, listas, cita, enlace, fotos y videos en su lugar y separador) y una encuesta (12/12/2026).
// "Editor completo" en el cuadro del feed lo abre con lo que ya se habia escrito ahi (op.desdeCuadro).
// Lo escrito se guarda solo como borrador en este navegador (y al cerrar, o si se cierra la pagina): "Borradores"
// muestra los guardados para seguirlos. El texto se guarda con el formato del chat (el que entiende src/foroWeb.js:
// # titulos, **negrita**, *italica*, __subrayado__, ~~tachado~~, [color=#hex]...[/color], listas, > citas, ---, y
// cada foto o video en su renglon), asi se ve igual en la web y se puede volver a editar.
// Lo abre foroWeb.cliente.js (window.cvForoEditor.abrir), que le pasa como publicar y subir fotos (la pagina puente).
(function () {
  'use strict';
  if (window.cvForoEditor) return;
  // (en el idioma de la pagina que lo abre: foroWeb.js)
  const EN = document.documentElement.lang === 'en';
  const L = (es, en) => (EN ? en : es);

  const COLORES = [['#f23f43', L('Rojo', 'Red')], ['#f0883e', L('Naranja', 'Orange')], ['#f0b232', L('Amarillo', 'Yellow')], ['#23a55a', L('Verde', 'Green')], ['#1abc9c', L('Turquesa', 'Teal')],
    ['#00a8fc', L('Celeste', 'Light blue')], ['#5865f2', L('Azul', 'Blue')], ['#a78bfa', L('Violeta', 'Violet')], ['#eb459e', L('Rosa', 'Pink')], ['#949ba4', L('Gris', 'Gray')]];
  const TAMANOS = [['p', L('Normal', 'Normal')], ['h1', L('Título', 'Title')], ['h2', L('Subtítulo', 'Subtitle')], ['h3', L('Encabezado', 'Heading')], ['h6', L('Chico', 'Small')]];
  const MAX_BORRADORES = 30;
  const FOTO_LINEA = /^\s*((?:spoiler-img:)?\/uploads\/[^\s?#]+\.(?:jpe?g|png|gif|webp|avif))\s*$/i;
  const VIDEO_LINEA = /^\s*(\[file:[^\]\n]+\.(?:mp4|webm|mov|m4v|ogv)\]\(\/uploads\/([^\s|)]+)\|[^)\n]*\))\s*$/i;
  const HEX = /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i;

  const ICO = {
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
    max: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    min: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10h-6V4M4 14h6v6M14 10l7-7M10 14l-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    foto: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm1 12h14l-4.5-6-3.5 4.5-2.5-3z" fill="currentColor"/><circle cx="8.5" cy="8.5" r="1.6" fill="currentColor"/></svg>',
    portada: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h11M4 5v14h16v-6M18 3v6M15 6h6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><path d="m6 16 3.5-4 2.5 3 2-2 3 3z" fill="currentColor"/></svg>',
    lista: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="4.5" cy="6" r="1.5" fill="currentColor"/><circle cx="4.5" cy="12" r="1.5" fill="currentColor"/><circle cx="4.5" cy="18" r="1.5" fill="currentColor"/></svg>',
    numeros: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 6h10M10 12h10M10 18h10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M4 4.5h1.5V9M3.6 9h3.4M3.6 13.2c.4-.7 1.1-1 1.8-1 .9 0 1.6.6 1.6 1.4 0 1.4-3.2 2.2-3.4 3.9H7" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    cita: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 17h4l2-4V7H5v6h3zm8 0h4l2-4V7h-6v6h3z" fill="currentColor"/></svg>',
    enlace: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
    raya: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M8 7h8M8 17h8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" opacity=".45"/></svg>',
    deshacer: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7 4 12l5 5M4 12h10a6 6 0 0 1 0 12h-2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 -3)"/></svg>',
    rehacer: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 7 5 5-5 5M20 12H10a6 6 0 0 0 0 12h2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 -3)"/></svg>',
    color: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 16 12 4l5 12M8.6 12h6.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    encuesta: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 20v-6M12 20V5M18 20v-10" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
  };
  const MAX_OPCIONES = 8; // (las de una encuesta, como en el cuadro del feed)

  const el = (tag, attrs, ...hijos) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v; else if (k === 'html') e.innerHTML = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
    }
    for (const h of hijos) if (h != null) e.append(h);
    return e;
  };
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const haceRato = (t) => {
    const s = (Date.now() - t) / 1000;
    if (s < 60) return L('recién', 'just now');
    if (s < 3600) return L('hace ', '') + Math.floor(s / 60) + L(' min', ' min ago');
    if (s < 86400) return L('hace ', '') + Math.floor(s / 3600) + L(' h', ' h ago');
    return new Date(t).toLocaleDateString(L('es-AR', 'en-US'), { day: 'numeric', month: 'short' });
  };

  // ── Del editor al texto del foro ──
  const BLOQUES = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'UL', 'OL', 'LI', 'HR', 'FIGURE', 'PRE']);
  const colorDe = (n) => {
    let c = '';
    if (n.tagName === 'FONT') c = n.getAttribute('color') || '';
    if (!c && n.style && n.style.color) c = n.style.color;
    if (!c) return '';
    const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/i.exec(c);
    if (m) c = '#' + [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('');
    return HEX.test(c) ? c.toLowerCase() : '';
  };
  // Marca alrededor del texto, con los espacios del borde afuera ("** hola**" no se ve como negrita)
  const marcar = (txt, a, b = a) => {
    if (!txt.trim()) return txt;
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(txt);
    return m[1] + a + m[2] + b + m[3];
  };
  function enLinea(nodo) {
    let out = '';
    for (const n of nodo.childNodes) {
      if (n.nodeType === 3) { out += n.nodeValue.replace(/ /g, ' ').replace(/​/g, ''); continue; }
      if (n.nodeType !== 1) continue;
      const t = n.tagName;
      if (t === 'BR') { out += '\n'; continue; }
      if (t === 'IMG' || t === 'FIGURE') continue; // (las fotos van en su renglon: bloque)
      let dentro = enLinea(n);
      if (t === 'B' || t === 'STRONG' || (n.style && /^(bold|[6-9]00)$/.test(n.style.fontWeight))) dentro = marcar(dentro, '**');
      if (t === 'I' || t === 'EM' || (n.style && n.style.fontStyle === 'italic')) dentro = marcar(dentro, '*');
      if (t === 'U' || (n.style && /underline/.test(n.style.textDecoration || n.style.textDecorationLine || ''))) dentro = marcar(dentro, '__');
      if (t === 'S' || t === 'STRIKE' || t === 'DEL' || (n.style && /line-through/.test(n.style.textDecoration || n.style.textDecorationLine || ''))) dentro = marcar(dentro, '~~');
      const c = colorDe(n);
      if (c) dentro = dentro.split('\n').map((l) => marcar(l, `[color=${c}]`, '[/color]')).join('\n');
      if (t === 'A') {
        const href = n.getAttribute('href') || '';
        if (/^(https?:\/\/|\/)/i.test(href)) dentro = dentro.trim() && dentro.trim() !== href ? `[${dentro.trim().replace(/[[\]]/g, '')}](${href})` : href;
      }
      out += dentro;
    }
    return out;
  }
  function aTexto(raiz) {
    const lineas = [];
    const parrafo = (txt, prefijo = '') => {
      const ls = txt.replace(/\s+$/, '').split('\n');
      if (!ls.join('').trim()) { lineas.push(''); return; }
      for (const l of ls) lineas.push(prefijo + l.replace(/\s+$/, ''));
      lineas.push('');
    };
    const bloque = (n, cita = '') => {
      if (n.nodeType === 3) { if (n.nodeValue.trim()) parrafo(n.nodeValue, cita); return; }
      if (n.nodeType !== 1) return;
      const t = n.tagName;
      if (t === 'FIGURE' && n.dataset.linea) { if (VIDEO_LINEA.test(n.dataset.linea)) { lineas.push(cita + n.dataset.linea); lineas.push(''); } return; } // (un video)
      if (t === 'FIGURE' || t === 'IMG') {
        const src = n.dataset.src || (t === 'IMG' ? n.getAttribute('src') : (n.querySelector('img') || {}).getAttribute && n.querySelector('img').getAttribute('src'));
        if (src && FOTO_LINEA.test(src)) { lineas.push(cita + src); lineas.push(''); }
        return;
      }
      if (t === 'HR') { lineas.push(cita + '---'); lineas.push(''); return; }
      if (t === 'H1') return parrafo(enLinea(n).replace(/\n/g, ' '), cita + '# ');
      if (t === 'H2') return parrafo(enLinea(n).replace(/\n/g, ' '), cita + '## ');
      if (t === 'H3' || t === 'H4' || t === 'H5') return parrafo(enLinea(n).replace(/\n/g, ' '), cita + '### ');
      if (t === 'H6') return parrafo(enLinea(n).replace(/\n/g, ' '), cita + '-# ');
      if (t === 'BLOCKQUOTE') { for (const h of n.childNodes) bloque(h, cita + '> '); if (!n.querySelector('p,div,h1,h2,h3,h6,ul,ol') && n.textContent.trim()) { /* (texto suelto: ya va) */ } return; }
      if (t === 'UL' || t === 'OL') {
        let i = 1;
        for (const li of n.children) {
          if (li.tagName !== 'LI') continue;
          const txt = enLinea(li).replace(/\n+/g, ' ').trim();
          if (txt) lineas.push(cita + (t === 'OL' ? `${i++}. ` : '- ') + txt);
        }
        lineas.push('');
        return;
      }
      // Un parrafo (o un div): si adentro tiene bloques (pegado raro), esos por separado
      if ([...n.children].some((h) => BLOQUES.has(h.tagName))) {
        let suelto = '';
        for (const h of n.childNodes) {
          if (h.nodeType === 1 && BLOQUES.has(h.tagName)) { if (suelto.trim()) parrafo(suelto, cita); suelto = ''; bloque(h, cita); }
          else { const tmp = document.createElement('span'); tmp.append(h.cloneNode(true)); suelto += enLinea(tmp); }
        }
        if (suelto.trim()) parrafo(suelto, cita);
        return;
      }
      parrafo(enLinea(n), cita);
    };
    // El texto suelto al principio (sin parrafo) va junto hasta el primer bloque
    let suelto = '';
    for (const n of raiz.childNodes) {
      if (n.nodeType === 3 || (n.nodeType === 1 && !BLOQUES.has(n.tagName))) {
        const tmp = document.createElement('span'); tmp.append(n.cloneNode(true)); suelto += enLinea(tmp);
        continue;
      }
      if (suelto.trim()) parrafo(suelto);
      suelto = '';
      bloque(n);
    }
    if (suelto.trim()) parrafo(suelto);
    // Sin renglones vacios de mas (y sin los del final)
    return lineas.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
  }

  // ── Del texto del foro al editor (para seguir un borrador o editar un tema) ──
  function enLineaHtml(t) {
    let s = esc(t);
    s = s.replace(/\[([^\]\n]+)\]\(((?:https?:\/\/|\/)[^)\s]+)\)/g, (m, txt, u) => `<a href="${u}">${txt}</a>`);
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g, (m, pre, u) => `${pre}<a href="${u}">${u}</a>`);
    for (let v = 0; v < 4; v++) s = s.replace(/\[color=(#[0-9a-f]{3}(?:[0-9a-f]{3})?)\]([\s\S]*?)\[\/color\]/gi, '<font color="$1">$2</font>');
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
      .replace(/__([^_\n]+)__/g, '<u>$1</u>')
      .replace(/~~([^~\n]+)~~/g, '<s>$1</s>')
      .replace(/(^|[^\w*])\*([^*\n]+)\*(?![\w*])/g, '$1<i>$2</i>');
    return s;
  }
  const fotoHtml = (src) => `<figure class="ed-foto" contenteditable="false" data-src="${esc(src)}"><img src="${esc(src.replace(/^spoiler-img:/, ''))}" alt=""><button type="button" class="ed-foto-x" title="${L('Sacar la foto', 'Remove the photo')}" aria-label="${L('Sacar la foto', 'Remove the photo')}">×</button></figure>`;
  // Un video: su tapa (src/foroVideo.js), con el ▶ encima (foroWeb.css)
  const videoHtml = (linea) => `<figure class="ed-foto ed-video" contenteditable="false" data-linea="${esc(linea)}"><img src="/video/${esc(VIDEO_LINEA.exec(linea)[2])}.jpg" alt=""><button type="button" class="ed-foto-x" title="${L('Sacar el video', 'Remove the video')}" aria-label="${L('Sacar el video', 'Remove the video')}">×</button></figure>`;
  function aHtml(texto) {
    const ls = String(texto || '').replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i];
      let m;
      if (!l.trim()) continue;
      if ((m = FOTO_LINEA.exec(l))) { out.push(fotoHtml(m[1])); continue; }
      if ((m = VIDEO_LINEA.exec(l))) { out.push(videoHtml(m[1])); continue; }
      if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(l)) { out.push('<hr>'); continue; }
      if ((m = /^\s*-#\s+(.*)$/.exec(l))) { out.push(`<h6>${enLineaHtml(m[1])}</h6>`); continue; }
      if ((m = /^\s*(#{1,3})\s+(.*)$/.exec(l))) { out.push(`<h${m[1].length}>${enLineaHtml(m[2])}</h${m[1].length}>`); continue; }
      if (/^\s*>/.test(l)) {
        const dentro = [];
        for (; i < ls.length && /^\s*>/.test(ls[i]); i++) dentro.push(ls[i].replace(/^\s*>\s?/, ''));
        i--;
        out.push(`<blockquote>${aHtml(dentro.join('\n')) || '<p><br></p>'}</blockquote>`);
        continue;
      }
      if (/^\s*([-*•])\s+/.test(l) || /^\s*\d+[.)]\s+/.test(l)) {
        const num = /^\s*\d+[.)]\s+/.test(l);
        const items = [];
        for (; i < ls.length && (num ? /^\s*\d+[.)]\s+/ : /^\s*[-*•]\s+/).test(ls[i]); i++) items.push(ls[i].replace(num ? /^\s*\d+[.)]\s+/ : /^\s*[-*•]\s+/, ''));
        i--;
        out.push(`<${num ? 'ol' : 'ul'}>${items.map((x) => `<li>${enLineaHtml(x)}</li>`).join('')}</${num ? 'ol' : 'ul'}>`);
        continue;
      }
      // Un parrafo: los renglones seguidos (hasta uno vacio o un bloque)
      const p = [l];
      for (i++; i < ls.length && ls[i].trim() && !FOTO_LINEA.test(ls[i]) && !VIDEO_LINEA.test(ls[i]) && !/^\s*(#{1,3}\s|-#\s|>|[-*•]\s|\d+[.)]\s|-{3,}\s*$)/.test(ls[i]); i++) p.push(ls[i]);
      i--;
      out.push(`<p>${p.map(enLineaHtml).join('<br>')}</p>`);
    }
    return out.join('');
  }

  // ── Borradores (en este navegador, de cada cuenta) ──
  const claveBorradores = (yo) => 'cvforo_borradores:' + (yo && yo.id ? yo.id : 'x');
  function leerBorradores(yo) {
    try { const a = JSON.parse(localStorage.getItem(claveBorradores(yo)) || '[]'); return Array.isArray(a) ? a.filter((b) => b && b.id) : []; } catch { return []; }
  }
  function guardarBorradores(yo, lista) {
    try { localStorage.setItem(claveBorradores(yo), JSON.stringify(lista.slice(0, MAX_BORRADORES))); return true; } catch { return false; }
  }

  let abierto = null; // (una sola ventana a la vez)

  // op: { api: { C, yo, pedir, aviso, queError, sinSesion, irAEntrar, abrirPuente, ACEPTA, esVideo, sirve, cuantoVa }, cita, editar: { id, canal, titulo, tituloDerivado, etiquetas, texto, portada } }
  function abrir(op) {
    if (abierto) { abierto.enfocar(); return; }
    const { C, yo, pedir, aviso, sinSesion, irAEntrar, abrirPuente } = op.api;
    const queError = op.api.queError || op.api.enCastellano; // (asi se llamaba en las paginas abiertas desde antes)
    const SOLO_FOTOS = 'image/jpeg,image/png,image/gif,image/webp';
    const esFoto = (f) => /^image\/(jpeg|png|gif|webp)$/.test(f.type) || (aviso(L('Solo fotos (JPG, PNG, GIF o WEBP).', 'Only photos (JPG, PNG, GIF or WEBP).')), false);
    // (una pagina abierta desde antes de que hubiera videos no los conoce: ahi, solo fotos)
    const { ACEPTA = SOLO_FOTOS, esVideo = () => false, sirve = esFoto, cuantoVa = () => '' } = op.api;
    const editando = op.editar || null;
    // Responder un tema (la barra de abajo del tema, foroWeb.cliente.js): sin portada, titulo ni categoria; lo escrito es
    // el de la barra y, al cerrar, vuelve a ella (respuesta: { titulo, autorA, texto, tomarFotos, guardar, cerrar, publicar })
    const resp = !editando && op.respuesta ? op.respuesta : null;
    // Lo que ya estaba escrito en el cuadro del feed ("Editor completo", foroWeb.cliente.js): pasa todo aca y queda
    // como borrador (desdeCuadro: { titulo, categoria, texto, encuesta, tomarFotos, alGuardar })
    const dc = !editando && !resp && op.desdeCuadro ? op.desdeCuadro : null;
    // (la encuesta: al crear un tema, no al responder ni al editar: la de un tema publicado no se cambia)
    const conEncuesta = !editando && !resp;
    abrirPuente().catch(() => {});
    let borrador = null; // { id, titulo, texto, categoria, portada, encuesta, en }
    let portada = editando ? (editando.portada || '') : '';
    let cambiado = false, publicando = false, subiendo = 0, terminado = false;

    // ── La ventana ──
    const fondo = el('div', { class: 'ed-fondo' });
    const ventana = el('div', { class: 'ed-ventana', role: 'dialog', 'aria-modal': 'true', 'aria-label': resp ? L('Responder', 'Reply') : editando ? L('Editar el tema', 'Edit the topic') : L('Crear publicación', 'Create post') });
    const bCerrar = el('button', { class: 'ed-ico', type: 'button', title: L('Cerrar (queda el borrador)', 'Close (the draft is kept)'), 'aria-label': L('Cerrar', 'Close'), html: ICO.x });
    const estado = el('span', { class: 'ed-estado' }, resp ? L('Tu respuesta', 'Your reply') : editando ? L('Editando el tema', 'Editing the topic') : L('Borrador', 'Draft'));
    const bBorradores = editando || resp ? null : el('button', { class: 'ed-boton', type: 'button', 'aria-haspopup': 'true' }, L('Borradores', 'Drafts'));
    const bMax = el('button', { class: 'ed-ico', type: 'button', title: L('Agrandar', 'Make bigger'), 'aria-label': L('Agrandar a toda la pantalla', 'Full screen'), html: ICO.max });
    const cab = el('header', { class: 'ed-cab' }, bCerrar, estado, el('span', { class: 'ed-esp' }), bBorradores, bMax);

    // Portada
    const cajaPortada = el('div', { class: 'ed-portada' });
    const inputPortada = el('input', { type: 'file', accept: SOLO_FOTOS, hidden: true, 'data-ed': 'portada' });
    function pintarPortada() {
      cajaPortada.textContent = '';
      if (!portada) {
        cajaPortada.append(el('button', { class: 'ed-sin-portada', type: 'button', onclick: () => inputPortada.click() }, el('span', { html: ICO.portada }), L('Añadir una portada', 'Add a cover')));
        return;
      }
      cajaPortada.append(el('figure', { class: 'ed-con-portada' }, el('img', { src: portada, alt: '' }),
        el('div', { class: 'ed-portada-botones' },
          el('button', { type: 'button', class: 'ed-boton oscuro', onclick: () => inputPortada.click() }, L('Cambiar', 'Change')),
          el('button', { type: 'button', class: 'ed-boton oscuro', onclick: () => { portada = ''; pintarPortada(); tocar(); } }, L('Quitar', 'Remove')))));
    }
    inputPortada.addEventListener('change', async () => {
      const f = inputPortada.files && inputPortada.files[0];
      inputPortada.value = '';
      if (!f) return;
      const url = esFoto(f) && await subirArchivo(f);
      if (url) { portada = url; pintarPortada(); tocar(); }
    });

    // Titulo, quien y categoria
    const titulo = el('textarea', { class: 'ed-titulo', rows: '1', maxlength: '120', placeholder: L('Añadir un título', 'Add a title'), 'aria-label': L('Título', 'Title') });
    const crecerTitulo = () => { titulo.style.height = 'auto'; titulo.style.height = titulo.scrollHeight + 'px'; };
    titulo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); texto.focus(); } });
    titulo.addEventListener('input', () => { titulo.value = titulo.value.replace(/\n/g, ' '); crecerTitulo(); tocar(); });
    const cat = el('select', { class: 'chip-sel', 'aria-label': L('Categoría', 'Category'), disabled: !!editando }, el('option', { value: '' }, L('Elegí la categoría', 'Choose a category')),
      ...(C.foros || []).map((f) => el('option', { value: f.code }, f.nombre)));
    cat.addEventListener('change', tocar);
    const av = yo.avatar ? el('img', { class: 'av chico', src: yo.avatar, alt: '' }) : el('span', { class: 'av chico letra', style: 'background:#5865f2', 'aria-hidden': 'true' }, String(yo.nombre || '?').charAt(0).toUpperCase());
    const quien = el('div', { class: 'ed-quien' }, av, el('b', null, yo.nombre || yo.usuario || ''), resp ? null : cat);
    // (respondiendo: a que tema, y a quien si fue con "Responder" en una respuesta)
    const aQue = resp ? el('div', { class: 'ed-resp-a' }, resp.autorA ? L('Respondiendo a ', 'Replying to ') : L('Respondiendo en ', 'Replying in '), el('b', null, resp.autorA || ('«' + (resp.titulo || L('este tema', 'this topic')) + '»'))) : null;

    // Las herramientas
    const tamano = el('select', { class: 'ed-tamano', 'aria-label': L('Tamaño de la letra', 'Text size'), title: L('Tamaño de la letra', 'Text size') }, ...TAMANOS.map(([v, t]) => el('option', { value: v }, t)));
    const herr = (titulo2, contenido, fn, extra = {}) => el('button', Object.assign({ class: 'ed-h', type: 'button', title: titulo2, 'aria-label': titulo2, onmousedown: (e) => e.preventDefault(), onclick: fn }, extra), ...(typeof contenido === 'string' && contenido.startsWith('<') ? [] : [contenido]));
    const conIcono = (b, svg) => { b.innerHTML = svg; return b; };
    const bNeg = herr(L('Negrita (Ctrl+B)', 'Bold (Ctrl+B)'), el('b', null, 'B'), () => comando('bold'));
    const bIta = herr(L('Itálica (Ctrl+I)', 'Italic (Ctrl+I)'), el('i', null, 'I'), () => comando('italic'));
    const bSub = herr(L('Subrayado (Ctrl+U)', 'Underline (Ctrl+U)'), el('u', null, 'U'), () => comando('underline'));
    const bTac = herr(L('Tachado', 'Strikethrough'), el('s', null, 'S'), () => comando('strikeThrough'));
    const bColor = conIcono(herr(L('Color de la letra', 'Text color'), '', () => abrirColores()), ICO.color);
    const muestraColor = el('span', { class: 'ed-color-muestra' });
    bColor.append(muestraColor);
    const bLista = conIcono(herr(L('Lista', 'List'), '', () => alternarLista('UL')), ICO.lista);
    const bNum = conIcono(herr(L('Lista numerada', 'Numbered list'), '', () => alternarLista('OL')), ICO.numeros);
    const bCita = conIcono(herr(L('Cita', 'Quote'), '', () => alternarCita()), ICO.cita);
    const bEnlace = conIcono(herr(L('Enlace (Ctrl+K)', 'Link (Ctrl+K)'), '', () => ponerEnlace()), ICO.enlace);
    const inputFotos = el('input', { type: 'file', accept: ACEPTA, multiple: true, hidden: true, 'data-ed': 'fotos' });
    const bFoto = conIcono(herr(L('Foto o video (va donde está el cursor)', 'Photo or video (goes where the cursor is)'), '', () => { guardarSeleccion(); inputFotos.click(); }), ICO.foto);
    const bRaya = conIcono(herr(L('Separador', 'Divider'), '', () => comando('insertHorizontalRule')), ICO.raya);
    const bEnc = conEncuesta ? conIcono(herr(L('Encuesta', 'Poll'), '', () => alternarEncuesta(!encOn), { 'aria-pressed': 'false' }), ICO.encuesta) : null;
    const bDesh = conIcono(herr(L('Deshacer (Ctrl+Z)', 'Undo (Ctrl+Z)'), '', () => comando('undo')), ICO.deshacer);
    const bReh = conIcono(herr(L('Rehacer (Ctrl+Y)', 'Redo (Ctrl+Y)'), '', () => comando('redo')), ICO.rehacer);
    const sep = () => el('span', { class: 'ed-sep', 'aria-hidden': 'true' });
    const barra = el('div', { class: 'ed-barra', role: 'toolbar', 'aria-label': L('Herramientas', 'Tools') }, tamano, sep(), bNeg, bIta, bSub, bTac, bColor, sep(), bLista, bNum, bCita, sep(), bEnlace, bFoto, bRaya, bEnc, el('span', { class: 'ed-esp' }), bDesh, bReh, inputFotos, inputPortada);

    // La encuesta (12/12/2026): como la del cuadro del feed. Va abajo del texto, donde queda en el tema publicado:
    // la pregunta (si queda vacia, va el titulo), de 2 a 8 opciones y si se puede elegir mas de una
    let encOn = false;
    const encPreg = el('input', { type: 'text', class: 'ed-enc-preg', maxlength: '200', placeholder: L('Pregunta de la encuesta (opcional: usa el título)', 'Poll question (optional: the title is used)'), 'aria-label': L('Pregunta de la encuesta', 'Poll question') });
    const encOps = el('div', { class: 'ed-enc-ops' });
    const encMulti = el('input', { type: 'checkbox' });
    const bMasOp = el('button', { type: 'button', class: 'ed-enc-mas' }, L('+ Agregar opción', '+ Add option'));
    const cajaEnc = el('div', { class: 'ed-enc', role: 'group', 'aria-label': L('Encuesta', 'Poll'), hidden: true },
      el('div', { class: 'ed-enc-cab' }, el('span', { class: 'ed-enc-ico', html: ICO.encuesta }), el('b', null, L('Encuesta', 'Poll')), el('span', { class: 'ed-esp' }),
        el('button', { type: 'button', class: 'ed-enc-x', title: L('Sacar la encuesta', 'Remove the poll'), 'aria-label': L('Sacar la encuesta', 'Remove the poll'), html: ICO.x, onclick: () => alternarEncuesta(false) })),
      encPreg, encOps,
      el('div', { class: 'ed-enc-pie' }, el('label', null, encMulti, L(' Permitir varias opciones', ' Allow multiple choices')), bMasOp));
    const inputsOpciones = () => [...encOps.querySelectorAll('input')];
    function numerarOpciones() {
      const filas = [...encOps.children];
      filas.forEach((f, i) => { const inp = f.querySelector('input'); inp.placeholder = L('Opción ', 'Option ') + (i + 1); inp.setAttribute('aria-label', L('Opción ', 'Option ') + (i + 1)); });
      // (siempre quedan al menos 2)
      for (const f of filas) f.querySelector('.ed-enc-sacar').hidden = filas.length <= 2;
      bMasOp.hidden = filas.length >= MAX_OPCIONES;
    }
    function agregarOpcion(valor) {
      if (encOps.children.length >= MAX_OPCIONES) return null;
      const inp = el('input', { type: 'text', maxlength: '100' });
      inp.value = valor || '';
      const fila = el('div', { class: 'ed-enc-op' }, inp,
        el('button', { type: 'button', class: 'ed-enc-sacar', title: L('Sacar esta opción', 'Remove this option'), 'aria-label': L('Sacar esta opción', 'Remove this option'), html: ICO.x, onclick: () => { fila.remove(); numerarOpciones(); tocar(); } }));
      inp.addEventListener('input', tocar);
      // (Enter pasa a la opcion siguiente; en la ultima, agrega otra)
      inp.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.isComposing) return;
        e.preventDefault();
        const sig = fila.nextElementSibling;
        if (sig) sig.querySelector('input').focus();
        else { const n = agregarOpcion(''); if (n) { n.focus(); tocar(); } }
      });
      encOps.append(fila);
      numerarOpciones();
      return inp;
    }
    bMasOp.addEventListener('click', () => { const i = agregarOpcion(''); if (i) i.focus(); tocar(); });
    encPreg.addEventListener('input', tocar);
    encPreg.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const i = inputsOpciones()[0]; if (i) i.focus(); } });
    encMulti.addEventListener('change', tocar);
    function pintarEncuesta() {
      cajaEnc.hidden = !encOn;
      if (bEnc) { bEnc.classList.toggle('on', encOn); bEnc.setAttribute('aria-pressed', encOn ? 'true' : 'false'); }
    }
    // Llena la encuesta con lo de un borrador o del cuadro del feed (null: vacia y sin encuesta)
    function ponerEncuesta(e) {
      encOps.textContent = '';
      encPreg.value = (e && typeof e.pregunta === 'string') ? e.pregunta.slice(0, 200) : '';
      encMulti.checked = !!(e && e.multi);
      const ops = (e && Array.isArray(e.opciones) ? e.opciones : []).map((x) => String(x == null ? '' : x).slice(0, 100)).slice(0, MAX_OPCIONES);
      while (ops.length < 2) ops.push('');
      for (const o of ops) agregarOpcion(o);
      encOn = !!e && conEncuesta;
      pintarEncuesta();
    }
    function alternarEncuesta(si) {
      if (!conEncuesta) return;
      if (!encOps.children.length) ponerEncuesta(null);
      encOn = !!si;
      pintarEncuesta();
      if (encOn) {
        const vacia = inputsOpciones().find((i) => !i.value.trim());
        (vacia || encPreg).focus();
        cajaEnc.scrollIntoView({ block: 'nearest' });
      }
      tocar();
    }
    const encuestaTieneAlgo = () => encOn && (!!encPreg.value.trim() || inputsOpciones().some((i) => i.value.trim()));
    // (para el borrador: tal cual esta, tambien las opciones vacias)
    const encuestaBorrador = () => (encOn ? { pregunta: encPreg.value, opciones: inputsOpciones().map((i) => i.value), multi: encMulti.checked } : null);
    if (conEncuesta) ponerEncuesta(null);

    // El texto
    const texto = el('div', { class: 'ed-texto texto', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': L('Texto', 'Text'), 'data-placeholder': L('Empezá a escribir…', 'Start writing…') });
    // Los enlaces solos en su renglon, como van a quedar (la cita del chat o la tarjeta: foroWeb.cliente.js vistasEnlaces)
    const cajaVistas = el('div', { class: 'comp-vistas ed-vistas', hidden: true });
    const verEnlaces = typeof op.api.vistasEnlaces === 'function' ? op.api.vistasEnlaces(cajaVistas) : null;
    let tVistas = null;
    const mirarEnlaces = () => { if (!verEnlaces) return; clearTimeout(tVistas); tVistas = setTimeout(() => verEnlaces(aTexto(texto)), 600); };
    const cuerpo = resp ? el('div', { class: 'ed-cuerpo' }, aQue, quien, barra, texto, cajaVistas)
      : el('div', { class: 'ed-cuerpo' }, cajaPortada, titulo, quien, barra, texto, cajaVistas, conEncuesta ? cajaEnc : null);
    const msg = el('div', { class: 'ed-msg', role: 'status' });
    const bPublicar = el('button', { class: 'btn-pub', type: 'button' }, resp ? L('Responder', 'Reply') : editando ? L('Guardar', 'Save') : L('Publicar', 'Post'));
    const pie = el('footer', { class: 'ed-pie' }, msg, bPublicar);
    ventana.append(cab, cuerpo, pie);
    fondo.append(ventana);

    // Lo que habia: el tema que se edita, o un borrador nuevo (con la cita del chat, si vino de "Publicar en el foro")
    if (editando) {
      titulo.value = editando.titulo || editando.tituloDerivado || '';
      cat.value = editando.canal || '';
      texto.innerHTML = aHtml(editando.texto);
    } else if (resp) {
      if (resp.texto) texto.innerHTML = aHtml(resp.texto);
    } else {
      if (C.categoria) cat.value = C.categoria;
      if (op.cita) texto.innerHTML = `<p>${esc(op.cita)}</p><p><br></p>`;
      // (lo que se estaba escribiendo en el chat: "Pasarlo al foro")
      else if (op.texto) texto.innerHTML = aHtml(op.texto);
      // (lo del cuadro del feed: el titulo, la categoria, el texto y la encuesta; las fotos, mas abajo)
      else if (dc) {
        titulo.value = String(dc.titulo || '').replace(/\s*\n\s*/g, ' ').slice(0, 120);
        if (dc.categoria) cat.value = dc.categoria;
        if (String(dc.texto || '').trim()) texto.innerHTML = aHtml(String(dc.texto).slice(0, 50000));
        if (dc.encuesta) ponerEncuesta(dc.encuesta);
      }
    }
    // (siempre en parrafos: si queda vacio, uno vacio para seguir escribiendo)
    const sinParrafo = () => !texto.firstChild || (texto.childNodes.length === 1 && texto.firstChild.nodeName === 'BR');
    function asegurarParrafo() {
      if (!sinParrafo()) return;
      texto.innerHTML = '<p><br></p>';
      const s = window.getSelection();
      if (document.activeElement === texto && s) { const r = document.createRange(); r.setStart(texto.firstChild, 0); r.collapse(true); s.removeAllRanges(); s.addRange(r); }
    }
    asegurarParrafo();
    pintarPortada();
    mirarEnlaces();

    // ── Comandos ──
    try { document.execCommand('styleWithCSS', false, false); document.execCommand('defaultParagraphSeparator', false, 'p'); } catch { /* sigue */ }
    let seleccion = null;
    const dentro = (n) => n && texto.contains(n.nodeType === 1 ? n : n.parentNode);
    function guardarSeleccion() {
      const s = window.getSelection();
      if (s && s.rangeCount && dentro(s.anchorNode)) seleccion = s.getRangeAt(0).cloneRange();
    }
    function volverSeleccion() {
      const s = window.getSelection();
      const adentro = s && s.rangeCount && dentro(s.anchorNode);
      texto.focus();
      // (si el cursor sigue en el texto, ese vale; si no, el ultimo que hubo)
      if (!adentro && seleccion) { s.removeAllRanges(); s.addRange(seleccion); }
    }
    function comando(c, v = null) {
      volverSeleccion();
      try { document.execCommand(c, false, v); } catch { /* sigue */ }
      guardarSeleccion();
      pintarEstado();
      tocar();
    }
    // Las listas, a mano: el comando del navegador las metia adentro del parrafo y dejaba el cursor al principio
    // (lo siguiente que se escribia quedaba antes). El renglon donde esta el cursor pasa a ser un item (o vuelve a ser
    // un parrafo), y el cursor queda al final; Enter en un item hace otro, y en uno vacio sale de la lista.
    const nodoCursor = () => {
      const s = window.getSelection();
      const n = s && s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement);
      return n && texto.contains(n) ? n : null;
    };
    function cursorAlFinal(nodo) {
      if (!nodo) return;
      const s = window.getSelection(), r = document.createRange();
      r.selectNodeContents(nodo); r.collapse(false);
      s.removeAllRanges(); s.addRange(r);
    }
    function alternarLista(tag) {
      volverSeleccion();
      const n = nodoCursor();
      if (!n) return;
      const li = n.closest('li');
      if (li && texto.contains(li)) {
        const lista = li.parentElement;
        if (lista.tagName === tag) {
          // Sacar la lista: cada item vuelve a ser un parrafo
          const frag = document.createDocumentFragment();
          let foco = null;
          for (const it of [...lista.children]) {
            const p = document.createElement('p');
            p.append(...it.childNodes);
            if (!p.firstChild) p.append(document.createElement('br'));
            frag.append(p);
            if (it === li) foco = p;
          }
          lista.replaceWith(frag);
          cursorAlFinal(foco);
        } else {
          // De puntos a numeros (o al reves)
          const nueva = document.createElement(tag);
          nueva.append(...lista.childNodes);
          lista.replaceWith(nueva);
          cursorAlFinal(li);
        }
      } else {
        let b = n.closest('p,h1,h2,h3,h6,div');
        if (!b || b === texto || !texto.contains(b)) {
          // (texto suelto: se envuelve)
          b = document.createElement('p'); texto.append(b);
        }
        const lista = document.createElement(tag), it = document.createElement('li');
        it.append(...b.childNodes);
        if (!it.firstChild) it.append(document.createElement('br'));
        lista.append(it);
        b.replaceWith(lista);
        cursorAlFinal(it);
      }
      guardarSeleccion(); pintarEstado(); tocar();
    }
    // Enter en un item vacio: sale de la lista (un parrafo nuevo abajo)
    texto.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey) return;
      const n = nodoCursor();
      const li = n && n.closest('li');
      if (!li || li.textContent.trim() || li.querySelector('img')) return;
      e.preventDefault();
      const lista = li.parentElement, p = document.createElement('p');
      p.append(document.createElement('br'));
      // (lo que quedaba despues de este item sigue en otra lista)
      const resto = [...lista.children].slice([...lista.children].indexOf(li) + 1);
      li.remove();
      lista.after(p);
      if (resto.length) { const otra = document.createElement(lista.tagName); otra.append(...resto); p.after(otra); }
      if (!lista.children.length) lista.remove();
      cursorAlFinal(p);
      guardarSeleccion(); pintarEstado(); tocar();
    });
    tamano.addEventListener('change', () => {
      volverSeleccion();
      // (los titulos no van adentro de una lista: primero sale de la lista)
      const n = nodoCursor();
      const li = n && n.closest('li');
      if (li && texto.contains(li)) alternarLista(li.parentElement.tagName);
      try { document.execCommand('formatBlock', false, tamano.value === 'p' ? 'P' : tamano.value.toUpperCase()); } catch { /* sigue */ }
      guardarSeleccion(); pintarEstado(); tocar();
    });
    function alternarCita() {
      volverSeleccion();
      const s = window.getSelection();
      const b = s && s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement).closest('blockquote');
      try { document.execCommand('formatBlock', false, b && texto.contains(b) ? 'P' : 'BLOCKQUOTE'); } catch { /* sigue */ }
      guardarSeleccion(); pintarEstado(); tocar();
    }
    function ponerEnlace() {
      guardarSeleccion();
      const s = window.getSelection();
      const elegido = s && s.rangeCount && dentro(s.anchorNode) ? s.toString() : '';
      const u = (window.prompt(L('Dirección del enlace (https://...)', 'Link address (https://...)'), /^https?:\/\//.test(elegido) ? elegido : 'https://') || '').trim();
      if (!u || u === 'https://') return;
      if (!/^https?:\/\/[^\s]+$/i.test(u)) { aviso(L('Esa dirección no sirve: tiene que empezar con https://', 'That address doesn\'t work: it has to start with https://')); return; }
      volverSeleccion();
      if (elegido) comando('createLink', u);
      else { try { document.execCommand('insertHTML', false, `<a href="${esc(u)}">${esc(u)}</a>&nbsp;`); } catch { /* sigue */ } tocar(); }
    }
    // Colores
    let paleta = null;
    function cerrarColores() { if (paleta) { paleta.remove(); paleta = null; } }
    function abrirColores() {
      if (paleta) { cerrarColores(); return; }
      guardarSeleccion();
      paleta = el('div', { class: 'ed-paleta', role: 'menu' },
        ...COLORES.map(([c, n]) => el('button', { type: 'button', class: 'ed-c', style: 'background:' + c, title: n, 'aria-label': n, onmousedown: (e) => e.preventDefault(), onclick: () => { cerrarColores(); comando('foreColor', c); } })),
        el('button', { type: 'button', class: 'ed-c ed-c-sin', title: L('Sin color', 'No color'), 'aria-label': L('Sin color', 'No color'), onmousedown: (e) => e.preventDefault(), onclick: () => { cerrarColores(); comando('removeFormat'); } }, '⌀'));
      barra.append(paleta);
      const r = bColor.getBoundingClientRect(), rb = barra.getBoundingClientRect();
      paleta.style.left = Math.max(0, r.left - rb.left) + 'px';
    }
    // Lo que esta activo donde esta el cursor (para que los botones lo muestren)
    function pintarEstado() {
      const q = (c) => { try { return document.queryCommandState(c); } catch { return false; } };
      bNeg.classList.toggle('on', q('bold')); bIta.classList.toggle('on', q('italic')); bSub.classList.toggle('on', q('underline')); bTac.classList.toggle('on', q('strikeThrough'));
      { const n0 = nodoCursor(); const l0 = n0 && n0.closest('ul,ol'); bLista.classList.toggle('on', !!(l0 && l0.tagName === 'UL')); bNum.classList.toggle('on', !!(l0 && l0.tagName === 'OL')); }
      const s = window.getSelection();
      const n = s && s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement);
      if (!n || !texto.contains(n)) return;
      const b = n.closest('h1,h2,h3,h6,p,li,blockquote');
      const tag = b && /^H[1236]$/.test(b.tagName) ? b.tagName.toLowerCase() : 'p';
      tamano.value = tag;
      bCita.classList.toggle('on', !!n.closest('blockquote'));
      let c = '';
      for (let x = n; x && x !== texto && !c; x = x.parentElement) c = colorDe(x);
      muestraColor.style.background = c || 'currentColor';
    }
    const alSeleccionar = () => { guardarSeleccion(); pintarEstado(); };
    document.addEventListener('selectionchange', alSeleccionar);

    // ── Fotos y videos ──
    // Sube uno: una foto da su direccion; un video, su renglon (el del chat: [file:nombre](direccion|peso))
    async function subirArchivo(f) {
      subiendo++; pintarMsg(esVideo(f) ? L('Subiendo el video…', 'Uploading the video…') : L('Subiendo la foto…', 'Uploading the photo…'));
      try {
        const r = await pedir('subir', { fotos: [f] }, 120000, (parte) => pintarMsg(cuantoVa(parte)));
        return (r && (r.linea || r.url)) || null;
      } catch (err) {
        if (sinSesion(err)) { irAEntrar(); return null; }
        aviso(queError(err.message));
        return null;
      } finally { subiendo--; pintarMsg(''); }
    }
    // (una foto va en su renglon: con el cursor en un item de una lista o en un titulo, va en un parrafo nuevo despues de
    // ese bloque; adentro de un item quedaba pegada al texto y se perdia al guardar, 12/12/2026)
    function lugarParaFoto() {
      const s = window.getSelection();
      if (!s || !s.rangeCount) return;
      const r0 = s.getRangeAt(0);
      let arriba = null;
      if (r0.startContainer === texto) {
        // (el cursor entre dos bloques, como al final del texto: Chrome igual la metia en el ultimo item)
        arriba = texto.childNodes[r0.startOffset - 1] || null;
        if (!arriba || arriba.nodeType !== 1 || !/^(UL|OL|H[1-6])$/.test(arriba.tagName)) return;
      } else {
        const n = nodoCursor();
        if (!n || !n.closest('li,h1,h2,h3,h4,h5,h6')) return;
        arriba = n;
        while (arriba.parentElement && arriba.parentElement !== texto) arriba = arriba.parentElement;
        if (arriba.parentElement !== texto) return;
      }
      const p = document.createElement('p');
      p.append(document.createElement('br'));
      arriba.after(p);
      const r = document.createRange(); r.setStart(p, 0); r.collapse(true);
      s.removeAllRanges(); s.addRange(r);
    }
    async function insertarFotos(files) {
      for (const f of files) {
        const r = sirve(f) && await subirArchivo(f);
        if (!r) continue;
        const html = (VIDEO_LINEA.test(r) ? videoHtml(r) : fotoHtml(r)) + '<p><br></p>';
        volverSeleccion();
        lugarParaFoto();
        try { document.execCommand('insertHTML', false, html); } catch { texto.insertAdjacentHTML('beforeend', html); }
        guardarSeleccion();
        tocar();
      }
    }
    inputFotos.addEventListener('change', () => { const fs = Array.from(inputFotos.files || []); inputFotos.value = ''; insertarFotos(fs.slice(0, 10)); });
    texto.addEventListener('click', (e) => {
      const x = e.target.closest && e.target.closest('.ed-foto-x');
      if (x) { const fig = x.closest('.ed-foto'); if (fig) { fig.remove(); tocar(); } }
    });
    // Pegar: el texto, sin el formato de otro lado (y las fotos y los videos, a subir)
    texto.addEventListener('paste', (e) => {
      const cd = e.clipboardData;
      if (!cd) return;
      const fs = Array.from(cd.files || []).filter((f) => /^(?:image|video)\//.test(f.type));
      e.preventDefault();
      if (fs.length) { guardarSeleccion(); insertarFotos(fs.slice(0, 10)); return; }
      const t = cd.getData('text/plain');
      if (t) { try { document.execCommand('insertText', false, t); } catch { /* sigue */ } tocar(); }
    });
    texto.addEventListener('drop', (e) => {
      const fs = Array.from((e.dataTransfer && e.dataTransfer.files) || []).filter((f) => /^(?:image|video)\//.test(f.type));
      if (!fs.length) return;
      e.preventDefault();
      // (donde se solto)
      const r = document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
      if (r) { seleccion = r; }
      insertarFotos(fs.slice(0, 10));
    });
    texto.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); ponerEnlace(); }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); publicar(); }
    });
    texto.addEventListener('input', () => { asegurarParrafo(); tocar(); pintarEstado(); });
    texto.addEventListener('focus', asegurarParrafo);
    texto.addEventListener('keyup', pintarEstado);
    texto.addEventListener('mouseup', pintarEstado);
    // Nombrar a alguien con @: la lista de la gente (foroWeb.cliente.js conMenciones; avisa al publicar: campana.js)
    if (typeof op.api.menciones === 'function') op.api.menciones(texto);

    // ── Borrador: se guarda solo ──
    let tGuardar = null;
    function tocar() {
      cambiado = true;
      mirarEnlaces();
      if (editando) return;
      if (resp) { clearTimeout(tGuardar); tGuardar = setTimeout(guardar, 700); return; }
      estado.textContent = L('Borrador · Guardando…', 'Draft · Saving…');
      clearTimeout(tGuardar);
      tGuardar = setTimeout(guardar, 700);
    }
    function vacio() { return !titulo.value.trim() && !texto.textContent.trim() && !texto.querySelector('.ed-foto') && !portada && !encuestaTieneAlgo(); }
    function guardar() {
      clearTimeout(tGuardar); tGuardar = null;
      if (editando || terminado) return;
      if (resp) { try { resp.guardar(aTexto(texto)); } catch { /* queda en la ventana */ } return; }
      const lista = leerBorradores(yo).filter((b) => !borrador || b.id !== borrador.id);
      if (vacio()) { if (borrador) guardarBorradores(yo, lista); borrador = null; estado.textContent = L('Borrador', 'Draft'); return; }
      borrador = { id: (borrador && borrador.id) || 'b' + Date.now().toString(36), titulo: titulo.value.trim(), texto: aTexto(texto), categoria: cat.value, portada, encuesta: encuestaBorrador(), en: Date.now() };
      const ok = guardarBorradores(yo, [borrador, ...lista]);
      estado.textContent = ok ? L('Borrador · Guardado', 'Draft · Saved') : L('Borrador · No se pudo guardar en este navegador', 'Draft · It couldn\'t be saved in this browser');
      return ok;
    }
    function cargar(b) {
      guardar();
      borrador = b;
      titulo.value = b.titulo || ''; crecerTitulo();
      texto.innerHTML = aHtml(b.texto);
      if (b.categoria) cat.value = b.categoria;
      portada = b.portada || ''; pintarPortada();
      if (conEncuesta) ponerEncuesta(b.encuesta && typeof b.encuesta === 'object' ? b.encuesta : null);
      estado.textContent = L('Borrador · Guardado', 'Draft · Saved');
      texto.focus();
    }
    // Borradores
    let menuB = null;
    function cerrarMenuB() { if (menuB) { menuB.remove(); menuB = null; } }
    if (bBorradores) bBorradores.addEventListener('click', () => {
      if (menuB) { cerrarMenuB(); return; }
      guardar();
      const lista = leerBorradores(yo);
      menuB = el('div', { class: 'ed-borradores', role: 'menu' },
        el('div', { class: 'ed-b-tit' }, L('Borradores', 'Drafts')),
        ...(lista.length ? lista.map((b) => el('div', { class: 'ed-b-fila' + (borrador && b.id === borrador.id ? ' actual' : '') },
          el('button', { type: 'button', class: 'ed-b-abrir', onclick: () => { cerrarMenuB(); if (!borrador || b.id !== borrador.id) cargar(b); } },
            el('b', null, b.titulo || L('Sin título', 'Untitled')), el('span', null, haceRato(b.en))),
          el('button', { type: 'button', class: 'ed-b-borrar', title: L('Borrar este borrador', 'Delete this draft'), 'aria-label': L('Borrar este borrador', 'Delete this draft'), onclick: (e) => {
            e.stopPropagation();
            if (!window.confirm(L('¿Borrar este borrador? No se puede recuperar.', 'Delete this draft? It can\'t be recovered.'))) return;
            guardarBorradores(yo, leerBorradores(yo).filter((x) => x.id !== b.id));
            if (borrador && b.id === borrador.id) borrador = null;
            cerrarMenuB(); bBorradores.click();
          } }, '×'))) : [el('div', { class: 'ed-b-vacio' }, L('Todavía no hay borradores guardados.', 'No saved drafts yet.'))]),
        el('button', { type: 'button', class: 'ed-b-nuevo', onclick: () => { cerrarMenuB(); guardar(); borrador = null; titulo.value = ''; crecerTitulo(); texto.innerHTML = ''; portada = ''; pintarPortada(); if (conEncuesta) ponerEncuesta(null); estado.textContent = L('Borrador', 'Draft'); titulo.focus(); } }, L('+ Empezar uno nuevo', '+ Start a new one')));
      cab.append(menuB);
    });

    // ── Publicar (o guardar lo editado) ──
    function pintarMsg(t, error) { msg.textContent = t || ''; msg.className = 'ed-msg' + (error ? ' error' : ''); }
    async function publicar() {
      if (publicando) return;
      if (subiendo) { pintarMsg(L('Esperá que termine de subir el archivo.', 'Wait for the file to finish uploading.'), true); return; }
      if (resp) {
        const cuerpoResp = aTexto(texto);
        if (!cuerpoResp) { pintarMsg(L('Escribí algo.', 'Write something.'), true); texto.focus(); return; }
        if (cuerpoResp.length > 50000) { pintarMsg(L('El texto es demasiado largo (hasta 50.000 letras).', 'The text is too long (up to 50,000 characters).'), true); return; }
        publicando = true; bPublicar.disabled = true;
        pintarMsg(L('Mandando…', 'Sending…'));
        try {
          guardar();
          await resp.publicar(cuerpoResp);
          cambiado = false; terminado = true;
          pintarMsg(L('¡Listo!', 'Done!'));
        } catch (err) {
          publicando = false; bPublicar.disabled = false;
          if (sinSesion(err)) { pintarMsg(L('Se cerró tu sesión: entrá de nuevo.', 'Your session ended: sign in again.'), true); irAEntrar(); return; }
          pintarMsg(queError(err.message), true);
        }
        return;
      }
      const t = titulo.value.trim();
      if (!t) { pintarMsg(L('Poné un título.', 'Add a title.'), true); titulo.focus(); return; }
      if (!editando && !cat.value) { pintarMsg(L('Elegí la categoría.', 'Choose a category.'), true); cat.focus(); return; }
      const cuerpoTexto = aTexto(texto);
      // La encuesta: al menos 2 opciones escritas (la pregunta vacia: la pagina puente pone el titulo)
      let encuesta = null;
      if (conEncuesta && encOn) {
        const opciones = inputsOpciones().map((i) => i.value.trim()).filter(Boolean);
        if (opciones.length < 2) {
          pintarMsg(L('La encuesta necesita al menos 2 opciones.', 'The poll needs at least 2 options.'), true);
          const vacia = inputsOpciones().find((i) => !i.value.trim());
          if (vacia) { vacia.focus(); cajaEnc.scrollIntoView({ block: 'nearest' }); }
          return;
        }
        encuesta = { pregunta: encPreg.value.trim(), opciones, multi: encMulti.checked };
      }
      if (!cuerpoTexto && !portada && !editando && !encuesta) { pintarMsg(L('Escribí algo.', 'Write something.'), true); texto.focus(); return; }
      if (cuerpoTexto.length > 50000) { pintarMsg(L('El texto es demasiado largo (hasta 50.000 letras).', 'The text is too long (up to 50,000 characters).'), true); return; }
      publicando = true; bPublicar.disabled = true;
      pintarMsg(editando ? L('Guardando…', 'Saving…') : L('Publicando…', 'Posting…'));
      try {
        if (editando) {
          const datos = { mensaje: editando.id, canal: editando.canal, texto: cuerpoTexto, portada };
          if (editando.titulo || t !== editando.tituloDerivado) { datos.titulo = t; datos.etiquetas = editando.etiquetas || []; }
          await pedir('editar', datos);
          cambiado = false; terminado = true;
          pintarMsg(L('¡Listo!', 'Done!'));
          const u = new URL(location.href); u.searchParams.set('nuevo', String(Date.now())); u.hash = '';
          location.replace(u.toString());
          return;
        }
        guardar();
        const r = await pedir('publicar', { canal: cat.value, titulo: t, texto: cuerpoTexto, portada, encuesta });
        if (borrador) guardarBorradores(yo, leerBorradores(yo).filter((b) => b.id !== borrador.id));
        borrador = null; cambiado = false; terminado = true;
        pintarMsg(L('¡Listo! Abriendo tu publicación…', 'Done! Opening your post…'));
        location.href = C.foro + L('/tema/', '/en/topic/') + r.tema + '?nuevo=' + Date.now();
      } catch (err) {
        publicando = false; bPublicar.disabled = false;
        if (sinSesion(err)) { pintarMsg(L('Se cerró tu sesión: entrá de nuevo.', 'Your session ended: sign in again.'), true); irAEntrar(); return; }
        pintarMsg(queError(err.message), true);
      }
    }
    bPublicar.addEventListener('click', publicar);

    // ── Abrir, agrandar y cerrar ──
    const celu = () => matchMedia('(max-width: 760px)').matches;
    function agrandar(si) {
      ventana.classList.toggle('ed-max', si);
      bMax.innerHTML = si ? ICO.min : ICO.max;
      bMax.title = si ? L('Achicar', 'Make smaller') : L('Agrandar', 'Make bigger');
      bMax.setAttribute('aria-label', si ? L('Volver a la ventana', 'Back to the window') : L('Agrandar a toda la pantalla', 'Full screen'));
      try { localStorage.setItem('cvforo_editor_grande', si ? '1' : '0'); } catch { /* sin guardar */ }
    }
    bMax.addEventListener('click', () => agrandar(!ventana.classList.contains('ed-max')));
    let grande = false;
    try { grande = localStorage.getItem('cvforo_editor_grande') === '1'; } catch { /* sin guardar */ }
    if (grande) agrandar(true);
    function cerrar() {
      if (editando && cambiado && !window.confirm(L('¿Salir sin guardar los cambios?', 'Leave without saving the changes?'))) return;
      guardar();
      // (respondiendo: lo escrito vuelve a la barra de abajo)
      if (resp && !terminado) { try { resp.cerrar(aTexto(texto)); } catch { /* queda guardado */ } }
      cerrarColores(); cerrarMenuB();
      fondo.remove();
      document.documentElement.classList.remove('ed-abierto');
      removeEventListener('beforeunload', alSalir);
      document.removeEventListener('keydown', alTeclado, true);
      document.removeEventListener('selectionchange', alSeleccionar);
      document.removeEventListener('mousedown', alApretar);
      document.removeEventListener('visibilitychange', alEsconder);
      abierto = null;
    }
    bCerrar.addEventListener('click', cerrar);
    fondo.addEventListener('mousedown', (e) => { if (e.target === fondo && !celu()) fondo.__afuera = true; });
    fondo.addEventListener('click', (e) => { if (e.target === fondo && fondo.__afuera) cerrar(); fondo.__afuera = false; });
    const alTeclado = (e) => {
      if (e.key === 'Escape') { if (paleta) cerrarColores(); else if (menuB) cerrarMenuB(); else cerrar(); e.stopPropagation(); }
    };
    document.addEventListener('keydown', alTeclado, true);
    const alApretar = (e) => {
      if (paleta && !paleta.contains(e.target) && e.target !== bColor && !bColor.contains(e.target)) cerrarColores();
      if (menuB && !menuB.contains(e.target) && e.target !== bBorradores) cerrarMenuB();
    };
    document.addEventListener('mousedown', alApretar);
    // Si se cierra o se recarga la pagina, lo escrito queda en el borrador
    const alSalir = (e) => { guardar(); if (editando && cambiado) { e.preventDefault(); e.returnValue = ''; } };
    addEventListener('beforeunload', alSalir);
    const alEsconder = () => { if (document.visibilityState === 'hidden') guardar(); };
    document.addEventListener('visibilitychange', alEsconder);

    document.body.appendChild(fondo);
    document.documentElement.classList.add('ed-abierto');
    crecerTitulo();
    // (atras: lo mismo que Escape, de a uno: los colores o los borradores, y si no, cerrar guardando el borrador)
    abierto = { ventana, enfocar: () => (resp || titulo.value ? texto : titulo).focus(), atras: alTeclado.bind(null, { key: 'Escape', stopPropagation() {} }) };
    // (si no se esta editando y quedo un borrador sin terminar, se ofrece seguirlo)
    // (con lo que vino del chat queda guardado como borrador enseguida, y recien ahi el chat lo borra de su cuadro)
    if (op.texto && !editando && !resp && guardar() && typeof op.alGuardar === 'function') { try { op.alGuardar(); } catch { /* sigue */ } }
    // (las fotos que se habian elegido en la barra de responder o en el cuadro del feed: se suben y van al final del texto)
    const tomarFotos = resp && typeof resp.tomarFotos === 'function' ? resp.tomarFotos : (dc && typeof dc.tomarFotos === 'function' ? dc.tomarFotos : null);
    let fotosTraidas = [];
    if (tomarFotos) { try { fotosTraidas = tomarFotos() || []; } catch { fotosTraidas = []; } }
    // (lo del cuadro del feed queda guardado como borrador, y recien ahi el cuadro se vacia; si no habia nada para guardar
    // (solo fotos, que se estan subiendo), tambien)
    if (dc && typeof dc.alGuardar === 'function' && (vacio() || guardar())) { try { dc.alGuardar(); } catch { /* sigue */ } }
    if (!editando && !op.cita && !op.texto && !resp && !dc) {
      const ult = leerBorradores(yo)[0];
      if (ult && Date.now() - ult.en < 7 * 86400e3) {
        const ofrecer = el('div', { class: 'ed-seguir' }, el('span', null, L('Tenés un borrador', 'You have a draft') + `: "${ult.titulo || L('Sin título', 'Untitled')}" (${haceRato(ult.en)}).`),
          el('button', { type: 'button', class: 'ed-boton', onclick: () => { ofrecer.remove(); cargar(ult); } }, L('Seguirlo', 'Continue it')),
          el('button', { type: 'button', class: 'ed-boton gris', onclick: () => ofrecer.remove() }, L('Empezar uno nuevo', 'Start a new one')));
        cuerpo.prepend(ofrecer);
      }
    }
    // (con el titulo ya puesto, desde el cuadro del feed, se sigue escribiendo el texto)
    const alTexto = !!(editando || resp || (dc && titulo.value.trim()));
    setTimeout(() => {
      (alTexto ? texto : titulo).focus();
      // (respondiendo, o desde el cuadro del feed: se sigue escribiendo al final de lo que venia)
      if ((resp && resp.texto) || (dc && alTexto)) { const r = document.createRange(); r.selectNodeContents(texto); r.collapse(false); const sl = window.getSelection(); if (sl) { sl.removeAllRanges(); sl.addRange(r); } }
    }, 30);
    if (fotosTraidas.length) setTimeout(() => {
      texto.focus();
      const r = document.createRange(); r.selectNodeContents(texto); r.collapse(false);
      const sl = window.getSelection(); if (sl) { sl.removeAllRanges(); sl.addRange(r); }
      guardarSeleccion();
      insertarFotos(fotosTraidas.slice(0, 10));
    }, 60);
  }

  // atras: el boton atras del celular adentro de CV Chat (foroWeb.cliente.js, cvAtrasPagina): true si el editor estaba
  // abierto (cierra lo de mas arriba, como Escape)
  window.cvForoEditor = { abrir, aTexto, aHtml, abierto: () => !!abierto, atras: () => { if (!abierto) return false; abierto.atras(); return true; } };
})();

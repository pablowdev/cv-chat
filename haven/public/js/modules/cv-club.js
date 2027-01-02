// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// Arriba de la lista de canales: la tarjeta "Ahora en el club" (club.js) y CV Foro; la "Guía del club" es un boton chico
// en la cabecera, al lado de "N miembros" (el dueño, 12/12/2026, eligio la opcion A de las fotos: la fila entera ocupaba
// mucho para algo que casi no se vuelve a abrir).
//  - #bienvenida y #das-deglas salen de la lista: sus mensajes se ven en la Guía, los mismos (con sus
//    reacciones, que se pueden tocar como en el chat; el enlace al mensaje de las reglas con su
//    tarjeta, que lleva al original). Los canales siguen existiendo: para cambiar la bienvenida o las
//    reglas se edita el mensaje ahi (los administradores tienen el atajo en la Guía). Si hay algo
//    nuevo en esos canales, el boton de la Guía lo marca con un puntito.
//  - La Guía se abre sola la primera vez que alguien entra a CV Chat en ese dispositivo.
//  - La categoria "SERVER STATS" (canales que solo mostraban un numero en el nombre) sale de la lista:
//    la tarjeta muestra quienes estan conectados y alguna mesa esperando rival; tocandola se abre
//    "El club hoy" (mensajes de hoy, cuantos hay en Discord y en CV Chat, mesas, los que se sumaron).
cvTemprano('club', function () {
  const GUIA = [{ canal: 'bienvenida', titulo: L('Bienvenida', 'Welcome') }, { canal: 'monedas', titulo: L('CV Coins y CV Club', 'CV Coins & CV Club') }, { canal: 'das-deglas', titulo: L('Reglas', 'Rules') }];
  const STATS = /server\s*stats/i;
  const BIENVENIDA_EN = 'cosas'; // a donde lleva "Darles la bienvenida"
  // los juegos, de sus fichas (registroJuegos): su dibujito, si sus mesas son de a dos y como sumarse
  let clubJuegos = [];
  const fichaClub = (id) => clubJuegos.find((j) => j.id === id) || {};
  const icono = (id) => fichaClub(id).icono || '🎲';
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/^#/, '').trim();
  const token = () => { try { return localStorage.getItem('haven_token'); } catch { return null; } };
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null && text !== '') n.textContent = text; return n; };
  const num = (n) => Number(n || 0).toLocaleString(L('es-AR', 'en-GB'));
  // Primera vez en este dispositivo (antes de que se anote el primer canal abierto)
  let primeraVez = false;
  // Quien viene del botón "Buscar rivales en CV Chat" de un juego (/app?channel=…&message=…&rivales=1) llega a ver si le
  // contestan, y quien viene de "Saludar en CV Chat" (cv-saludo.js), a saludar: la Guía no se le abre encima, queda para la
  // próxima vez que abra el chat. (En la pestaña, porque la primera vez pasa por la pantalla de entrar y vuelve sin eso)
  try {
    primeraVez = !localStorage.getItem('puente_guia_vista') && (!localStorage.getItem('puente_ultimo_canal') || localStorage.getItem('puente_guia_luego') === '1');
    if (/[?&]rivales=1\b/.test(location.search)) sessionStorage.setItem('puente_rivales', '1');
    if (primeraVez && (sessionStorage.getItem('puente_rivales') === '1' || sessionStorage.getItem('puente_saludo'))) { localStorage.setItem('puente_guia_luego', '1'); primeraVez = false; }
  } catch { /* sin almacenamiento */ }

  // Vino a un juego, a una mesa o al Marketplace (/app?juegos=…, /app?truco=…): se mira ahora, que después el chat limpia la dirección
  const aOtraCosa = /[?&](?!channel=|message=|thread=|rivales=|saludo=|app=|v=|de=)[\w-]+/.test(location.search);

  let app = null, datos = null, arriba = null, fila = null, tarjeta = null, hoja = null;

  const canalDe = (nombre) => (app.channels || []).find(c => c && !c.is_dm && !c.is_group && norm(c.name) === norm(nombre));
  const guia = () => GUIA.map(g => { const c = canalDe(g.canal); return c ? { ...g, code: c.code, ch: c } : null; }).filter(Boolean);
  function ocultos() {
    const s = new Set(guia().map(g => g.code));
    for (const c of app.channels || []) if (c && !c.is_dm && STATS.test(String(c.category || ''))) s.add(c.code);
    return s;
  }
  window.puenteClub = { cerrar: () => cerrar(), oculto: (code) => { if (!app) app = window.app; return !!(app && Array.isArray(app.channels) && ocultos().has(code)); } };

  // ── La lista ──
  function pintar() {
    const list = document.getElementById('channel-list');
    if (!list) return;
    const fuera = ocultos();
    const porCat = new Map();
    for (const it of list.querySelectorAll('.channel-item[data-code]')) {
      const o = fuera.has(it.dataset.code);
      if (it.classList.contains('puente-oculto') !== o) it.classList.toggle('puente-oculto', o);
      const cat = it.dataset.catGroup;
      if (cat != null) { const v = porCat.get(cat) || { todos: 0, fuera: 0 }; v.todos++; if (o) v.fuera++; porCat.set(cat, v); }
    }
    for (const h of list.querySelectorAll('.category-label[data-category]')) {
      const v = porCat.get(h.dataset.category);
      const o = !!(v && v.todos && v.todos === v.fuera);
      if (h.classList.contains('puente-oculto') !== o) h.classList.toggle('puente-oculto', o);
    }
    if (!guia().length && !datos) return;
    if (!arriba) armarArriba();
    if (list.firstElementChild !== arriba) list.insertBefore(arriba, list.firstChild);
    ponerGuia();
    // Algo nuevo en la bienvenida o las reglas: el puntito
    const nuevo = guia().some(g => (app.unreadCounts && app.unreadCounts[g.code]) > 0);
    fila.classList.toggle('puente-guia-nuevo', nuevo);
    fila.hidden = !guia().length;
  }

  // El boton de la Guía va en la cabecera de la columna, justo despues de "N miembros" (#puente-server-info: lo pone
  // cv-menu-celu.js cuando sabe cuantos son, y cv-gente.js lo cambia por un boton en el mismo lugar). Hasta que esta,
  // espera (lo vuelve a probar el observador de la cabecera)
  function ponerGuia() {
    const info = document.getElementById('puente-server-info');
    if (fila && info && info.nextElementSibling !== fila) info.after(fila);
  }

  function armarArriba() {
    arriba = el('div', 'puente-club-arriba');
    fila = el('button', 'puente-guia-btn');
    fila.id = 'puente-guia-btn'; fila.type = 'button'; fila.title = L('Guía del club: bienvenida, CV Coins y reglas', 'Club guide: welcome, CV Coins & rules');
    fila.append(el('span', 'puente-guia-icono', '📖'), el('span', 'puente-guia-nombre', L('Guía del club', 'Club guide')), el('span', 'puente-guia-punto'));
    fila.addEventListener('click', abrirGuia);
    tarjeta = el('div', 'puente-club-tarjeta');
    tarjeta.setAttribute('role', 'button'); tarjeta.tabIndex = 0; tarjeta.hidden = true;
    tarjeta.addEventListener('click', (e) => { if (e.target instanceof Element && e.target.closest('a[href]')) return; abrirHoy(); });
    tarjeta.addEventListener('keydown', (e) => { if (e.key === 'Enter') abrirHoy(); });
    // CV Foro (el dueño, 15/12/2026, opcion C): dos lineas compactas — arriba "CV Foro" + tiempo relativo o cantidad
    // con actividad + puntito rosa; abajo quien respondio (o publico) y en que tema, para que no parezca que un tema
    // viejo con una respuesta nueva es un tema recien creado.
    foroFila = el('button', 'puente-guia-fila puente-foro-fila');
    foroFila.type = 'button'; foroFila.hidden = true;
    const foroTop = el('span', 'puente-foro-top');
    foroTop.append(el('span', 'puente-guia-icono', '📰'), el('span', 'puente-guia-nombre', L('CV Foro', 'CV Forum')), el('span', 'puente-guia-sub'), el('span', 'puente-guia-punto'));
    foroFila.append(foroTop, el('span', 'puente-foro-act'));
    // Tocarla lleva directo a lo que dice (el dueño, 17/12/2026: "deberia llevar directamente a la respuesta nueva"): la
    // ultima respuesta, en su pagina y marcada (/ir del foro), o el tema si no tiene; y lo del foro queda visto
    foroFila.addEventListener('click', () => {
      if (!window.puenteForo) return;
      const top = foroTemas && foroTemas[0], ir = top && (top.ultima || top.url);
      if (!ir) { window.puenteForo.abrir(); return; }
      try { localStorage.setItem('cv_foro_visto', String(Date.now())); document.dispatchEvent(new CustomEvent('cv-foro-visto')); } catch { /* sin almacenamiento */ }
      window.puenteForo.abrir(ir);
    });
    arriba.append(tarjeta, foroFila);
    pedirForo();
    setInterval(() => { if (document.visibilityState === 'visible') pedirForo(); }, 120e3);
    document.addEventListener('cv-foro-visto', pintarForo);
    document.addEventListener('cv-en-ingles', pedirForo); // (le tocan los mensajes en ingles: el titulo del tema, tambien)
  }
  let foroFila = null, foroTemas = null;
  function pedirForo() {
    fetch('/puente/api/ahora' + (window.app && window.app._cvEnPide ? window.app._cvEnPide('?') : ''), { credentials: 'include', cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!foroFila || !d || !Array.isArray(d.foro) || !d.foro.length) return;
      foroTemas = d.foro;
      pintarForo();
    }).catch(() => {});
  }
  function haceCorto(ms) {
    if (!ms) return '';
    const min = Math.max(0, Math.floor((Date.now() - Number(ms)) / 60000));
    if (min < 1) return L('ahora', 'now');
    if (min < 60) return L('hace ' + min + ' min', `${min} min ago`);
    const h = Math.floor(min / 60);
    if (h < 24) return L('hace ' + h + ' h', `${h} h ago`);
    const d = Math.floor(h / 24);
    if (d === 1) return L('ayer', 'yesterday');
    return L('hace ' + d + ' d', `${d} d ago`);
  }
  function pintarForo() {
    if (!foroFila || !foroTemas || !foroTemas.length) return;
    // (la primera vez en este dispositivo: lo de los ultimos 3 dias)
    let desde = 0; try { desde = Number(localStorage.getItem('cv_foro_visto')) || 0; } catch { /* sin almacenamiento */ }
    if (!desde) desde = Date.now() - 3 * 864e5;
    const nuevos = foroTemas.filter((t) => Number(t.ultimo) > desde).length;
    const top = foroTemas[0];
    const esResp = Number(top.respuestas) > 0;
    const quien = (esResp ? (top.ultimoAutor || top.autor) : top.autor) || L('Alguien', 'Someone');
    const titulo = top.tema || '';
    const sub = foroFila.querySelector('.puente-guia-sub');
    if (sub) {
      sub.textContent = nuevos > 1
        ? (nuevos >= foroTemas.length ? L(nuevos + '+ con actividad', `${nuevos}+ active`) : L(nuevos + ' con actividad', `${nuevos} active`))
        : haceCorto(top.ultimo);
    }
    const act = foroFila.querySelector('.puente-foro-act');
    if (act) {
      act.textContent = '';
      if (titulo) {
        act.append(
          el('b', null, quien),
          document.createTextNode(esResp ? L(' respondió en ', ' replied in ') : L(' publicó ', ' posted ')),
          el('b', null, titulo)
        );
      }
    }
    foroFila.classList.toggle('puente-guia-nuevo', nuevos > 0);
    foroFila.title = titulo ? (quien + (esResp ? L(' respondió en ', ' replied in ') : L(' publicó ', ' posted ')) + titulo) : L('CV Foro', 'CV Forum');
    foroFila.hidden = false;
  }

  function foto(p, cls) {
    const c = el('span', 'puente-club-foto' + (cls ? ' ' + cls : ''));
    if (p && p.foto) { const i = el('img'); i.src = p.foto; i.alt = ''; i.loading = 'lazy'; i.onerror = () => { i.remove(); c.textContent = inicial(p); }; c.append(i); }
    else c.textContent = inicial(p);
    if (p && p.nombre) c.title = p.nombre;
    return c;
  }
  const inicial = (p) => String((p && p.nombre) || '?').trim().charAt(0).toUpperCase() || '?';
  const mesaTexto = (m) => m.quien + (fichaClub(m.juego).jugadores === 2 ? L(' espera rival', ' is waiting for an opponent') : L(' espera jugadores', ' is waiting for players'));
  // (una mesa que espera rival: el boton pregunta si jugar o mirar, en la ventanita)
  function entrar(m) { const b = el('button', 'puente-club-entrar', L('Entrar', 'Join')); b.type = 'button'; b.addEventListener('click', (e) => { e.stopPropagation(); ventanaMesa(m, true); }); return b; }
  // Abre un enlace del club aca mismo (lo agarra el que abre las mesas de los juegos); antes cierra la hoja de "El club hoy" si estaba abierta
  const irA = (href) => { cerrar(); const a = document.createElement('a'); a.href = href; a.hidden = true; document.body.append(a); a.click(); a.remove(); };
  // Sumarse a una mesa que espera rival: el evento de cada juego, y despues se abre la mesa
  function jugar(x, boton, cerrar) {
    const s = window.app && window.app.socket, ev = (fichaClub(x.juego).eventos || {}).unirse;
    let id = null; try { id = new URL(x.enlace, location.origin).searchParams.get(x.juego); } catch { /* sin id */ }
    if (!s || !s.connected || !ev || !id) { if (cerrar) cerrar(); irA(x.enlace); return; }
    boton.disabled = true;
    s.emit(ev, { id }, (r) => {
      boton.disabled = false;
      if (r && r.error) { try { window.app._showToast(r.error, 'error'); } catch { /* sin aviso */ } return; }
      if (cerrar) cerrar();
      irA(x.enlace);
    });
  }

  // BACITY: quienes andan por la ciudad ahora (un renglon, con "Entrar"; el servidor lo manda solo a quien puede entrar)
  const ciudadLista = (b, max) => {
    const nom = (b.quienes || []).map(q => q.nombre), inv = b.invitados | 0;
    const partes = nom.slice(0, max), resto = nom.length - partes.length + inv + (b.entrando | 0);
    if (resto > 0) partes.push(partes.length ? (resto === 1 ? L('1 más', '1 more') : L(resto + ' más', `${resto} more`)) : (resto === 1 ? L('1 invitado', '1 guest') : L(resto + ' invitados', `${resto} guests`)));
    return partes.length > 1 ? L(partes.slice(0, -1).join(', ') + ' y ' + partes[partes.length - 1], `${partes.slice(0, -1).join(', ')} and ${partes[partes.length - 1]}`) : (partes[0] || L('alguien', 'someone'));
  };
  // Los que no tienen nombre: invitados, o quien está entrando a una partida (el Cstrike dice quién es recién cuando
  // terminó de cargar el mapa)
  const sinNombre = (b) => {
    const con = (b.quienes || []).length > 0, inv = b.invitados | 0, ent = b.entrando | 0;
    const que = inv ? inv + (inv === 1 ? L(' invitado', ' guest') : L(' invitados', ' guests'))
      : ent ? ent + (con ? L(' entrando', ' joining') : ent === 1 ? L(' persona entrando', ' person joining') : L(' personas entrando', ' people joining')) : '';
    return que && (con ? L('y ', 'and ') : '') + que;
  };
  const soloEntran = (b) => (b.entrando | 0) > 0 && !(b.quienes || []).length && !(b.invitados | 0);
  // Los lugares donde se "anda" (BACITY, CV Hotel, Cstrike, Worms, Elastomania, Curveball, Hanzi Quest): como se dicen
  const LUGAR = {
    bacity: { fila: [L('anda', 'is'), L('andan', 'are'), L('por la ciudad', 'around the city')], ventana: L('en la ciudad ahora', 'in the city now'), sub: [L('Anda', 'Here now'), L('Andan', 'Here now')], link: L('Entrar a la ciudad ›', 'Enter the city ›'), ico: '🏙️' },
    hotel: { fila: [L('está', 'is'), L('están', 'are'), L('en el hotel', 'in the hotel')], ventana: L('en el hotel ahora', 'in the hotel now'), sub: [L('Está', 'Here now'), L('Están', 'Here now')], link: L('Entrar al hotel ›', 'Enter the hotel ›'), ico: '🏨' },
    cs16: { fila: [L('está', 'is'), L('están', 'are'), L('jugando', 'playing')], ventana: L('en la partida ahora', 'in the match now'), sub: [L('Juega', 'Playing'), L('Juegan', 'Playing')], link: L('Entrar a la partida ›', 'Join match ›'), ico: '🎯' },
    worms: { fila: [L('está', 'is'), L('están', 'are'), L('en Worms', 'in Worms')], ventana: L('en Worms ahora', 'in Worms now'), sub: [L('Juega', 'Playing'), L('Juegan', 'Playing')], link: L('Entrar a Worms ›', 'Join Worms ›'), ico: '🪱' },
    elasto: { fila: [L('está', 'is'), L('están', 'are'), L('en Elastomania', 'in Elastomania')], ventana: L('en Elastomania ahora', 'in Elastomania now'), sub: [L('Juega', 'Playing'), L('Juegan', 'Playing')], link: L('Entrar a Elastomania ›', 'Join Elastomania ›'), ico: '🏍️' },
    curveball: { fila: [L('está', 'is'), L('están', 'are'), L('en Curveball', 'in Curveball')], ventana: L('en Curveball ahora', 'in Curveball now'), sub: [L('Juega', 'Playing'), L('Juegan', 'Playing')], link: L('Entrar a Curveball ›', 'Join Curveball ›'), ico: '🏓' },
    hanzi: { fila: [L('está', 'is'), L('están', 'are'), L('en Hanzi Quest', 'in Hanzi Quest')], ventana: L('en Hanzi Quest ahora', 'in Hanzi Quest now'), sub: [L('Practica', 'Practicing'), L('Practican', 'Practicing')], link: L('Entrar a Hanzi Quest ›', 'Join Hanzi Quest ›'), ico: '🐼' },
  };
  const lugar = (b) => {
    const base = LUGAR[b.juego] || {
      fila: [L('está', 'is'), L('están', 'are'), L('en ' + (b.nombre || 'el juego'), `in ${b.nombre || 'the game'}`)],
      ventana: L('en ' + (b.nombre || 'el juego') + ' ahora', `in ${b.nombre || 'the game'} now`),
      sub: [L('Juega', 'Playing'), L('Juegan', 'Playing')],
      link: L('Entrar a ' + (b.nombre || 'el juego') + ' ›', `Join ${b.nombre || 'the game'} ›`),
      ico: '🎮',
    };
    if (b.juego === 'cs16' && b.mapa) {
      return { ...base, fila: [L('está', 'is'), L('están', 'are'), L('en ' + b.mapa, `in ${b.mapa}`)], ventana: L('en ' + b.mapa + ' ahora', `in ${b.mapa} now`) };
    }
    return base;
  };
  const lugares = () => [datos && datos.bacity, datos && datos.hotel, datos && datos.cs16, datos && datos.worms, datos && datos.elasto, datos && datos.curveball, datos && datos.hanzi].filter(b => b && b.gente > 0 && b.enlace);
  function filaCiudad(b) {
    if (!b || !(b.gente > 0) || !b.enlace) return null;
    const sitio = lugar(b);
    const r = el('div', 'puente-club-mesa puente-club-ciudad');
    const t = el('span', 'puente-club-mesa-txt');
    t.append(el('b', '', b.nombre + ':'), document.createTextNode(' ' + (soloEntran(b)
      ? (b.gente === 1 ? L('1 persona está entrando', '1 person is joining') : L(b.gente + ' personas están entrando', `${b.gente} people are joining`))
      : ciudadLista(b, 3) + ' ' + (b.gente === 1 ? sitio.fila[0] : sitio.fila[1]) + ' ' + sitio.fila[2])));
    const a = el('button', 'puente-club-entrar', L('Entrar', 'Join')); a.type = 'button'; a.title = L('Entrar a ' + b.nombre, `Join ${b.nombre}`);
    r.append(el('span', 'puente-club-mesa-ico', fichaClub(b.juego).icono || sitio.ico), t, a);
    // tocar el renglon (o su boton): primero la ventanita con quienes estan, y ahi Entrar o Cerrar
    r.title = L('Ver quiénes están', "See who's there");
    r.addEventListener('click', (e) => { e.stopPropagation(); ventanaCiudad(b); });
    return r;
  }
  let abierta = null; // la ventanita que está a la vista: se actualiza con cada dato nuevo
  function ventanaCiudad(b) {
    document.querySelector('.puente-club-ventana-fondo')?.remove();
    const fondo = el('div', 'puente-club-ventana-fondo');
    const v = el('div', 'puente-club-ventana');
    v.setAttribute('role', 'dialog'); v.setAttribute('aria-label', b.nombre);
    const cerrar = () => { fondo.remove(); document.removeEventListener('keydown', esc); };
    const esc = (e) => { if (e.key === 'Escape') cerrar(); };
    document.addEventListener('keydown', esc);
    fondo.addEventListener('click', (e) => { if (e.target === fondo) cerrar(); });
    const cab = el('div', 'puente-club-ventana-cab');
    cab.append(el('span', 'puente-club-ventana-ico', fichaClub(b.juego).icono || lugar(b).ico), el('span', 'puente-club-ventana-t', b.nombre));
    const s = el('div', 'puente-club-ventana-s'), sub = el('div', 'puente-club-ventana-sub'), l = el('ul', 'puente-club-ventana-lista');
    const llenar = (x) => {
      const sitio = lugar(x || b), entran = !!x && soloEntran(x);
      s.textContent = !x ? L('Ahora no hay nadie', 'Nobody there right now')
        : (x.gente === 1 ? L('1 persona', '1 person') : L(x.gente + ' personas', `${x.gente} people`)) + ' ' + (entran ? L('entrando a la partida', 'joining the match') : sitio.ventana);
      sub.hidden = l.hidden = !x || entran;
      sub.textContent = x && x.gente === 1 ? sitio.sub[0] : sitio.sub[1];
      l.replaceChildren();
      for (const q of (x && x.quienes) || []) { const li = el('li', 'puente-club-ventana-quien'); li.append(foto(q, 'chica'), el('span', '', q.nombre)); l.append(li); }
      const otros = x ? sinNombre(x) : '';
      if (otros) l.append(el('li', 'puente-club-gris', otros));
    };
    llenar(b);
    abierta = { juego: b.juego, fondo, llenar };
    v.append(cab, s, sub, l);
    const acc = el('div', 'puente-club-ventana-acc');
    const c = el('button', 'puente-club-ventana-cerrar', L('Cerrar', 'Close')); c.type = 'button'; c.addEventListener('click', cerrar);
    const en = el('button', 'puente-club-entrar', L('Entrar', 'Join')); en.type = 'button';
    en.addEventListener('click', () => { cerrar(); irA(b.enlace); });
    acc.append(c, en);
    v.append(acc);
    fondo.append(v);
    document.body.append(fondo);
  }

  function pintarTarjeta() {
    if (!tarjeta || !datos) return;
    const ciudades = lugares().map(filaCiudad).filter(Boolean);
    tarjeta.replaceChildren();
    const cab = el('div', 'puente-club-cab');
    const n = el('span', 'puente-club-n');
    n.append(el('span', 'puente-club-punto'), document.createTextNode(datos.conectados === 1 ? L('1 conectado', '1 online') : L(num(datos.conectados) + ' conectados', `${num(datos.conectados)} online`)));
    cab.append(el('span', 'puente-club-titulo', L('AHORA EN EL CLUB', 'NOW IN THE CLUB')), el('span', 'puente-club-flecha', '›'));
    tarjeta.append(cab);
    const fotos = el('div', 'puente-club-fotos');
    tarjeta.append(fotos);
    if (datos.fotos && datos.fotos.length) {
      const caras = el('div', 'puente-club-caras');
      const MAX = 4;
      // (cada cara va en su lugarcito, que se achica si no entran todas: se pisan mas, en lugar de cortarse la ultima)
      const poner = (x) => { const c = el('span', 'puente-club-cara'); c.append(x); caras.append(c); };
      datos.fotos.slice(0, MAX).forEach(p => poner(foto(p)));
      const resto = datos.conectados - Math.min(MAX, datos.fotos.length);
      if (resto > 0) poner(el('span', 'puente-club-foto puente-club-mas', '+' + resto));
      fotos.append(caras);
    }
    fotos.append(n);
    // Una partida propia (la que se esta jugando o la que espera rival): primero, con "Volver"
    const mia = (datos.mias || [])[0];
    if (mia && mia.enlace) {
      const r = el('div', 'puente-club-mesa');
      const t = el('span', 'puente-club-mesa-txt');
      const yo = String((window.app && window.app.user && (window.app.user.displayName || window.app.user.username)) || '').toLowerCase();
      const otros = (mia.quienes || []).filter(q => String(q).toLowerCase() !== yo);
      t.append(el('b', '', mia.nombre + ':'), document.createTextNode(' ' + (mia.quienes ? (otros.length ? L('tu partida con ' + otros.join(', '), `your game with ${otros.join(', ')}`) : L('tu partida', 'your game')) : L('tu mesa espera rival', 'your table is waiting for an opponent'))));
      // (si ya te toca: 'Te toca', titilando suave)
      const b = el('button', 'puente-club-entrar' + (mia.teToca ? ' puente-club-tetoca' : ''), mia.teToca ? L('Te toca', 'Your turn') : L('Volver', 'Back')); b.type = 'button'; b.title = mia.teToca ? L('Te toca jugar', "It's your turn to play") : L('Volver a tu partida', 'Back to your game');
      r.append(el('span', 'puente-club-mesa-ico', icono(mia.juego)), t, b);
      r.title = L('Volver a tu partida', 'Back to your game');
      r.addEventListener('click', (e) => { e.stopPropagation(); irA(mia.enlace); });
      tarjeta.append(r);
      for (const c of ciudades) tarjeta.append(c);
      tarjeta.hidden = false;
      return;
    }
    const m = (datos.abiertas || [])[0];
    // (si no hay ninguna esperando rival: la que se esta jugando ahora entre gente del club)
    const j = m ? null : (datos.enJuego || [])[0];
    if (m || j) {
      const r = el('div', 'puente-club-mesa');
      const t = el('span', 'puente-club-mesa-txt');
      const q = j && j.quienes;
      t.append(el('b', '', (m || j).nombre + ':'), document.createTextNode(' ' + (m ? mesaTexto(m) : L(q.slice(0, -1).join(', ') + ' y ' + q[q.length - 1] + ' están jugando', `${q.slice(0, -1).join(', ')} and ${q[q.length - 1]} are playing`))));
      r.append(el('span', 'puente-club-mesa-ico', icono((m || j).juego)), t);
      if (m) r.append(entrar(m));
      else if (j.enlace) { const a = el('a', 'puente-club-entrar', L('Mirar', 'Watch')); a.href = j.enlace; a.title = L('Mirar la partida', 'Watch the game'); r.append(a); }
      // tocar la partida (no el boton): la ventanita con el detalle (en el celular el renglon queda cortado)
      r.title = L('Ver la partida', 'See the game');
      r.addEventListener('click', (e) => {
        if (e.target instanceof Element && e.target.closest('a[href]')) { e.stopPropagation(); return; }
        e.stopPropagation(); ventanaMesa(m || j, !!m);
      });
      tarjeta.append(r);
    }
    for (const c of ciudades) tarjeta.append(c);
    tarjeta.hidden = false;
  }

  // La ventanita de una partida de la tarjeta: el juego, como esta, quienes juegan y el boton (Mirar o Entrar)
  function ventanaMesa(x, abierta) {
    document.querySelector('.puente-club-ventana-fondo')?.remove();
    const fondo = el('div', 'puente-club-ventana-fondo');
    const v = el('div', 'puente-club-ventana');
    v.setAttribute('role', 'dialog'); v.setAttribute('aria-label', x.nombre);
    const cerrar = () => { fondo.remove(); document.removeEventListener('keydown', esc); };
    const esc = (e) => { if (e.key === 'Escape') cerrar(); };
    document.addEventListener('keydown', esc);
    fondo.addEventListener('click', (e) => { if (e.target === fondo) cerrar(); });
    const cab = el('div', 'puente-club-ventana-cab');
    cab.append(el('span', 'puente-club-ventana-ico', icono(x.juego)), el('span', 'puente-club-ventana-t', x.nombre));
    v.append(cab);
    if (abierta) {
      v.append(el('div', 'puente-club-ventana-s', mesaTexto(x) + (x.detalle ? ' · ' + x.detalle : '')));
      v.append(el('div', 'puente-club-ventana-sub', L('Arma la mesa', 'Table opened by')));
      const l = el('ul', 'puente-club-ventana-lista'); l.append(el('li', '', x.quien)); v.append(l);
    } else {
      v.append(el('div', 'puente-club-ventana-s', L('Se está jugando ahora', 'Being played now')));
      v.append(el('div', 'puente-club-ventana-sub', (x.quienes || []).length === 1 ? L('Juega', 'Playing') : L('Juegan', 'Playing')));
      const l = el('ul', 'puente-club-ventana-lista');
      for (const q of x.quienes || []) l.append(el('li', '', q));
      v.append(l);
    }
    const acc = el('div', 'puente-club-ventana-acc');
    const c = el('button', 'puente-club-ventana-cerrar', L('Cerrar', 'Close')); c.type = 'button'; c.addEventListener('click', cerrar);
    acc.append(c);
    // (los botones abren la mesa aca mismo y cierran la ventanita; una que espera rival: jugarla o solo mirarla)
    if (x.enlace && abierta) {
      v.append(el('div', 'puente-club-ventana-pregunta', L('¿Querés jugar esta partida o solo mirarla?', 'Do you want to play this game or just watch it?')));
      const mi = el('button', 'puente-club-ventana-cerrar', L('👀 Mirar', '👀 Watch')); mi.type = 'button';
      mi.addEventListener('click', () => { cerrar(); irA(x.enlace); });
      const ju = el('button', 'puente-club-entrar', L('Jugar', 'Play')); ju.type = 'button';
      ju.addEventListener('click', () => jugar(x, ju, cerrar));
      acc.append(mi, ju);
    } else if (x.enlace) {
      const a = el('button', 'puente-club-entrar', L('👀 Mirar', '👀 Watch')); a.type = 'button';
      a.addEventListener('click', () => { cerrar(); irA(x.enlace); });
      acc.append(a);
    }
    v.append(acc);
    fondo.append(v);
    document.body.append(fondo);
  }

  // Los que juegan sin cuenta los nombra el servidor, en castellano (portada.js)
  function traducirQuienes(d) {
    const nombres = { 'la compu': L('la compu', 'the computer'), 'un invitado': L('un invitado', 'a guest') };
    for (const x of [...(d.enJuego || []), ...(d.mias || [])]) if (x.quienes) x.quienes = x.quienes.map((n) => (Object.hasOwn(nombres, n) ? nombres[n] : n));
  }
  let pidiendo = false;
  async function traerDatos() {
    const tk = token();
    if (!tk || pidiendo) return;
    pidiendo = true;
    try {
      const r = await fetch('/puente/api/club', { headers: { Authorization: 'Bearer ' + tk } });
      if (r.ok) {
        datos = await r.json(); traducirQuienes(datos); pintar(); pintarTarjeta(); if (hoja && hoja.dataset.que === 'hoy') llenarHoy();
        if (abierta && abierta.fondo.isConnected) abierta.llenar(lugares().find((x) => x.juego === abierta.juego));
      }
    } catch { /* la proxima */ }
    pidiendo = false;
  }

  // ── Las hojas (la Guía y "El club hoy"): toda la pantalla en el celular, una ventana en la PC ──
  function cerrar() {
    if (!hoja) return;
    // (se va con un fundido corto: si desaparece de golpe debajo del dedo, Android pinta un destello)
    const h = hoja; hoja = null;
    h.classList.add('puente-hoja-saliendo');
    setTimeout(() => h.remove(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 160);
    document.removeEventListener('keydown', tecla, true);
  }
  function tecla(e) { if (e.key === 'Escape') { e.stopPropagation(); cerrar(); } }
  function abrirHoja(que, titulo, icono) {
    cerrar();
    hoja = el('div', 'puente-hoja-fondo');
    hoja.dataset.que = que;
    const h = el('div', 'puente-hoja');
    h.id = que === 'guia' ? 'puente-guia' : 'puente-club-hoy';
    h.setAttribute('role', 'dialog'); h.setAttribute('aria-label', titulo);
    const cab = el('div', 'puente-hoja-cab');
    if (icono) cab.append(el('span', 'puente-hoja-icono', icono));
    cab.append(el('span', 'puente-hoja-titulo', titulo));
    const x = el('button', 'puente-hoja-x', '✕'); x.type = 'button'; x.title = L('Cerrar', 'Close'); x.addEventListener('click', cerrar);
    cab.append(x);
    const cuerpo = el('div', 'puente-hoja-cuerpo');
    h.append(cab, cuerpo);
    hoja.append(h);
    hoja.addEventListener('click', (e) => { if (e.target === hoja) cerrar(); });
    document.body.append(hoja);
    document.addEventListener('keydown', tecla, true);
    return cuerpo;
  }
  // Lo que lleva a otro lado (un canal, un mensaje, una mesa): se cierra la hoja y el panel de canales del celular
  document.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    const enHoja = hoja && hoja.contains(t), enTarjeta = tarjeta && tarjeta.contains(t);
    if (!enHoja && !enTarjeta) return;
    if (!t.closest('a[href], .puente-vista-chat, [data-ir]')) return;
    setTimeout(() => { if (enHoja) cerrar(); try { app && app._closeMobilePanels && app._closeMobilePanels(); } catch { /* sigue */ } }, 0);
  }, true);

  // ── La Guía ──
  // Los mensajes de un canal, como los manda Haven (con sus reacciones y autores)
  // Si la conexion esta caida (la app recien vuelve de segundo plano), espera a que vuelva (hasta 30 s)
  function conectado() {
    const s = app.socket;
    if (!s) return Promise.resolve(false);
    if (s.connected) return Promise.resolve(true);
    return new Promise((res) => {
      const t = setTimeout(() => { s.off('connect', ok); res(false); }, 30000);
      const ok = () => { clearTimeout(t); s.off('connect', ok); res(true); };
      s.on('connect', ok);
    });
  }
  async function traerConReintento(code, actual) {
    for (let i = 0; i < 3; i++) {
      if (!(await conectado())) return null;
      const l = await traer(code, actual);
      if (l) return l;
      if (!hoja) return null;
    }
    return null;
  }
  function traer(code, actual) {
    return new Promise((res) => {
      const s = app.socket;
      if (!s) return res(null);
      let t = null;
      const on = (d) => { if (!d || d.channelCode !== code || d.around) return; s.off('message-history', on); clearTimeout(t); res(Array.isArray(d.messages) ? d.messages : []); };
      s.on('message-history', on);
      t = setTimeout(() => { s.off('message-history', on); res(null); }, 8000);
      // (si justo es el canal abierto, se pide como lo pide Haven: le llega lo mismo)
      s.emit('get-messages', actual ? { code } : { code, limit: 20 });
    });
  }
  function marcarLeido(g) {
    const ch = g.ch;
    if (!ch || !(app.unreadCounts && app.unreadCounts[g.code] > 0) || !ch.latestMessageId) return;
    try { app.socket.emit('mark-read', { code: g.code, messageId: ch.latestMessageId }); } catch { return; }
    app.unreadCounts[g.code] = 0;
    try { app._updateBadge && app._updateBadge(g.code); } catch { /* sigue */ }
    pintar();
  }
  async function abrirGuia() {
    try { localStorage.setItem('puente_guia_vista', '1'); } catch { /* sin almacenamiento */ }
    const cuerpo = abrirHoja('guia', L('Guía del club', 'Club guide'), '📖');
    const lista = guia();
    const cajas = lista.map(g => {
      const sec = el('section', 'puente-guia-sec');
      sec.dataset.code = g.code;
      const cab = el('div', 'puente-guia-sec-cab');
      cab.append(el('span', 'puente-guia-sec-titulo', g.titulo.toUpperCase()));
      if (app.user && app.user.isAdmin) {
        const ed = el('button', 'puente-guia-editar', L('Editar en #' + g.ch.name, `Edit in #${g.ch.name}`)); ed.type = 'button'; ed.dataset.ir = '1';
        ed.addEventListener('click', () => { cerrar(); app.switchChannel(g.code); });
        cab.append(ed);
      }
      const msgs = el('div', 'puente-guia-msgs', L('Cargando…', 'Loading…'));
      sec.append(cab, msgs);
      cuerpo.append(sec);
      return { g, msgs };
    });
    const pie = el('div', 'puente-guia-pie', L('La volvés a ver tocando "Guía del club", arriba de los canales', 'You can see it again by tapping "Club guide", above the channels'));
    cuerpo.append(pie);
    // Con el chat en ingles, la traduccion de cada mensaje (cv-guia-en.js), mientras diga lo mismo que cuando se tradujo
    const traducido = L('es', 'en') === 'en' ? await import('./cv-guia-en.js?v=cvae1a9b').then((x) => x.enIngles, () => null) : null;
    for (const { g, msgs } of cajas) {
      const lista = await traerConReintento(g.code, app.currentChannel === g.code);
      if (!hoja || !msgs.isConnected) return;
      msgs.replaceChildren();
      if (!lista) {
        msgs.append(el('span', '', L('No se pudo cargar. ', "Couldn't load it. ")));
        const otra = el('button', 'puente-guia-editar', L('Reintentar', 'Try again')); otra.type = 'button';
        otra.addEventListener('click', () => abrirGuia());
        msgs.append(otra);
        continue;
      }
      const orden = lista.slice().sort((a, b) => a.id - b.id);
      let prev = null;
      for (const m of orden) {
        try { msgs.append(app._createMessageEl(traducido ? traducido(m) : m, prev)); prev = m; } catch (err) { console.warn('[puente] guia: mensaje', err); }
      }
      if (!orden.length) msgs.textContent = L('Todavía no hay nada acá.', 'Nothing here yet.');
      try { app._fetchLinkPreviews && app._fetchLinkPreviews(msgs); } catch { /* sin vistas previas */ }
      marcarLeido(g);
    }
  }
  // Las reacciones de la Guía: tocarlas suma o saca la propia, como en el chat
  function reaccionesDe(id, reacciones) {
    if (!hoja || hoja.dataset.que !== 'guia') return;
    const m = hoja.querySelector('.message[data-msg-id="' + id + '"], .message-compact[data-msg-id="' + id + '"]');
    if (!m) return;
    const viejo = m.querySelector('.reactions-row'); if (viejo) viejo.remove();
    let html = '';
    try { html = app._renderReactions(id, reacciones || []); } catch { return; }
    const cont = m.querySelector('.message-content');
    if (html && cont) cont.insertAdjacentHTML('afterend', html);
  }
  document.addEventListener('click', (e) => {
    const b = hoja && hoja.dataset.que === 'guia' && e.target instanceof Element && e.target.closest('#puente-guia .reaction-badge');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const m = b.closest('.message, .message-compact');
    const id = m && parseInt(m.dataset.msgId, 10), emoji = b.dataset.emoji;
    if (!id || !emoji) return;
    app.socket.emit(b.classList.contains('own') ? 'remove-reaction' : 'add-reaction', { messageId: id, emoji });
    // (la respuesta llega con "reactions-updated"; si no llega, se vuelve a pedir el canal)
    const sec = b.closest('.puente-guia-sec');
    const code = sec && sec.dataset.code;
    setTimeout(async () => {
      if (!code || !hoja) return;
      const lista = await traer(code, app.currentChannel === code);
      const msg = lista && lista.find(x => x.id === id);
      if (msg) reaccionesDe(id, msg.reactions);
    }, 900);
  }, true);

  // ── El club hoy ──
  function caja(titulo) { const c = el('div', 'puente-club-caja'); c.append(el('div', 'puente-club-caja-tit', titulo)); return c; }
  function dato(titulo, valor, punto, unidad) {
    const c = el('div', 'puente-club-dato');
    c.append(el('div', 'puente-club-caja-tit', titulo));
    const v = el('div', 'puente-club-valor');
    if (punto) v.append(el('span', 'puente-club-punto'));
    v.append(document.createTextNode(num(valor)));
    if (unidad) v.append(el('span', 'puente-club-unidad', unidad)); // (que se entienda que son personas, no mensajes)
    c.append(v);
    return c;
  }
  function llenarHoy() {
    const cuerpo = hoja && hoja.querySelector('.puente-hoja-cuerpo');
    if (!cuerpo || !datos) return;
    cuerpo.replaceChildren();
    const grilla = el('div', 'puente-club-datos');
    grilla.append(dato(L('CONECTADOS', 'ONLINE'), datos.conectados, true), dato(L('MENSAJES HOY', 'MESSAGES TODAY'), datos.mensajesHoy));
    if (datos.discord) grilla.append(dato(L('EN DISCORD', 'ON DISCORD'), datos.discord, false, L('miembros', 'members')));
    grilla.append(dato(L('EN CV CHAT', 'ON CV CHAT'), datos.cuentas, false, datos.cuentas === 1 ? L('miembro', 'member') : L('miembros', 'members')));
    cuerpo.append(grilla);
    if (datos.fotos && datos.fotos.length) {
      const c = caja(L('CONECTADOS AHORA', 'ONLINE NOW'));
      const g = el('div', 'puente-club-gente');
      for (const p of datos.fotos) { const x = el('span', 'puente-club-persona'); x.append(foto(p, 'chica'), el('span', '', p.nombre)); g.append(x); }
      if (datos.conectados > datos.fotos.length) g.append(el('span', 'puente-club-persona puente-club-gris', L('y ' + num(datos.conectados - datos.fotos.length) + ' más', `and ${num(datos.conectados - datos.fotos.length)} more`)));
      c.append(g); cuerpo.append(c);
    }
    // Las mesas: todo lo que muestra la tarjeta esta tambien aca. Las propias primero, con "Volver"
    const mias = datos.mias || [], abiertas = datos.abiertas || [], enJuego = datos.enJuego || [];
    const fila = (x, detalle, boton, alTocar) => {
      const r = el('div', 'puente-club-mesa');
      const t = el('span', 'puente-club-mesa-txt');
      t.append(el('b', '', x.nombre), document.createTextNode(detalle));
      r.append(el('span', 'puente-club-mesa-ico', icono(x.juego)), t, boton);
      r.addEventListener('click', alTocar); // (tocar la fila, y no el boton: en el celular el texto queda cortado)
      return r;
    };
    const botonIr = (texto, x, clase) => { const b = el('button', 'puente-club-entrar' + (clase || ''), texto); b.type = 'button'; b.dataset.ir = '1'; b.addEventListener('click', (e) => { e.stopPropagation(); irA(x.enlace); }); return b; };
    const volver = (x) => (x.teToca ? botonIr(L('Te toca', 'Your turn'), x, ' puente-club-tetoca') : botonIr(L('Volver', 'Back'), x));
    const mesas = caja(L('ESPERANDO RIVAL', 'WAITING FOR AN OPPONENT'));
    for (const m of mias.filter((x) => !x.quienes)) mesas.append(fila(m, (m.detalle ? ' ' + m.detalle : '') + ' · ' + L('tu mesa', 'your table'), volver(m), () => irA(m.enlace)));
    for (const m of abiertas) mesas.append(fila(m, (m.detalle ? ' ' + m.detalle : '') + ' · ' + m.quien, entrar(m), () => ventanaMesa(m, true)));
    if (mesas.childElementCount < 2) { // (solo el titulo)
      const r = el('div', 'puente-club-gris', L('Ninguna mesa esperando ahora. ', 'No tables waiting right now. '));
      const a = el('a', 'puente-club-link', L('Armar una partida ›', 'Start a game ›')); a.href = '/app?juegos';
      r.append(a); mesas.append(r);
    }
    cuerpo.append(mesas);
    // Las que se estan jugando (Truco, Pool, Ajedrez...), para mirarlas. Los juegos que tienen su lugar van abajo
    const jugando = [...mias.filter((x) => x.quienes), ...enJuego];
    if (jugando.length) {
      const c = caja(L('JUGANDO AHORA', 'PLAYING NOW'));
      for (const j of jugando) {
        const q = j.quienes, quienes = q.length < 2 ? q.join('') : q.slice(0, -1).join(', ') + L(' y ', ' and ') + q[q.length - 1];
        c.append(mias.includes(j) ? fila(j, ' · ' + quienes, volver(j), () => irA(j.enlace)) : fila(j, ' · ' + quienes, botonIr(L('Mirar', 'Watch'), j), () => ventanaMesa(j, false)));
      }
      cuerpo.append(c);
    }
    for (const bc of lugares()) {
      const c = caja(L('EN ' + String(bc.nombre).toUpperCase() + ' AHORA', `IN ${String(bc.nombre).toUpperCase()} NOW`));
      const g = el('div', 'puente-club-gente');
      for (const p of bc.quienes || []) { const x = el('span', 'puente-club-persona'); x.append(foto(p, 'chica'), el('span', '', p.nombre)); g.append(x); }
      const otros = sinNombre(bc);
      if (otros) g.append(el('span', 'puente-club-persona puente-club-gris', otros));
      c.append(g);
      const b = el('button', 'puente-club-link', lugar(bc).link); b.type = 'button'; b.dataset.ir = '1';
      b.addEventListener('click', () => irA(bc.enlace));
      c.append(b);
      cuerpo.append(c);
    }
    if (datos.nuevos && datos.nuevos.length) {
      const c = caja(datos.nuevos.length === 1 ? L('SE SUMÓ HOY', 'JOINED TODAY') : L('SE SUMARON HOY', 'JOINED TODAY'));
      const g = el('div', 'puente-club-gente');
      for (const p of datos.nuevos) { const x = el('span', 'puente-club-persona'); x.append(foto(p, 'chica'), el('span', '', p.nombre)); g.append(x); }
      c.append(g);
      const destino = canalDe(BIENVENIDA_EN);
      if (destino) {
        const b = el('button', 'puente-club-link', L((datos.nuevos.length === 1 ? 'Darle' : 'Darles') + ' la bienvenida en #' + destino.name + ' ›', `${datos.nuevos.length === 1 ? 'Say hi' : 'Say hi'} in #${destino.name} ›`));
        b.type = 'button'; b.dataset.ir = '1';
        b.addEventListener('click', () => { cerrar(); app.switchChannel(destino.code); });
        c.append(b);
      }
      cuerpo.append(c);
    }
  }
  function abrirHoy() {
    abrirHoja('hoy', L('El club hoy', 'The club today'));
    llenarHoy();
    traerDatos();
  }

  let tries = 0;
  (function wait() {
    app = window.app;
    if (!app || !app.socket || typeof app.switchChannel !== 'function' || typeof app._createMessageEl !== 'function' || !Array.isArray(app.channels) || !app.channels.length || !document.getElementById('channel-list')) {
      if (++tries < 240) setTimeout(wait, 500); return;
    }
    if (app.user && app.user.isGuest) return; // (los invitados del Truco no ven canales)
    const list = document.getElementById('channel-list');
    let pend = false;
    new MutationObserver(() => { if (!pend) { pend = true; requestAnimationFrame(() => { pend = false; pintar(); }); } }).observe(list, { childList: true });
    // (el boton de la Guía, cuando aparece "N miembros" en la cabecera, si llega despues que la lista)
    const cab = document.querySelector('[data-haven-region="navigation-sidebar"] .sidebar-header');
    if (cab) new MutationObserver(() => { if (fila && !fila.isConnected) ponerGuia(); }).observe(cab, { childList: true });
    // Los numeritos de sin leer cambian sin redibujar la lista
    // (momento '_updateBadge:listo', cv-base.js)
    cvAl('_updateBadge:listo', function () { try { if (fila) fila.classList.toggle('puente-guia-nuevo', guia().some(g => (this.unreadCounts && this.unreadCounts[g.code]) > 0)); } catch { /* sigue */ } });
    app.socket.on('reactions-updated', (d) => { if (d && d.messageId) reaccionesDe(d.messageId, d.reactions); });
    pintar();
    traerDatos();
    setInterval(() => { if (document.visibilityState === 'visible') traerDatos(); }, 60e3);
    // Cuando se arma, empieza o termina una partida (los juegos avisan a todos): la tarjeta al dia, sin
    // pedir de mas (como mucho una vez cada 3 segundos)
    let cambioT = null;
    // (y cuando cambia el turno de una partida propia: para el 'Te toca')
    // (los "cambio" de todos los juegos; los "estado" solo de los de pantalla: los de ventana mandan la partida en vivo)
    const alCambio = () => { if (!cambioT) cambioT = setTimeout(() => { cambioT = null; if (document.visibilityState === 'visible') traerDatos(); }, 3000); };
    (function conFichas() {
      registroJuegos().then((js) => {
        clubJuegos = js;
        for (const j of js) {
          const ev = j.eventos || {};
          if (ev.cambio) app.socket.on(ev.cambio, alCambio);
          if (ev.estado && j.cliente && j.cliente.tipo === 'pantalla') app.socket.on(ev.estado, alCambio);
        }
        pintarTarjeta();
      }).catch(() => setTimeout(conFichas, 10000));
    })();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') traerDatos(); });
    document.getElementById('mobile-menu-btn')?.addEventListener('click', () => traerDatos());
    // La primera vez en este dispositivo, la Guía sola, cuando la persona ya está en los canales: primero va lo que hace
    // falta para usar el chat (el código del email, web/email.js) y, si vino a un juego o al Marketplace, eso; hasta el
    // 21/12/2026 la Guía tapaba las dos cosas. Tampoco encima de otra ventana. Espera hasta una hora. (El juego de la
    // dirección tarda lo mismo en abrirse que esto en mirar: hasta que no se lo vio abierto, o 15 segundos, no se abre)
    if (primeraVez && guia().length) {
      const desde = Date.now();
      let llego = !aOtraCosa;
      const probar = () => {
        if (hoja || Date.now() - desde > 3600e3) return;
        const seVe = (m) => m.getClientRects().length > 0 && getComputedStyle(m).visibility !== 'hidden';
        const email = window.puenteEmail; // (si no está, no hace falta el código)
        const falta = email && email.listo && !email.listo() && (document.getElementById('puente-email-modal') || Date.now() - desde < 15e3);
        const otra = [...document.querySelectorAll('.modal-overlay, .modal, #puente-juegos, #puente-mercado')].some(seVe);
        if (otra || Date.now() - desde > 15e3) llego = true;
        if (llego && !falta && !otra && document.visibilityState === 'visible') { abrirGuia(); return; }
        setTimeout(probar, 1000);
      };
      setTimeout(probar, 1500);
    }
  })();
});

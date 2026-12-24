// CV Chat: la nieve de las fiestas (el dueño, 24/12/2026: "una nieve suave que cae... y que se acumule un poquito de nieve
// sobre el campo de texto... todo muy sutil para que no moleste el uso ni haga pesada la app"). Es una sola para la app de
// Windows, la de Android y el navegador. Sale y se va sola todos los años, del 24 de diciembre al 1 de enero inclusive, con
// la fecha del aparato; el resto del año no hace nada.
//
// Para que no moleste ni pese:
//  - los copos los dibuja un obrero aparte (Worker con OffscreenCanvas) a 30 cuadros por segundo: mientras nieva, el hilo de
//    la pagina no hace nada. Medido el 24/12/2026: un elemento animado por cada copo costaba el doble o el triple;
//  - empieza con el chat ya dibujado y el navegador libre: abrir la app tarda lo mismo;
//  - no se tocan (los clics y los dedos pasan de largo) y van por debajo de las hojas, las ventanas y los juegos;
//  - para sola: con la ventana en segundo plano, sin usar el chat por un rato, o con Juegos, el foro o el Marketplace
//    encima. Con "reducir el movimiento" (el del chat o el del sistema) no nieva, y si al aparato le cuesta, tampoco.

const UN_COPO_CADA = 15500; // pixeles cuadrados de pantalla: 24 copos en un celular, unos 70 en una compu
const RATO_SIN_USAR = 120000, RATO_SIN_FOCO = 20000, PASO_MONTON = 5000, PASOS_MONTON = 36; // (el monton crece en 3 minutos)

// Del 24 de diciembre al 1 de enero. La temporada lleva el año de su diciembre (lo juntado el año pasado no vale)
const enFecha = (d = new Date()) => (d.getMonth() === 11 && d.getDate() >= 24) || (d.getMonth() === 0 && d.getDate() === 1);
const temporada = (d = new Date()) => String(d.getMonth() === 0 ? d.getFullYear() - 1 : d.getFullYear());

// El obrero: esta funcion se manda como texto a un hilo aparte, asi que no puede usar nada de afuera
function obrero() {
  const CUADRO = 1000 / 30;
  // De lejos a cerca: que parte de los copos, su tamaño (px), su transparencia, los segundos en caer 900 px y el vaiven (px)
  const CAPAS = [
    { hasta: 0.5, t: [3.5, 5], o: [0.45, 0.7], s: [20, 27], v: [6, 14] },
    { hasta: 0.82, t: [6, 8], o: [0.6, 0.9], s: [15, 20], v: [10, 22] },
    { hasta: 1, t: [10, 14], o: [0.4, 0.6], s: [12, 16], v: [14, 28], estrella: true },
  ];
  const entre = ([a, b]) => a + Math.random() * (b - a);
  let lienzo = null, g = null, ancho = 0, alto = 0, escala = 1, copos = [], redondo = null, estrella = null;
  let anda = false, reloj = null, hora = 0, antes = 0, cuadros = 0, desde = 0, lentos = 0;

  function dibujos() {
    const lado = Math.ceil(28 * escala), hoja = () => { const o = new OffscreenCanvas(lado, lado); return [o, o.getContext('2d')]; };
    const [a, x] = hoja(), r = x.createRadialGradient(lado / 2, lado / 2, 0, lado / 2, lado / 2, lado * 0.35);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.45, 'rgba(255,255,255,0.72)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = r; x.fillRect(0, 0, lado, lado);
    const [b, y] = hoja();
    y.translate(lado / 2, lado / 2); y.scale(lado / 24, lado / 24); y.strokeStyle = '#fff'; y.lineWidth = 1.7; y.lineCap = 'round';
    for (const punta of [0, 1, 2]) {
      y.save(); y.rotate((punta * Math.PI) / 3); y.beginPath(); y.moveTo(0, -10); y.lineTo(0, 10);
      for (const s of [-1, 1]) { y.moveTo(-3, s * 7.5); y.lineTo(0, s * 4.8); y.lineTo(3, s * 7.5); }
      y.stroke(); y.restore();
    }
    redondo = a; estrella = b;
  }
  // (cayendo: ya repartidos por la pantalla; si no, aparecen de a poco desde arriba, como cuando empieza a nevar)
  function copo(i, cuantos, cayendo) {
    const q = (i + 0.5) / cuantos, c = CAPAS.find((k) => q < k.hasta) || CAPAS[2], dura = entre(c.s) * Math.max(0.6, alto / 900);
    return { x: Math.random(), t: entre(c.t), o: entre(c.o), v: entre(c.v), dura, vueltas: 1.5 + Math.random() * 1.5, fase: Math.random() * 6.283,
      deriva: (Math.random() - 0.5) * 60, giro: c.estrella ? (1 + Math.random() * 2) * (Math.random() < 0.5 ? -1 : 1) : 0, estrella: !!c.estrella,
      nace: cayendo ? hora - Math.random() * dura : hora + Math.random() * dura * 0.9 };
  }
  function cuadro() {
    reloj = null;
    if (!anda || !g) return;
    const t = performance.now();
    hora += Math.min(100, t - antes) / 1000; // (si se trabo un momento, los copos no saltan)
    antes = t;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, lienzo.width, lienzo.height);
    for (const f of copos) {
      if (hora < f.nace) continue;
      const p = ((hora - f.nace) / f.dura) % 1, x = f.x * ancho + Math.sin(f.fase + p * f.vueltas * 6.283) * f.v + f.deriva * p, y = p * (alto + 32) - 16;
      g.setTransform(escala, 0, 0, escala, x * escala, y * escala);
      if (f.giro) g.rotate(f.giro * p);
      g.globalAlpha = f.o;
      g.drawImage(f.estrella ? estrella : redondo, -f.t / 2, -f.t / 2, f.t, f.t);
    }
    // Si a este aparato le cuesta (menos de 15 cuadros por segundo tres veces seguidas, de a 3 segundos), avisa y no nieva mas
    if (++cuadros >= 45) {
      lentos = (t - desde) / cuadros > 66 ? lentos + 1 : 0;
      cuadros = 0; desde = t;
      if (lentos >= 3) { anda = false; postMessage('cuesta'); return; }
    }
    reloj = setTimeout(cuadro, Math.max(4, CUADRO - (performance.now() - t)));
  }
  onmessage = (e) => {
    const m = e.data;
    if (m.lienzo) { lienzo = m.lienzo; g = lienzo.getContext('2d'); }
    if (m.ancho) {
      ancho = m.ancho; alto = m.alto; escala = m.escala;
      lienzo.width = Math.round(ancho * escala); lienzo.height = Math.round(alto * escala);
      dibujos();
      const cayendo = m.cayendo || copos.length > 0;
      copos = Array.from({ length: m.cuantos }, (_, i) => copo(i, m.cuantos, cayendo));
    }
    if ('anda' in m) {
      clearTimeout(reloj);
      anda = m.anda;
      if (anda) { antes = desde = performance.now(); cuadros = 0; cuadro(); } else if (g) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, lienzo.width, lienzo.height); }
    }
  };
}

// La nieve juntada sobre una caja de w de ancho con las puntas redondeadas (r): el contorno, segun cuanto se junto (0 a 1).
// Siempre la misma forma: al volver a abrir el chat sigue como estaba. El 0 es el borde de arriba de la caja.
function monton(w, r, cuanto, mas = 0) {
  const ini = r * 0.3, fin = w - ini;
  const borde = (x) => { const d = x < r ? r - x : x > w - r ? x - (w - r) : 0; return d ? r - Math.sqrt(Math.max(0, r * r - d * d)) : 0; };
  const cola = (x) => { const k = Math.min(1, Math.max(0, Math.min(x - ini, fin - x) / 26)); return Math.sqrt(k * (2 - k)); };
  // (lomitas redondas, unas mas altas que otras, que se tocan entre si)
  const lomas = (x) => {
    let s = 0;
    for (let i = Math.floor(x / 34) - 2, hasta = i + 5; i <= hasta; i++) {
      const c = i * 34 + 11 * Math.sin(i * 2.4), ancho = 29 + 10 * Math.sin(i * 1.7 + 1), h = 3.5 + 1.5 * Math.sin(i * 2.9 + 0.5) + 1.1 * Math.sin(i * 0.77 + 2), q = 1 - ((x - c) / ancho) ** 2;
      if (q > 0) s += (h * Math.sqrt(q)) ** 5;
    }
    return s ** 0.2;
  };
  const gotas = (x) => 0.5 + 0.3 * Math.sin(x * 0.083 + 0.6) + 0.2 * Math.sin(x * 0.19 + 3.1);
  const arriba = [], abajo = [], n = Math.max(12, Math.round((fin - ini) / 4));
  for (let i = 0; i <= n; i++) {
    const x = ini + (fin - ini) * (i / n), y = borde(x), c = cola(x) * cuanto;
    arriba.push([x, y - c * (0.7 + lomas(x) + mas)]);
    abajo.unshift([x, y + c * (0.3 + 0.35 * gotas(x) * lomas(x))]);
  }
  const num = (v) => v.toFixed(2);
  const tramo = (pts) => pts.slice(1).map((p, i) => { const a = pts[i]; return `Q${num(a[0])} ${num(a[1])} ${num((a[0] + p[0]) / 2)} ${num((a[1] + p[1]) / 2)}`; }).join('');
  return `M${num(arriba[0][0])} ${num(arriba[0][1])}${tramo(arriba)}L${num(abajo[0][0])} ${num(abajo[0][1])}${tramo(abajo)}Z`;
}

const ESTILO = '.cv-nieve{position:fixed;left:0;top:0;width:100%;z-index:100000;pointer-events:none;opacity:0;transition:opacity 1.6s linear}'
  + '.cv-nieve.si{opacity:1}'
  + '.cv-nieve-monton{position:absolute;z-index:0;overflow:visible;pointer-events:none;transition:opacity .3s}'
  + '.cv-nieve-monton path{fill:url(#cv-nieve-tono)}.cv-nieve-monton path.halo{fill:#dfe9f6;opacity:.4;filter:blur(1.2px)}'
  // (respondiendo, editando o con fotos listas para mandar hay una barra apoyada sobre la caja: ahi no se junta)
  + 'html.puente-editando .cv-nieve-monton,body:is(.cv-respondiendo,.cv-fotos-en-cola,.cv-etiquetando) .cv-nieve-monton{opacity:0}'
  + '@media print{.cv-nieve,.cv-nieve-monton{display:none}}';

globalThis.cvNieve = { enFecha, temporada, monton, obrero }; // (para las pruebas: test/cvNieve.test.js)

cvTemprano('nieve', function () {
  // (en la ventanita de mensajes directos que abren el foro y la web, el chat va adentro de otra pagina: ahi no)
  if (window !== window.top) return;
  const root = document.documentElement, NS = 'http://www.w3.org/2000/svg', CLAVE = 'cv_nieve';
  let puesta = false, junto = 0, svg = null, mira = null, relojes = [];
  let lienzo = null, hilo = null, medida = null, anda = false, pintando = false, apagando = null, usado = 0, foco = 0, cuesta = false;
  const abierto = (n) => { try { return !!(window[n] && window[n].abierto()); } catch { return false; } };

  // ── Los copos ──
  const medidas = () => {
    const ancho = innerWidth, alto = innerHeight, escala = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(2100000 / (ancho * alto)));
    return { ancho, alto, escala, cuantos: Math.min(150, Math.max(20, Math.round((ancho * alto) / UN_COPO_CADA))) };
  };
  const ajustar = () => { medida = medidas(); lienzo.style.height = medida.alto + 'px'; };
  function armar() {
    lienzo = document.createElement('canvas');
    lienzo.className = 'cv-nieve';
    lienzo.setAttribute('aria-hidden', 'true');
    ajustar();
    const afuera = lienzo.transferControlToOffscreen();
    hilo = new Worker(URL.createObjectURL(new Blob([`(${obrero})()`], { type: 'text/javascript' })));
    hilo.onmessage = hilo.onerror = () => { cuesta = true; revisar(); };
    hilo.postMessage({ lienzo: afuera, ...medida, cayendo: junto > 0.1 }, [afuera]);
    document.body.appendChild(lienzo);
  }
  const ordenar = () => { const si = anda && !document.hidden; if (hilo && si !== pintando) { pintando = si; hilo.postMessage({ anda: si }); } };
  function seguir() {
    clearTimeout(apagando);
    try { if (!hilo) armar(); } catch { cuesta = true; if (lienzo) lienzo.remove(); return; } // (navegadores viejos: solo el monton)
    anda = true;
    lienzo.style.display = '';
    ordenar();
    requestAnimationFrame(() => requestAnimationFrame(() => { if (anda) lienzo.classList.add('si'); }));
  }
  function parar() {
    anda = false;
    lienzo.classList.remove('si');
    clearTimeout(apagando);
    apagando = setTimeout(() => { ordenar(); if (lienzo) lienzo.style.display = 'none'; }, 1700);
  }
  function revisar() {
    if (document.hidden) return;
    const t = Date.now();
    if (document.hasFocus()) foco = t;
    const si = puesta && !cuesta && !root.classList.contains('reduce-motion') && t - usado < RATO_SIN_USAR && t - foco < RATO_SIN_FOCO
      && !abierto('puenteJuegos') && !abierto('puenteForo') && !abierto('puenteMercado');
    if (si && !anda) seguir(); else if (!si && anda) parar();
  }
  const usar = () => { usado = Date.now(); if (puesta && !anda) revisar(); };
  const alVolver = () => { ordenar(); if (!document.hidden) usar(); };
  // (que se achique solo el alto no importa: es el teclado del celular; los copos siguen de largo por abajo)
  let girar = null;
  const alCambiar = () => { clearTimeout(girar); girar = setTimeout(() => { if (hilo && (innerWidth !== medida.ancho || innerHeight > medida.alto)) { ajustar(); hilo.postMessage(medida); } }, 500); };

  // ── El monton sobre el cuadro de escribir: crece de a poquito mientras nieva y queda ──
  // (el cuadro lo dibuja el ::before de la barra de escribir; en una tablet no hay, y el cuadro es el campo mismo)
  function caja(area) {
    const b = getComputedStyle(area, '::before'), px = (v) => parseFloat(v) || 0;
    if (b.content !== 'none') return { x: px(b.left), y: px(b.top), w: Math.round(area.clientWidth - px(b.left) - px(b.right)), r: px(b.borderTopLeftRadius) };
    const campo = document.getElementById('message-input'), c = campo.getBoundingClientRect(), a = area.getBoundingClientRect();
    return { x: c.left - a.left, y: c.top - a.top, w: Math.round(c.width), r: px(getComputedStyle(campo).borderTopLeftRadius) };
  }
  function dibujar() {
    const area = document.getElementById('message-input-area');
    if (!puesta || !area || !area.clientWidth || !junto) return;
    const { x, y, w, r } = caja(area);
    if (w < 80) return;
    if (!svg) {
      svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('class', 'cv-nieve-monton');
      svg.setAttribute('aria-hidden', 'true');
      svg.innerHTML = '<defs><linearGradient id="cv-nieve-tono" gradientUnits="userSpaceOnUse" x1="0" y1="-6" x2="0" y2="3"><stop offset="0" stop-color="#f7fafe"/><stop offset="1" stop-color="#b9c9df"/></linearGradient></defs><path class="halo"/><path/>';
      area.appendChild(svg);
    }
    svg.style.left = x + 'px'; svg.style.top = y + 'px';
    svg.setAttribute('width', w); svg.setAttribute('height', 1);
    svg.querySelector('.halo').setAttribute('d', monton(w, r, junto, 1.3));
    svg.lastChild.setAttribute('d', monton(w, r, junto));
  }
  function crecer() {
    if (!(anda || (cuesta && Date.now() - usado < RATO_SIN_USAR && !root.classList.contains('reduce-motion'))) || document.hidden || junto >= 1) return;
    junto = Math.min(1, junto + 1 / PASOS_MONTON);
    dibujar();
    try { localStorage.setItem(CLAVE, `${temporada()}:${junto.toFixed(3)}`); } catch { /* sin almacenamiento: empieza de cero cada vez */ }
  }

  // ── Empieza el 24 y se va el 2 ──
  const USOS = ['pointermove', 'pointerdown', 'touchstart', 'keydown', 'wheel'], OPC = { capture: true, passive: true };
  function poner() {
    puesta = true;
    if (!document.getElementById('cv-nieve-css')) { const st = document.createElement('style'); st.id = 'cv-nieve-css'; st.textContent = ESTILO; document.head.appendChild(st); }
    try { const [año, v] = String(localStorage.getItem(CLAVE) || '').split(':'); junto = año === temporada() ? Math.min(1, Math.max(0, Number(v) || 0)) : 0; } catch { junto = 0; }
    // (lo ya juntado aparece junto con el cuadro, sin esperar a los copos)
    const area = document.getElementById('message-input-area');
    if (area && typeof ResizeObserver === 'function') { mira = new ResizeObserver(dibujar); mira.observe(area); mira.observe(document.getElementById('message-input')); }
    const copos = () => {
      if (!puesta) return;
      usado = foco = Date.now();
      for (const t of USOS) addEventListener(t, usar, OPC);
      addEventListener('focus', usar);
      addEventListener('resize', alCambiar);
      document.addEventListener('visibilitychange', alVolver);
      document.addEventListener('haven:reduce-motion-change', revisar);
      relojes = [setInterval(revisar, 1500), setInterval(crecer, PASO_MONTON)];
      revisar();
    };
    (function esperar() {
      if (!root.classList.contains('puente-listo')) { setTimeout(esperar, 400); return; }
      setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(copos, { timeout: 4000 }) : copos()), 700);
    })();
  }
  function sacar() {
    puesta = false;
    for (const r of relojes.splice(0)) clearInterval(r);
    for (const t of USOS) removeEventListener(t, usar, OPC);
    removeEventListener('focus', usar);
    removeEventListener('resize', alCambiar);
    document.removeEventListener('visibilitychange', alVolver);
    document.removeEventListener('haven:reduce-motion-change', revisar);
    if (mira) { mira.disconnect(); mira = null; }
    if (svg) { svg.remove(); svg = null; }
    if (anda) parar();
    setTimeout(() => { if (puesta) return; if (hilo) hilo.terminate(); if (lienzo) lienzo.remove(); hilo = lienzo = null; pintando = false; }, 2000);
    try { localStorage.removeItem(CLAVE); } catch { /* sin almacenamiento */ }
  }
  const mirarFecha = () => { const si = cvNieve.enFecha(); if (si && !puesta) poner(); else if (!si && puesta) sacar(); };
  cvNieve.mirarFecha = mirarFecha;
  mirarFecha();
  setInterval(mirarFecha, 300000); // (el chat que queda abierto varios dias)
});

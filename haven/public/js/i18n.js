// ── Haven i18n Engine ─────────────────────────────────────────────────────
// Lightweight, dependency-free translation system for vanilla JS.
//
// Usage in JS:   t('auth.login.submit')
//                t('toasts.channel_created', { name: 'general', code: 'ABCD1234' })
// Usage in HTML: <button data-i18n="auth.login.submit">Login</button>
//                <input data-i18n-placeholder="app.sidebar.join_placeholder">
//                <button data-i18n-title="app.actions.logout">...</button>
// ──────────────────────────────────────────────────────────────────────────

const I18n = (() => {
  let _translations = {};
  let _fallback = null;   // base-language (DEFAULT) map for per-key fallback (#5451)
  let _locale = 'es';
  let _preference = 'auto';
  let _ready = null;  // shared init promise, ensures init() is only run once
  let _loadVersion = 0;
  let _languageChangeBound = false;

  // CV Chat: la huella de los textos de cada idioma (la pone el servidor en <meta name="cv-textos">, tools/puente/
  // instalable.js). Pedidos con ella, el navegador los guarda sin volver a preguntar al abrir la app; antes eran dos idas
  // y vueltas al servidor, una despues de la otra, antes de poder conectarse (10/12/2026)
  const _huellas = (() => {
    const h = {};
    try {
      const m = document.querySelector('meta[name="cv-textos"]');
      for (const par of String((m && m.content) || '').split(';')) {
        const [l, v] = par.split('=');
        if (l && v && /^[\w-]{4,64}$/.test(v)) h[l] = v;
      }
    } catch { /* sin huellas: como antes */ }
    return h;
  })();

  // Locales shipped: only complete catalogs. Spanish is the base; a new language is a
  // complete public/locales/<code>.json plus its code here (test/i18n.test.js checks
  // the files, the language selects and the server's list agree).
  const SUPPORTED = ['es', 'en'];
  const DEFAULT   = 'es';
  // CV Chat: el español con la bandera argentina (ar.svg; hasta el 4/12/2026 la cambiaba cv-pc-mensajes.js mirando toda la pagina)
  const FLAGS = { en: 'gb', fr: 'fr', de: 'de', es: 'ar', pl: 'pl', ru: 'ru', uk: 'ua', zh: 'cn', pt: 'br', ja: 'jp', ko: 'kr' };

  function _browserLocale() {
    const languages = Array.isArray(navigator.languages) && navigator.languages.length
      ? navigator.languages
      : [navigator.language || DEFAULT];
    for (const language of languages) {
      const locale = String(language || '').split('-')[0].toLowerCase();
      if (SUPPORTED.includes(locale)) return locale;
    }
    return DEFAULT;
  }

  // ── Detect preferred locale ──────────────────────────────────────────
  // Precedence:
  //   1. localStorage `haven_locale` (the user's explicit choice)
  //   2. server-configured `default_locale` from /api/public-config (#5386)
  //   3. browser language
  //   4. DEFAULT ('es')
  // CV Chat: en la pantalla de entrar, sin haber elegido, un navegador en ingles gana sobre el idioma del servidor (el
  // dueño, 22/12/2026); y con otro idioma decide el servidor, por el pais, y ya la manda en ingles (1/1/2027;
  // tools/puente/entrar-en.js, quiere). La barra de CV sigue la misma regla (tools/puente/web/barra.js, __cvLang)
  function _entrarEnIngles() {
    try {
      if (document.body.getAttribute('data-haven-page') !== 'auth') return false;
      if (document.documentElement.lang === 'en') return true;
      const primero = (Array.isArray(navigator.languages) && navigator.languages[0]) || navigator.language || '';
      return String(primero).split('-')[0].toLowerCase() === 'en';
    } catch { return false; }
  }
  function _readCvLangCookie() {
    try {
      const m = String(document.cookie || '').match(/(?:^|;\s*)cv_lang=([^;]+)/);
      if (!m) return null;
      const v = decodeURIComponent(m[1]).trim().toLowerCase().split('-')[0];
      return SUPPORTED.includes(v) ? v : null;
    } catch { return null; }
  }
  function _writeCvLangCookie(preference) {
    try {
      const host = String(location.hostname || '').toLowerCase();
      const esProd = host === 'circulovicioso.club' || host.endsWith('.circulovicioso.club');
      const dom = esProd ? '; Domain=.circulovicioso.club; Secure' : '';
      if (preference === 'auto') {
        document.cookie = `cv_lang=; Path=/; Max-Age=0; SameSite=Lax${dom}`;
      } else {
        document.cookie = `cv_lang=${preference}; Path=/; Max-Age=31536000; SameSite=Lax${dom}`;
      }
    } catch { /* sin cookies */ }
  }
  function _syncIdiomaServidor(preference) {
    try {
      const headers = { 'Content-Type': 'application/json' };
      let tok = null;
      try { tok = localStorage.getItem('haven_token'); } catch { /* nada */ }
      if (tok) headers.Authorization = 'Bearer ' + tok;
      fetch('/puente/api/idioma', {
        method: 'POST', credentials: 'same-origin', headers,
        body: JSON.stringify({ idioma: preference }), keepalive: true
      }).catch(() => {});
    } catch { /* sin red */ }
    try {
      document.querySelectorAll('iframe').forEach(f => {
        try { f.contentWindow.postMessage({ type: 'cv:idioma', idioma: preference === 'auto' ? _browserLocale() : preference, preferencia: preference }, '*'); } catch { /* cross-origin */ }
      });
    } catch { /* nada */ }
  }

  // CV Chat: las partes propias del chat (public/js/modules/cv-*.js) llevan sus textos al lado del codigo, en los dos
  // idiomas: L('castellano', 'english'). El idioma es el que elige _detect, pero decidido una sola vez por carga y sin
  // esperar a nadie: cambiarlo recarga la pagina (setLocale)
  const _enIngles = (() => {
    const cookie = _readCvLangCookie();
    if (cookie) return cookie === 'en';
    let elegido = null, servidor = null;
    try { elegido = localStorage.getItem('haven_locale'); servidor = localStorage.getItem('cv_locale_servidor'); } catch { /* sin guardado: castellano */ }
    if (elegido && SUPPORTED.includes(elegido)) return elegido === 'en';
    if (_entrarEnIngles()) return true;
    return servidor !== null && (servidor || _browserLocale()) === 'en';
  })();
  const L = (es, en) => (_enIngles ? en : es);

  async function _detect() {
    const cookieLang = _readCvLangCookie();
    if (cookieLang && SUPPORTED.includes(cookieLang)) {
      _preference = cookieLang;
      try { localStorage.setItem('haven_locale', cookieLang); } catch { /* nada */ }
      return cookieLang;
    }
    let stored = null;
    try { stored = localStorage.getItem('haven_locale'); } catch { /* storage blocked (private mode): keep the default */ }
    if (stored && SUPPORTED.includes(stored)) {
      _preference = stored;
      _writeCvLangCookie(stored);
      return stored;
    }
    _preference = 'auto';
    // Try server default. This only blocks for first-time visitors with no stored
    // choice (or an explicit Automatic choice), and uses a short timeout so a
    // slow/offline server can't hang init.
    // CV Chat: the answer is kept (cv_locale_servidor; '' = the server has none) and used right away on the next opens,
    // while it is asked again in the background for the one after: until 10/12/2026 every open of the app waited for
    // this request before asking for the texts
    const ask = (async () => {
      try {
        const ctrl = new AbortController();
        const timeout = setTimeout(() => ctrl.abort(), 1500);
        const res = await fetch('/api/public-config', { signal: ctrl.signal });
        clearTimeout(timeout);
        if (res.ok) {
          const cfg = await res.json();
          const found = cfg && typeof cfg.default_locale === 'string' && SUPPORTED.includes(cfg.default_locale) ? cfg.default_locale : '';
          try { localStorage.setItem('cv_locale_servidor', found); } catch { /* storage blocked: asked every time, as before */ }
          return found || null;
        }
      } catch { /* offline / not ready, fall through to browser detection */ }
      return null;
    })();
    // (no se guarda como elegido: adentro del chat sigue el idioma del servidor)
    if (_entrarEnIngles()) return 'en';
    let kept = null;
    try { kept = localStorage.getItem('cv_locale_servidor'); } catch { /* storage blocked */ }
    if (kept !== null) return kept && SUPPORTED.includes(kept) ? kept : _browserLocale();
    return (await ask) || _browserLocale();
  }

  // A locale file that failed to load once (the server restarting for an
  // update, a proxy or mobile network hiccup) left every t() showing its raw
  // key for the whole visit, timestamps reading "utils.today_at" most of all.
  // So each fetch gets a few tries.
  async function _fetchLocale(locale) {
    let lastErr = null;
    for (const wait of [0, 700, 2000]) {
      if (wait) await new Promise(r => setTimeout(r, wait));
      try {
        const res = await fetch(`/locales/${locale}.json` + (_huellas[locale] ? `?h=${_huellas[locale]}` : ''));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.json();
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr;
  }

  // The base language could not be loaded at all: keep trying in the background, and
  // once it arrives redo the page text and every timestamp already drawn.
  // (load() calls this again on each failure, up to 8 tries in all.)
  let _lateRetryTimer = null;
  let _lateRetries = 0;
  function _retryLater() {
    if (_lateRetryTimer || _lateRetries >= 8) return;
    _lateRetries++;
    _lateRetryTimer = setTimeout(async () => {
      _lateRetryTimer = null;
      if (Object.keys(_translations).length) return;
      if (await load(DEFAULT)) {
        applyDOM();
        window.app?._refreshTimeLabels?.();
        document.dispatchEvent(new CustomEvent('haven:localechange', { detail: { locale: DEFAULT, preference: _preference } }));
      }
    }, 15000 * _lateRetries);
  }

  // ── Load a locale JSON file ──────────────────────────────────────────
  async function load(locale) {
    if (!SUPPORTED.includes(locale)) locale = DEFAULT;
    const version = ++_loadVersion;
    // CV Chat: the base language is asked for together with the locale, not after it (10/12/2026: one round trip less)
    const baseRequest = (locale !== DEFAULT && !_fallback)
      ? _fetchLocale(DEFAULT).catch((err) => { console.warn('[i18n] Base language unavailable, missing keys show as keys:', err.message); return null; })
      : null;
    try {
      const translations = await _fetchLocale(locale);
      let fallback = _fallback;
      if (baseRequest) fallback = (await baseRequest) || fallback;
      // A slower earlier request must never overwrite a newer language choice.
      if (version !== _loadVersion) return false;
      _translations = translations;
      _locale = locale;
      document.documentElement.lang = locale;
      // Keep the base language so a key missing from another locale falls back
      // to readable text instead of a raw dotted key (#5451).
      if (locale === DEFAULT) {
        _fallback = translations;
      } else if (fallback) {
        _fallback = fallback;
      }
      return true;
    } catch (err) {
      if (version !== _loadVersion) return false;
      console.warn(`[i18n] Failed to load locale "${locale}":`, err.message);
      if (locale !== DEFAULT) {
        console.info(`[i18n] Falling back to "${DEFAULT}"`);
        return load(DEFAULT);
      }
      _retryLater();
      return false;
    }
  }

  // ── Translate a dot-notation key with optional interpolation ─────────
  // Example: t('toasts.channel_created', { name: 'general', code: 'ABC' })
  //          → 'Channel "#general" created!\nCode: ABC'
  function _lookup(tree, key) {
    return key.split('.').reduce(
      (obj, k) => (obj != null && Object.prototype.hasOwnProperty.call(obj, k) ? obj[k] : null),
      tree
    );
  }

  function t(key, params = {}) {
    let val = _lookup(_translations, key);
    // Fall back to the base language for keys the active locale is missing, so the UI
    // shows real text instead of a raw dotted key like "modals.foo.title"
    // (#5451). The raw key is only returned when the base language lacks it too, a
    // genuine gap worth surfacing.
    if ((val === null || val === undefined) && _fallback && _fallback !== _translations) {
      val = _lookup(_fallback, key);
    }
    if (val === null || val === undefined) {
      // Key not found anywhere: return the raw key so the gap is visible.
      return key;
    }
    let str = String(val);
    for (const [k, v] of Object.entries(params)) {
      str = str.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), String(v));
    }
    return str;
  }

  // ── Apply data-i18n* attributes to DOM elements ──────────────────────
  // Can be scoped to a subtree by passing a root element.
  function applyDOM(root = document) {
    // Text content
    root.querySelectorAll('[data-i18n]').forEach(el => {
      const val = t(el.dataset.i18n);
      if (val !== el.dataset.i18n) el.textContent = val;
    });
    // innerHTML (use sparingly, only for trusted keys with HTML entities/tags)
    root.querySelectorAll('[data-i18n-html]').forEach(el => {
      const val = t(el.dataset.i18nHtml);
      if (val !== el.dataset.i18nHtml) el.innerHTML = val;
    });
    // Placeholder attributes
    root.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
      const val = t(el.dataset.i18nPlaceholder);
      if (val !== el.dataset.i18nPlaceholder) el.placeholder = val;
    });
    // Title attributes (tooltips)
    root.querySelectorAll('[data-i18n-title]').forEach(el => {
      const val = t(el.dataset.i18nTitle);
      if (val !== el.dataset.i18nTitle) el.title = val;
    });
    // ARIA labels
    root.querySelectorAll('[data-i18n-aria-label]').forEach(el => {
      const val = t(el.dataset.i18nAriaLabel);
      if (val !== el.dataset.i18nAriaLabel) el.setAttribute('aria-label', val);
    });
    // Alternative text for meaningful images
    root.querySelectorAll('[data-i18n-alt]').forEach(el => {
      const val = t(el.dataset.i18nAlt);
      if (val !== el.dataset.i18nAlt) el.alt = val;
    });
    // Label attributes (for optgroup and similar controls)
    root.querySelectorAll('[data-i18n-label]').forEach(el => {
      const val = t(el.dataset.i18nLabel);
      if (val !== el.dataset.i18nLabel) el.label = val;
    });
  }

  // ── Initialise: detect locale, load file, apply DOM ──────────────────
  // Idempotent: multiple callers share the same promise so the fetch
  // only happens once, regardless of how many times init() is called.
  function init() {
    if (_ready) return _ready;
    _ready = (async () => {
      const locale = await _detect();
      await load(locale);
      if (document.readyState === 'loading') {
        await new Promise(r => document.addEventListener('DOMContentLoaded', r, { once: true }));
      }
      applyDOM();
      if (!_languageChangeBound && typeof window.addEventListener === 'function') {
        _languageChangeBound = true;
        window.addEventListener('languagechange', () => {
          if (_preference === 'auto') {
            try { window.location.reload(); } catch { /* non-browser test harness or embedded view without reload */ }
          }
        });
      }
    })();
    return _ready;
  }

  // ── Change locale at runtime (e.g. from a language picker) ───────────
  // Persist first and reload immediately. Waiting for a locale fetch here lets
  // rapid selections finish out of order, and dynamically rendered UI still
  // needs a full render in the selected language.
  async function setLocale(locale) {
    const preference = locale === 'auto' ? 'auto' : (SUPPORTED.includes(locale) ? locale : DEFAULT);
    _preference = preference;
    try { localStorage.setItem('haven_locale', preference); } catch { /* storage blocked (private mode): nothing is remembered, nothing else breaks */ }
    _writeCvLangCookie(preference);
    _syncIdiomaServidor(preference);
    try {
      window.location.reload();
      return;
    } catch { /* non-browser test harness or embedded view without reload */ }
    const resolved = await _detect();
    await load(resolved);
    applyDOM();
    document.dispatchEvent(new CustomEvent('haven:localechange', { detail: { locale: resolved, preference } }));
  }

  function _escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
  }

  // Native <option> elements cannot contain images and several Linux/Windows
  // font stacks render regional-indicator emoji as letters. Keep the select as
  // the source of truth while presenting bundled, OS-independent SVG flags.
  function buildLocalePicker(target) {
    const select = typeof target === 'string' ? document.querySelector(target) : target;
    if (!select) return null;
    if (select.dataset.havenPicker) {
      select._havenPickerSync?.();
      return select._havenPickerSync || null;
    }
    select.dataset.havenPicker = '1';

    const options = Array.from(select.options).map(option => ({
      value: option.value,
      label: option.textContent.trim() || option.value,
      flag: FLAGS[option.value] || null,
      automatic: option.value === 'auto' || option.value === ''
    }));

    // "Automatic" on its own does not tell you which language you actually got,
    // and on a server whose admin has set a default language that is the entry
    // every first-time visitor is sitting on. It read as though the server
    // setting was being ignored when in fact it had been applied. So name the
    // resolved locale on the Automatic row: "Automatic (Portugues)". (#5538)
    const autoLabelFor = option => {
      if (!option.automatic) return option.label;
      const resolved = options.find(o => o.value === _locale);
      if (!resolved || resolved.value === option.value) return option.label;
      // "Portugues (Brasil)" inside another bracket reads badly, so the
      // language's own parenthetical is dropped for this one use.
      const short = resolved.label.split(' (')[0].trim() || resolved.label;
      return `${option.label} (${short})`;
    };
    const wrap = document.createElement('div');
    wrap.className = 'lang-picker';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'lang-picker-btn';
    button.setAttribute('aria-haspopup', 'listbox');
    button.setAttribute('aria-expanded', 'false');
    const list = document.createElement('div');
    list.className = 'lang-picker-list';
    list.setAttribute('role', 'listbox');
    list.hidden = true;

    const faceFor = option => {
      const icon = option.flag
        ? `<img class="lang-flag" src="/emoji/flags/${option.flag}.svg" alt="">`
        : `<span class="lang-flag lang-flag-text${option.automatic ? ' lang-flag-auto' : ''}" aria-hidden="true">${option.automatic ? 'A' : _escapeHtml(option.value.toUpperCase())}</span>`;
      return `${icon}<span class="lang-name">${_escapeHtml(autoLabelFor(option))}</span>`;
    };
    list.innerHTML = options.map(option =>
      `<button type="button" class="lang-picker-item" role="option" data-value="${_escapeHtml(option.value)}">${faceFor(option)}</button>`
    ).join('');

    const items = Array.from(list.querySelectorAll('.lang-picker-item'));
    const close = (restoreFocus = false) => {
      list.hidden = true;
      button.setAttribute('aria-expanded', 'false');
      document.removeEventListener('click', onOutside, true);
      if (restoreFocus) button.focus();
    };
    const focusSelected = () => {
      const selected = items.find(item => item.getAttribute('aria-selected') === 'true') || items[0];
      selected?.focus();
    };
    const open = (moveFocus = false) => {
      list.hidden = false;
      button.setAttribute('aria-expanded', 'true');
      setTimeout(() => document.addEventListener('click', onOutside, true), 0);
      if (moveFocus) focusSelected();
    };
    const onOutside = event => { if (!wrap.contains(event.target)) close(); };
    const sync = () => {
      const current = options.find(option => option.value === select.value) || options[0];
      if (!current) return;
      button.innerHTML = `${faceFor(current)}<span class="lang-caret">▾</span>`;
      list.querySelectorAll('.lang-picker-item').forEach(item => {
        const selected = item.dataset.value === current.value;
        item.classList.toggle('active', selected);
        item.setAttribute('aria-selected', String(selected));
      });
    };

    // CV Chat: en Configuración los idiomas se eligen en la hoja de "Más" de la barra de CV (barra.js cvBarra.lista): en
    // el celular sube desde abajo y en la compu queda en el medio (el dueño eligió esa forma el 11/12/2026, y la pidió
    // también en la compu). Sin esa barra, y en la pagina de entrar, la lista de siempre
    const enHoja = () => {
      try {
        return !!(window.cvBarra && typeof window.cvBarra.lista === 'function' && select.closest('#settings-modal'));
      } catch { return false; }
    };
    const abrirHoja = () => {
      // Lo que da "Automático": el idioma del club si el servidor tiene uno (cv_locale_servidor, de _detect), si no el del
      // celular
      let delClub = '';
      try { delClub = localStorage.getItem('cv_locale_servidor') || ''; } catch { /* sin almacenamiento */ }
      if (!SUPPORTED.includes(delClub)) delClub = '';
      const da = options.find(o => o.value === (_preference === 'auto' ? _locale : (delClub || _browserLocale())));
      const corto = da ? (da.label.split(' (')[0].trim() || da.label) : '';
      const autoSub = !da ? null : _locale === 'es' ? `${corto}, el idioma ${delClub && da.value === delClub ? 'del club' : 'de tu celular'}` : corto;
      window.cvBarra.lista({
        titulo: t('settings.language_section.label'),
        sub: t('settings.language_section.hint'),
        filas: options.map(option => ({
          imagen: option.flag ? `/emoji/flags/${option.flag}.svg` : null,
          icono: option.automatic ? 'globo' : null,
          letras: !option.flag && !option.automatic ? option.value.toUpperCase() : null,
          t: option.label,
          sub: option.automatic ? autoSub : null,
          actual: option.value === select.value,
          elegir: () => {
            select.value = option.value;
            sync();
            select.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }))
      });
    };

    button.addEventListener('click', event => {
      event.stopPropagation();
      if (list.hidden && enHoja()) { abrirHoja(); return; }
      if (list.hidden) open(event.detail === 0); else close();
    });
    button.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        event.stopPropagation();
        open(true);
      } else if (event.key === 'Escape' && !list.hidden) {
        event.preventDefault();
        event.stopPropagation();
        close(true);
      }
    });
    list.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close(true);
        return;
      }
      const current = event.target.closest('.lang-picker-item');
      if (!current) return;
      const index = items.indexOf(current);
      let nextIndex = null;
      if (event.key === 'ArrowDown') nextIndex = (index + 1) % items.length;
      else if (event.key === 'ArrowUp') nextIndex = (index - 1 + items.length) % items.length;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = items.length - 1;
      if (nextIndex !== null) {
        event.preventDefault();
        event.stopPropagation();
        items[nextIndex]?.focus();
      }
    });
    items.forEach(item => {
      item.addEventListener('click', event => {
        event.stopPropagation();
        select.value = item.dataset.value;
        sync();
        close();
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
    });

    select._havenPickerSync = sync;
    sync();
    wrap.appendChild(button);
    wrap.appendChild(list);
    select.parentElement.insertBefore(wrap, select);
    select.classList.add('lang-select-hidden');
    return sync;
  }

  function syncLocalePicker(target) {
    const select = typeof target === 'string' ? document.querySelector(target) : target;
    select?._havenPickerSync?.();
  }

  return {
    init,
    load,
    setLocale,
    buildLocalePicker,
    syncLocalePicker,
    t,
    L,
    applyDOM,
    get locale()    { return _locale; },
    get preference(){ return _preference; },
    get supported() { return [...SUPPORTED]; },
  };
})();

// ── Global helpers ───────────────────────────────────────────────────────
window.i18n = I18n;

/** Shorthand: t('key') or t('key', { param: value }) */
window.t = (key, params) => I18n.t(key, params);

/** CV Chat: L('castellano', 'english'), para los textos de public/js/modules/cv-*.js */
window.L = I18n.L;

// Kick off init from the module itself so app.html doesn't need an inline
// <script>i18n.init()</script> call. The page CSP forbids inline scripts
// (no 'unsafe-inline' in script-src), and the inline tag was being refused on
// strict clients (e.g. Haven Desktop preload), leaving the page stuck on
// "Loading Haven…". init() is idempotent, so auth.js's await still resolves
// against the same shared promise.
I18n.init();

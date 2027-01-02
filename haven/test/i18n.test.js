'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const I18N_SOURCE = fs.readFileSync(path.join(ROOT, 'public/js/i18n.js'), 'utf8');

function flattenLocale(value, prefix = '', result = new Map()) {
  for (const [key, child] of Object.entries(value)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (child && typeof child === 'object' && !Array.isArray(child)) {
      flattenLocale(child, fullKey, result);
    } else {
      result.set(fullKey, child);
    }
  }
  return result;
}

function filesUnder(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? filesUnder(file) : [file];
  });
}

function placeholders(value) {
  return [...String(value).matchAll(/\{\{\s*([\w.-]+)\s*\}\}/g)].map(match => match[1]).sort();
}

function duplicateJsonKeys(source) {
  const scopes = [];
  const duplicates = [];
  const tokens = /"(?:\\.|[^"\\])*"\s*:|"(?:\\.|[^"\\])*"|[{}[\]]/g;

  for (const match of source.matchAll(tokens)) {
    const token = match[0];
    if (token === '{') scopes.push(new Set());
    else if (token === '[') scopes.push(null);
    else if (token === '}' || token === ']') scopes.pop();
    else if (token.endsWith(':')) {
      const key = JSON.parse(token.replace(/\s*:$/, ''));
      const scope = scopes.at(-1);
      if (scope?.has(key)) duplicates.push(key);
      scope?.add(key);
    }
  }

  return duplicates;
}

function literalTranslationKeys(source) {
  const keys = [];

  for (const call of source.matchAll(/\bt\s*\(/g)) {
    const start = call.index + call[0].length;
    let end = start;
    let depth = 1;

    while (end < source.length && depth > 0) {
      const char = source[end];
      const next = source[end + 1];
      if (char === '/' && next === '/') {
        end = source.indexOf('\n', end + 2);
        if (end === -1) end = source.length;
        continue;
      }
      if (char === '/' && next === '*') {
        const close = source.indexOf('*/', end + 2);
        end = close === -1 ? source.length : close + 2;
        continue;
      }
      if (char === '"' || char === "'" || char === '`') {
        const quote = char;
        for (end++; end < source.length; end++) {
          if (source[end] === '\\') end++;
          else if (source[end] === quote) break;
        }
      } else if (char === '(') {
        depth++;
      } else if (char === ')') {
        depth--;
        if (depth === 0) break;
      } else if (char === ',' && depth === 1) {
        break;
      }
      end++;
    }

    const firstArgument = source.slice(start, end);
    for (const literal of firstArgument.matchAll(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g)) {
      const value = literal[0].slice(1, -1);
      if (value.includes('.')) keys.push(value);
    }
  }

  return keys;
}

function jsonResponse(value) {
  return { ok: true, status: 200, json: async () => value };
}

// `supported` swaps the shipped languages for a fixed list, so the logic for several
// languages is tested the same whatever CV Chat ships. Without it, the real list counts
// (Spanish and English since 16/12/2026).
// `page` is the page's data-haven-page: 'auth' (signing in) or 'app' (the chat).
// `lang` is the language the server sent the page in.
async function createI18n({ storedLocale, languages = ['es-AR'], defaultLocale = '', fetchOverride, supported, page, lang = '', cookie, keptLocale } = {}) {
  const storage = new Map();
  if (keptLocale !== undefined) storage.set('cv_locale_servidor', keptLocale);
  if (storedLocale !== undefined) storage.set('haven_locale', storedLocale);
  const requests = [];
  const listeners = new Map();
  let reloads = 0;
  const localStorage = {
    getItem: key => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key)
  };
  const document = {
    readyState: 'complete',
    documentElement: { lang },
    ...(cookie ? { cookie: `x=1; cv_lang=${cookie}` } : {}),
    ...(page ? { body: { getAttribute: name => (name === 'data-haven-page' ? page : null) } } : {}),
    querySelectorAll: () => [],
    querySelector: () => null,
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true
  };
  const fetch = async (url, options) => {
    requests.push(url);
    if (fetchOverride) {
      const response = fetchOverride(url, options);
      if (response !== undefined) return response;
    }
    if (url === '/api/public-config') return jsonResponse({ default_locale: defaultLocale });
    const locale = String(url).match(/\/locales\/([a-z]+)\.json$/)?.[1] || 'es';
    return jsonResponse({ marker: locale });
  };
  const window = {
    document,
    location: { reload: () => { reloads++; } },
    addEventListener: (type, listener) => listeners.set(type, listener)
  };
  const context = vm.createContext({
    window,
    document,
    navigator: { language: languages[0], languages },
    localStorage,
    fetch,
    AbortController,
    CustomEvent: class CustomEvent {
      constructor(type, init) { this.type = type; this.detail = init?.detail; }
    },
    Event: class Event {},
    console,
    setTimeout,
    clearTimeout
  });
  let source = I18N_SOURCE;
  if (supported) {
    source = I18N_SOURCE.replace(/const SUPPORTED = \[[^\]]*\];/, `const SUPPORTED = ${JSON.stringify(supported)};`);
    assert.notEqual(source, I18N_SOURCE, 'the SUPPORTED list was swapped');
  }
  vm.runInContext(source, context, { filename: 'i18n.js' });
  await window.i18n.init();
  return {
    i18n: window.i18n,
    storage,
    requests,
    listeners,
    document,
    get reloads() { return reloads; }
  };
}

test('automatic language follows the first supported browser language without freezing it', async () => {
  // The first browser language is not shipped, so the next one decides.
  const env = await createI18n({ supported: ['es', 'en'], languages: ['xx-ZZ', 'en-US'] });
  assert.equal(env.i18n.locale, 'en');
  assert.equal(env.i18n.preference, 'auto');
  assert.equal(env.document.documentElement.lang, 'en');
  assert.equal(env.storage.has('haven_locale'), false);
  assert.ok(env.listeners.has('languagechange'));
  env.listeners.get('languagechange')();
  assert.equal(env.reloads, 1);
});

test('a browser language that is not shipped gets Spanish and only es.json is asked for', async () => {
  const env = await createI18n({ languages: ['pt-BR', 'fr-FR'] });
  assert.equal(env.i18n.locale, 'es');
  assert.equal(env.i18n.preference, 'auto');
  assert.equal(env.document.documentElement.lang, 'es');
  assert.deepEqual(env.requests.filter(u => String(u).startsWith('/locales/')), ['/locales/es.json']);
});

test('automatic language honors the server default before browser languages', async () => {
  const env = await createI18n({ supported: ['es', 'en'], storedLocale: 'auto', languages: ['en-US'], defaultLocale: 'es' });
  assert.equal(env.i18n.locale, 'es');
  assert.equal(env.i18n.preference, 'auto');
  assert.equal(env.storage.get('haven_locale'), 'auto');
});

test('the sign-in page is in English for an English browser, and the chat keeps the server language', async () => {
  const signIn = await createI18n({ page: 'auth', languages: ['en-US', 'es-AR'], defaultLocale: 'es' });
  assert.equal(signIn.i18n.locale, 'en');
  assert.equal(signIn.i18n.preference, 'auto');
  assert.equal(signIn.document.documentElement.lang, 'en');
  // Nothing is remembered as a choice, and the server language is still learnt for the chat
  assert.equal(signIn.storage.has('haven_locale'), false);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(signIn.storage.get('cv_locale_servidor'), 'es');

  const chat = await createI18n({ page: 'app', languages: ['en-US'], defaultLocale: 'es' });
  assert.equal(chat.i18n.locale, 'es');
});

test('the sign-in page stays in the language the server sent it in, for a browser in another language', async () => {
  for (const [lang, languages, expected] of [['en', ['de-DE', 'de'], 'en'], ['es', ['pt-BR'], 'es'], ['en', ['pt-BR', 'es'], 'en']]) {
    const env = await createI18n({ page: 'auth', lang, languages, defaultLocale: 'es' });
    assert.equal(env.i18n.locale, expected, languages.join()); assert.equal(env.i18n.L('es', 'en'), expected, languages.join());
  }
  // (a choice still wins, and the chat does not look at it)
  assert.equal((await createI18n({ page: 'auth', lang: 'en', storedLocale: 'es', languages: ['de-DE'], defaultLocale: 'es' })).i18n.locale, 'es');
  assert.equal((await createI18n({ page: 'app', lang: 'en', languages: ['de-DE'], defaultLocale: 'es' })).i18n.locale, 'es');
});

test('the sign-in page follows the chosen language, and Spanish when English is not the first browser language', async () => {
  const chosen = await createI18n({ page: 'auth', storedLocale: 'es', languages: ['en-US'], defaultLocale: 'es' });
  assert.equal(chosen.i18n.locale, 'es');
  for (const languages of [['es-AR', 'en-US'], ['pt-BR', 'en-US'], ['fr-FR']]) {
    const env = await createI18n({ page: 'auth', languages, defaultLocale: 'es' });
    assert.equal(env.i18n.locale, 'es', languages.join());
  }
});

// CV Chat's own parts (public/js/modules/cv-*.js) carry their texts as L('castellano', 'english'), decided once when this
// file loads. It has to be the language the catalogs end up in, or half of a screen would be in each language
test('L picks the same language as the catalogs, whatever decided it', async () => {
  for (const cookie of [undefined, 'es', 'en', 'fr'])
    for (const storedLocale of [undefined, 'es', 'en', 'fr'])
      for (const page of ['app', 'auth'])
        for (const languages of [['en-US', 'es'], ['es-AR', 'en'], ['fr-FR']])
          for (const defaultLocale of ['es', 'en', '']) {
            const given = { cookie, storedLocale, page, languages, defaultLocale };
            const env = await createI18n({ ...given, keptLocale: defaultLocale });
            assert.equal(env.i18n.L('es', 'en'), env.i18n.locale, JSON.stringify(given));
          }
});

test('L is Spanish on a first visit to the chat, and exists before the modules that use it run', async () => {
  const chat = await createI18n({ page: 'app', languages: ['en-US'], defaultLocale: 'es' });
  assert.equal(chat.i18n.L('es', 'en'), 'es');
  for (const page of ['app.html', 'index.html']) {
    const html = fs.readFileSync(path.join(ROOT, 'public', page), 'utf8');
    const i18n = html.search(/<script src="\/js\/i18n\.js[^>]*><\/script>/), modules = html.search(/<script type="module"/);
    assert.ok(i18n > 0, page);
    assert.ok(modules < 0 || i18n < modules, page);
  }
});

test('a server default that is no longer shipped falls back to Spanish', async () => {
  const env = await createI18n({ defaultLocale: 'pt', languages: ['pt-BR'] });
  assert.equal(env.i18n.locale, 'es');
  assert.equal(env.storage.get('cv_locale_servidor'), '');
});

test('an explicit language remains authoritative over server and browser defaults', async () => {
  const env = await createI18n({ supported: ['es', 'en'], storedLocale: 'en', languages: ['es-AR'], defaultLocale: 'es' });
  assert.equal(env.i18n.locale, 'en');
  assert.equal(env.i18n.preference, 'en');
  assert.equal(env.requests.includes('/api/public-config'), false);
  env.listeners.get('languagechange')();
  assert.equal(env.reloads, 0);
});

test('a stored language that is no longer shipped counts as automatic and gets Spanish', async () => {
  for (const stored of ['fr', 'pt']) {
    const env = await createI18n({ storedLocale: stored, languages: ['pt-BR'] });
    assert.equal(env.i18n.locale, 'es', stored);
    assert.equal(env.i18n.preference, 'auto', stored);
    assert.equal(env.i18n.t('marker'), 'es', stored);
    assert.deepEqual(env.requests.filter(u => String(u).startsWith('/locales/')), ['/locales/es.json'], stored);
  }
});

test('changing language persists once and reloads without waiting for another fetch', async () => {
  // The choice is also sent to the account (POST /puente/api/idioma, for the forum, the site and
  // the games), with keepalive so it survives the reload. Here that request never answers: the
  // page reloads anyway, without asking for any text first. The reload is checked before awaiting
  // setLocale, so code that waited for the answer fails here instead of hanging the suite.
  const synced = [];
  const env = await createI18n({
    supported: ['es', 'en'],
    storedLocale: 'es',
    fetchOverride: (url, options) => {
      if (url !== '/puente/api/idioma') return undefined;
      synced.push({ method: options.method, keepalive: options.keepalive, body: options.body });
      return new Promise(() => {});
    }
  });
  const requestCount = env.requests.length;
  let changing = env.i18n.setLocale('en');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(env.reloads, 1);
  await changing;
  assert.equal(env.storage.get('haven_locale'), 'en');
  assert.equal(env.i18n.preference, 'en');
  assert.deepEqual(env.requests.slice(requestCount), ['/puente/api/idioma']);
  assert.deepEqual(synced, [{ method: 'POST', keepalive: true, body: '{"idioma":"en"}' }]);

  changing = env.i18n.setLocale('auto');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(env.reloads, 2);
  await changing;
  assert.equal(env.storage.get('haven_locale'), 'auto');
  assert.deepEqual(env.requests.slice(requestCount), ['/puente/api/idioma', '/puente/api/idioma']);
  assert.equal(synced[1].body, '{"idioma":"auto"}');
});

test('choosing a language that is not shipped stores Spanish', async () => {
  const env = await createI18n({ storedLocale: 'es' });
  await env.i18n.setLocale('pt');
  assert.equal(env.storage.get('haven_locale'), 'es');
  assert.equal(env.i18n.preference, 'es');
});

test('a slower stale locale response cannot overwrite the latest load', async () => {
  let resolveEnglish;
  const englishResponse = new Promise(resolve => { resolveEnglish = resolve; });
  const env = await createI18n({
    supported: ['es', 'en'],
    storedLocale: 'es',
    fetchOverride: url => url === '/locales/en.json' ? englishResponse : undefined
  });

  const staleLoad = env.i18n.load('en');
  const latestLoad = env.i18n.load('es');
  await latestLoad;
  resolveEnglish(jsonResponse({ marker: 'en' }));
  await staleLoad;
  assert.equal(env.i18n.locale, 'es');
  assert.equal(env.i18n.t('marker'), 'es');
});

test('a locale fetch that fails once is tried again instead of leaving raw keys', async () => {
  let failures = 0;
  const env = await createI18n({
    storedLocale: 'es',
    fetchOverride: url => {
      if (url === '/locales/es.json' && failures < 1) { failures++; throw new Error('server restarting'); }
      return undefined;
    }
  });
  assert.equal(failures, 1);
  assert.equal(env.i18n.t('marker'), 'es');
});

test('language controls use bundled flag artwork instead of OS flag emoji', () => {
  const indexHtml = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  const appHtml = fs.readFileSync(path.join(ROOT, 'public/app.html'), 'utf8');
  const authSelect = indexHtml.match(/<select id="auth-lang-select"[\s\S]*?<\/select>/)?.[0] || '';
  const appSelect = appHtml.match(/<select id="language-select"[\s\S]*?<\/select>/)?.[0] || '';

  assert.match(I18N_SOURCE, /es:\s*'ar'/);
  assert.equal(fs.existsSync(path.join(ROOT, 'public/emoji/flags/ar.svg')), true);
  assert.match(authSelect, /value="auto"/);
  assert.match(appSelect, /value="auto"/);
  assert.doesNotMatch(authSelect + appSelect, /[\u{1F1E6}-\u{1F1FF}]/u);
  assert.match(fs.readFileSync(path.join(ROOT, 'public/js/auth.js'), 'utf8'), /buildLocalePicker\(langSelect\)/);
});

test('password visibility controls remain translatable after early initialization', () => {
  const source = fs.readFileSync(path.join(ROOT, 'public/js/password-eye.js'), 'utf8');
  assert.match(source, /btn\.dataset\.i18nAriaLabel = 'auth\.aria\.show_password'/);
  assert.match(source, /btn\.dataset\.i18nAriaLabel = ariaKey/);
});

test('every shipped catalog has exactly the base catalog\'s keys and placeholders', () => {
  const localeDir = path.join(ROOT, 'public/locales');
  const base = flattenLocale(JSON.parse(fs.readFileSync(path.join(localeDir, 'es.json'), 'utf8')));
  // Spanish is the base. Another language is only shipped complete: the same
  // keys, the same placeholders, nothing stale.
  for (const file of fs.readdirSync(localeDir).filter(name => name.endsWith('.json') && name !== 'es.json')) {
    const catalog = flattenLocale(JSON.parse(fs.readFileSync(path.join(localeDir, file), 'utf8')));
    for (const [key, value] of catalog) {
      assert.equal(base.has(key), true, `${file} has a key es.json does not: ${key}`);
      assert.deepEqual(placeholders(value), placeholders(base.get(key)), `${file}: placeholder mismatch for ${key}`);
    }
    for (const key of base.keys()) assert.equal(catalog.has(key), true, `${file} is missing ${key}`);
  }
});

test('the shipped languages, the locale files and every language list agree', () => {
  const list = (source, pattern) => JSON.parse(source.match(pattern)[1].replace(/'/g, '"'));
  const supported = list(I18N_SOURCE, /const SUPPORTED = (\[[^\]]*\]);/);
  const files = fs.readdirSync(path.join(ROOT, 'public/locales')).filter(name => name.endsWith('.json')).map(name => name.slice(0, -5)).sort();
  assert.deepEqual([...supported].sort(), files);
  const options = (html, id) => [...((html.match(new RegExp(`<select id="${id}"[\\s\\S]*?<\\/select>`)) || [''])[0]).matchAll(/<option value="([^"]*)"/g)].map(m => m[1]);
  const indexHtml = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  const appHtml = fs.readFileSync(path.join(ROOT, 'public/app.html'), 'utf8');
  assert.deepEqual(options(indexHtml, 'auth-lang-select'), ['auto', ...supported]);
  assert.deepEqual(options(appHtml, 'language-select'), ['auto', ...supported]);
  assert.deepEqual(options(appHtml, 'default-locale-select'), ['', ...supported]);
  const admin = fs.readFileSync(path.join(ROOT, 'src/socketHandlers/admin.js'), 'utf8');
  assert.deepEqual(list(admin, /const validLocales = (\[[^\]]*\]);/), ['', ...supported]);
});

test('maintained locale catalogs do not contain duplicate object keys', () => {
  assert.deepEqual(duplicateJsonKeys('{"a":1,"a":2}'), ['a']);
  assert.deepEqual(duplicateJsonKeys('{"a":1,"nested":{"a":2}}'), []);

  const localeDir = path.join(ROOT, 'public/locales');
  for (const file of fs.readdirSync(localeDir).filter(name => name.endsWith('.json'))) {
    const source = fs.readFileSync(path.join(localeDir, file), 'utf8');
    assert.deepEqual(duplicateJsonKeys(source), [], `${file} contains duplicate object keys`);
  }
});

test('extension update controls are translated in every bundled locale', () => {
  const localeDir = path.join(ROOT, 'public/locales');
  const english = JSON.parse(fs.readFileSync(path.join(localeDir, 'es.json'), 'utf8'));
  const expectedKeys = Object.keys(english.settings.extension_updates).sort();

  for (const file of fs.readdirSync(localeDir).filter(name => name.endsWith('.json'))) {
    const catalog = JSON.parse(fs.readFileSync(path.join(localeDir, file), 'utf8'));
    assert.equal(typeof catalog.settings.nav.extension_updates, 'string', `${file} is missing the navigation label`);
    assert.deepEqual(
      Object.keys(catalog.settings.extension_updates || {}).sort(),
      expectedKeys,
      `${file} has incomplete extension update translations`,
    );
    for (const key of expectedKeys) {
      assert.deepEqual(
        placeholders(catalog.settings.extension_updates[key]),
        placeholders(english.settings.extension_updates[key]),
        `${file} has mismatched placeholders for settings.extension_updates.${key}`,
      );
    }
  }
});

test('literal translation references exist in the base catalog', () => {
  const publicDir = path.join(ROOT, 'public');
  const localeDir = path.join(publicDir, 'locales');
  const english = flattenLocale(JSON.parse(fs.readFileSync(path.join(localeDir, 'es.json'), 'utf8')));
  const references = new Map();

  for (const file of filesUnder(publicDir).filter(name => /\.(?:html|js)$/.test(name))) {
    const source = fs.readFileSync(file, 'utf8');
    const relative = path.relative(ROOT, file);
    for (const match of source.matchAll(/data-i18n(?:-(?:html|placeholder|title|aria-label|alt|label))?="([^"]+)"/g)) {
      references.set(match[1], relative);
    }
    for (const key of literalTranslationKeys(source)) {
      references.set(key, relative);
    }
  }

  for (const [key, file] of references) {
    assert.equal(english.has(key), true, `missing key in es.json: ${key}, referenced by ${file}`);
  }
});

test('HTML translations preserve required code and emphasis markup', () => {
  const appHtml = fs.readFileSync(path.join(ROOT, 'public/app.html'), 'utf8');
  const keys = [
    ['settings.admin.backup_restore_warning', { code: 1, strong: 1 }]
  ];

  for (const locale of ['es']) {
    const catalog = flattenLocale(JSON.parse(fs.readFileSync(path.join(ROOT, `public/locales/${locale}.json`), 'utf8')));
    for (const [key, expectedTags] of keys) {
      assert.match(appHtml, new RegExp(`data-i18n-html="${key.replaceAll('.', '\\.')}"`));
      const value = catalog.get(key);
      for (const [tag, count] of Object.entries(expectedTags)) {
        assert.equal((value.match(new RegExp(`<${tag}>`, 'g')) || []).length, count, `${locale}.${key} has the wrong number of <${tag}> tags`);
        assert.equal((value.match(new RegExp(`</${tag}>`, 'g')) || []).length, count, `${locale}.${key} has the wrong number of </${tag}> tags`);
      }
    }
  }
});

test('the custom language picker preserves visible focus and listbox keyboard navigation', () => {
  const css = require('./coreCss').readCoreCss();
  assert.match(css, /\.lang-picker-btn:focus-visible,[\s\S]*\.lang-picker-item:focus-visible/);
  for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Escape']) {
    assert.match(I18N_SOURCE, new RegExp(`event\\.key === '${key}'`));
  }
  assert.match(I18N_SOURCE, /close\(true\)/);
  assert.ok((I18N_SOURCE.match(/event\.stopPropagation\(\)/g) || []).length >= 4);
});

// El cartel del codigo del email (web/email.js) de quien recien se registra: con el codigo bien se cierra solo, y recien
// ahi la Guia de la primera vez (haven/public/js/modules/cv-club.js) puede aparecer
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const FUENTE = fs.readFileSync(fileURLToPath(new URL('../web/email.js', import.meta.url)), 'utf8');
const vuelta = () => new Promise((r) => setImmediate(r));

function pagina({ estado, codigo, ultimo, entroEnIngles, i18n }) {
  const tareas = [], avisos = [], pedidos = [];
  class Nodo {
    constructor(tag) { this.tag = tag; this.hijos = []; this.style = {}; this.oye = {}; this.value = ''; this.padre = null; const s = new Set(); this.classList = { add: (c) => s.add(c), contains: (c) => s.has(c), toggle: (c, si) => (si ? s.add(c) : s.delete(c)) }; }
    append(...x) { for (const h of x) { this.hijos.push(h); if (h && typeof h === 'object') h.padre = this; } } appendChild(h) { this.append(h); return h; }
    remove() { if (this.padre) this.padre.hijos = this.padre.hijos.filter((h) => h !== this); this.padre = null; }
    addEventListener(k, f) { (this.oye[k] = this.oye[k] || []).push(f); } focus() {} select() {} get isConnected() { return !!this.padre; }
  }
  const cuerpo = new Nodo('body'), todos = (n) => [n, ...n.hijos.filter((h) => h instanceof Nodo).flatMap(todos)];
  const guardado = { haven_token: 'x', ...(ultimo ? { puente_ultimo_canal: ultimo } : {}) };
  const ctx = {
    document: { body: cuerpo, head: new Nodo('head'), readyState: 'complete', createElement: (t) => new Nodo(t), getElementById: () => null, querySelectorAll: () => [], addEventListener() {} },
    localStorage: { getItem: (k) => guardado[k] ?? null, setItem: (k, v) => { guardado[k] = v; } }, location: { search: '', pathname: '/app', hash: '' }, history: {},
    setTimeout: (f, ms) => { tareas.push([ms, f]); }, setInterval() {}, getComputedStyle: () => ({}), URLSearchParams, Object, Date, String, parseInt, JSON,
    ...(entroEnIngles ? { sessionStorage: { getItem: (k) => (k === 'cv_entrar_en' ? '1' : null) } } : {}), ...(i18n ? { i18n } : {}),
    fetch: async (u, o) => { pedidos.push(u); return u.split('?')[0].endsWith('/estado') ? { ok: true, json: async () => estado } : codigo; },
    app: { _showToast: (t) => avisos.push(t) },
  };
  ctx.window = ctx;
  vm.runInNewContext(FUENTE, ctx);
  const correr = async () => { for (let i = 0; i < 4; i++) { for (const [, f] of tareas.splice(0)) f(); await vuelta(); await vuelta(); } };
  return { ctx, avisos, pedidos, tareas, correr, abierto: () => cuerpo.hijos.find((h) => h.id === 'puente-email-modal'), nodos: () => todos(cuerpo) };
}
const FALTA = { email: 'ana@ejemplo.com', confirmado: false, obligatorio: true, confirmar: true };

test('con el codigo bien, el cartel obligatorio se cierra con un aviso y la Guia ya puede salir', async () => {
  const p = pagina({ estado: FALTA, codigo: { ok: true, json: async () => ({ ok: true, confirmado: true, email: 'ana@ejemplo.com' }) } });
  assert.equal(p.tareas[0][0], 1200, 'la primera vez en el dispositivo, enseguida');
  await p.correr();
  assert.ok(p.abierto()); assert.equal(p.ctx.puenteEmail.listo(), false);
  const campo = p.nodos().find((n) => n.tag === 'input'); campo.value = '123456'; for (const f of campo.oye.input) f();
  for (let i = 0; i < 6; i++) await vuelta();
  assert.equal(p.abierto(), undefined); assert.deepEqual(p.avisos, ['¡Listo! Tu email quedó confirmado.']); assert.equal(p.ctx.puenteEmail.listo(), true);
});

test('con el codigo mal, el cartel sigue y dice por que', async () => {
  const p = pagina({ estado: FALTA, codigo: { ok: false, json: async () => ({ error: 'Ese código no es.' }) } });
  await p.correr();
  const campo = p.nodos().find((n) => n.tag === 'input'); campo.value = '123456'; for (const f of campo.oye.input) f();
  for (let i = 0; i < 6; i++) await vuelta();
  assert.ok(p.abierto()); assert.equal(p.ctx.puenteEmail.listo(), false);
  assert.ok(p.nodos().some((n) => n.textContent === 'Ese código no es.'));
});

test('a quien se creo la cuenta con la pantalla en ingles, el cartel le sale en ingles (y los errores del servidor)', async () => {
  const p = pagina({ entroEnIngles: true, estado: FALTA, codigo: { ok: true, json: async () => ({ ok: true, confirmado: true, email: 'ana@ejemplo.com' }) } });
  await p.correr();
  const textos = p.nodos().map((n) => n.textContent).filter(Boolean);
  assert.ok(textos.includes('Confirm your email') && textos.includes('Send another code') && textos.includes('Change the email'), textos.join(' | '));
  assert.deepEqual(textos.filter((t) => /[áéíóúñ¿¡]/i.test(t)), []);
  const campo = p.nodos().find((n) => n.tag === 'input'); campo.value = '123456'; for (const f of campo.oye.input) f();
  for (let i = 0; i < 6; i++) await vuelta();
  assert.deepEqual(p.avisos, ['Done! Your email is confirmed.']);
  assert.deepEqual(p.pedidos, ['/puente/api/email/estado?en=1', '/puente/api/email/codigo?en=1']);
});

test('el idioma elegido en el chat gana sobre el de la pantalla de entrar', async () => {
  for (const [i18n, titulo] of [[{ locale: 'es', preference: 'es' }, 'Confirmá tu email'], [{ locale: 'en', preference: 'en' }, 'Confirm your email'], [{ locale: 'es', preference: 'auto' }, 'Confirm your email']]) {
    const p = pagina({ entroEnIngles: true, i18n, estado: FALTA });
    await p.correr();
    assert.ok(p.nodos().some((n) => n.textContent === titulo), JSON.stringify(i18n));
  }
});

test('con el email ya confirmado no hay cartel ni espera', async () => {
  const p = pagina({ estado: { email: 'ana@ejemplo.com', confirmado: true, obligatorio: true }, ultimo: 'abcd1234' });
  assert.equal(p.tareas[0][0], 4000);
  await p.correr();
  assert.equal(p.abierto(), undefined); assert.equal(p.ctx.puenteEmail.listo(), true);
});

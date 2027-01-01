// La lista de Miembros: el lugar de la ultima conexion de cada cuenta (geo.js) y el aviso de VPN (vpn-armar.js). Con una
// base de ubicaciones y dos listas de redes de mentira; sin red
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { baseDePrueba } from './base-de-prueba.mjs';

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'geo-vpn-'));
process.env.PUENTE_GEO_DIR = DIR;
const require = createRequire(import.meta.url);
const geo = require('../geo.js');
const { tramos, armar } = require('../vpn-armar.js');
test.after(() => fs.rmSync(DIR, { recursive: true, force: true }));

// Tres lugares: 45.x Amsterdam, 100.x Madrid (servidores) y 181.x Rosario
const num = (ip) => ip.split('.').reduce((n, x) => n * 256 + Number(x), 0);
const lugares = [['NL', 'North Holland', 'Amsterdam'], ['ES', 'Madrid', 'Madrid'], ['AR', 'Cordoba', 'Rio Cuarto']];
const v4 = [['0.0.0.0', 0xFFFFFFFF], ['45.0.0.0', 0], ['46.0.0.0', 0xFFFFFFFF], ['99.0.0.0', 1], ['100.0.0.0', 0xFFFFFFFF], ['181.0.0.0', 2], ['182.0.0.0', 0xFFFFFFFF]];
const b = Buffer.alloc(v4.length * 8);
v4.forEach(([ip, l], i) => { b.writeUInt32BE(num(ip), i * 8); b.writeUInt32BE(l, i * 8 + 4); });
fs.writeFileSync(path.join(DIR, 'v4.bin'), b);
fs.writeFileSync(path.join(DIR, 'lugares.json'), JSON.stringify(lugares));
fs.writeFileSync(path.join(DIR, 'base.json'), JSON.stringify({ mes: '2026-12' }));

const db = baseDePrueba();
db.exec('CREATE TABLE user_ips (user_id INTEGER, ip TEXT, last_seen TEXT)');
geo.setup({ db, log: () => {}, warn: () => {} });
const conexion = (id, ip, cuando) => db.prepare('INSERT INTO user_ips VALUES (?, ?, ?)').run(id, ip, cuando);
conexion(1, '181.4.5.6', '2026-12-20 10:00:00');                                             // su casa
conexion(2, '45.10.20.30', '2026-12-21 10:00:00'); conexion(2, '181.4.5.7', '2026-12-10 09:00:00'); // VPN, y antes sin
conexion(3, '99.7.7.7', '2026-12-21 11:00:00');                                              // un centro de datos, nada mas
conexion(4, '181.4.5.8', '2026-12-21 12:00:00'); conexion(4, '45.10.20.31', '2026-12-20 12:00:00'); // ahora sin VPN
conexion(5, '45.200.0.1', '2026-12-21 12:00:00');                                            // Amsterdam, pero de una casa

test('sin la tabla de VPN no se marca a nadie, y el lugar sigue igual', () => {
  const l = geo.lugarDeCada();
  assert.deepEqual(l.get(2), { pais: 'NL', provincia: 'North Holland', ciudad: 'Amsterdam' });
  assert.deepEqual(l.get(1), { pais: 'AR', provincia: 'Córdoba', ciudad: 'Rio Cuarto' });
  assert.ok([...l.values()].every((x) => !('vpn' in x) && !('sinVpn' in x)));
});

test('la lista de redes: junta las que se pisan y saltea lo que no es una red', () => {
  assert.deepEqual(tramos('1.2.3.0/24\n1.2.3.128/25\r\n1.2.4.0/24\n# comentario\n\n9.9.9.9\n300.1.1.0/24\n0.0.0.0/0\n5.5.5.0/33\n2001:db8::/32\n<html>'),
    [[num('1.2.3.0'), num('1.2.4.255')], [num('9.9.9.9'), num('9.9.9.9')]]);
});

test('con la tabla: marca al que entra por una VPN y dice desde donde entro sin ella', () => {
  assert.deepEqual({ ...armar(DIR, '45.10.0.0/16\n1.1.1.0/24', '45.10.0.0/16\n99.7.0.0/16', 1), armado: 0 }, { armado: 0, vpn: 2, servidores: 2 });
  assert.equal(geo.redDe('45.10.20.30'), 'vpn');
  assert.equal(geo.redDe('::ffff:45.10.255.255'), 'vpn');
  assert.equal(geo.redDe('45.11.0.0'), '');
  assert.equal(geo.redDe('99.7.7.7'), 'servidor');
  assert.equal(geo.redDe('10.0.0.1'), '');
  const l = geo.lugarDeCada();
  assert.deepEqual(l.get(1), { pais: 'AR', provincia: 'Córdoba', ciudad: 'Rio Cuarto' });
  assert.deepEqual(l.get(2), { pais: 'NL', provincia: 'North Holland', ciudad: 'Amsterdam', vpn: 'vpn',
    sinVpn: { pais: 'AR', provincia: 'Córdoba', ciudad: 'Rio Cuarto', visto: Date.parse('2026-12-10T09:00:00Z') } });
  assert.deepEqual(l.get(3), { pais: 'ES', provincia: 'Madrid', ciudad: 'Madrid', vpn: 'servidor' });
  assert.equal(l.get(4).ciudad, 'Rio Cuarto'); assert.equal(l.get(4).vpn, undefined);
  assert.equal(l.get(5).vpn, undefined);
});

test('una lista casi vacia, o que marcaria medio internet, no pisa la que habia', () => {
  const antes = fs.readFileSync(path.join(DIR, 'vpn.json'), 'utf8');
  assert.throws(() => armar(DIR, '45.10.0.0/16', '99.7.0.0/16'), /casi vacia/);
  assert.throws(() => armar(DIR, Array.from({ length: 20 }, (_, i) => (i * 2 + 1) + '.0.0.0/8').join('\n'), '99.7.0.0/16', 1), /abarca demasiado/);
  assert.equal(fs.readFileSync(path.join(DIR, 'vpn.json'), 'utf8'), antes);
  assert.equal(geo.redDe('45.10.20.30'), 'vpn');
});

test('el pais de una conexion, de memoria: para el idioma del foro (sin guardar nada de quien entra)', async () => {
  const armarPaises = require('../geo-paises.js').armar;
  assert.equal(geo.paisDe('181.4.5.6'), null, 'sin la tabla no se sabe');
  assert.equal(armarPaises(DIR), 7);
  geo._olvidarPaises();
  assert.equal(geo.paisDe('181.4.5.6'), 'AR');
  assert.equal(geo.paisDe('::ffff:45.10.20.30'), 'NL');
  assert.equal(geo.paisDe('99.255.255.255'), 'ES');
  for (const ip of ['1.2.3.4', '200.1.1.1', '2800:810::1', '', null, 'cualquiera']) assert.equal(geo.paisDe(ip), null, String(ip));
});

// Resume la base de ubicaciones (v4.bin y lugares.json, que arma geo-armar.js) a los paises: paises.bin, para saber de que
// pais es una IP en el momento (geo.js paisDe: elige el idioma del foro). Corre aparte, en otro proceso, porque leer los
// lugares lleva una decima de segundo y el chat se trabaria.
//   node geo-paises.js <carpeta>
// El archivo: donde empieza cada tramo (4 bytes cada uno) y, a continuacion de todos, su pais (2 letras; "--": sin dato)
'use strict';
const fs = require('fs');
const path = require('path');

// -> cuantos tramos quedaron
function armar(DIR) {
  const tramos = fs.readFileSync(path.join(DIR, 'v4.bin'));
  const lugares = JSON.parse(fs.readFileSync(path.join(DIR, 'lugares.json'), 'utf8'));
  const n = tramos.length / 8, inicios = Buffer.alloc(n * 4), letras = Buffer.alloc(n * 2);
  let k = 0, ultimo = '';
  for (let i = 0; i < n; i++) {
    const lugar = lugares[tramos.readUInt32BE(i * 8 + 4)], pais = lugar ? lugar[0] : '--';
    if (pais === ultimo) continue; // (seguido y en el mismo pais)
    inicios.writeUInt32BE(tramos.readUInt32BE(i * 8), k * 4);
    letras.write(pais, k * 2, 2, 'latin1');
    k++; ultimo = pais;
  }
  if (!k) throw new Error('la base esta vacia');
  const nuevo = path.join(DIR, '.paises.bin');
  fs.writeFileSync(nuevo, Buffer.concat([inicios.subarray(0, k * 4), letras.subarray(0, k * 2)]));
  fs.renameSync(nuevo, path.join(DIR, 'paises.bin'));
  return k;
}

module.exports = { armar };

if (require.main === module) {
  let r;
  try { r = { ok: true, tramos: armar(process.argv[2] || '/data/puente-geo') }; } catch (err) { r = { ok: false, error: err.message }; }
  if (process.send) process.send(r, () => process.exit(r.ok ? 0 : 1)); else { console.log(JSON.stringify(r)); process.exitCode = r.ok ? 0 : 1; }
}

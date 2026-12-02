// Inventario de una imagen de Haven, para comparar dos (lo usa deploy/armar-imagen.mjs). Corre adentro de un
// contenedor descartable de la imagen, sin red:
//   docker run --rm -i --network none --entrypoint node <imagen> - /app /entrypoint.sh /usr/local/bin < inventario-imagen.js
// Escribe una linea por archivo: el hash de blob de git (sha1 de "blob <tamaño>\0<contenido>", el mismo de git
// hash-object), sus permisos (en octal), su dueño y la ruta. Los enlaces van como "L <destino> <ruta>". Al final, la
// version de Node ("NODE") y la de cada paquete de Debian ("DPKG <paquete> <version>").
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const out = [];
function recorrer(p) {
  let st;
  try { st = fs.lstatSync(p); } catch (e) { out.push(`ERR ${e.code} ${p}`); return; }
  if (st.isSymbolicLink()) { out.push(`L ${fs.readlinkSync(p)} ${p}`); return; }
  if (st.isDirectory()) { for (const n of fs.readdirSync(p).sort()) recorrer(path.join(p, n)); return; }
  if (!st.isFile()) { out.push(`O ${p}`); return; }
  const b = fs.readFileSync(p);
  const h = crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
  out.push(`${h} ${(st.mode & 0o7777).toString(8)} ${st.uid}:${st.gid} ${p}`);
}
for (const r of process.argv.slice(2)) recorrer(r);
out.push(`NODE ${process.version}`);
try {
  for (const bloque of fs.readFileSync('/var/lib/dpkg/status', 'utf8').split(/\n\n+/)) {
    const campo = (n) => (bloque.match(new RegExp(`^${n}: (.*)$`, 'm')) || [])[1];
    if (/install ok installed/.test(campo('Status') || '')) out.push(`DPKG ${campo('Package')}:${campo('Architecture')} ${campo('Version')}`);
  }
} catch (e) { out.push(`ERR dpkg ${e.code || e.message}`); }
process.stdout.write(out.join('\n') + '\n');

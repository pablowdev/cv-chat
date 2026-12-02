#!/usr/bin/env node
// Arma en el servidor la imagen de Docker del chat, desde la carpeta haven/ de este repositorio, y la pone a andar.
//
//   node deploy/armar-imagen.mjs
//        (solo muestra el plan: la imagen de este commit, si ya esta armada y cual usa Haven)
//   node deploy/armar-imagen.mjs --si
//        (la arma si todavia no esta, y la compara con la que usa Haven ahora)
//   node deploy/armar-imagen.mjs --usar --si
//        (pone a andar la imagen que dice deploy/docker-compose.yml: recrea el contenedor haven)
//
// La imagen no se baja de ningun registro ni se sube a ninguno: se arma en el servidor con haven/Dockerfile (la base
// fijada por version y digest, npm ci con haven/package-lock.json y ffmpeg verificado por su hash), para el procesador
// que tenga. Su etiqueta es cv-chat/haven:<los primeros 12 caracteres de git rev-parse HEAD:haven>: el mismo codigo da
// siempre la misma etiqueta. deploy/docker-compose.yml la usa con pull_policy: never, asi Docker nunca la busca afuera.
//
// Para cambiar la imagen del chat:
//  1. guardar y subir (commit y push) los cambios de haven/;
//  2. --si: la arma y muestra que cambia respecto de la que usa Haven (los archivos de /app, Node y los paquetes de
//     Debian) y la linea image: que va en deploy/docker-compose.yml;
//  3. poner esa linea en deploy/docker-compose.yml, guardar y subir;
//  4. --usar --si: pasa la imagen al docker-compose.yml del servidor y recrea el contenedor haven (unos segundos sin
//     chat), con los cuidados de desplegar.mjs: si hay partidas en juego, frena (--igual sigue igual: las partidas se
//     guardan y siguen); el mismo candado; un respaldo del docker-compose.yml; y si el chat no queda bien (responde,
//     arranca el puente y estan los mismos modulos "listo" que antes), vuelve solo a la imagen anterior.
//     Solo cambia la imagen de haven: si el docker-compose.yml del servidor tiene otra diferencia con el de este
//     repositorio (sin contar los comentarios), frena sin tocar nada. Con --compose aplica tambien los otros cambios del
//     servicio haven (volumenes, variables...), que muestra antes; las diferencias en otros servicios frenan siempre.
// Las imagenes anteriores quedan en el servidor. Para volver atras a mano: en el docker-compose.yml del servidor, la
// imagen anterior en la linea image: de haven, y `sudo docker compose up -d --no-deps haven` en esa carpeta.
//
// Requisitos: arbol limpio, HEAD == origin/main, ssh y scp en PATH, sudo sin contraseña en el servidor.
// Variables: CV_HOST (usuario@servidor, obligatoria), CV_CLAVE (la clave de ssh), CV_URL (la direccion del chat).
// Para probar este script contra una copia: CV_RAIZ (en vez de /opt/haven) y CV_CONTENEDOR (en vez de haven; en el
// docker-compose.yml de la copia, el servicio se sigue llamando haven).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync, readdirSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const si = args.includes('--si'), usar = args.includes('--usar'), igual = args.includes('--igual'), conCompose = args.includes('--compose');
const host = process.env.CV_HOST, clave = process.env.CV_CLAVE, url = String(process.env.CV_URL || '').replace(/\/+$/, '');
// (Git Bash convierte /opt/... en C:/Program Files/Git/opt/...: se vuelve a la ruta del servidor)
const raizSrv = String(process.env.CV_RAIZ || '/opt/haven').replace(/\\/g, '/').replace(/^.*(\/opt\/[\w.-]+)\/*$/, '$1');
const contenedor = process.env.CV_CONTENEDOR || 'haven';
const ssh = [...(clave ? ['-i', clave] : []), '-o', 'BatchMode=yes'];
const salir = (m) => { console.error(`\n✗ ${m}\n`); process.exit(1); };
const git = (...a) => execFileSync('git', a, { cwd: raiz, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
const enServidor = (cmd, opciones = {}) => execFileSync('ssh', [...ssh, host, cmd], { encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, ...opciones });
const nombreBien = (i) => /^[\w./:@-]+$/.test(i || '');
// El Id de una imagen en el servidor, o '' si no esta
const idDe = (img) => {
  if (!nombreBien(img)) return '';
  try { return enServidor(`sudo -n docker image inspect -f '{{.Id}}' ${img}`, { stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
  catch { return ''; }
};

for (const a of args) if (!['--si', '--usar', '--igual', '--compose'].includes(a)) salir(`No conozco ${a}.`);
if (!host) salir('Falta CV_HOST (usuario@servidor).');
if (!/^\/opt\/[\w.-]+$/.test(raizSrv) || !/^[\w.-]+$/.test(contenedor)) salir('CV_RAIZ o CV_CONTENEDOR raros.');
const sucio = git('status', '--porcelain');
if (sucio) salir(`El árbol no está limpio:\n${sucio}`);
git('fetch', 'origin', '--quiet');
const head = git('rev-parse', 'HEAD');
if (head !== git('rev-parse', 'origin/main')) salir('HEAD no coincide con origin/main. Hacé: git pull --ff-only (o subí tus commits).');

// Las lineas de un docker-compose.yml, marcando las del servicio haven (de "  haven:" al siguiente servicio)
function partir(texto) {
  let enHaven = false;
  return texto.split(/\r?\n/).map((l) => {
    if (/^  [\w-]+:\s*$/.test(l)) enHaven = l.trim() === 'haven:';
    else if (/^\S/.test(l) && !/^#/.test(l)) enHaven = false;
    return { l, enHaven };
  });
}
const deHaven = (texto, campo) => {
  for (const { l, enHaven } of partir(texto)) {
    const m = enHaven && new RegExp(`^    ${campo}:\\s*(\\S+)\\s*$`).exec(l);
    if (m) return m[1];
  }
  return null;
};
// Lo que se compara entre el servidor y el repositorio, sin la imagen y el pull_policy de haven, los comentarios ni las
// lineas en blanco: las lineas del servicio haven (h) y las demas (r)
const partes = (texto) => {
  const h = [], r = [];
  for (const { l, enHaven } of partir(texto)) {
    if (/^\s*(#.*)?$/.test(l) || (enHaven && /^    (image|pull_policy):/.test(l))) continue;
    (enHaven ? h : r).push(l.replace(/\s+$/, ''));
  }
  return { h, r };
};
const solo = (x, y) => x.filter((l) => !y.includes(l)).slice(0, 12).map((l) => `    ${l}`).join('\n') || '    (nada: cambia el orden)';

const etiqueta = `cv-chat/haven:${git('rev-parse', 'HEAD:haven').slice(0, 12)}`;
const composeRepo = execFileSync('git', ['show', 'HEAD:deploy/docker-compose.yml'], { cwd: raiz, maxBuffer: 16 * 1024 * 1024 });
const imagenRepo = deHaven(composeRepo.toString('utf8'), 'image');
let enUso = '', idEnUso = '';
try { [enUso = '', idEnUso = ''] = enServidor(`sudo -n docker inspect -f '{{.Config.Image}} {{.Image}}' ${contenedor}`).trim().split(/\s+/); }
catch { salir(`No pude ver el contenedor ${contenedor} en el servidor.`); }
let idNueva = idDe(etiqueta);

console.log(`\nCV Chat — la imagen de Haven — ${new Date().toLocaleString('es-AR')}`);
console.log(`Commit:                     ${head.slice(0, 8)}  ${git('log', '-1', '--format=%s')}`);
console.log(`Imagen de este commit:      ${etiqueta}  ${idNueva ? '(ya está armada)' : '(todavía no está armada)'}`);
console.log(`Haven usa ahora:            ${enUso}`);
console.log(`deploy/docker-compose.yml:  ${imagenRepo || '(no encuentro la línea image: de haven)'}`);
if (raizSrv !== '/opt/haven' || contenedor !== 'haven') console.log(`(contra la copia: ${raizSrv}, contenedor ${contenedor})`);

if (usar) {
  const textoRepo = composeRepo.toString('utf8');
  if (!nombreBien(imagenRepo)) salir('No encuentro la imagen de haven en deploy/docker-compose.yml.');
  if (imagenRepo.startsWith('cv-chat/') && deHaven(textoRepo, 'pull_policy') !== 'never')
    salir('En deploy/docker-compose.yml, debajo de la imagen de haven tiene que ir "pull_policy: never" (las imágenes cv-chat/... no están en ningún registro).');
  if (!idDe(imagenRepo)) salir(`${imagenRepo} no está armada en el servidor. Se arma con --si, desde el commit de esa imagen.`);
  const composeServidor = execFileSync('ssh', [...ssh, host, `sudo -n cat ${raizSrv}/docker-compose.yml`], { maxBuffer: 16 * 1024 * 1024 });
  const a = partes(composeServidor.toString('utf8')), b = partes(textoRepo);
  if (a.r.join('\n') !== b.r.join('\n'))
    salir(`El docker-compose.yml del servidor tiene diferencias con el de este repositorio fuera del servicio haven.\nNo se tocó nada.\n  Solo en el servidor:\n${solo(a.r, b.r)}\n  Solo en el repositorio:\n${solo(b.r, a.r)}`);
  const otrosCambios = a.h.join('\n') !== b.h.join('\n');
  if (otrosCambios && !conCompose)
    salir(`El servicio haven del docker-compose.yml del servidor tiene otras diferencias con el de este repositorio, además de la imagen.\nNo se tocó nada. Si son cambios a propósito de este commit, repetí con --compose.\n  Solo en el servidor:\n${solo(a.h, b.h)}\n  Solo en el repositorio:\n${solo(b.h, a.h)}`);
  if (enUso === imagenRepo && !otrosCambios) { console.log('\nHaven ya usa esa imagen: no hay nada que cambiar.\n'); process.exit(0); }
  if (otrosCambios) console.log(`\nTambién cambia el servicio haven (--compose):\n  Sale:\n${solo(a.h, b.h)}\n  Entra:\n${solo(b.h, a.h)}`);
  console.log(`\nVa a pasar Haven a ${imagenRepo}${otrosCambios ? ', con esos cambios,' : ''} y recrear el contenedor ${contenedor} (unos segundos sin chat)${igual ? ', aunque haya partidas (--igual)' : ', si no hay partidas en juego'}.`);
  if (!si) { console.log('\nPlan listo (no se tocó nada). Para hacerlo: agregá --si.\n'); process.exit(0); }
  await cambiar(composeServidor);
  process.exit(0);
}

if (!si) {
  console.log(idNueva ? '\nCon --si: la compara con la que usa Haven.\n' : '\nCon --si: la arma en el servidor (unos minutos) y la compara con la que usa Haven.\n');
  process.exit(0);
}

if (!idNueva) {
  // El codigo de haven/ tal como esta en git (sin conversiones de fin de linea, con los permisos 644 y 755 de git y la
  // fecha del ultimo commit que lo cambio): el mismo codigo arma siempre los mismos archivos. En el servidor se
  // desempaqueta en una carpeta y se arma desde ahi: con el tar por la entrada, docker build no aplica el .dockerignore
  const fecha = git('log', '-1', '--format=%cI', 'HEAD', '--', 'haven');
  const contexto = execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'tar.umask=022', 'archive', '--format=tar', `--mtime=${fecha}`, `${head}:haven`],
    { cwd: raiz, maxBuffer: 1024 * 1024 * 1024 });
  const etiquetas = [
    'org.opencontainers.image.title=cv-chat-haven',
    'org.opencontainers.image.source=https://github.com/pablowdev/cv-chat',
    `org.opencontainers.image.revision=${head}`,
    `org.opencontainers.image.version=${etiqueta.split(':')[1]}`,
    'org.opencontainers.image.licenses=AGPL-3.0',
  ].map((e) => `--label ${e}`).join(' ');
  const registro = `/tmp/cv-imagen-${Date.now()}.log`;
  console.log(`\nArmando ${etiqueta} en el servidor (${(contexto.length / 1048576).toFixed(1)} MB de código)...`);
  const t0 = Date.now();
  try {
    execFileSync('ssh', [...ssh, host,
      `D=$(mktemp -d /tmp/cv-imagen-XXXXXX) && (umask 022; tar -x -p --no-same-owner -C "$D") && sudo -n docker build --progress=plain ${etiquetas} -t ${etiqueta} "$D" > ${registro} 2>&1; r=$?; rm -rf "$D"; tail -n 20 ${registro}; [ $r -ne 0 ] || rm -f ${registro}; exit $r`],
    { input: contexto, stdio: ['pipe', 'inherit', 'inherit'] });
  } catch { salir(`No se pudo armar la imagen. Arriba está el final de lo que dijo docker build; todo está en ${registro}, en el servidor.`); }
  idNueva = idDe(etiqueta);
  if (!idNueva) salir('docker build terminó bien, pero la imagen no aparece.');
  console.log(`\n✓ Armada en ${Math.round((Date.now() - t0) / 1000)} s: ${etiqueta} (${idNueva.slice(7, 19)})`);
}

// Comparada con la que usa Haven: cada archivo de /app, /entrypoint.sh y /usr/local/bin, la version de Node y los
// paquetes de Debian (deploy/servidor/inventario-imagen.js, en un contenedor descartable de cada imagen, sin red)
function inventario(img) {
  if (!nombreBien(img)) salir(`Imagen rara: ${img}`);
  const salida = enServidor(`sudo -n docker run --rm -i --network none --entrypoint node ${img} - /app /entrypoint.sh /usr/local/bin`,
    { input: readFileSync(path.join(raiz, 'deploy/servidor/inventario-imagen.js')) });
  const r = { archivos: new Map(), node: '', dpkg: new Map(), raras: [] };
  for (const l of salida.split('\n')) {
    let m;
    if ((m = /^([0-9a-f]{40}) ([0-7]{3,4}) (\d+:\d+) (.+)$/.exec(l))) r.archivos.set(m[4], `${m[1]} ${m[2]} ${m[3]}`);
    else if ((m = /^L (\S+) (.+)$/.exec(l))) r.archivos.set(m[2], `-> ${m[1]}`);
    else if ((m = /^NODE (.+)$/.exec(l))) r.node = m[1];
    else if ((m = /^DPKG (\S+) (.+)$/.exec(l))) r.dpkg.set(m[1], m[2]);
    else if (l.trim()) r.raras.push(l);
  }
  return r;
}
console.log('\nComparando con la imagen que usa Haven ahora...');
const antes = inventario(idEnUso), nueva = inventario(idNueva);
const grupos = new Map([['con otro contenido', []], ['con otro permiso o dueño', []], ['nuevos', []], ['que ya no están', []]]);
let iguales = 0;
for (const [p, v] of nueva.archivos) {
  const a = antes.archivos.get(p);
  if (a === undefined) grupos.get('nuevos').push(p);
  else if (a === v) iguales++;
  else grupos.get(!a.startsWith('->') && a.split(' ')[0] === v.split(' ')[0] ? 'con otro permiso o dueño' : 'con otro contenido').push(p);
}
for (const p of antes.archivos.keys()) if (!nueva.archivos.has(p)) grupos.get('que ya no están').push(p);
console.log(`  Archivos de /app, /entrypoint.sh y /usr/local/bin: ${iguales} iguales${[...grupos].map(([g, l]) => ` · ${l.length} ${g}`).join('')}`);
for (const [g, lista] of grupos) {
  const fuera = lista.filter((p) => !p.startsWith('/app/node_modules/'));
  for (const p of fuera.slice(0, 40)) console.log(`    ${g}: ${p}`);
  if (fuera.length > 40) console.log(`    ... y ${fuera.length - 40} más`);
  const paquetes = [...new Set(lista.filter((p) => p.startsWith('/app/node_modules/'))
    .map((p) => { const s = p.split('/'); return s.slice(3, s[3].startsWith('@') ? 5 : 4).join('/'); }))];
  if (paquetes.length) console.log(`    ${g}, en node_modules (${paquetes.length} paquetes): ${paquetes.slice(0, 30).join(', ')}${paquetes.length > 30 ? '...' : ''}`);
}
console.log(`  Node: ${nueva.node}${nueva.node === antes.node ? ' (igual)' : ` (antes, ${antes.node})`}`);
const cambios = [];
for (const [p, v] of nueva.dpkg) if (antes.dpkg.get(p) !== v) cambios.push(`${p}: ${antes.dpkg.get(p) || '(no estaba)'} → ${v}`);
for (const [p, v] of antes.dpkg) if (!nueva.dpkg.has(p)) cambios.push(`${p}: ${v} → (ya no está)`);
console.log(`  Paquetes de Debian: ${nueva.dpkg.size}, ${cambios.length ? `${cambios.length} con otra versión:` : 'todos con la misma versión'}`);
for (const c of cambios.slice(0, 40)) console.log(`    ${c}`);
for (const r of [...antes.raras, ...nueva.raras].slice(0, 10)) console.log(`  ! ${r}`);
console.log(`\nLas líneas para deploy/docker-compose.yml (servicio haven):\n    image: ${etiqueta}\n    pull_policy: never`);
console.log(imagenRepo === etiqueta ? '(deploy/docker-compose.yml ya las tiene. Para ponerla a andar: --usar --si)\n' : '(después: guardar, subir y --usar --si)\n');

// Pasa Haven a la imagen de deploy/docker-compose.yml: lo corre root en el servidor
async function cambiar(composeServidor) {
  const tmp = mkdtempSync(path.join(tmpdir(), 'cv-imagen-'));
  const fallar = (m) => { rmSync(tmp, { recursive: true, force: true }); salir(m); };
  const remoto = `/tmp/cv-imagen-${Date.now()}`;
  const respaldo = `${raizSrv}/backup-local/antes-imagen-${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}`;
  const shaAntes = createHash('sha256').update(composeServidor).digest('hex');
  writeFileSync(path.join(tmp, 'docker-compose.yml'), composeRepo);
  writeFileSync(path.join(tmp, 'vivas.js'), readFileSync(path.join(raiz, 'deploy/servidor/haven-vivas.js')));
  execFileSync('ssh', [...ssh, host, `mkdir -p ${remoto}`], { stdio: 'inherit' });
  execFileSync('scp', ['-q', ...(clave ? ['-i', clave] : []), ...readdirSync(tmp), `${host}:${remoto}/`], { cwd: tmp, stdio: 'inherit' });
  const guion = `set -euo pipefail
T='${remoto}'; B='${respaldo}'; CT='${contenedor}'; NUEVA='${imagenRepo}'
cd '${raizSrv}'
# Un solo candado para todos los despliegues que tocan Haven (los mismos de desplegar.mjs y de los juegos)
exec 9>/opt/haven/backup-local/juegos-deploy.lock
flock -w 300 9 || { echo "CANDADO"; rm -rf "$T"; exit 6; }
exec 8>/opt/haven/backup-local/worgs-deploy.lock
flock -w 300 8 || { echo "CANDADO"; rm -rf "$T"; exit 6; }
[ "$(sha256sum < docker-compose.yml | cut -d' ' -f1)" = '${shaAntes}' ] || { echo "CAMBIO"; rm -rf "$T"; exit 8; }
docker image inspect "$NUEVA" >/dev/null 2>&1 || { echo "SIN-IMAGEN"; rm -rf "$T"; exit 7; }
# los modulos que dicen "listo" al arrancar (truco, pool, hotel, curveball...)
listos() { docker logs "$@" 2>&1 | head -n 20000 | grep -o '[[:alpha:]][[:alpha:] ]*: listo' | sed 's/: listo$//' | sort -u || true; }
if [ '${igual ? 1 : 0}' != 1 ]; then
  V=$(docker exec -i "$CT" node - < "$T/vivas.js" 2>&1 | tr '\\n' ' ' | sed 's/ *$//' || true)
  CB=$(docker logs --since 30m "$CT" 2>&1 | grep -i curveball | grep -v "online: listo\\|curveball: listo\\|prendidos" | tail -n 3 | tr '\\n' ' ' || true)
  if [ "$V" != "listo" ] || [ -n "$CB" ]; then echo "PARTIDAS \${V% listo} \${CB}"; rm -rf "$T"; exit 4; fi
fi
ANTES=$(listos --since "$(docker inspect -f '{{.State.StartedAt}}' "$CT")" "$CT")
mkdir -p "$B"; cp -p docker-compose.yml "$B/docker-compose.yml"
echo "RESPALDO $B"
cat "$T/docker-compose.yml" > docker-compose.yml
if ! docker compose config -q >/dev/null 2>&1; then cat "$B/docker-compose.yml" > docker-compose.yml; echo "COMPOSE-MAL"; rm -rf "$T"; exit 9; fi
sano() {  # 0: bien; 1: todavia no; 2: mal (no tiene sentido esperar)
  docker exec "$CT" wget -qO- http://127.0.0.1:3000/api/health >/dev/null 2>&1 || { MOTIVO="no responde /api/health"; return 1; }
  docker exec "$CT" wget -qO- http://127.0.0.1:3000/puente/aviso.js >/dev/null 2>&1 || { MOTIVO="no responde /puente/aviso.js"; return 1; }
  if docker logs --since "$INICIO" "$CT" 2>&1 | grep -q '\\[puente\\] no pudo arrancar'; then MOTIVO="el puente no pudo arrancar"; return 2; fi
  [ "$1" = todo ] || return 0
  FALTAN=$(comm -23 <(printf '%s\\n' "$ANTES") <(listos --since "$INICIO" "$CT") | grep -v '^$' | tr '\\n' ',' | sed 's/,$//' || true)
  [ -z "$FALTAN" ] || { MOTIVO="no arrancaron: $FALTAN"; return 1; }
  return 0
}
esperar() {  # hasta 2 minutos
  local i r
  for i in $(seq 1 40); do sleep 3; r=0; sano "$1" || r=$?; [ $r -eq 0 ] && return 0; [ $r -eq 2 ] && return 1; done
  return 1
}
INICIO=$(date -u +%Y-%m-%dT%H:%M:%SZ); MOTIVO=""
docker compose up -d --no-deps haven >/dev/null 2>&1 || MOTIVO="docker compose up dio error"
echo "RECREADO"
BIEN=1
if [ -n "$MOTIVO" ] || ! esperar todo; then BIEN=0; MOTIVO="\${MOTIVO:-no quedo sano en 2 minutos}"
elif [ "$(docker inspect -f '{{.Config.Image}}' "$CT")" != "$NUEVA" ]; then BIEN=0; MOTIVO="el contenedor no quedo con la imagen nueva"; fi
if [ $BIEN = 0 ]; then
  echo "MAL $MOTIVO"
  cat "$B/docker-compose.yml" > docker-compose.yml
  INICIO=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  docker compose up -d --no-deps haven >/dev/null 2>&1 || true
  if esperar basico; then echo "VUELTA ATRAS sano"; else echo "VUELTA ATRAS sin-responder"; fi
  rm -rf "$T"; exit 5
fi
echo "SANO $(docker inspect -f '{{.Config.Image}} {{.Image}}' "$CT")"
rm -rf "$T"
`;
  let salida;
  try { salida = execFileSync('ssh', [...ssh, host, 'sudo bash -s'], { input: guion, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }); }
  catch (e) {
    const out = String(e.stdout || ''), linea = (p) => (out.split(/\r?\n/).find((l) => l.startsWith(p)) || '').slice(p.length).trim();
    if (e.status === 4) fallar(`Hay partidas en juego (${linea('PARTIDAS ') || '?'}). No se tocó nada.\nProbá más tarde, o repetí con --igual (las partidas se guardan y siguen).`);
    if (e.status === 5) fallar(`Con la imagen nueva el chat no quedó bien: ${linea('MAL ') || '?'}.\nSe volvió a la imagen anterior: ${linea('VUELTA ATRAS ') === 'sano' ? 'el chat anda' : 'OJO, EL CHAT TODAVÍA NO RESPONDE'}. Respaldo del docker-compose.yml: ${respaldo}`);
    if (e.status === 6) fallar('Hay otro despliegue en curso (el candado siguió ocupado 5 minutos). No se tocó nada.');
    if (e.status === 7) fallar(`${imagenRepo} ya no está en el servidor. No se tocó nada.`);
    if (e.status === 8) fallar('El docker-compose.yml del servidor cambió mientras tanto. No se tocó nada: volvé a correrlo.');
    if (e.status === 9) fallar('docker compose config dio error con el docker-compose.yml nuevo. Quedó el anterior y no se reinició nada.');
    rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
  rmSync(tmp, { recursive: true, force: true });
  const [img = '?', id = ''] = (salida.split(/\r?\n/).find((l) => l.startsWith('SANO ')) || '').slice(5).trim().split(' ');
  console.log(`\n✓ ${contenedor} anda con ${img} (${id.slice(7, 19)}): responde, el puente arrancó y están todos los módulos.`);
  console.log(`  Respaldo del docker-compose.yml anterior: ${respaldo}`);
  if (url) {
    let bien = false;
    for (let i = 0; i < 30 && !bien; i++) {
      await new Promise((ok) => setTimeout(ok, 2000));
      try { bien = (await fetch(`${url}/`, { cache: 'no-store' })).ok && (await fetch(`${url}/puente/aviso.js`, { cache: 'no-store' })).ok; } catch { /* todavia no */ }
    }
    if (!bien) salir(`El chat no responde desde afuera (${url}). Respaldo: ${respaldo}`);
    console.log('✓ El chat responde desde afuera.\n');
  }
}

#!/usr/bin/env node
// Sube archivos de este repositorio (el puente) al servidor, con bloqueo, respaldo y verificacion.
//
//   node deploy/desplegar.mjs --motivo "lo que cambio" tools/puente/vincular.js tools/puente/web/barra.js
//        (solo muestra el plan)
//   node deploy/desplegar.mjs --motivo "lo que cambio" --si tools/puente/web/aviso.js ...
//        (sube de verdad)
//
// Donde va cada cosa:
//   tools/...                      -> /opt/haven/tools/...
//   (el aspecto del chat ya no es un tema montado: es haven/public/css/cv-chat.css y va adentro de la imagen, desde el
//   4/12/2026)
//
// Los archivos se escriben encima (sin reemplazarlos): lo que esta montado como archivo suelto (el Caddyfile) y,
// si se reemplazan, el contenedor sigue viendo el viejo.
//
// Antes de tocar nada:
//  - revisa la sintaxis de lo que sube (node --check; JSON) y corre las pruebas del repo (tools/**/*.test.mjs);
//  - comprueba que lo que hay en el servidor sea alguna version guardada en git. Si alguien subio algo sin guardarlo
//    (otra sesion, a mano), pisarlo lo borraria: frena y avisa. --forzar lo pisa igual;
//  - toma el mismo candado que los despliegues de los juegos (juegos-deploy.lock y worgs-deploy.lock): nunca hay dos
//    despliegues a la vez.
//
// Si cambia un modulo del puente (tools/puente/*.js, no los de web/), reinicia Haven:
//  - antes mira que no haya partidas en juego (deploy/servidor/haven-vivas.js y Curveball online); si hay, frena sin
//    tocar nada. --igual reinicia igual (las partidas se guardan y siguen);
//  - despues comprueba que Haven responda, que el puente arranque y que esten los mismos modulos "listo" que antes. Si
//    no, vuelve solo a la version anterior y reinicia de nuevo.
//
// --imagen: en el mismo paso, cambia tambien la imagen de haven por la de deploy/docker-compose.yml (armada antes con
// deploy/armar-imagen.mjs --si). Es para los cambios que tocan a la vez haven/ y el puente: sube los archivos, pone el
// docker-compose.yml del repositorio y recrea el contenedor (un solo corte). Muestra antes lo que cambia en el servicio
// haven; si el docker-compose.yml del servidor tiene otra diferencia con el del repositorio fuera de haven, frena. Si
// el chat no queda bien, vuelven los archivos y el docker-compose.yml de antes (y la imagen anterior).
//
// Requisitos: arbol limpio, HEAD == origin/main, ssh/scp en PATH.
// Variables: CV_HOST (usuario@servidor, obligatoria), CV_CLAVE (la clave de ssh), CV_URL (la direccion del chat).
// Para probar este script contra una copia: CV_RAIZ (en vez de /opt/haven), CV_CONTENEDOR (en vez de haven) y
// CV_PROBAR_VUELTA=1 (simula que el chat no quedo bien despues de reiniciar, para ver la vuelta atras).
// --sin-pruebas: no corre las pruebas (solo para una urgencia).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync, readdirSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deHaven, partes, solo, cambiosDeHaven } from './compose-haven.mjs';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const valor = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const si = args.includes('--si'), forzar = args.includes('--forzar'), igual = args.includes('--igual'), sinPruebas = args.includes('--sin-pruebas');
const conImagen = args.includes('--imagen');
const motivo = String(valor('--motivo') || '').normalize('NFD').replace(/[^a-z0-9._-]+/gi, '-').toLowerCase();
const host = process.env.CV_HOST, clave = process.env.CV_CLAVE, url = String(process.env.CV_URL || '').replace(/\/+$/, '');
// (Git Bash convierte /opt/... en C:/Program Files/Git/opt/...: se vuelve a la ruta del servidor)
const raizSrv = String(process.env.CV_RAIZ || '/opt/haven').replace(/\\/g, '/').replace(/^.*(\/opt\/[\w.-]+)\/*$/, '$1'), contenedor = process.env.CV_CONTENEDOR || 'haven';
const probarVuelta = process.env.CV_PROBAR_VUELTA === '1';
const ssh = [...(clave ? ['-i', clave] : []), '-o', 'BatchMode=yes'];
const salir = (m) => { console.error(`\n✗ ${m}\n`); process.exit(1); };
const git = (...a) => execFileSync('git', a, { cwd: raiz, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();

if (!motivo) salir('Falta --motivo "qué cambiaste".');
if (!host) salir('Falta CV_HOST (usuario@servidor).');
if (!/^\/opt\/[\w.-]+$/.test(raizSrv) || !/^[\w.-]+$/.test(contenedor)) salir('CV_RAIZ o CV_CONTENEDOR raros.');
const pedidos = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--motivo').map((f) => f.replace(/\\/g, '/'));
if (!pedidos.length) salir('Decí qué archivos subir (rutas de este repositorio).');
const destinoDe = (f) => (f.startsWith('tools/') ? raizSrv + '/' + f : null);
for (const f of pedidos) {
  if (!destinoDe(f)) salir(`No sé a dónde va ${f} (solo tools/...)${f.startsWith("haven/") ? ". Lo de haven/ va adentro de la imagen: deploy/armar-imagen.mjs" : f.startsWith("theme/") ? ". El aspecto del chat ahora es haven/public/css/cv-chat.css, adentro de la imagen" : ""}.`);
  if (!/^[\w./-]+$/.test(f) || f.split('/').includes('..')) salir(`Ruta rara: ${f}`);
}
const sucio = git('status', '--porcelain');
if (sucio) salir(`El árbol no está limpio:\n${sucio}`);
git('fetch', 'origin', '--quiet');
const head = git('rev-parse', 'HEAD');
if (head !== git('rev-parse', 'origin/main')) salir('HEAD no coincide con origin/main. Hacé: git pull --ff-only (o subí tus commits).');
const seguidos = new Set(git('ls-files').split(/\r?\n/));
for (const f of pedidos) if (!seguidos.has(f)) salir(`${f} no está en el repositorio.`);

// los archivos del commit, su hash y todas las versiones que tuvieron en git
const tmp = mkdtempSync(path.join(tmpdir(), 'cv-deploy-'));
const revisar = mkdtempSync(path.join(tmpdir(), 'cv-revisar-'));
const hashes = new Map(), conocidos = [];
try {
  pedidos.forEach((f, k) => {
    const contenido = execFileSync('git', ['show', `HEAD:${f}`], { cwd: raiz, maxBuffer: 64 * 1024 * 1024 });
    writeFileSync(path.join(tmp, 'a' + k), contenido);
    // la sintaxis, antes de subir nada: un modulo del puente roto deja al chat sin juegos ni monedas
    const ext = path.extname(f);
    if (['.js', '.cjs', '.mjs'].includes(ext)) {
      const p = path.join(revisar, 'r' + k + ext);
      writeFileSync(p, contenido);
      try { execFileSync(process.execPath, ['--check', p], { stdio: 'pipe' }); }
      catch (e) { salir(`${f} tiene un error de sintaxis:\n${String(e.stderr || '').trim()}`); }
    } else if (ext === '.json') {
      try { JSON.parse(contenido.toString('utf8')); } catch (e) { salir(`${f} no es un JSON válido: ${e.message}`); }
    }
    hashes.set(f, git('rev-parse', `HEAD:${f}`));
    const blobs = new Set([hashes.get(f)]);
    for (const l of git('log', '--all', '--format=', '--raw', '--no-abbrev', '--', f).split(/\r?\n/)) {
      const m = /^:\d+ \d+ ([0-9a-f]{40}) ([0-9a-f]{40}) /.exec(l);
      if (m) for (const b of [m[1], m[2]]) if (!/^0+$/.test(b)) blobs.add(b);
    }
    for (const b of blobs) conocidos.push(`${b} ${k}`);
  });
} finally {
  rmSync(revisar, { recursive: true, force: true });
}
console.log(`\n✓ Sintaxis bien (${pedidos.length} archivos).`);

// las pruebas del repo (el arbol esta limpio y es HEAD: se prueba lo mismo que se sube)
if (sinPruebas) console.log('! Sin pruebas (--sin-pruebas).');
else {
  const pruebas = git('ls-files', 'tools/*.test.mjs').split(/\r?\n/).filter(Boolean);
  if (pruebas.length) {
    try { execFileSync(process.execPath, ['--test', ...pruebas], { cwd: raiz, stdio: 'pipe', encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }); }
    catch (e) { salir(`Fallan las pruebas: no se subió nada.\n\n${String(e.stdout || '').split(/\r?\n/).filter((l) => /^\s*(✖|not ok|ℹ (pass|fail))/.test(l) || /Error|expected|actual/.test(l)).slice(0, 40).join('\n')}`); }
    console.log(`✓ Pruebas bien (${pruebas.length} archivos).`);
  }
}

writeFileSync(path.join(tmp, 'lista.txt'), pedidos.map((f, k) => `${k} ${hashes.get(f)} ${destinoDe(f)}`).join('\n') + '\n');
writeFileSync(path.join(tmp, 'conocidos.txt'), conocidos.join('\n') + '\n');
const reiniciar = conImagen || pedidos.some((f) => /^tools\/puente\/[^/]+\.(js|cjs|json)$/.test(f));
if (reiniciar) writeFileSync(path.join(tmp, 'vivas.js'), readFileSync(path.join(raiz, 'deploy/servidor/haven-vivas.js')));

// --imagen: el docker-compose.yml del repositorio, con la imagen nueva de haven (que ya tiene que estar armada)
let imagenNueva = '', shaCompose = '', cambiosHaven = '';
if (conImagen) {
  const composeRepo = execFileSync('git', ['show', 'HEAD:deploy/docker-compose.yml'], { cwd: raiz, maxBuffer: 16 * 1024 * 1024 });
  const textoRepo = composeRepo.toString('utf8');
  imagenNueva = deHaven(textoRepo, 'image') || '';
  if (!/^[\w./:@-]+$/.test(imagenNueva)) { rmSync(tmp, { recursive: true, force: true }); salir('No encuentro la imagen de haven en deploy/docker-compose.yml.'); }
  if (imagenNueva.startsWith('cv-chat/') && deHaven(textoRepo, 'pull_policy') !== 'never') { rmSync(tmp, { recursive: true, force: true }); salir('En deploy/docker-compose.yml, debajo de la imagen de haven tiene que ir "pull_policy: never".'); }
  try { execFileSync('ssh', [...ssh, host, `sudo -n docker image inspect -f '{{.Id}}' ${imagenNueva}`], { stdio: ['ignore', 'pipe', 'ignore'] }); }
  catch { rmSync(tmp, { recursive: true, force: true }); salir(`${imagenNueva} no está armada en el servidor: primero node deploy/armar-imagen.mjs --si.`); }
  const composeServidor = execFileSync('ssh', [...ssh, host, `sudo -n cat ${raizSrv}/docker-compose.yml`], { maxBuffer: 16 * 1024 * 1024 });
  const a = partes(composeServidor.toString('utf8')), b = partes(textoRepo);
  if (a.r.join('\n') !== b.r.join('\n')) {
    rmSync(tmp, { recursive: true, force: true });
    salir(`El docker-compose.yml del servidor tiene diferencias con el de este repositorio fuera del servicio haven.\nNo se tocó nada.\n  Solo en el servidor:\n${solo(a.r, b.r)}\n  Solo en el repositorio:\n${solo(b.r, a.r)}`);
  }
  const imagenAhora = deHaven(composeServidor.toString('utf8'), 'image');
  if (a.h.join('\n') !== b.h.join('\n')) cambiosHaven = cambiosDeHaven(a.h, b.h);
  if (imagenAhora === imagenNueva && !cambiosHaven) { rmSync(tmp, { recursive: true, force: true }); salir(`--imagen: el docker-compose.yml del servidor ya tiene ${imagenNueva} y nada más cambia en haven. Sin --imagen, solo se suben los archivos.`); }
  shaCompose = createHash('sha256').update(composeServidor).digest('hex');
  writeFileSync(path.join(tmp, 'compose.yml'), composeRepo);
  cambiosHaven = `  Imagen: ${imagenAhora} → ${imagenNueva}\n${cambiosHaven}`;
}

console.log(`\nCV Chat — ${new Date().toLocaleString('es-AR')}`);
console.log(`Commit:  ${head.slice(0, 8)}  ${git('log', '-1', '--format=%s')}`);
console.log(`Motivo:  ${motivo}`);
for (const f of pedidos) console.log(`  ${hashes.get(f).slice(0, 10)}  ${f}  ->  ${destinoDe(f)}`);
if (raizSrv !== '/opt/haven' || contenedor !== 'haven') console.log(`(contra la copia: ${raizSrv}, contenedor ${contenedor})`);
if (conImagen) console.log(`Con --imagen, cambia el servicio haven del docker-compose.yml:\n${cambiosHaven.replace(/\n+$/, '')}`);
console.log(reiniciar ? `Después: ${conImagen ? `recrea ${contenedor} con la imagen nueva` : `reinicia ${contenedor} (cambia un módulo del puente)`}${igual ? ', aunque haya partidas (--igual)' : ', si no hay partidas en juego'}.` : 'Después: no hace falta reiniciar.');
if (!si) { rmSync(tmp, { recursive: true, force: true }); console.log('\nPlan listo (no se tocó nada). Para subir: agregá --si.\n'); process.exit(0); }

const remoto = `/tmp/cv-deploy-${Date.now()}`;
const respaldo = `/opt/haven/backup-local/antes-${motivo}-${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}`;
try {
  execFileSync('ssh', [...ssh, host, `mkdir -p ${remoto}`], { stdio: 'inherit' });
  execFileSync('scp', ['-q', ...(clave ? ['-i', clave] : []), ...readdirSync(tmp), `${host}:${remoto}/`], { cwd: tmp, stdio: 'inherit' });
  const guion = `set -euo pipefail
T='${remoto}'; B='${respaldo}'; CT='${contenedor}'
# Un solo candado para todos los despliegues que tocan Haven (los de los juegos usan los mismos)
exec 9>/opt/haven/backup-local/juegos-deploy.lock
flock -w 300 9 || { echo "CANDADO"; rm -rf "$T"; exit 6; }
exec 8>/opt/haven/backup-local/worgs-deploy.lock
flock -w 300 8 || { echo "CANDADO"; rm -rf "$T"; exit 6; }
while read -r k exp d; do [ "$(git hash-object --no-filters "$T/a$k")" = "$exp" ] || { echo "HASH MAL a$k"; exit 1; }; done < "$T/lista.txt"
if [ '${conImagen ? 1 : 0}' = 1 ]; then
  [ "$(sha256sum < '${raizSrv}/docker-compose.yml' | cut -d' ' -f1)" = '${shaCompose}' ] || { echo "CAMBIO"; rm -rf "$T"; exit 8; }
  docker image inspect '${imagenNueva}' >/dev/null 2>&1 || { echo "SIN-IMAGEN"; rm -rf "$T"; exit 7; }
fi
AJENOS=0
while read -r k exp d; do
  if [ -f "$d" ]; then grep -qx "$(git hash-object --no-filters "$d") $k" "$T/conocidos.txt" || { echo "AJENO $d"; AJENOS=1; }; fi
done < "$T/lista.txt"
if [ "$AJENOS" = 1 ] && [ '${forzar ? 1 : 0}' != 1 ]; then rm -rf "$T"; exit 3; fi
# los modulos que dicen "listo" al arrancar (truco, pool, hotel, curveball...)
listos() { docker logs "$@" 2>&1 | head -n 20000 | grep -o '[[:alpha:]][[:alpha:] ]*: listo' | sed 's/: listo$//' | sort -u || true; }
if [ '${reiniciar ? 1 : 0}' = 1 ]; then
  if [ '${igual ? 1 : 0}' != 1 ]; then
    V=$(docker exec -i "$CT" node - < "$T/vivas.js" 2>&1 | tr '\\n' ' ' | sed 's/ *$//' || true)
    CB=$(docker logs --since 30m "$CT" 2>&1 | grep -i curveball | grep -v "online: listo\\|curveball: listo\\|prendidos" | tail -n 3 | tr '\\n' ' ' || true)
    if [ "$V" != "listo" ] || [ -n "$CB" ]; then echo "PARTIDAS \${V% listo} \${CB}"; rm -rf "$T"; exit 4; fi
  fi
  ANTES=$(listos --since "$(docker inspect -f '{{.State.StartedAt}}' "$CT")" "$CT")
fi
mkdir -p "$B"
while read -r k exp d; do
  if [ -f "$d" ]; then mkdir -p "$B$(dirname "$d")"; cp -p "$d" "$B$d"; fi
  mkdir -p "$(dirname "$d")"; cat "$T/a$k" > "$d"
  printf 'FINAL %s %s\\n' "$(git hash-object --no-filters "$d")" "$k"
done < "$T/lista.txt"
volverArchivos() { while read -r k exp d; do if [ -f "$B$d" ]; then cat "$B$d" > "$d"; else rm -f "$d"; fi; done < "$T/lista.txt"; }
if [ '${conImagen ? 1 : 0}' = 1 ]; then
  cp -p '${raizSrv}/docker-compose.yml' "$B/docker-compose.yml"
  cat "$T/compose.yml" > '${raizSrv}/docker-compose.yml'
  if ! (cd '${raizSrv}' && docker compose config -q) >/dev/null 2>&1; then
    cat "$B/docker-compose.yml" > '${raizSrv}/docker-compose.yml'; volverArchivos
    echo "COMPOSE-MAL"; rm -rf "$T"; exit 9
  fi
fi
echo "RESPALDO $B"
if [ '${reiniciar ? 1 : 0}' = 1 ]; then
  sano() {  # 0: bien; 1: todavia no; 2: mal (no tiene sentido esperar)
    docker exec "$CT" wget -qO- http://127.0.0.1:3000/api/health >/dev/null 2>&1 || { MOTIVO="no responde /api/health"; return 1; }
    docker exec "$CT" wget -qO- http://127.0.0.1:3000/puente/aviso.js >/dev/null 2>&1 || { MOTIVO="no responde /puente/aviso.js"; return 1; }
    if docker logs --since "$INICIO" "$CT" 2>&1 | grep -q '\\[puente\\] no pudo arrancar'; then MOTIVO="el puente no pudo arrancar"; return 2; fi
    [ "$1" = todo ] || return 0
    FALTAN=$(comm -23 <(printf '%s\\n' "$ANTES") <(listos --since "$INICIO" "$CT") | grep -v '^$' | tr '\\n' ',' | sed 's/,$//' || true)
    [ -z "$FALTAN" ] || { MOTIVO="no arrancaron: $FALTAN"; return 1; }
    [ '${probarVuelta ? 1 : 0}' != 1 ] || { MOTIVO="prueba de la vuelta atras (CV_PROBAR_VUELTA=1)"; return 2; }
    return 0
  }
  esperar() {  # hasta 2 minutos
    local i r
    for i in $(seq 1 40); do sleep 3; r=0; sano "$1" || r=$?; [ $r -eq 0 ] && return 0; [ $r -eq 2 ] && return 1; done
    return 1
  }
  # (con --imagen, se recrea el contenedor con el docker-compose.yml nuevo; si no, se reinicia)
  arrancar() { if [ '${conImagen ? 1 : 0}' = 1 ]; then (cd '${raizSrv}' && docker compose up -d --no-deps haven) >/dev/null 2>&1; else docker restart "$CT" >/dev/null; fi; }
  INICIO=$(date -u +%Y-%m-%dT%H:%M:%SZ); MOTIVO=""
  arrancar || MOTIVO="no se pudo arrancar el contenedor"
  echo "REINICIO $CT"
  BIEN=1
  if [ -n "$MOTIVO" ] || ! esperar todo; then BIEN=0
  elif [ '${conImagen ? 1 : 0}' = 1 ] && [ "$(docker inspect -f '{{.Config.Image}}' "$CT")" != '${imagenNueva}' ]; then BIEN=0; MOTIVO="el contenedor no quedo con la imagen nueva"; fi
  if [ $BIEN = 0 ]; then
    echo "MAL $MOTIVO"
    # volver a como estaba: lo que habia, de vuelta; lo nuevo, afuera (y el docker-compose.yml de antes)
    volverArchivos
    if [ '${conImagen ? 1 : 0}' = 1 ]; then cat "$B/docker-compose.yml" > '${raizSrv}/docker-compose.yml'; fi
    INICIO=$(date -u +%Y-%m-%dT%H:%M:%SZ)
    arrancar || true
    if esperar basico; then echo "VUELTA ATRAS sano"; else echo "VUELTA ATRAS sin-responder"; fi
    rm -rf "$T"; exit 5
  fi
  echo "SANO $(docker inspect -f '{{.Config.Image}}' "$CT")"
fi
rm -rf "$T"
`;
  let salida;
  try { salida = execFileSync('ssh', [...ssh, host, 'sudo bash -s'], { input: guion, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }); }
  catch (e) {
    const out = String(e.stdout || ''), linea = (p) => (out.split(/\r?\n/).find((l) => l.startsWith(p)) || '').slice(p.length).trim();
    if (e.status === 3) {
      const ajenos = out.split(/\r?\n/).filter((l) => l.startsWith('AJENO ')).map((l) => '  ' + l.slice(6));
      salir(`En el servidor hay archivos que no son ninguna versión guardada en este repositorio (alguien los subió sin\nguardarlos en git). No se tocó nada:\n${ajenos.join('\n')}\n\nGuardá esos cambios en el repositorio (o, si se pueden perder, repetí con --forzar).`);
    }
    if (e.status === 4) salir(`Hay partidas en juego (${linea('PARTIDAS ') || '?'}). No se tocó nada.\nProbá más tarde, o repetí con --igual para reiniciar igual (las partidas se guardan y siguen).`);
    if (e.status === 5) {
      const v = linea('VUELTA ATRAS ');
      salir(`Después de reiniciar, el chat no quedó bien: ${linea('MAL ') || '?'}.\nSe volvió a la versión anterior y se reinició de nuevo: ${v === 'sano' ? 'el chat anda' : 'OJO, EL CHAT TODAVÍA NO RESPONDE'}.\nLo que se subió quedó en el repo pero no en el servidor. Respaldo: ${respaldo}`);
    }
    if (e.status === 6) salir('Hay otro despliegue en curso (el candado siguió ocupado 5 minutos). No se tocó nada.');
    if (e.status === 7) salir(`${imagenNueva} ya no está en el servidor. No se tocó nada.`);
    if (e.status === 8) salir('El docker-compose.yml del servidor cambió mientras tanto. No se tocó nada: volvé a correrlo.');
    if (e.status === 9) salir('docker compose config dio error con el docker-compose.yml nuevo. Volvieron los archivos y el docker-compose.yml de antes; no se reinició nada.');
    throw e;
  }
  const finales = new Map();
  for (const l of salida.split(/\r?\n/)) { const m = /^FINAL ([0-9a-f]{40}) (\d+)$/.exec(l); if (m) finales.set(pedidos[Number(m[2])], m[1]); }
  for (const [f, h] of hashes) if (finales.get(f) !== h) salir(`${f} no quedó igual después de subirlo. Respaldo: ${respaldo}`);
  console.log(`\n✓ Subido y verificado (${hashes.size} archivos). Respaldo: ${respaldo}`);
  if (salida.includes('REINICIO ')) console.log(`✓ ${contenedor} ${conImagen ? `recreado con ${imagenNueva}` : 'reiniciado'}: responde, el puente arrancó y están todos los módulos.`);
  if (url) {
    let bien = false;
    for (let i = 0; i < 30 && !bien; i++) { await new Promise((ok) => setTimeout(ok, 2000)); try { bien = (await fetch(`${url}/`, { cache: 'no-store' })).ok && (await fetch(`${url}/puente/aviso.js`, { cache: 'no-store' })).ok; } catch { /* todavia no */ } }
    if (!bien) salir(`El chat no responde. Respaldo: ${respaldo}`);
    console.log('✓ El chat responde.\n');
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

#!/usr/bin/env node
// Validador de catálogos de idiomas para todo el ecosistema Círculo Vicioso.
// Compara cada `<lang>.json` (o `<ns>-<lang>.json`) contra `es` (fuente de verdad):
//  - Claves faltantes respecto de español
//  - Claves huérfanas que no existen en español
//  - Variables de interpolación ({{var}} o {var}) desparejas
//
// Uso:
//   node scripts/check-i18n.mjs                         (revisa haven/public/locales y carpetas estándar)
//   node scripts/check-i18n.mjs --dir ruta/a/locales    (revisa una carpeta puntual, p. ej. un juego)
//
// El glosario para traducir (lo que no se traduce, el tono, los términos fijos) está al lado, en
// scripts/glosario.json. No va entre los catálogos: lo de haven/public se publica tal cual y las
// pruebas del chat toman cada .json de locales/ como un idioma.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const dirIdx = args.indexOf('--dir');
const dirs = dirIdx >= 0 && args[dirIdx + 1]
  ? [path.resolve(args[dirIdx + 1])]
  : [
      path.join(raiz, 'haven', 'public', 'locales'),
      path.join(raiz, 'tools', 'puente', 'locales'),
    ].filter(d => fs.existsSync(d));

function aplanar(obj, prefijo = '', out = new Map()) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
  for (const [k, v] of Object.entries(obj)) {
    const clave = prefijo ? `${prefijo}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      aplanar(v, clave, out);
    } else {
      out.set(clave, String(v ?? ''));
    }
  }
  return out;
}

function variablesDe(texto) {
  const vars = new Set();
  for (const m of String(texto).matchAll(/\{\{([a-zA-Z0-9_]+)\}\}|\{([a-zA-Z0-9_]+)\}/g)) {
    vars.add(m[1] || m[2]);
  }
  return [...vars].sort();
}

let errores = 0;
let revisados = 0;

for (const dir of dirs) {
  const archivos = fs.readdirSync(dir).filter(f => f.endsWith('.json'));
  // Agrupar por prefijo de namespace: `es.json` + `en.json` -> ns ''; `cv-es.json` + `cv-en.json` -> ns 'cv-'
  const grupos = new Map();
  for (const f of archivos) {
    const m = f.match(/^(.*?)([a-z]{2})\.json$/);
    if (!m) continue;
    const ns = m[1], lang = m[2];
    if (!grupos.has(ns)) grupos.set(ns, new Map());
    grupos.get(ns).set(lang, path.join(dir, f));
  }

  for (const [ns, mapa] of grupos) {
    if (!mapa.has('es')) {
      console.error(`✗ [${path.relative(raiz, dir)}] Falta archivo base ${ns}es.json`);
      errores++;
      continue;
    }
    const baseJson = JSON.parse(fs.readFileSync(mapa.get('es'), 'utf8'));
    const base = aplanar(baseJson);
    const otros = [...mapa.entries()].filter(([lang]) => lang !== 'es');
    if (!otros.length) {
      console.log(`✓ ${path.relative(raiz, mapa.get('es'))} (${base.size} claves; sin otros idiomas aún)`);
      revisados++;
      continue;
    }

    for (const [lang, archivo] of otros) {
      revisados++;
      const destJson = JSON.parse(fs.readFileSync(archivo, 'utf8'));
      const dest = aplanar(destJson);
      const faltan = [];
      const sobran = [];
      const varsMal = [];

      for (const [k, vBase] of base) {
        if (!dest.has(k)) { faltan.push(k); continue; }
        const vb = variablesDe(vBase), vd = variablesDe(dest.get(k));
        if (vb.join(',') !== vd.join(',')) varsMal.push(`${k} (es: [${vb.join(', ')}] vs ${lang}: [${vd.join(', ')}])`);
      }
      for (const k of dest.keys()) {
        if (!base.has(k)) sobran.push(k);
      }

      const rel = path.relative(raiz, archivo);
      if (!faltan.length && !sobran.length && !varsMal.length) {
        console.log(`✓ ${rel} (${dest.size} claves OK)`);
      } else {
        errores++;
        console.error(`✗ ${rel}: ${faltan.length} faltantes, ${sobran.length} huérfanas, ${varsMal.length} variables desparejas`);
        if (faltan.length) console.error('  Faltan (primeras 10):', faltan.slice(0, 10).join(', '));
        if (sobran.length) console.error('  Sobran (primeras 10):', sobran.slice(0, 10).join(', '));
        if (varsMal.length) console.error('  Variables (primeras 5):', varsMal.slice(0, 5).join(' | '));
      }
    }
  }
}

if (errores > 0) {
  console.error(`\nFalló la validación de idiomas (${errores} problema(s)).`);
  process.exit(1);
}
console.log(`\nValidación de idiomas OK (${revisados} catálogo(s) revisados).`);

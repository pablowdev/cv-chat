// El servicio haven de un docker-compose.yml: lo usan deploy/armar-imagen.mjs y deploy/desplegar.mjs (--imagen) para
// comparar el del servidor con el de este repositorio antes de cambiarlo.

// Las lineas, marcando las del servicio haven (de "  haven:" al siguiente servicio)
export function partir(texto) {
  let enHaven = false;
  return texto.split(/\r?\n/).map((l) => {
    if (/^  [\w-]+:\s*$/.test(l)) enHaven = l.trim() === 'haven:';
    else if (/^\S/.test(l) && !/^#/.test(l)) enHaven = false;
    return { l, enHaven };
  });
}

// Un campo del servicio haven (image, pull_policy...)
export function deHaven(texto, campo) {
  for (const { l, enHaven } of partir(texto)) {
    const m = enHaven && new RegExp(`^    ${campo}:\\s*(\\S+)\\s*$`).exec(l);
    if (m) return m[1];
  }
  return null;
}

// Lo que se compara, sin la imagen y el pull_policy de haven, los comentarios ni las lineas en blanco: las lineas del
// servicio haven (h) y las demas (r)
export function partes(texto) {
  const h = [], r = [];
  for (const { l, enHaven } of partir(texto)) {
    if (/^\s*(#.*)?$/.test(l) || (enHaven && /^    (image|pull_policy):/.test(l))) continue;
    (enHaven ? h : r).push(l.replace(/\s+$/, ''));
  }
  return { h, r };
}

// Las lineas de x que no estan en y, para mostrarlas
export const solo = (x, y) => x.filter((l) => !y.includes(l)).slice(0, 12).map((l) => `    ${l}`).join('\n') || '    (nada: cambia el orden)';

// Lo que cambia en el servicio haven, de antes (a) a despues (b): lo que sale y lo que entra
export function cambiosDeHaven(a, b) {
  const sale = a.filter((l) => !b.includes(l)).length, entra = b.filter((l) => !a.includes(l)).length;
  if (!sale && !entra) return '  (cambia el orden de las líneas)';
  return [sale ? `  Sale:\n${solo(a, b)}` : '', entra ? `  Entra:\n${solo(b, a)}` : ''].filter(Boolean).join('\n');
}

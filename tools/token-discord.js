// Guarda (o cambia) el token del bot de Discord que usan el puente (tools/puente/puente.js) y los scripts de Discord
// de tools/. El token se pega por la entrada estandar, asi no queda en el historial de la consola ni en la lista de
// procesos. Nunca se manda a nadie: la clave esta en NEVER_SENT_SETTINGS (haven/src/socketHandlers/settingEffects.js).
// Uso (en el servidor, desde /opt/haven):
//   docker exec -i haven node /tools/token-discord.js     (pegar el token, Enter y Ctrl+D)
// Despues: docker compose restart haven, para que el puente lo tome.
'use strict';
const Database = require('/app/node_modules/better-sqlite3');

const db = new Database(process.env.HAVEN_DB || '/data/haven.db');
db.pragma('busy_timeout = 60000');

let entrada = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { entrada += d; });
process.stdin.on('end', () => {
  const token = entrada.trim();
  if (!token || /\s/.test(token)) {
    console.error('No llego un token valido (tiene que ser una sola linea, sin espacios).');
    process.exit(1);
  }
  db.prepare("INSERT INTO server_settings (key, value) VALUES ('ferry_bot_token', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(token);
  console.log('Token del bot guardado. Reinicia el chat (docker compose restart haven) para que el puente lo use.');
});

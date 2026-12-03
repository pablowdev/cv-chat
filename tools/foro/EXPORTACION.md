# El foro de Círculo Vicioso, exportado

Este paquete tiene el foro entero de CV Chat (lo que vino del foro viejo de vBulletin y lo escrito después), para
llevarlo a otro sistema de foros. Lo arma `tools/foro/exportar.js` del repositorio de CV Chat. `cargar.php`
(`deploy/foro/exportar/phpbb/`) lo carga en un phpBB 3.3, el formato que casi todos los sistemas de foros saben importar
(Discourse, Flarum, NodeBB, XenForo y otros traen importadores de phpBB).

Es privado, como un respaldo: tiene los mails de las cuentas, para que en el sistema nuevo cada uno siga siendo quien es.

## Archivos

Cada `.jsonl` tiene una línea JSON por cosa. Las fechas son ISO 8601 en UTC.

### `foros.jsonl`
| campo | qué es |
|---|---|
| `id` | número del foro |
| `nombre`, `descripcion` | |
| `orden` | posición en la lista (0 primero) |
| `privado` | si solo lo veían algunos |
| `etiquetas` | las etiquetas que se pueden poner a los temas |
| `creado` | |
| `foro_viejo` | `{ nodeid, urlident }` si vino del foro viejo (su número y su nombre en las direcciones de vBulletin) |

### `temas.jsonl`
| campo | qué es |
|---|---|
| `id` | número del tema (es el número de su primer mensaje) |
| `foro` | `id` del foro |
| `titulo`, `etiquetas` | |
| `autor` | `id` en `personas.jsonl` |
| `creado` | |
| `cerrado`, `fijado`, `nsfw` | |
| `foro_viejo_nodeid` | su número en el foro viejo, si vino de ahí (las direcciones viejas `/node/<nodeid>`) |

### `mensajes.jsonl`
Todos los mensajes, en orden: el primero de cada tema (`inicio: true`) y sus respuestas.

| campo | qué es |
|---|---|
| `id` | número del mensaje |
| `tema` | `id` del tema |
| `inicio` | si es el primer mensaje del tema |
| `responde_a` | `id` del mensaje al que responde, si responde a uno en particular |
| `autor` | `id` en `personas.jsonl` |
| `creado`, `editado` | |
| `texto` | el texto como está en el chat (Markdown: `**negrita**`, `*cursiva*`, `__subrayado__`, `~~tachado~~`, `\|\|spoiler\|\|`, `> citas`, listas, `[texto](enlace)`; una foto es una línea `/uploads/...` y un archivo `[file:nombre](/uploads/...\|tamaño)`) |
| `texto_md5` | la huella del texto, para comprobar que no cambió |
| `bbcode` | el mismo texto en BBCode (`[b]`, `[i]`, `[u]`, `[s]`, `[spoiler]`, `[quote="quien"]`, `[list]`, `[url]`, `[img]`, `[code]`), con las fotos y los archivos con su dirección entera |
| `foro_viejo_nodeid` | su número en el foro viejo, si vino de ahí |

### `personas.jsonl`
| campo | qué es |
|---|---|
| `id` | `cv-<número>` (cuenta de CV Chat), `foro-<número>` (del foro viejo, sin cuenta de CV Chat) o `nombre-<nombre>` (un mensaje sin cuenta) |
| `usuario`, `nombre` | el usuario (para entrar) y el nombre que se muestra |
| `email` | el mail confirmado (o el del foro viejo), o `null` |
| `alta` | |
| `avatar` | su foto (`/uploads/...`, en `archivos/`), o `null` |
| `cuenta_cv` | si tiene cuenta de CV Chat |
| `foro_viejo_userid` | su número en el foro viejo, si tenía cuenta ahí |

### `megusta.jsonl`
`{ mensaje, persona, fecha }`: cada "me gusta" (los de los temas y los 👍 de las respuestas; los del foro viejo de quien
no tiene cuenta, con su persona `foro-<número>`).

### `encuestas.jsonl`
`{ tema, pregunta, opciones, multiple, anonima, votos: [{ persona, opcion }] }` (`opcion` empieza en 0).

### `archivos.jsonl` y `archivos/`
Cada foto, archivo y avatar que usa el foro: `{ ruta, archivo, bytes, md5 }`. `ruta` es como aparece en los textos
(`/uploads/...`) y `archivo`, donde está en este paquete. Si uno no estaba, `{ ruta, falta: true }`.

### `resumen.json`
Cuándo se exportó, desde qué dirección (las direcciones enteras de las fotos en `bbcode`) y cuántas cosas hay.

## Para llevarlo a otro sistema

- **phpBB 3.3**: `cargar.php` crea los foros, las personas (sin contraseña: cada una la pone con "Olvidé mi contraseña"
  con su mail), los temas y los mensajes con sus fechas y autores, y las encuestas con sus votos. Los "me gusta" no tienen
  lugar en phpBB sin una extensión: quedan en `megusta.jsonl`.
- **Otro sistema**: desde phpBB con el importador de ese sistema, o directo desde estos archivos.
- Las direcciones viejas: `foro_viejo_nodeid` (temas y mensajes) y `foros.jsonl` `foro_viejo.urlident` permiten armar
  redirecciones desde las del foro viejo; las del foro de CV Chat son `/tema/<id>-<título>`.

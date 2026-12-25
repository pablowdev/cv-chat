// Lo que el puente le contesta a la pagina cuando algo no se puede (el "error" o el "motivo" de /puente/api/...), en ingles para quien
// tiene el club en ingles: la galleta cv_lang, que se pone al elegir el idioma o al crear la cuenta desde la pantalla en
// ingles (pedido del dueño, 22/12/2026). Cada modulo sigue escribiendo su error en castellano, como siempre; sale por aca
// (json, en vincular.js). Un error que no esta en la tabla sale en castellano. Lo que solo ven los administradores no va.
// Los de crear la cuenta y entrar tienen su tabla en entrar-en.js. Lo que el puente avisa por la conexion del chat (el
// "error-msg" de accesos, identidad, solicitudes y puente) sale por paraSocket, con la misma tabla.
const idioma = require('./idioma.js');

const EN = {
  // De todos
  'sin sesion': 'You need to sign in.',
  'Iniciá sesión de nuevo.': 'Sign in again.',
  'Solo con cuenta.': 'You need an account for this.',
  'No se pudo.': "That didn't work.",
  'No se puede.': "That can't be done.",
  'No se pudo. Probá de nuevo.': "That didn't work. Try again.",
  'No se pudo. Probá de nuevo en un rato.': "That didn't work. Try again in a while.",
  'No se pudo cargar.': "Couldn't load it.",
  'No se pudo guardar.': "Couldn't save it.",
  'No se pudo cobrar.': "The CV Coins couldn't be charged.",
  'No se pudo cobrar. Probá de nuevo.': "The CV Coins couldn't be charged. Try again.",
  'No disponible.': 'Not available.',
  'No existe.': "It doesn't exist.",
  'no existe': "It doesn't exist.",
  'No está.': "It isn't there.",
  'No encontrada.': 'Not found.',
  'No encontrado': 'Not found',
  'solo administradores': 'Administrators only.',
  'Solo administradores.': 'Administrators only.',
  'Solo los administradores.': 'Administrators only.',
  'No te alcanzan las CV Coins.': "You don't have enough CV Coins.",
  'Hubo demasiados intentos. Esperá un rato y probá de nuevo.': 'Too many attempts. Wait a while and try again.',
  // La lista de miembros, la actividad y el buscador (actividad.js, buscar-todo.js)
  'Con una cuenta del club ves la lista de miembros.': 'With a club account you can see the member list.',
  'Muchas búsquedas seguidas. Probá en un ratito.': 'Too many searches in a row. Try again in a moment.',
  // Emojis y pegatinas (agregar.js)
  'Poné un nombre (al menos 2 letras).': 'Enter a name (at least 2 letters).',
  'El nombre solo puede tener letras sin tilde, números, _ y -.': 'The name can only have letters without accents, numbers, _ and -.',
  'Para agregar emojis y pegatinas necesitás una cuenta.': 'You need an account to add emojis and stickers.',
  'Todavía no se pueden agregar emojis ni pegatinas.': "Emojis and stickers can't be added yet.",
  'Elegí si es un emoji o una pegatina.': 'Choose whether it is an emoji or a sticker.',
  'Elegí la imagen.': 'Choose the image.',
  'La imagen es muy pesada.': 'The image is too large.',
  'La imagen tiene que ser PNG, GIF, WebP o JPG.': 'The image has to be PNG, GIF, WebP or JPG.',
  'La imagen tiene que ser PNG, JPG, WebP o GIF.': 'The image has to be PNG, JPG, WebP or GIF.',
  'No se pudo leer la imagen.': "Couldn't read the image.",
  'La imagen es muy pesada (probá con una más chica o más corta).': 'The image is too large (try a smaller or shorter one).',
  'Esa imagen ya está en el club.': 'That image is already in the club.',
  'No se pudo guardar la imagen. No se te cobró.': "Couldn't save the image. You weren't charged.",
  'No se pudo agregar. No se te cobró.': "Couldn't add it. You weren't charged.",
  // "Busco partida" y la campanita (busco-partida.js, campana.js)
  'Ese juego no avisa.': "That game doesn't send notifications.",
  'No está ese tema.': "That topic isn't there.",
  // La contraseña y el email de la cuenta (clave.js, email.js)
  'Tu cuenta ya tiene contraseña: cambiala con tu contraseña actual.': 'Your account already has a password: change it with your current password.',
  'Ahora no podemos mandar mails. Probá más tarde.': "We can't send emails right now. Try again later.",
  'Primero agregá y confirmá un email: el código te llega ahí.': 'First add and confirm an email: the code is sent there.',
  'Ya te mandamos varios códigos: revisá tu correo (y el spam) o probá en un rato.': "We've already sent you several codes: check your email (and the spam folder) or try again in a while.",
  'Ya te mandamos varios códigos: revisá el correo (y el spam) o probá en un rato.': "We've already sent you several codes: check your email (and the spam folder) or try again in a while.",
  'El código venció: pedí otro.': 'The code has expired: ask for another one.',
  'Demasiados intentos: pedí otro código.': 'Too many attempts: ask for another code.',
  'Tu cuenta ya tiene unida una cuenta del foro.': 'Your account already has a forum account linked.',
  'No encontramos una cuenta del foro sin unir con ese mail o usuario. Si ya la uniste a otra cuenta de CV Chat, entrá con esa.': "We couldn't find an unlinked forum account with that email or username. If you already linked it to another CV Chat account, sign in with that one.",
  'Todavía no agregaste un email.': "You haven't added an email yet.",
  'Esta cuenta no se puede recuperar por email.': "This account can't be recovered by email.",
  'La contraseña no puede contener tu nombre.': "The password can't contain your name.",
  'La vinculación con Discord no está disponible ahora.': "Linking with Discord isn't available right now.",
  // CV Club (cvclub.js) y el perfil (perfil.js)
  'Es para cuentas del club.': 'This is for club accounts.',
  'CV Club es para cuentas del club.': 'CV Club is for club accounts.',
  'Elegí CV Club o color semanal.': 'Choose CV Club or the weekly color.',
  'Elegí a otra persona del club.': 'Choose someone else from the club.',
  'Esa cuenta no puede recibir regalos.': "That account can't receive gifts.",
  'Todavía no tenés CV Club.': "You don't have CV Club yet.",
  'Color inválido.': 'Invalid color.',
  'Ese color es muy oscuro: no se leería sobre el fondo.': "That color is too dark: it couldn't be read on the background.",
  'Fuente inválida.': 'Invalid font.',
  'Con el color por una semana va solo el color (sólido). El degradé, la fuente y el tema son de CV Club.': 'The weekly color is only the (solid) color. The gradient, the font and the theme are part of CV Club.',
  'El estilo del nombre y del perfil es de CV Club.': 'The name and profile style is part of CV Club.',
  'El banner es de CV Club.': 'The banner is part of CV Club.',
  'Todavía no se pueden subir banners en este servidor.': "Banners can't be uploaded on this server yet.",
  'La imagen es muy pesada (hasta 6 MB).': 'The image is too large (up to 6 MB).',
  // El desafio del dia, las vistas previas y los guardados (desafio.js, embeds.js, guardados.js)
  'No se pudo armar el desafío.': "Couldn't set up the challenge.",
  'Ese mensaje ya no está.': 'That message is gone.',
  'Solo quien escribió el mensaje puede quitar la vista previa.': 'Only the person who wrote the message can remove the preview.',
  'No se pudo buscar en el foro. Probá de nuevo.': "Couldn't search the forum. Try again.",
  // Los invitados de los juegos (invitados.js)
  'Tu sesión de invitado se cerró. Entrá de nuevo.': 'Your guest session was closed. Come in again.',
  'Esta cuenta ya no es de invitado.': 'This account is no longer a guest account.',
  'El registro de cuentas nuevas está cerrado ahora.': 'New sign-ups are closed right now.',
  'Solicitud inválida.': 'Invalid request.',
  // Tu historia y compartir (logros.js)
  'No se pudo armar tu historia ahora. Probá de nuevo en un rato.': "Couldn't put your story together right now. Try again in a while.",
  'Ya compartiste muchas tarjetas hoy. Probá mañana.': "You've already shared many cards today. Try tomorrow.",
  'No hay lugar ahora. Probá más tarde.': "There's no room right now. Try again later.",
  'Ya subiste muchos videos hoy. Probá mañana.': "You've already uploaded many videos today. Try tomorrow.",
  'No hay lugar para más videos ahora. Probá más tarde.': "There's no room for more videos right now. Try again later.",
  'Ese video no es tuyo.': "That video isn't yours.",
  'Ese video ya está en #cosas.': 'That video is already in #cosas.',
  'No estás en #cosas.': "You aren't in #cosas.",
  'En #cosas no se puede publicar esto ahora.': "This can't be posted in #cosas right now.",
  'Ya compartiste tu historia hace poco.': 'You already shared your story a short while ago.',
  'No se pudo publicar. Probá de nuevo.': "Couldn't post it. Try again.",
  // El Marketplace (mercado.js)
  'Poné un título (al menos 3 letras).': 'Add a title (at least 3 letters).',
  'El precio no es válido.': "The price isn't valid.",
  'Una de las fotos no es válida. Volvé a subirla.': "One of the photos isn't valid. Upload it again.",
  'Agregá al menos una foto.': 'Add at least one photo.',
  'Esa publicación ya no está.': 'That listing is gone.',
  'Para publicar tenés que confirmar tu email.': 'To post you need to confirm your email.',
  'Todavía no se pueden subir fotos en este servidor.': "Photos can't be uploaded on this server yet.",
  'La foto tiene que ser JPG, PNG o WebP.': 'The photo has to be JPG, PNG or WebP.',
  'La foto es muy pesada (hasta 12 MB).': 'The photo is too large (up to 12 MB).',
  'Subiste muchas fotos hoy. Probá mañana.': "You've uploaded many photos today. Try tomorrow.",
  'No se pudo leer la foto.': "Couldn't read the photo.",
  'Esa publicación no es tuya o ya no está.': "That listing isn't yours or is gone.",
  'Publicaste mucho hoy. Probá mañana.': "You've posted a lot today. Try tomorrow.",
  'Solo se puede destacar una publicación activa.': 'Only an active listing can be featured.',
  'Elegí a quién se lo vendiste.': 'Choose who you sold it to.',
  'Ya marcaste esta venta para esa persona.': 'You already recorded this sale for that person.',
  'No hay nada para confirmar.': "There's nothing to confirm.",
  'Solo se puede opinar sobre una venta confirmada.': 'You can only review a confirmed sale.',
  'Ya dejaste tu opinión.': 'You already left your review.',
  'No podés denunciar tu propia publicación.': "You can't report your own listing.",
  // Las Metas del club (metas.js), el torneo (torneo.js) y las opiniones (opiniones.js)
  'Para aportar hace falta una cuenta.': 'You need an account to contribute.',
  'Elegí cuánto aportar.': 'Choose how much to contribute.',
  'Aportaste muchas veces seguidas: probá en un rato.': "You've contributed many times in a row: try again in a while.",
  'Esa meta ya no está abierta.': 'That goal is no longer open.',
  'Esa meta no está abierta.': "That goal isn't open.",
  'El torneo es para cuentas del club.': 'The tournament is for club accounts.',
  'Ya no se puede anotar: el torneo de este fin de semana ya terminó.': "You can't sign up anymore: this weekend's tournament is over.",
  'Ya no se puede anotar: el torneo de esta semana ya empezó.': "You can't sign up anymore: this week's tournament has already started.",
  'Escribí qué te pareció.': 'Write what you think.',
  'Ya mandaste varias hoy. ¡Gracias! Probá mañana.': "You've already sent several today. Thank you! Try tomorrow.",
  // Seguir gente y bloquear (seguir.js, solicitudes.js)
  'No está esa persona.': "That person isn't there.",
  'No te podés seguir a vos.': "You can't follow yourself.",
  'Ya seguís a demasiadas personas.': 'You already follow too many people.',
  'No se puede bloquear al equipo de CV Chat.': "The CV Chat team can't be blocked.",
  'No podés mandarle mensajes a esta persona.': "You can't send messages to this person.",
  'Ese usuario representa a la gente de Discord sin cuenta vinculada: no se le pueden mandar mensajes directos.': "That user stands for the people on Discord without a linked account: it can't get direct messages.",
  // Escribir en un canal (accesos.js) y el nombre (identidad.js)
  'Para escribir en este canal confirmá tu email (te mandamos un enlace).': 'To write in this channel, confirm your email (we sent you a link).',
  // confirmados.js (sin el email confirmado)
  'Para jugar falta confirmar tu email: tocá el botón del mail que te mandamos (mirá también en spam) y probá de nuevo. ¿No te llegó? Pedí otro en CV Chat.':
    "To play, you still need to confirm your email: tap the button in the email we sent you (check spam too) and try again. Didn't get it? Ask for another one in CV Chat.",
  'Para esto falta confirmar tu email: tocá el botón del mail que te mandamos (mirá también en spam) y probá de nuevo. ¿No te llegó? Pedí otro en CV Chat.':
    "To do this, you still need to confirm your email: tap the button in the email we sent you (check spam too) and try again. Didn't get it? Ask for another one in CV Chat.",
  'Para jugar falta confirmar tu email: poné arriba el código que te mandamos (mirá también en spam).':
    'To play, you still need to confirm your email: enter the code we sent you above (check spam too).',
  'Para jugar falta poner tu email y confirmarlo: entrá a CV Chat, seguí los pasos y probá de nuevo.':
    'To play, you still need to add your email and confirm it: open CV Chat, follow the steps and try again.',
  'Para esto falta poner tu email y confirmarlo: entrá a CV Chat, seguí los pasos y probá de nuevo.':
    'To do this, you still need to add your email and confirm it: open CV Chat, follow the steps and try again.',
  'Para jugar falta poner tu email y confirmarlo: agregalo arriba.': 'To play, you still need to add your email and confirm it: add it above.',
  'No tenés permiso para enviar mensajes en este canal.': "You don't have permission to send messages in this channel.",
  'No tenés permiso para escribir en los hilos de este canal.': "You don't have permission to write in this channel's threads.",
  'No tenés permiso para agregar reacciones nuevas en este canal.': "You don't have permission to add new reactions in this channel.",
  'No tenés permiso para adjuntar archivos en este canal.': "You don't have permission to attach files in this channel.",
  'Ese nombre es de alguien del foro de Círculo Vicioso. Si es tuyo, entrá con tu mail del foro ("Entrar con el foro") y habilitá tu cuenta.': 'That name belongs to someone from the Círculo Vicioso forum. If it\'s yours, sign in with your forum email ("Sign in with the forum") and enable your account.',
  // La wiki (wiki.js)
  'Iniciá sesión para aportar a la wiki.': 'Sign in to contribute to the wiki.',
  'No hay ninguna entrada con ese nombre.': "There's no entry with that name.",
  'La foto es muy grande (hasta 8 MB).': 'The photo is too large (up to 8 MB).',
  'Eso no es una foto (JPG, PNG, GIF o WebP).': "That isn't a photo (JPG, PNG, GIF or WebP).",
  'No se pudo guardar la foto.': "Couldn't save the photo.",
  'Poné un título.': 'Add a title.',
  'Escribí el contenido de la entrada.': 'Write the content of the entry.',
  'La foto no es válida.': "The photo isn't valid.",
  'Mandaste muchas propuestas en poco tiempo. Esperá un rato.': "You've sent many proposals in a short time. Wait a while.",
  'Esa entrada ya no existe.': 'That entry no longer exists.',
  'No cambiaste nada.': "You didn't change anything.",
  'Ya hay una entrada con ese título: proponé una edición de esa.': "There's already an entry with that title: propose an edit to it.",
  'Ya hay una entrada con ese título.': "There's already an entry with that title.",
};

// Los que llevan un numero o un nombre
const CON = [
  [/^Te faltan ([\d.]+) CV Coins\.$/, 'You need $1 more CV Coins.'],
  [/^El nombre puede tener hasta (\d+) letras\.$/, 'The name can have up to $1 letters.'],
  [/^Vas a poder agregar emojis y pegatinas cuando tengas (\d+) días en CV Chat\.$/, "You'll be able to add emojis and stickers once you have been in CV Chat for $1 days."],
  [/^Vas a poder aportar cuando tengas (\d+) días en CV Chat\.$/, "You'll be able to contribute once you have been in CV Chat for $1 days."],
  [/^Ya agregaste (\d+).* hoy\. Mañana podés agregar más\.$/, 'You already added $1 today. You can add more tomorrow.'],
  [/^Ya tenés (\d+).* en el club: es el máximo por persona\.$/, 'You already have $1 in the club: that is the limit per person.'],
  [/^Ya hay un emoji con ese nombre\. Probá con otro\.( No se te cobró\.)?$/, (_t, c) => 'There is already an emoji with that name. Try another one.' + (c ? " You weren't charged." : '')],
  [/^Ya hay una pegatina con ese nombre\. Probá con otro\.( No se te cobró\.)?$/, (_t, c) => 'There is already a sticker with that name. Try another one.' + (c ? " You weren't charged." : '')],
  [/^Ya tenés (\d+) mensajes guardados\. Quitá alguno para guardar otro\.$/, 'You already have $1 saved messages. Remove one to save another.'],
  [/^Podés tener hasta (\d+) publicaciones activas\.$/, 'You can have up to $1 active listings.'],
  [/^Ya pusiste lo máximo por cuenta en esta meta \(([\d.]+) CV Coins\)\.$/, "You've already put in the most each account can for this goal ($1 CV Coins)."],
  [/^Lo mínimo es ([\d.]+) CV Coins\.$/, 'The minimum is $1 CV Coins.'],
  [/^Tenés (\d+) solicitudes de mensaje sin responder: esperá a que te contesten antes de escribirle a alguien nuevo\.$/, 'You have $1 message requests without an answer: wait for a reply before writing to someone new.'],
  [/^Hasta que acepte tu solicitud podés mandar (\d+) mensajes\. Esperá a que te conteste\.$/, 'Until they accept your request you can send $1 messages. Wait for their reply.'],
  [/^Tu nombre se cambió: "(.*)" es de otra persona, que vinculó su Discord\.$/, 'Your name was changed: "$1" belongs to someone else, who linked their Discord.'],
];

function traducir(texto) {
  if (EN[texto]) return EN[texto];
  for (const [forma, en] of CON) if (forma.test(texto)) return texto.replace(forma, en);
  return require('./entrar-en.js').traducir(texto);
}

// Lo que va a salir para ese pedido (json, en vincular.js): el error, o el motivo por el que todavia no se puede
function salida(res, obj) {
  if (!obj || (typeof obj.error !== 'string' && typeof obj.motivo !== 'string')) return obj;
  if (!res || !res.req || idioma.leerCookie(res.req) !== 'en') return obj;
  const sale = { ...obj };
  for (const k of ['error', 'motivo']) if (typeof sale[k] === 'string') sale[k] = traducir(sale[k]);
  return sale;
}

// Lo que avisa por la conexion del chat: la galleta es la que tenia al conectarse (cambiar el idioma recarga la pagina)
function paraSocket(socket, texto) {
  const headers = socket && socket.handshake && socket.handshake.headers;
  return headers && idioma.leerCookie({ headers }) === 'en' ? traducir(texto) : texto;
}

module.exports = { traducir, salida, paraSocket, EN, CON };

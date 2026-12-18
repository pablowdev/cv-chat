# Apps de CV Chat (Android y Windows)

Las dos son una ventana propia que abre la página de CV Chat (`/app`), así que se actualizan
solas con cada cambio del servidor y no hace falta reinstalarlas. La de Android está en
[Google Play](https://play.google.com/store/apps/details?id=club.circulovicioso.chat) (pública desde el 15/12/2026) y la
de Windows en la [Microsoft Store](https://apps.microsoft.com/detail/9P65MDQMNRRR); `/puente/descargar` y la web llevan
ahí, con el instalador `.exe` de Windows como alternativa. En iPhone y iPad se instala desde Safari ("Agregar a inicio").

Las imágenes (íconos) y la clave de firma son propias de cada servidor y no están acá.

## Windows (`windows/`)

Electron con instalador NSIS (`CV-Chat-Windows.exe`). Cerrar la ventana la deja junto al reloj.
En Cstrike (el juego que va en un iframe), **Ctrl+W no cierra la app**: se intercepta y se reenvía al juego
para agacharse y caminar. Con pantalla completa, además, el propio juego bloquea el atajo.
Desde la 1.0.4 se abre con Windows, como Discord: prendido de entrada la primera vez, arranca escondida
junto al reloj (`--oculto`) y se apaga con "Abrir al iniciar Windows" en el menú del ícono. Al desinstalar,
`instalador.nsh` borra esa entrada. En la de la Microsoft Store (también desde la 1.0.4) es una tarea de inicio del
paquete (`appx-inicio.xml`, con `appxmanifest.xml`: la plantilla de electron-builder con el espacio `uap10` para
pasarle `--oculto`; pide Windows 10 2004 o más nuevo). Se prende o apaga en Configuración > Aplicaciones > Inicio
(el menú del ícono lleva ahí).

1. Poner el ícono de 512×512 en `windows/build/icon.png`.
2. `npm install` y `npm run armar`. El instalador queda en `windows/dist/`.

### Microsoft Store (sin el cartel de "Windows protegió su PC")

El `.exe` no está firmado y Windows lo avisa al instalarlo. La versión de la Microsoft Store la firma
Microsoft, así que no sale ningún aviso, y se actualiza desde la Store (`process.windowsStore`: sin el
actualizador propio). Está publicada en https://apps.microsoft.com/detail/9P65MDQMNRRR (la 1.0.3 desde
noviembre de 2026, actualizada a la 1.0.4); `/puente/descargar` y la web llevan ahí, con el `.exe` como
alternativa.

1. Cuenta de desarrollador en Partner Center (para personas es gratis), y "Reservar nombre": CV Chat.
2. En la app, "Administración del producto → Identidad del producto": copiar `Package/Identity/Name`
   a `build.appx.identityName` y `Package/Identity/Publisher` (`CN=...`) a `build.appx.publisher` en
   `windows/package.json`.
3. Los cuadraditos de la Store en `windows/build/appx/` (StoreLogo, Square44x44Logo, Square150x150Logo,
   Wide310x150Logo, LargeTile, SmallTile: el logo sobre el fondo #211c1f). `npm run tienda`: queda
   `windows/dist/CV-Chat-Store.appx`. Si el `makeappx` que trae electron-builder no arranca ("side-by-side"),
   empaquetar con el del Windows SDK: `makeappx pack /o /f dist/__appx-x64/mapping.txt /p dist/CV-Chat-Store.appx`.
   La carpeta tiene que tener una ruta corta (Windows no deja instalar las dependencias en rutas muy largas).
   Subirlo en "Paquetes" de un envío nuevo, con la descripción, capturas, clasificación por edad (mayores de 18) y la política de privacidad
   (https://circulovicioso.club/legal).
4. Cada versión nueva: subir `version` en `package.json`, `npm run tienda` y un envío nuevo.

## Android (`android/`)

Desde la 1.1.0, la página en un **WebView propio** (`Lanzador.java`); hasta la 1.0.7 era una Trusted Web Activity
(Chrome). Así la sesión es de la app (no se mezcla con Chrome), Android y Google Play cuentan el uso para CV Chat y no
aparece nada de Chrome. Lo que Chrome daba hecho lo hace la app: los enlaces de afuera se abren afuera (los del club
que la página abre aparte, en una ventana adentro de la app, `Ventana.java`), elegir archivos y sacar fotos, el
micrófono y la cámara de las llamadas, las descargas (también las que arma la página), compartir (`navigator.share`),
el botón atrás (el historial de la página, como en Chrome), el video a pantalla completa y "sin conexión".

La página sabe que es la app por `?app=play&v=<versión>` (como antes) y por `window.CVApp` (`res/raw/cvapp.js`), que
Android pone solo en las páginas de `circulovicioso.club` (`Puente.java`). Por ahí van los avisos:

- **Avisos por Firebase Cloud Messaging, cerrados para cada celular.** La app crea su par de claves (como una
  suscripción de Web Push: `p256dh` y `auth`; `Claves.java`) y la página lo anota en el servidor con su token
  (`register-fcm-token`, `haven/public/js/modules/cv-escribiendo.js`). El servidor cierra cada aviso con esa clave
  (`haven/src/fcm.js`, el mismo cifrado de Web Push: RFC 8291) y la app lo abre (`Sellado.java`, `Avisos.java`): Google
  lleva el aviso sin poder leerlo. Qué avisos y a quién, igual que los de la web (`tools/puente/avisos-app.js`).
- El proyecto de Firebase es de cada servidor y no está acá: `firebase.properties` al lado de `firma.properties`, con
  `appId`, `apiKey`, `projectId` y `senderId` de la app Android del proyecto (sin `google-services.json`). Sin ese
  archivo la app anda igual, sin avisos.
- En el servidor, la cuenta de servicio de ese proyecto en la carpeta de datos de Haven como
  `fcm-service-account.json` (solo en el servidor). Sin ella no sale ningún aviso por Firebase (ni por el relay de
  afuera de Haven, que se sacó).

Para armarla:

1. Poner los íconos en `app/src/main/res/mipmap-*/ic_launcher.png` (y `ic_launcher_foreground.png`, el logo al 80% sobre 108dp para el ícono adaptable) y el de la pantalla de
   carga en `app/src/main/res/drawable/splash.png`.
2. Crear la clave: `keytool -genkeypair -keystore cvchat.keystore -alias cvchat -keyalg RSA -validity 36500`
   y un `firma.properties` al lado de `build.gradle` (raíz) con `archivo=`, `alias=` y `clave=`.
   **Guardar la clave**: sin ella no se pueden publicar versiones nuevas que actualicen la instalada.
3. `local.properties` con `sdk.dir=` (el SDK de Android), `firebase.properties` (arriba) y `gradle bundlePlayRelease`
   (Java 17): el AAB para Google Play queda en `app/build/outputs/bundle/playRelease/`.
4. En el servidor, `PUENTE_ANDROID_PAQUETE` y `PUENTE_ANDROID_SHA256` (la huella SHA-256 del
   certificado, de `keytool -list -v`): con eso `/.well-known/assetlinks.json` hace que los enlaces del chat abran la
   app y que las contraseñas guardadas del sitio sirvan en la app.
5. El cifrado de los avisos se prueba sin Android: `pruebas/SelladoPrueba.java` (con `javac`), contra un aviso cerrado
   por el servidor.

## Actualizaciones

- **Windows** (desde la 1.0.2): al abrir, como Discord, una ventanita con el logo busca una versión nueva en `/puente/descargas/latest.yml`; si hay, la baja mostrando el avance, la instala sin preguntar y CV Chat se vuelve a abrir solo. Sin internet o si tarda, abre igual. Con la app abierta se fija cada 6 horas y ofrece "Reiniciar y actualizar". Hay que subir `latest.yml` y `CV-Chat-Windows.exe.blockmap` junto con el `.exe`.
- **Android**: desde la 1.1.0 solo la de Google Play, que se actualiza desde la tienda (el APK de la página ya no se reparte desde noviembre de 2026). Lo de abajo es de las 1.0.4 a 1.0.7: al abrir se fijaba en `/puente/descargas.json` (la versión de `versiones.json`); si hay una más nueva que la instalada, muestra el logo con "Descargando la actualización..." y el avance, y abre el instalador de Android (que pide tocar "Actualizar"; la primera vez, además, permitir que CV Chat instale sus actualizaciones). Sin internet o si tarda más de 2,5 s, abre igual. Adentro de CV Chat sigue el aviso "Hay una versión nueva de la app" (la app abre `/app?app=android&v=<versión>`). En `AndroidManifest.xml`, el `v=` del `DEFAULT_URL` tiene que ser igual a `versionName`.

Para publicar una versión nueva:

- **Android:** subir `versionCode`/`versionName`, armar el AAB y subirlo a Google Play (el APK ya no se reparte).
- **Windows:** subir `version` en `package.json`; para la Microsoft Store, `npm run tienda` y un envío nuevo; para el
  instalador de la página, `npm run armar`, copiar `CV-Chat-Windows.exe`, `CV-Chat-Windows.exe.blockmap` y `latest.yml` a
  `tools/puente/web/descargas/` y actualizar `tools/puente/web/descargas/versiones.json`.

# Cómo restaurar CV Chat desde el respaldo

Esta guía cubre dos casos:

- **Desastre**: el servidor ya no existe y hay que armar todo en uno nuevo.
- **Volver atrás la base**: el servidor anda, pero un error borró o rompió datos.

Además explica cómo probar, una vez por mes, que el respaldo sirve.

## Qué guarda el respaldo

`haven-backup.sh` corre todas las noches a las 04:00 de Argentina (07:00 UTC) y sube a Drive (`personal2:CV-respaldo-2`) estos archivos:

| Archivo | Qué tiene |
|---|---|
| `haven-db_<fecha>.db.zst.age` | La base de Haven. Están todas las cuentas, los mensajes, los canales y las monedas. También están los datos del puente y de los juegos que corren adentro del chat (CV Hotel, Truco, Pool, Hanzi Quest...). |
| `haven-config_<fecha>.tar.zst.age` | Todo `/opt/haven` menos la base (detalle abajo). |
| `foro-config_<fecha>.tar.zst.age` | `/opt/sitio`, la página principal (el nombre es de cuando también traía la configuración del foro viejo). |
| `foro-archivo/` | Lo que queda del foro viejo (vBulletin), apagado el 9/12/2026 y borrado del servidor el 10/12/2026: las dos últimas copias de su base (29/11 y la final del 9/12) y `foro-archivos-final_2026-12-10.tar.zst.age` (su código, sus archivos subidos y su configuración). Cómo estaba armado: carpeta `deploy/foro/` del repositorio, en el commit `f13df0c7`. No se borran nunca. Hasta el 9/12 cada noche subía también un `foro-db_<fecha>.sql.zst.age`. |
| `uploads-cifrado/` | Copia cifrada de `haven-data/uploads` (un remoto `crypt` de rclone: el contenido y los nombres van cifrados): todo lo subido al chat, con el historial de Discord. Cada noche se suman solo los archivos nuevos y nunca se borra nada. Pesa unos 70 GB. Hasta el 18/12/2026 la copia iba sin cifrar, en `uploads/`. |
| `claves/uploads-cifrado.txt.age` | Las dos claves de `uploads-cifrado/`, cifradas con age como lo demás. Adentro está el comando que vuelve a crear el remoto que la descifra. |

`haven-config` lleva lo siguiente:
- `docker-compose.yml`, `Caddyfile` y `.env`;
- `patches/`;
- `tools/`: el puente, Curveball, Hanzi Quest y los demás módulos;
- `haven-data/`: el `.env` de Haven, los archivos subidos (menos el historial de Discord) y la base de países;
- `caddy-data/`: los certificados;
- `tema/`: el CSS y la fuente;
- `bacity-datos/` y `bacity.env`: las cuentas de Capa 2 y su clave;
- `apps-firma/`: la firma de la app de Android.

Los archivos están en formato `.age`: van cifrados para la clave pública `/etc/haven/respaldo-age.pub`, y sin la clave privada no se pueden abrir. Esa clave no está en Drive ni en este repo; la guarda el dueño aparte.

En Drive quedan 30 días de respaldos. En el servidor, `/opt/haven/backup-local` (solo root) guarda los últimos 3 sin cifrar y los últimos 3 cifrados.

El resultado de cada noche queda en `/var/log/haven/backup.log` y en `haven-data/puente-respaldo.json`. El monitor de afuera lo ve en `/puente/salud-respaldo`, que responde "respaldo ok" o "respaldo con problemas".

### Lo que no está en el respaldo y de dónde sale

| Qué | De dónde |
|---|---|
| Código de Capa 2 (`/opt/haven/bacity`) | Su repo, con su `herramientas/desplegar.mjs`. |
| CS 1.6 (`/opt/cv-chat-cs16`) | Su repo (`cv-chat-cs16`), según su README. Sus estadísticas (`metricas/`, `estado/`) no se respaldan. |
| Scripts de root y timers | Este repo: `deploy/servidor` y `deploy/systemd`, con `instalar.sh`. |
| El traductor del foro (`/opt/traductor`) | Se instala de nuevo con `deploy/servidor/traductor/instalar.sh` (baja 5,2 GB). Lo ya traducido está en la base. |
| Acceso de rclone a Drive (`/etc/haven/rclone.conf`) | Se vuelve a conectar con `rclone config`, con la cuenta de Google del dueño. |
| Configuración del servidor | Docker, swap, la rotación de registros de Docker (`/etc/logrotate.d/docker-contenedores`), los puertos 80 y 443 abiertos y las claves SSH. |
| DNS de los dominios | En el proveedor del dominio. |

## Desastre: armar todo en un servidor nuevo

Lleva más o menos una hora, sin contar la bajada de `uploads/`. El chat puede andar mientras eso termina: hasta entonces faltan las imágenes viejas.

1. **Servidor**: Ubuntu 24.04, con procesador ARM como el actual o x86. La imagen del chat se arma en el mismo servidor y para su procesador (paso 7).

   Instalar lo que hace falta:

   ```sh
   sudo apt install -y docker.io docker-compose-v2 age zstd rclone
   ```

2. **Bajar el respaldo más nuevo**: hacen falta `haven-db_<fecha>` y `haven-config_<fecha>`, de la misma fecha. Se bajan desde drive.google.com, carpeta `CV-respaldo-2`, o con rclone después de `rclone config`.

3. **Abrirlo**, con la clave privada en `clave.txt`:

   ```sh
   sudo mkdir -p /opt/haven
   age -d -i clave.txt haven-config_<fecha>.tar.zst.age | sudo tar --zstd -xpf - -C /opt/haven
   age -d -i clave.txt haven-db_<fecha>.db.zst.age | zstd -d -o /tmp/haven.db
   sudo mv /tmp/haven.db /opt/haven/haven-data/haven.db
   sudo chown 1000:1000 /opt/haven/haven-data/haven.db
   ```

4. **Los archivos subidos**: van cifrados en `uploads-cifrado/`. Primero se vuelve a crear el remoto que los descifra, con el
   comando que está en `claves/uploads-cifrado.txt.age` (se abre con la misma clave privada). Después, la bajada: se puede
   correr en segundo plano y lleva horas.

   ```sh
   age -d -i clave.txt uploads-cifrado.txt.age      # muestra el comando "rclone config create respaldo-cifrado ..." con las claves
   sudo rclone config create respaldo-cifrado crypt ... --obscure --config /etc/haven/rclone.conf   # el de arriba, tal cual
   sudo rclone copy respaldo-cifrado: /opt/haven/haven-data/uploads --config /etc/haven/rclone.conf --transfers 8
   sudo chown -R 1000:1000 /opt/haven/haven-data/uploads
   ```

5. **La red que espera `docker-compose.yml`**: `foro-frente`, por donde Caddy le llega a la página principal (`sitio-web`; el nombre es de cuando era la red del foro viejo). Se crea a mano:

   ```sh
   docker network create foro-frente
   ```

6. **Capa 2**: instalar el código desde su repo, con su `desplegar.mjs`, en `/opt/haven/bacity`. Sin el código, el contenedor `bacity` no arranca, pero el chat sí.

7. **La imagen del chat**: no se baja de ningún registro. Se arma desde este repositorio (carpeta `haven/`), desde una PC con el repositorio y acceso por SSH al servidor nuevo, con `sudo` sin contraseña. Tarda unos minutos:

   ```sh
   CV_HOST=<usuario>@<servidor nuevo> CV_CLAVE=<clave ssh> node deploy/armar-imagen.mjs --si
   ```

   La etiqueta que arma (`cv-chat/haven:...`) tiene que ser la de la línea `image:` de haven en `/opt/haven/docker-compose.yml`. Si no coincide, porque el repositorio está en otro commit que el respaldo, se pone en esa línea la que armó.

8. **Levantar**:

   ```sh
   cd /opt/haven && sudo docker compose up -d
   ```

   - `docker ps` tiene que mostrar a `haven` como `healthy`.
   - `docker logs haven` tiene que mostrar los módulos que dicen "listo": truco, pool, ajedrez, hotel, curveball...

9. **DNS**: apuntar los dominios a la IP nueva: `circulovicioso.club`, `chat.`, `hotel.`, `capa2.`, `juegos.`, `marketplace.`, `cs.`, `hanzi.`, `worms.`, `elastomania.` y `foro.`. Caddy usa los certificados de `caddy-data` o saca nuevos solo.

10. **La página principal**: sale de `foro-config`, carpeta `sitio/`. Se copia a `/opt/sitio` y se levanta con `cd /opt/sitio && docker compose up -d`.

11. **Scripts de root y timers**: correr `deploy/servidor/instalar.sh`; cómo se corre está en su encabezado. Después:

    ```sh
    sudo rclone config --config /etc/haven/rclone.conf     # remoto personal2, la cuenta de Google del dueño
    # y el remoto cifrado de los archivos subidos (respaldo-cifrado), si no se creó en el paso 4
    age-keygen -y clave.txt | sudo tee /etc/haven/respaldo-age.pub
    sudo systemctl enable --now haven-backup.timer haven-vigia.timer haven-sync.timer haven-hilos.timer haven-auditoria.timer haven-aviso-disco.timer
    ```

12. **Foro**: el foro es el de CV Chat desde el 3/12/2026 (está adentro de la base del chat y de su imagen: no hay nada aparte que restaurar). El foro viejo (vBulletin) se apagó el 9/12/2026 y se borró del servidor el 10/12/2026 (contenedores, imágenes, redes y `/opt/foro`); no se restaura. Lo que queda está en `foro-archivo/` (ver arriba) por si alguna vez hace falta buscar algo.

13. **Comprobar**:
    - entrar al chat, abrir un canal viejo y un juego;
    - en Admin → Economía, ver que las monedas estén;
    - correr `haven-backup.sh` a mano y mirar que el respaldo suba a Drive.

## Volver atrás solo la base (el servidor anda)

Ojo: se pierde todo lo que pasó después de ese respaldo, como mensajes y monedas. Si el problema es chico, conviene más levantar la copia aparte (ver la sección siguiente, con `DEJAR=1`) y sacar de ahí solo lo que falta.

Capa 2 guarda sus propios datos en `bacity-datos`, y ahí están las monedas que mandó al chat. Si la base del chat vuelve muy atrás, conviene volver también `bacity-datos` a la misma fecha. Está en `haven-config`.

1. Mirar que no haya partidas en juego y avisar en el chat.
2. Parar Haven y guardar la base actual:

   ```sh
   cd /opt/haven
   sudo docker compose stop haven
   sudo cp -p haven-data/haven.db haven-data/haven.db.antes-de-restaurar-$(date +%Y%m%d%H%M)
   ```

3. Poner la del respaldo. Las 3 más nuevas están sin cifrar en `backup-local`:

   ```sh
   sudo rm -f haven-data/haven.db-wal haven-data/haven.db-shm
   sudo zstd -d -f backup-local/haven-db_<fecha>.db.zst -o haven-data/haven.db
   sudo chown 1000:1000 haven-data/haven.db
   sudo docker compose start haven
   ```

## Probar que el respaldo sirve (una vez por mes)

```sh
sudo CLAVE=<archivo con la clave privada> haven-probar-restauracion.sh
```

El script hace todo esto sin tocar producción y tarda unos 10 minutos. Casi todo el tiempo se va en el último paso, que recorre la carpeta de Drive:
- baja de Drive el respaldo más nuevo, lo descifra y lo abre en `/opt/haven-restaurar`;
- revisa que estén todos los archivos y que la base pase `integrity_check`;
- compara la base con la de producción hasta el mismo id;
- levanta el chat restaurado en una red sin internet (contenedor `haven-restaurar`);
- comprueba que arranquen los mismos módulos que en producción, que responda (con una sesión de admin) y que el tema esté;
- compara 20 archivos subidos al azar con los de Drive, por contenido.

Al final borra todo. Con `DEJAR=1` la copia queda andando para mirarla.

Si algo falla, el script lo dice con `!! FALLA`.

Primera prueba, el 30/11/2026, con el respaldo de las 22:36 UTC:
- todo bien;
- la base coincidió con producción: 454 cuentas, 980.166 mensajes, 87 canales y 2.899 movimientos de monedas;
- arrancaron los mismos 11 módulos que en producción;
- la copia respondió con sesión de admin;
- los 20 archivos de muestra estaban iguales en Drive.

Esa prueba encontró que al respaldo le faltaba `tema/`, y desde esa noche lo lleva.

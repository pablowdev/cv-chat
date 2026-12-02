# Haven, la base de CV Chat

Esta carpeta tiene el código de **Haven 4.31.0**, el chat libre sobre el que está hecho CV Chat.

- Original: https://github.com/ancsemi/Haven, versión `v4.31.0` (commit `7880ba7814fd9a775b6845b7c4fdcea02be06dc1`).
- Licencia: AGPL-3.0 (el archivo `LICENSE` de esta carpeta). El código original es de los autores de Haven. Los cambios de CV Chat tienen la misma licencia.

## Por qué está acá

Hasta el 2/12/2026, CV Chat corría con la imagen oficial de Haven, y todo lo propio (el puente, el tema, `aviso.js`) se sumaba por encima. Cada versión nueva de Haven chocaba con algo de eso.

Ahora el código de Haven es parte de este repositorio, y la imagen con la que corre el chat se arma desde esta carpeta. De a poco, lo de CV Chat va a pasar a estar adentro de este código, en vez de taparlo desde afuera. Lo que no se usa se apaga o se saca: lo que puede servir más adelante (voz, llamadas, pantalla compartida, foros) se apaga sin borrarlo.

## Qué cambió respecto del original

Se trajo la versión 4.31.0 completa y sin tocar, menos `docs/` y `website/`, que son la documentación y la página de Haven y nunca formaron parte de su imagen. Los cambios propios están en el historial: `git log -- haven/`.

## La imagen

Se arma y se pone a andar con `deploy/armar-imagen.mjs`. Las instrucciones están al principio de ese archivo.

## Arreglos de Haven posteriores a la 4.31.0

Haven ya no se actualiza entero. Una vez por mes se leen las notas de seguridad de sus versiones nuevas y se traen solo los arreglos que corresponden.

Para tener las versiones de Haven en el repositorio local (no se suben a GitHub):

```sh
git remote add haven-original https://github.com/ancsemi/haven
git config remote.haven-original.fetch '+refs/tags/v*:refs/haven/v*'
git config remote.haven-original.tagOpt --no-tags
git fetch haven-original
```

Para traer un cambio puntual, por ejemplo el de `src/auth.js` entre la 4.31.0 y la 4.32.0:

```sh
git diff refs/haven/v4.31.0 refs/haven/v4.32.0 -- src/auth.js | git apply -3 --directory=haven
```

// CV Chat: cuanto agrando la letra la persona en los ajustes de su telefono (Android: Pantalla → Tamaño de la letra).
//
// La app muestra todas las letras mas grandes, pero los lugares miden lo mismo: en una pantalla angosta el menu salia
// cortado ("CV" en lugar de "CV Chat", "656 miembr…"; el dueño, 26/12/2026). Aca se mide cuanto con un renglon invisible
// de 100 px (con la letra un 15% mas grande mide 115) y queda en --cv-letra, 1 = normal, para que las partes apretadas
// de css/cv-chat.css agranden su letra solo hasta donde entra. El resto del chat respeta el tamaño que eligio la persona.
cvTemprano('letra-del-telefono', function () {
  const renglon = document.createElement('div');
  renglon.className = 'cv-mide-letra';
  renglon.setAttribute('aria-hidden', 'true');
  renglon.textContent = 'M';
  document.body.appendChild(renglon);
  let puesta = 1;
  const medir = () => {
    const alto = renglon.offsetHeight;
    if (!alto) return; // (sin los estilos, o con la pagina sin dibujar: queda como estaba)
    const letra = Math.min(3, Math.max(0.5, alto / 100));
    if (letra === puesta) return;
    puesta = letra;
    document.documentElement.style.setProperty('--cv-letra', String(letra));
  };
  medir();
  // (si la cambia con el chat abierto, el renglon cambia de alto y se vuelve a medir solo)
  if (window.ResizeObserver) new ResizeObserver(medir).observe(renglon);
});

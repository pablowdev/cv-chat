// CV Chat: partes del chat que vivian en tools/puente/web/aviso.js, encima de Haven, y pasaron al codigo del chat tal
// cual (unificacion, etapa 4). Arrancan donde arrancaba aviso.js (cvTemprano, cv-base.js).

// Nombre para mostrar como en Discord (puente-nombre-libre): de 1 a 32
// caracteres, cualquiera (emojis, puntos, simbolos). El servidor ya los acepta
// (normalizeDisplayName, src/helpers.js) y "Editar perfil" tambien (_saveRename,
// app-people.js); aca, el largo del campo y su explicacion.
cvTemprano('nombre-libre', function () {
  const MAX = 32;
  function fixForm() {
    const input = document.getElementById('rename-input');
    if (input) input.maxLength = MAX;
    const desc = document.querySelector('[data-i18n="modals.edit_profile.display_name_desc"]');
    if (desc) desc.textContent = 'Cualquier nombre de hasta 32 caracteres.';
  }
  let tries = 0;
  (function wait() {
    const app = window.app;
    if (!app || typeof app._saveRename !== 'function' || !document.getElementById('rename-input')) { if (++tries < 120) setTimeout(wait, 500); return; }
    fixForm();
    document.addEventListener('focusin', (e) => { if (e.target && e.target.id === 'rename-input') fixForm(); });
  })();
});

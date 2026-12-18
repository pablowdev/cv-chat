// Server branding: the server icon and name in the sidebar, the tab icon,
// and the admin controls that set them.

export default {

/* ── Server Branding (icon + name) ──────────────────── */

_applyServerBranding() {
  // server_name_effective folds in SERVER_NAME from the environment, so a
  // server named only through docker doesn't read as "HAVEN" in here. (#5489)
  const name = this.serverSettings.server_name || this.serverSettings.server_name_effective || 'HAVEN';
  const icon = this.serverSettings.server_icon || '';

  // Sidebar brand text
  const brandText = document.querySelector('.brand-text');
  if (brandText) {
    brandText.textContent = name;
    // Keep glitch scramble system in sync. The scrambler captures each element's
    // original text in a data-original-text attribute and restores it at the end of
    // every animation. If the cache is stale (e.g. "HAVEN" from the HTML default) it
    // will overwrite the real server name on every tick.
    // We also abort any in-progress animation: the animation closure captures
    // trueOriginal as a const at start time, so updating the attribute alone won't
    // prevent that specific closure from writing the stale name when it finishes.
    brandText.dataset.originalText = name;
    if (brandText._scrambleInterval) {
      clearInterval(brandText._scrambleInterval);
      brandText._scrambleInterval = null;
    }
    brandText._scrambling = false;
    brandText.classList.remove('scrambling');
  }

  // Sidebar brand icon
  const logoSm = document.querySelector('.logo-sm');
  if (logoSm) {
    if (icon) {
      logoSm.style.display = 'none';
      let brandIcon = document.querySelector('.brand-icon');
      if (!brandIcon) {
        brandIcon = document.createElement('img');
        brandIcon.className = 'brand-icon';
        logoSm.parentNode.insertBefore(brandIcon, logoSm);
      }
      brandIcon.src = icon;
      brandIcon.style.display = '';
    } else {
      logoSm.style.display = '';
      const brandIcon = document.querySelector('.brand-icon');
      if (brandIcon) brandIcon.style.display = 'none';
    }
  }

  // Server bar icon
  const homeServer = document.getElementById('home-server');
  if (homeServer) {
    const existingImg = homeServer.querySelector('img');
    const iconText = homeServer.querySelector('.server-icon-text');
    if (icon) {
      if (iconText) iconText.style.display = 'none';
      if (!existingImg) {
        const img = document.createElement('img');
        img.src = icon;
        img.alt = name;
        homeServer.insertBefore(img, homeServer.firstChild);
      } else {
        existingImg.src = icon;
        existingImg.style.display = '';
      }
    } else {
      if (existingImg) existingImg.style.display = 'none';
      if (iconText) iconText.style.display = '';
    }
    homeServer.title = name;
  }

  // Admin preview
  const preview = document.getElementById('server-icon-preview');
  if (preview) {
    if (icon) {
      preview.innerHTML = `<img src="${icon}" alt="${t('media.server_icon_alt')}">`;
    } else {
      preview.innerHTML = '<span class="server-icon-text">⬡</span>';
    }
  }

  // Browser tab branding (issue #5284)
  // Refresh the document title with the new server name, and swap the favicon
  // to the server icon when one is set so multi-server tab juggling is easier.
  this._updateTabTitle?.();
  this._applyFaviconBranding?.(icon);
},

_applyFaviconBranding(iconUrl) {
  let link = document.querySelector('link[rel="icon"]');
  // CV Chat: con el icono propio de la pestaña (el redondo y sin fondo, tools/puente/instalable.js) no se pone el del
  // servidor (cuadrado, con fondo). Hasta el 4/12/2026 lo volvia a poner cv-app.js mirando el <head>
  if (link && (link.getAttribute('href') || '').indexOf('/puente/icono-') === 0) return;
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  if (iconUrl) {
    // Remember the original (default) favicon so we can restore it if the
    // server icon is later removed.
    if (!this._defaultFaviconHref) this._defaultFaviconHref = link.getAttribute('href') || '';
    if (!this._defaultFaviconType) this._defaultFaviconType = link.getAttribute('type') || '';
    link.removeAttribute('type');
    link.href = iconUrl;
  } else if (this._defaultFaviconHref) {
    if (this._defaultFaviconType) link.type = this._defaultFaviconType;
    link.href = this._defaultFaviconHref;
  }
},

// Banner height and offset: the default the admin set under Branding,
// otherwise 180px from the top. (CV Chat: lo mismo para todos, el diseño fijo:
// etapa 3l, 18/12/2026; antes cada uno podia elegir los suyos y como se ve la
// cabecera sobre el banner en Configuracion, y el diseño fijo los borraba)
_bannerDisplayPrefs() {
  const s = this.serverSettings || {};
  const num = (v, min, max, fallback) => {
    const n = parseInt(v, 10);
    return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
  };
  return {
    height: num(s.banner_default_height, 80, 400, 180),
    offset: num(s.banner_default_offset, 0, 100, 0),
  };
},

_initServerBranding() {
  // Server name, saved via admin Save button (no auto-save)

  // Server icon upload
  document.getElementById('server-icon-upload-btn')?.addEventListener('click', async () => {
    const fileInput = document.getElementById('server-icon-file');
    if (!fileInput || !fileInput.files[0]) return this._showToast(t('settings.admin.select_image_first'), 'error');
    const form = new FormData();
    form.append('image', fileInput.files[0]);
    try {
      const res = await fetch('/api/upload-server-icon', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${this.token}` },
        body: form
      });
      const data = await res.json();
      if (data.error) return this._showToast(data.error, 'error');
      this.socket.emit('update-server-setting', { key: 'server_icon', value: data.url });
      this._showToast(t('settings.admin.server_icon_updated'), 'success');
      fileInput.value = '';
    } catch (err) {
      this._showToast(t('settings.admin.upload_failed'), 'error');
    }
  });

  // Server icon remove
  document.getElementById('server-icon-remove-btn')?.addEventListener('click', () => {
    this.socket.emit('update-server-setting', { key: 'server_icon', value: '' });
    this._showToast(t('settings.admin.server_icon_removed'), 'success');
  });
},

};

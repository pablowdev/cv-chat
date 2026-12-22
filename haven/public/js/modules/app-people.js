// People: profile pop-ups (click, hover, right-click), renaming yourself,
// and user groups with the channels they open.

export default {

// The profile picture size limit the admin set (1 to 10 MB, 2 by default).
_avatarMaxMb() {
  const n = parseInt(this.serverSettings?.max_avatar_mb, 10);
  return n >= 1 && n <= 10 ? n : 2;
},

// Your own picture in the account bar at the top of the sidebar, in your
// chosen shape, or your initial on your color when you have none.
_renderUserBarAvatar() {
  const face = document.getElementById('user-bar-face');
  if (!face || !this.user || !this.user.username) return;
  face.className = 'user-bar-face avatar-' + (this.user.avatarShape || 'circle');
  const initial = this.user.username.charAt(0).toUpperCase();
  const color = this._getUserColor(this.user.username);
  const showInitial = () => {
    face.textContent = initial;
    face.style.backgroundColor = color;
  };
  // Your picture border sits over the face, under the connection light.
  face.parentElement?.querySelector(':scope > .pfp-border')?.remove();
  const marker = this._pfpBorderMarker?.(this.user.border, this.user.borderTransform, this.user.animateProfile);
  if (marker) face.insertAdjacentHTML('afterend', marker);
  if (!this.user.avatar) { showInitial(); return; }
  face.style.backgroundColor = '';
  face.innerHTML = `<img ${this._imgSrcAttr(this.user.avatar)}${this._animAttr(this.user.animateProfile)} alt="">`;
  const img = face.querySelector('img');
  img.addEventListener('error', showInitial, { once: true });
  this._freezePfpImg(img);
},

_bindPeople() {
  // Rename username
  document.getElementById('rename-btn').addEventListener('click', () => {
    this._openRenameModal();
  });
  // Your picture in the account bar opens the same window, and plays an
  // animated picture while hovered, like avatars in chat.
  const barAvatar = document.getElementById('user-bar-avatar');
  if (barAvatar) {
    barAvatar.addEventListener('click', () => this._openRenameModal());
    barAvatar.addEventListener('mouseenter', () => this._setPfpAnimation(barAvatar, true));
    barAvatar.addEventListener('mouseleave', () => this._setPfpAnimation(barAvatar, false));
  }

  // A name or avatar in the thread panel: a reply's, or the starter's in the
  // header. Webhook and imported replies have no account, so no card.
  const threadCardTrigger = (e) => {
    if (e.target.closest('.thread-msg-toolbar')) return null;
    const head = e.target.closest('#thread-parent-avatar-wrap, #thread-parent-name');
    if (head) return head.dataset.userId ? { el: head, userId: parseInt(head.dataset.userId, 10) } : null;
    const el = e.target.closest('.thread-msg-author, .thread-msg-avatar:not(.thread-msg-compact-spacer)');
    const msgEl = el && el.closest('.thread-message');
    if (!msgEl || !msgEl.dataset.userId) return null;
    return { el, userId: parseInt(msgEl.dataset.userId, 10) };
  };

  // ── Profile popup: click on an @mention of a person, wherever the message
  // is shown (channel, thread). Role and @everyone mentions have
  // no account behind them. (#5878)
  document.addEventListener('click', (e) => {
    const mention = e.target.closest?.('.mention[data-mention-user]');
    if (!mention) return;
    const userId = parseInt(mention.dataset.mentionUser, 10);
    if (isNaN(userId)) return;
    clearTimeout(this._hoverProfileTimer);
    clearTimeout(this._hoverCloseTimer);
    clearTimeout(this._hoverAutoCloseTimer);
    clearTimeout(this._hoverFadeTimeout);
    const existingPopup = document.getElementById('profile-popup');
    if (this._openProfileUserId === userId && existingPopup && !this._isHoverPopup) {
      this._closeProfilePopup();
      return;
    }
    this._isHoverPopup = false;
    this._hoverTarget = null;
    this._profilePopupAnchor = mention;
    this.socket.emit('get-user-profile', { userId });
  });

  // ── Profile popup: click on message author name or avatar ──
  document.getElementById('messages').addEventListener('click', (e) => {
    const author = e.target.closest('.message-author');
    const avatar = e.target.closest('.message-avatar, .message-avatar-img');
    if (!author && !avatar) return;
    // Don't trigger if clicking toolbar buttons
    if (e.target.closest('.msg-toolbar')) return;
    const msgEl = e.target.closest('.message, .message-compact');
    if (!msgEl) return;
    const userId = parseInt(msgEl.dataset.userId);
    if (!isNaN(userId)) {
      clearTimeout(this._hoverProfileTimer);
      clearTimeout(this._hoverCloseTimer);
      clearTimeout(this._hoverAutoCloseTimer);
      clearTimeout(this._hoverFadeTimeout);
      const existingPopup = document.getElementById('profile-popup');
      // A hover preview is already up: promote it to the full card in place
      // instead of re-fetching.
      if (existingPopup && this._isHoverPopup) {
        this._promoteHoverPopup(existingPopup);
        return;
      }
      // Toggle: clicking the same user whose card is open closes it.
      if (this._openProfileUserId === userId && existingPopup) {
        this._closeProfilePopup();
        return;
      }
      this._isHoverPopup = false;
      this._hoverTarget = null;
      this._profilePopupAnchor = e.target;
      this.socket.emit('get-user-profile', { userId });
    }
  });

  // ── Profile popup: click on a name or avatar in an open thread ──
  document.getElementById('thread-panel')?.addEventListener('click', (e) => {
    const trigger = threadCardTrigger(e);
    if (!trigger || isNaN(trigger.userId)) return;
    clearTimeout(this._hoverProfileTimer);
    clearTimeout(this._hoverCloseTimer);
    clearTimeout(this._hoverAutoCloseTimer);
    clearTimeout(this._hoverFadeTimeout);
    const existingPopup = document.getElementById('profile-popup');
    if (existingPopup && this._isHoverPopup) {
      this._promoteHoverPopup(existingPopup);
      return;
    }
    if (this._openProfileUserId === trigger.userId && existingPopup) {
      this._closeProfilePopup();
      return;
    }
    this._isHoverPopup = false;
    this._hoverTarget = null;
    this._profilePopupAnchor = trigger.el;
    this.socket.emit('get-user-profile', { userId: trigger.userId });
  });

  // ── Profile popup: click on user item in sidebar ──
  document.getElementById('online-users').addEventListener('click', (e) => {
    // Don't trigger for action buttons (DM, kick, etc.)
    if (e.target.closest('.user-action-btn') || e.target.closest('.user-admin-actions')) return;
    const userItem = e.target.closest('.user-item');
    if (!userItem) return;
    const userId = parseInt(userItem.dataset.userId);
    if (!isNaN(userId)) {
      clearTimeout(this._hoverProfileTimer);
      clearTimeout(this._hoverCloseTimer);
      clearTimeout(this._hoverAutoCloseTimer);
      clearTimeout(this._hoverFadeTimeout);
      const existingPopup = document.getElementById('profile-popup');
      // A hover preview is already up: promote it to the full card in place
      // instead of re-fetching.
      if (existingPopup && this._isHoverPopup) {
        this._promoteHoverPopup(existingPopup);
        return;
      }
      // Toggle: clicking the same user whose card is open closes it.
      if (this._openProfileUserId === userId && existingPopup) {
        this._closeProfilePopup();
        return;
      }
      this._isHoverPopup = false;
      this._hoverTarget = null;
      this._profilePopupAnchor = userItem;
      this.socket.emit('get-user-profile', { userId });
    }
  });

  // Double-click a user in the right sidebar to open a DM
  document.getElementById('online-users').addEventListener('dblclick', (e) => {
    if (e.target.closest('.user-action-btn') || e.target.closest('.user-admin-actions')) return;
    const userItem = e.target.closest('.user-item');
    if (!userItem) return;
    const userId = parseInt(userItem.dataset.userId);
    if (isNaN(userId) || userId === this.user.id) return;
    this.socket.emit('start-dm', { targetUserId: userId });
  });

  // ── Right-click user → Invite to channel ──
  document.getElementById('online-users').addEventListener('contextmenu', (e) => {
    const userItem = e.target.closest('.user-item');
    if (!userItem) return;
    const userId = parseInt(userItem.dataset.userId);
    if (isNaN(userId) || (userId === this.user.id && !this.user.isAdmin)) return;
    e.preventDefault();
    this._showUserContextMenu(e, userId);
  });

  // ── Profile popup: hover-over on usernames/avatars (translucent preview) ──
  // The off switch is Settings → Chat → "Show profile card on hover". It is
  // read live so flipping it takes effect without a reload.
  const hoverCardEnabled = () => localStorage.getItem('haven_hover_profile_card') !== 'false';
  const setupHoverProfile = (container, getInfo) => {
    container.addEventListener('mouseover', (e) => {
      if (!hoverCardEnabled()) return;
      const trigger = getInfo(e);
      if (!trigger) {
        // Mouse moved to a non-trigger element: cancel any pending hover
        clearTimeout(this._hoverProfileTimer);
        this._hoverTarget = null;
        // Close hover popup instantly
        if (this._isHoverPopup) {
          clearTimeout(this._hoverCloseTimer);
          clearTimeout(this._hoverAutoCloseTimer);
          clearTimeout(this._hoverFadeTimeout);
          this._closeProfilePopup();
        }
        return;
      }
      if (trigger.el === this._hoverTarget) return;
      // Switching to a different trigger: close the old hover popup instantly
      if (this._isHoverPopup) {
        clearTimeout(this._hoverFadeTimeout);
        this._closeProfilePopup();
      }
      clearTimeout(this._hoverProfileTimer);
      clearTimeout(this._hoverCloseTimer);
      clearTimeout(this._hoverAutoCloseTimer);
      this._hoverTarget = trigger.el;

      // Don't show a hover popup while a click-based card is open
      if (document.getElementById('profile-popup') && !this._isHoverPopup) return;

      this._hoverProfileTimer = setTimeout(() => {
        // Verify the mouse is still over this trigger element
        if (this._hoverTarget !== trigger.el) return;
        if (!isNaN(trigger.userId)) {
          this._profilePopupAnchor = trigger.el;
          this._isHoverPopup = true;
          this.socket.emit('get-user-profile', { userId: trigger.userId });
        }
      }, 350);
    });

    container.addEventListener('mouseleave', () => {
      clearTimeout(this._hoverProfileTimer);
      clearTimeout(this._hoverAutoCloseTimer);
      clearTimeout(this._hoverFadeTimeout);
      this._hoverTarget = null;
      // Close hover popup instantly on leaving the container
      if (this._isHoverPopup) {
        this._closeProfilePopup();
      }
    });
  };

  setupHoverProfile(document.getElementById('messages'), (e) => {
    const author = e.target.closest('.message-author');
    const avatar = e.target.closest('.message-avatar, .message-avatar-img');
    if (!author && !avatar) return null;
    if (e.target.closest('.msg-toolbar')) return null;
    const msgEl = (author || avatar).closest('.message, .message-compact');
    if (!msgEl) return null;
    return { el: author || avatar, userId: parseInt(msgEl.dataset.userId) };
  });

  const threadPanel = document.getElementById('thread-panel');
  if (threadPanel) setupHoverProfile(threadPanel, threadCardTrigger);

  setupHoverProfile(document.getElementById('online-users'), (e) => {
    if (e.target.closest('.user-action-btn') || e.target.closest('.user-admin-actions')) return null;
    const userItem = e.target.closest('.user-item');
    if (!userItem) return null;
    return { el: userItem, userId: parseInt(userItem.dataset.userId) };
  });

  // Leaving Edit Profile without saving (Cancel, clicking outside, ✕, Escape)
  // discards a picked or cleared avatar, so a later Save can't upload it.
  document.getElementById('cancel-rename-btn').addEventListener('click', () => {
    document.getElementById('rename-modal').style.display = 'none';
    this._discardPendingAvatar();
  });
  document.getElementById('rename-modal').addEventListener('modal-dismiss', () => this._discardPendingAvatar());

  document.getElementById('save-rename-btn').addEventListener('click', () => this._saveRename());

  document.getElementById('rename-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') this._saveRename();
  });

  // Banner color: picking one sets it, Match avatar goes back to following
  // the avatar. Both wait for Save like the rest of Edit Profile.
  document.getElementById('banner-color-input').addEventListener('input', (e) => {
    this._pendingBannerColor = this._safeHexColor(e.target.value);
    this._refreshBannerColorPreview();
    this._markAvatarUnsaved();
  });
  document.getElementById('banner-color-auto-btn').addEventListener('click', () => {
    this._pendingBannerColor = null;
    this._refreshBannerColorPreview();
    this._markAvatarUnsaved();
  });

  // Profile theme: either swatch turns it on with both colors as shown, No
  // theme turns it off. Saved with the rest of Edit Profile.
  for (const id of ['profile-theme-top', 'profile-theme-bottom']) {
    document.getElementById(id).addEventListener('input', () => {
      this._pendingProfileTheme = this._cleanProfileTheme({
        top: document.getElementById('profile-theme-top').value,
        bottom: document.getElementById('profile-theme-bottom').value,
      });
      this._refreshProfileThemePreview();
      this._markAvatarUnsaved();
    });
  }
  document.getElementById('profile-theme-off-btn').addEventListener('click', () => {
    this._pendingProfileTheme = null;
    this._refreshProfileThemePreview();
    this._markAvatarUnsaved();
  });

  document.getElementById('rename-modal').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) {
      e.currentTarget.style.display = 'none';
      this._discardPendingAvatar();
    }
  });

  // manage groups buttons
  const manageGroupsBtn = document.getElementById('manage-groups-btn');
  if (manageGroupsBtn) manageGroupsBtn.addEventListener('click', () => this._showGroupManager());

  const saveGroupsBtn = document.getElementById('save-groups-btn');
  if (saveGroupsBtn) saveGroupsBtn.addEventListener('click', () => {
    this._GroupManagerSaveGroups();
  });
},

// CV Chat: _openRenameModal pasa por aca: lo que hacen las partes de CV Chat antes (momento '_openRenameModal' de cv-base.js; devolver
// false lo toma la parte) y despues, siempre (momento '_openRenameModal:listo'), en vez de reemplazar la funcion por encima. Lo de Haven
// sigue en _openRenameModalHaven.
_openRenameModal(...a) {
  let r;
  if (!this._cvAvisar || this._cvAvisar('_openRenameModal', ...a) !== false) r = this._openRenameModalHaven(...a);
  if (this._cvAvisar) this._cvAvisar('_openRenameModal:listo', r, ...a);
  return r;
},

_openRenameModalHaven() {
  document.getElementById('rename-modal').style.display = 'flex';
  const input = document.getElementById('rename-input');
  input.value = this.user.displayName || this.user.username;
  input.focus();
  input.select();
  // Populate bio
  const bioInput = document.getElementById('edit-profile-bio');
  if (bioInput) bioInput.value = this.user.bio || '';
  this._bioOpened = bioInput ? bioInput.value : null;
  this._syncBirthdayEditor();
  this._pendingBannerColor = this.user.bannerColor || null;
  this._pendingProfileTheme = this.user.profileTheme || null;
  this._loadRoles(() => this._renderUserProfileGroupsList());
  this._updateAvatarPreview();
  this._resetAvatarEditState();
  this._resetBorderEditState();
  this._resetBannerEditState();
  // Sync shape picker buttons
  const picker = document.getElementById('avatar-shape-picker');
  if (picker) {
    const currentShape = this.user.avatarShape || localStorage.getItem('haven_avatar_shape') || 'circle';
    picker.querySelectorAll('.avatar-shape-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.shape === currentShape);
    });
    this._pendingAvatarShape = currentShape;
  }
  this._applyAvatarPreviewShape?.();
  this._refreshBannerColorPreview();
  this._refreshProfileThemePreview();
},

_saveRename() {
  const input = document.getElementById('rename-input');
  // CV Chat: el nombre para mostrar como en Discord (puente-nombre-libre): de 1 a 32 caracteres, cualquiera (emojis,
  // puntos, simbolos), lo mismo que acepta el servidor (normalizeDisplayName, src/helpers.js).
  const newName = String(input.value || '').normalize('NFC').replace(/\p{Cc}/gu, '').trim();
  const largo = [...newName].length;
  if (largo < 1 || largo > 32) {
    return this._showToast(L('El nombre tiene que tener entre 1 y 32 caracteres', 'The name has to be between 1 and 32 characters long'), 'error');
  }
  // Only an actual change goes to the server; a bio or avatar save with the
  // name left alone used to announce a rename to the whole channel.
  if (newName !== (this.user.displayName || this.user.username)) {
    this.socket.emit('rename-user', { username: newName });
  }
  // Save bio, only when it was changed here: a save that is about the name
  // or the avatar leaves the bio as the server has it.
  const bioInput = document.getElementById('edit-profile-bio');
  if (bioInput && bioInput.value !== this._bioOpened) {
    this.socket.emit('set-bio', { bio: bioInput.value });
  }
  // Only an actual birthday change goes out. The date goes once, the first
  // time; after that only the two toggles can change (the server holds it).
  const birthday = this.user.birthday ? null : (document.getElementById('edit-profile-birthday').value || null);
  const hidden = document.getElementById('edit-profile-birthday-hidden').checked;
  const hideYear = document.getElementById('edit-profile-birthday-hide-year').checked;
  if (birthday || hidden !== (this.user.birthdayHidden === true) || hideYear !== (this.user.birthdayHideYear !== false)) {
    this.socket.emit('set-birthday', birthday ? { birthday, hidden, hideYear } : { hidden, hideYear });
  }
  if (this._pendingBannerColor !== (this.user.bannerColor || null)) {
    this.socket.emit('set-banner-color', { color: this._pendingBannerColor });
  }
  const theme = this._pendingProfileTheme || null;
  if (JSON.stringify(theme) !== JSON.stringify(this.user.profileTheme || null)) {
    this.socket.emit('set-profile-theme', theme || { top: null, bottom: null });
  }
  // Also commit any pending avatar and groups changes
  this._commitAvatarSettings();
  this._GroupManagerSaveGroups();
  document.getElementById('rename-modal').style.display = 'none';
},

// The banner preview in Edit Profile, painted the way the card will be: the
// picked color, else the avatar's (a new picture is sampled first), else the
// name color.
async _refreshBannerColorPreview() {
  const preview = document.getElementById('banner-color-preview');
  if (!preview) return;
  const run = (this._bannerPreviewRun = (this._bannerPreviewRun || 0) + 1);
  const picked = this._pendingBannerColor || null;
  const shown = picked || await this._pendingAvatarColor() || this._getUserColor(this.user.username);
  // A newer change landed while a picture was being sampled; that one paints.
  if (run !== this._bannerPreviewRun) return;
  this._paintProfileBanner(preview, shown);
  document.getElementById('banner-color-input').value = shown;
  document.getElementById('banner-color-auto-btn').disabled = !picked;
  document.getElementById('banner-color-note').textContent =
    t(picked ? 'modals.edit_profile.banner_color_picked' : 'modals.edit_profile.banner_color_following');
},

// The profile theme preview in Edit Profile. With a theme it is painted the
// way the card will be; with none it shows, faded, what picking a color
// would start from: the banner color fading to a darker shade of it.
_refreshProfileThemePreview() {
  const preview = document.getElementById('profile-theme-preview');
  if (!preview) return;
  let theme = this._pendingProfileTheme || null;
  const on = !!theme;
  if (!on) {
    const top = this._pendingBannerColor || (this.user.avatar ? this.user.avatarColor : null)
      || this._getUserColor(this.user.username);
    const dark = (i) => Math.round(parseInt(top.slice(i, i + 2), 16) * 0.35).toString(16).padStart(2, '0');
    theme = { top, bottom: `#${dark(1)}${dark(3)}${dark(5)}` };
  }
  this._applyProfileTheme(preview, theme);
  preview.classList.toggle('theme-off', !on);
  document.getElementById('profile-theme-top').value = theme.top;
  document.getElementById('profile-theme-bottom').value = theme.bottom;
  document.getElementById('profile-theme-off-btn').disabled = !on;
  document.getElementById('profile-theme-note').textContent =
    t(on ? 'modals.edit_profile.theme_on_note' : 'modals.edit_profile.theme_off_note');
},

// A birthday is set once and never changed, so the date field locks for good
// once there is one. Hiding it keeps the date and takes it off the profile.
_syncBirthdayEditor() {
  const input = document.getElementById('edit-profile-birthday');
  const note = document.getElementById('edit-profile-birthday-note');
  const isSet = !!this.user.birthday;
  const now = this._nowZonedParts();
  input.max = `${now.year}-${String(now.monthIndex + 1).padStart(2, '0')}-${String(now.day).padStart(2, '0')}`;
  input.value = this.user.birthday || '';
  input.disabled = isSet;
  document.getElementById('edit-profile-birthday-hidden').checked = this.user.birthdayHidden === true;
  document.getElementById('edit-profile-birthday-hide-year').checked = this.user.birthdayHideYear !== false;
  note.textContent = t(isSet ? 'modals.edit_profile.birthday_set_note' : 'modals.edit_profile.birthday_hint');
},

_loadGroupChannelAccess(roleIds, callback) {
  this._roleEmit('get-role-channel-access', { roleIds }, (res) => {
    if (!res || res.error) return callback?.({});

    const channelMap = new Map((res.channels || []).map(ch => [ch.id, ch]));
    const accessMap = {};
    (res.access || []).forEach(a => {
      if (!a.grant_on_promote) return;

      const channel = channelMap.get(a.channel_id);
      if (!channel) return;
      if (!accessMap[a.role_id]) accessMap[a.role_id] = [];

      accessMap[a.role_id].push(channel);
    });
    callback?.(accessMap);
  });
},

// user Groups
_renderUserProfileGroupsList() {
  const section = document.getElementById('rename-modal-groups-section');
  const list = document.getElementById('user-profile-groups-list');
  const manager = document.getElementById('user-profile-groups-manager');
  const managerSaveBtn = document.getElementById('save-groups-btn');
  const manageGroupsBtn = document.getElementById('manage-groups-btn');
  if (!section || !list || !manager || !managerSaveBtn || !manageGroupsBtn) return;

  // Hide Groups section if there are no groups available to join.
  const availableGroups = (this._allRoles || []).filter(r => r.level === 0).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  section.style.display = availableGroups.length > 0 ? '' : 'none';

  // Always start from the read-only view. Clearing the manager's checkboxes
  // matters: Save Profile calls _GroupManagerSaveGroups too, and stale
  // checkboxes from an earlier visit would otherwise be replayed as the
  // user's current choice.
  manager.style.display = 'none';
  manager.innerHTML = '';
  managerSaveBtn.style.display = 'none';

  if (availableGroups.length > 0) {
    // Make Sure non manager parts are visible:
    manageGroupsBtn.style.display = '';
    list.style.display = '';

    const groups = (this.user?.roles || []).filter(r => r.level === 0).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    const esc = (s) => this._escapeHtml ? this._escapeHtml(s) : String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    if (groups.length === 0) {
      // display tip when user is not a part of any groups
      list.innerHTML = `<p class="muted-text" style="font-size:.78rem;margin:6px 0">${t('modals.edit_profile.no_groups')}</p>`;
    }
    else {
      // render list of user's current groups
      list.innerHTML = groups.map(r => {
        const rIcon = r.icon ? `<img class="role-icon" src="${esc(r.icon)}" alt="">` : `<span class="profile-role-dot" style="background:${this._roleFill(r, 'var(--text-muted)')}"></span>`;
          return `<span class="profile-popup-role" style="border-color:${this._safeColor(r.color, 'var(--border-light)')}; color:${this._safeColor(r.color, 'var(--text-secondary)')}">${rIcon}${this._roleNameHtml(r, r.name)}</span>`;
      }).join('');
    }
  }
},

_showGroupManager() {
  const list = document.getElementById('user-profile-groups-list');
  const manager = document.getElementById('user-profile-groups-manager');
  const managerSaveBtn = document.getElementById('save-groups-btn');
  const manageGroupsBtn = document.getElementById('manage-groups-btn');
  if (!list || !manager || !managerSaveBtn || !manageGroupsBtn) return;

  const availableGroups = (this._allRoles || []).filter(r => r.level === 0).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  const groups = (this.user?.roles || []).filter(r => r.level === 0).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  const esc = (s) => this._escapeHtml ? this._escapeHtml(s) : String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  list.style.display = 'none';
  manageGroupsBtn.style.display = 'none';

  manager.style.display = '';
  managerSaveBtn.style.display = '';

  // render html list of selectable groups for the user groups-manager
  const userGroupIds = new Set(groups.map(g => g.id));
  manager.innerHTML = availableGroups.map(r => {
    const isMember = userGroupIds.has(r.id);
    const rIcon = r.icon ? `<img class="role-icon" src="${esc(r.icon)}" alt="">` : `<span class="profile-role-dot" style="background:${this._roleFill(r, 'var(--text-muted)')}"></span>`;

    return `
      <label class="toggle-row user-group-toggle-row">
        <span class="user-group-name">
          <button class="user-group-channel-info" data-role="${r.id}" style="visibility:hidden" title="">#i</button>
          <span class="profile-popup-role" style="border-color:${this._safeColor(r.color, 'var(--border-light)')}; color:${this._safeColor(r.color, 'var(--text-secondary)')}">${rIcon}${this._roleNameHtml(r, r.name)}</span>
        </span>
        <input type="checkbox" class="user-group-checkbox" data-role="${r.id}"${isMember ? ' checked' : ''}>
      </label>
    `;
  }).join('');

  // Load channel access for all groups and show info icons
  this._loadGroupChannelAccess(
    availableGroups.map(r => r.id),
    (accessMap) => {
      availableGroups.forEach(r => {
        const channels = accessMap[r.id] || [];
        if (!channels.length) return;

        const info = manager.querySelector(`.user-group-channel-info[data-role="${r.id}"]`);
        if (!info) return;

        info.dataset.channels = JSON.stringify(channels);
        info.style.visibility = 'visible';

        info.addEventListener('mouseenter', () => {
          // Don't show a hover tooltip while the persistent popup is open.
          if (this._groupChannelInfoPopup) return;

          this._showGroupChannelInfo(info, false);
        });

        info.addEventListener('mouseleave', () => {
          // Persistent popup is intentionally unaffected.
          if (!this._groupChannelInfoPopup) {
            this._closeGroupChannelInfo();
          }
        });

        info.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();

          this._showGroupChannelInfo(info, true);
        });
      });
    }
  );
},

_GroupManagerSaveGroups() {
  // Only send a selection while the group manager is open. Save Profile calls
  // this unconditionally, and with the manager closed there are no checkboxes
  // in the DOM, so an empty list would go out and the server would read it as
  // "leave every group".
  const manager = document.getElementById('user-profile-groups-manager');
  if (!manager || manager.style.display === 'none') return;
  const selectedGroupIds = Array.from(manager.querySelectorAll('.user-group-checkbox:checked')).map(el => parseInt(el.dataset.role, 10)).filter(Number.isInteger);
  this._roleEmit('update-groups', {groupIds: selectedGroupIds}, (res) => {
    if (res.error) {
      return this._showToast(res.error, 'error');
    }

    // Update local user roles with the groups returned by the server.
    if (Array.isArray(res.groups)) {
      this.user.roles = [
        ...(this.user.roles || []).filter(r => r.level !== 0),
        ...res.groups
      ];
    }

    this._showToast(t('modals.edit_profile.groups_saved'), 'success');
    this._renderUserProfileGroupsList();
  });
},

_showGroupChannelInfo(info, persistent = false) {
  const channels = JSON.parse(info.dataset.channels || '[]');
  if (!channels.length) return;

  // Remove any existing group-channel popup.
  this._closeGroupChannelInfo();

  const popup = document.createElement('div');
  popup.className = `group-channel-info-popup${persistent ? ' persistent' : ''}`;

  const channelMap = new Map(channels.map(ch => [ch.id, ch]));
  const children = new Map();

  // Only display subchannels when their parent is also granted
  // by this group.
  const visibleChannels = channels.filter(ch => {
    if (!ch.parent_channel_id) return true;
    return channelMap.has(ch.parent_channel_id);
  });

  // Build hierarchy from the channels we're actually displaying.
  visibleChannels.forEach(ch => {
    if (ch.parent_channel_id && channelMap.has(ch.parent_channel_id)) {
      if (!children.has(ch.parent_channel_id)) {
        children.set(ch.parent_channel_id, []);
      }
      children.get(ch.parent_channel_id).push(ch);
    }
  });

  const visibleIds = new Set(visibleChannels.map(ch => ch.id));

  const roots = visibleChannels.filter(ch =>
    !ch.parent_channel_id ||
    !visibleIds.has(ch.parent_channel_id)
  );

  const renderChannel = (ch, isChild = false) => {
    const prefix = isChild ? '↳ ' : '# ';
    const lock = ch.is_private ? ' 🔒' : '';

    return `
      <div class="group-channel-info-row${isChild ? ' sub' : ''}">
        ${prefix}${this._escapeHtml(ch.name)}${lock}
      </div>
      ${(children.get(ch.id) || [])
        .sort((a, b) =>
          a.position - b.position ||
          a.name.localeCompare(b.name)
        )
        .map(child => renderChannel(child, true))
        .join('')}
    `;
  };

  popup.innerHTML = `
    <div class="group-channel-info-title">
      <span>${this._escapeHtml(t('modals.edit_profile.group_channels_granted'))}</span>
      ${persistent
        ? `<button type="button" class="group-channel-info-close" title="Close">&times;</button>`
        : ''}
    </div>
    <div class="group-channel-info-list">
      ${roots
        .sort((a, b) =>
          a.position - b.position ||
          a.name.localeCompare(b.name)
        )
        .map(ch => renderChannel(ch))
        .join('')}
    </div>
  `;

  document.body.appendChild(popup);

  const rect = info.getBoundingClientRect();
  const popupRect = popup.getBoundingClientRect();
  const margin = 8;
  const gap = 6;

  let left = rect.left;
  let top = rect.bottom + gap;

  // Keep popup within the horizontal viewport.
  if (left + popupRect.width > window.innerWidth - margin) {
    left = window.innerWidth - popupRect.width - margin;
  }
  left = Math.max(margin, left);

  // Prefer below; move above if necessary.
  if (top + popupRect.height > window.innerHeight - margin) {
    const aboveTop = rect.top - popupRect.height - gap;
    top = (aboveTop >= margin) ? aboveTop : margin;
  }

  top = Math.max(margin, top);
  const availableHeight = window.innerHeight - top - margin;
  const channelList = popup.querySelector('.group-channel-info-list');
  if (channelList) {
    channelList.style.maxHeight =
      `${Math.max(4 * 16, availableHeight - 55)}px`;
  }

  popup.style.left = `${left}px`;
  popup.style.top = `${top}px`;

  if (persistent) {
    this._groupChannelInfoPopup = popup;

    const closeBtn = popup.querySelector('.group-channel-info-close');
    closeBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this._closeGroupChannelInfo();
    });

    this._groupChannelInfoOutsideHandler = (e) => {
      if (!popup.contains(e.target) && e.target !== info) {
        this._closeGroupChannelInfo();
      }
    };

    setTimeout(() => {
      document.addEventListener('click', this._groupChannelInfoOutsideHandler);
    }, 0);
  } else {
    this._groupChannelInfoTooltip = popup;
  }
},

_closeGroupChannelInfo() {
  if (this._groupChannelInfoTooltip) {
    this._groupChannelInfoTooltip.remove();
    this._groupChannelInfoTooltip = null;
  }

  if (this._groupChannelInfoPopup) {
    this._groupChannelInfoPopup.remove();
    this._groupChannelInfoPopup = null;
  }

  if (this._groupChannelInfoOutsideHandler) {
    document.removeEventListener('click', this._groupChannelInfoOutsideHandler);
    this._groupChannelInfoOutsideHandler = null;
  }
},

};

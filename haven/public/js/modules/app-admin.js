// Server Admin settings: filling in, saving and cancelling the admin settings.

export default {

// Settings that can arrive either from the admin panel or from an environment
// variable. The stored setting always wins and the environment is the
// fallback, but nothing in the panel said so: a server started with
// SERVER_NAME=Foo showed an empty Server Name box, and typing in it silently
// took over from the env var for good. These notes spell out which value is
// live and what saving will do. (#5489)
_envHintFields: [
  { key: 'server_name',   input: 'server-name-input' },
],

_applyEnvSettingHints() {
  const env = this.serverEnvSettings || {};
  for (const field of this._envHintFields) {
    const input = document.getElementById(field.input);
    if (!input) continue;
    const row = input.closest('.select-row') || input;
    const hintId = `env-hint-${field.key}`;
    let hint = document.getElementById(hintId);
    const info = env[field.key];

    if (!info) {
      if (hint) hint.remove();
      if (input.dataset.envPlaceholder) {
        input.placeholder = input.dataset.envPlaceholder === '__none__' ? '' : input.dataset.envPlaceholder;
        delete input.dataset.envPlaceholder;
      }
      continue;
    }

    const stored = (this.serverSettings?.[field.key] || '').trim();
    let text;
    if (stored) {
      text = t('settings.admin.env_overridden', { var: info.var });
    } else {
      text = t('settings.admin.env_in_use', { var: info.var, value: info.value });
    }

    // Show the environment's value as the placeholder while nothing is stored,
    // so an empty box reads as "inherited" rather than "unset".
    if (!stored && info.value) {
      if (input.dataset.envPlaceholder === undefined) {
        input.dataset.envPlaceholder = input.placeholder || '__none__';
      }
      input.placeholder = info.value;
    } else if (input.dataset.envPlaceholder !== undefined) {
      input.placeholder = input.dataset.envPlaceholder === '__none__' ? '' : input.dataset.envPlaceholder;
      delete input.dataset.envPlaceholder;
    }

    if (!hint) {
      hint = document.createElement('small');
      hint.id = hintId;
      hint.className = 'settings-hint env-setting-hint';
      row.insertAdjacentElement('afterend', hint);
    }
    hint.textContent = text;
  }
},

_applyServerSettings() {
  // Don't overwrite admin form inputs when settings modal is open (user may be editing)
  const modalOpen = document.getElementById('settings-modal')?.style.display === 'flex';

  if (!modalOpen) {
    const vis = document.getElementById('member-visibility-select');
    if (vis && this.serverSettings.member_visibility) {
      vis.value = this.serverSettings.member_visibility;
    }
    const refPol = document.getElementById('referrer-policy-select');
    if (refPol && this.serverSettings.referrer_policy) {
      refPol.value = this.serverSettings.referrer_policy;
    }
    // Auto-mod controls apply immediately rather than through the Save flow,
    // so they only need populating here. (v3.42.0)
    if (typeof this._applyAutomodSettings === 'function') this._applyAutomodSettings();
    const nameInput = document.getElementById('server-name-input');
    if (nameInput && this.serverSettings.server_name !== undefined) {
      nameInput.value = this.serverSettings.server_name || '';
    }
    const titleInput = document.getElementById('server-title-input');
    if (titleInput && this.serverSettings.server_title !== undefined) {
      titleInput.value = this.serverSettings.server_title || '';
    }
    const welcomeInput = document.getElementById('welcome-message-input');
    if (welcomeInput) {
      welcomeInput.value = this.serverSettings.welcome_message || '';
    }
    this._fillLoginBranding?.();
    const maxUpload = document.getElementById('max-upload-mb');
    if (maxUpload) {
      maxUpload.value = this.serverSettings.max_upload_mb || '25';
    }
    const maxAttach = document.getElementById('max-attachments');
    if (maxAttach) {
      maxAttach.value = this.serverSettings.max_attachments || '10';
    }
    this._fillMediaLayoutAdmin?.(this.serverSettings.media_group_layout);
    const maxTagsPer = document.getElementById('max-tags-per-attachment');
    if (maxTagsPer) {
      maxTagsPer.value = this.serverSettings.max_tags_per_attachment || '3';
    }
    const maxTagLen = document.getElementById('max-tag-len');
    if (maxTagLen) {
      maxTagLen.value = this.serverSettings.max_tag_len || '20';
    }
    const maxSoundKb = document.getElementById('max-sound-kb');
    if (maxSoundKb) {
      maxSoundKb.value = this.serverSettings.max_sound_kb || '1024';
    }
    const maxAvatarMb = document.getElementById('max-avatar-mb');
    if (maxAvatarMb) maxAvatarMb.value = this.serverSettings.max_avatar_mb || '2';
    const maxBannerMb = document.getElementById('max-banner-mb');
    if (maxBannerMb) maxBannerMb.value = this.serverSettings.max_banner_mb || '5';
    const maxEmojiKb = document.getElementById('max-emoji-kb');
    if (maxEmojiKb) {
      maxEmojiKb.value = this.serverSettings.max_emoji_kb || '256';
    }
    const maxStickerKb = document.getElementById('max-sticker-kb');
    if (maxStickerKb) {
      maxStickerKb.value = this.serverSettings.max_sticker_kb || '1024';
    }
    const maxPollOpts = document.getElementById('max-poll-options');
    if (maxPollOpts) {
      maxPollOpts.value = this.serverSettings.max_poll_options || '10';
    }
    const blockedTypes = document.getElementById('blocked-upload-types');
    if (blockedTypes) blockedTypes.value = (this.serverSettings.blocked_upload_extensions || '').split(',').filter(Boolean).join(', ');
    const sessionDur = document.getElementById('session-duration-days');
    if (sessionDur) {
      // Default to '0' (never) for new installs. Existing servers seeded with
      // '7' on older versions report '7' here and keep that value until the
      // admin picks something else. (#5391)
      sessionDur.value = this.serverSettings.session_duration_days ?? '0';
    }
    const maxMsgChars = document.getElementById('max-message-chars');
    if (maxMsgChars) {
      maxMsgChars.value = this.serverSettings.max_message_chars || '2000';
    }
    const autoAwayVisible = document.getElementById('auto-away-visible-minutes');
    if (autoAwayVisible) autoAwayVisible.value = this.serverSettings.auto_away_visible_minutes || '5';
    const autoAwayHidden = document.getElementById('auto-away-hidden-minutes');
    if (autoAwayHidden) autoAwayHidden.value = this.serverSettings.auto_away_hidden_minutes || '2';
    const autoAwayEnabled = document.getElementById('auto-away-enabled');
    if (autoAwayEnabled) autoAwayEnabled.checked = this.serverSettings.auto_away_enabled !== 'false';
    const adminPwReset = document.getElementById('admin-password-reset-enabled');
    if (adminPwReset) {
      adminPwReset.checked = this.serverSettings.admin_password_reset_enabled === 'true';
    }
    const emojiAutoUpdate = document.getElementById('unicode-emoji-auto-update');
    if (emojiAutoUpdate) {
      emojiAutoUpdate.checked = this.serverSettings.unicode_emoji_auto_update === 'true';
    }

    this._applyEnvSettingHints?.(); // (#5489)

    // ── Auto-backup form ───
    const abEnabled = document.getElementById('auto-backup-enabled');
    if (abEnabled) abEnabled.checked = this.serverSettings.auto_backup_enabled === 'true';
    const abInterval = document.getElementById('auto-backup-interval');
    if (abInterval) abInterval.value = this.serverSettings.auto_backup_interval_hours || '24';
    const abRetention = document.getElementById('auto-backup-retention');
    if (abRetention) abRetention.value = this.serverSettings.auto_backup_retention || '7';
    const abSections = (this.serverSettings.auto_backup_sections || 'channels,users,settings,messages')
      .split(',').map(s => s.trim()).filter(Boolean);
    document.querySelectorAll('.auto-backup-include').forEach(el => {
      el.checked = abSections.includes(el.value);
    });
    // The backup list is admin only; asking for it as anyone else only logs a 403.
    if (this.user?.isAdmin && typeof this._refreshAutoBackupList === 'function') this._refreshAutoBackupList();

    const allowSelfPurge = document.getElementById('allow-self-purge');
    if (allowSelfPurge) allowSelfPurge.checked = this.serverSettings.allow_self_purge === 'true';
    // The member-facing button follows the switch (#5686).
    const selfPurgeBlock = document.getElementById('self-purge-block');
    if (selfPurgeBlock) selfPurgeBlock.style.display = (this.serverSettings.allow_self_purge === 'true' && !this.user?.isGuest) ? '' : 'none';
    const hideDisabledBadges = document.getElementById('hide-disabled-badges');
    if (hideDisabledBadges) hideDisabledBadges.checked = this.serverSettings.hide_disabled_channel_badges === 'true';
    const categoryTabs = document.getElementById('category-layout-tabs');
    if (categoryTabs) categoryTabs.checked = this.serverSettings.category_layout === 'tabs';
    const defaultLocale = document.getElementById('default-locale-select');
    if (defaultLocale) {
      defaultLocale.value = this.serverSettings.default_locale || '';
    }

    if (typeof this._renderPermThresholds === 'function') this._renderPermThresholds();
  }

  // Managed invite links: paint the create-form channel list and pull the
  // current set of codes from the server (list arrives via 'invite-codes-list').
  if (typeof this._renderInviteCreateChannels === 'function') {
    try { this._renderInviteCreateChannels(); } catch (err) { console.warn('[Admin] _renderInviteCreateChannels failed', err); }
  }
  if (this.socket?.connected) {
    try { this.socket.emit('get-invite-codes'); } catch (err) { console.warn('[Admin] could not request invite codes', err); }
  }

  // Apply configurable message length limit to message input and edit textareas
  const _maxMsgChars = parseInt(this.serverSettings?.max_message_chars) || 2000;
  const msgInput = document.getElementById('message-input');
  if (msgInput) msgInput.maxLength = _maxMsgChars;
  // The thread box had no cap, so a long reply was only refused after
  // sending (#5691).
  const threadInput = document.getElementById('thread-input');
  if (threadInput) threadInput.maxLength = _maxMsgChars;
  document.querySelectorAll('.edit-textarea').forEach(el => { el.maxLength = _maxMsgChars; });

  // Refresh DM cleanup notice (#5340) when cleanup_enabled / cleanup_max_age_days
  // change live, so the banner appears or disappears without needing a channel switch.
  if (typeof this._updateDmCleanupNotice === 'function' && this.currentChannel) {
    const ch = this.channels.find(c => c.code === this.currentChannel);
    this._updateDmCleanupNotice(ch);
  }

  // Server banner: always update display (display prefs from localStorage)
  const bannerDisplay = document.getElementById('server-banner-display');
  const bannerImg = document.getElementById('server-banner-img');
  const bannerPreview = document.getElementById('server-banner-preview');
  const mainEl = document.querySelector('.main');
  const headerMode = localStorage.getItem('haven_banner_header_mode') || 'full';
  const bannerPrefs = this._bannerDisplayPrefs();
  const bannerHeight = bannerPrefs.height;
  const bannerOffset = bannerPrefs.offset;
  const hasBanner = !!this.serverSettings.server_banner;
  // Show/hide the banner display section in user settings
  const bannerSection = document.getElementById('section-banner-display');
  if (bannerSection) bannerSection.style.display = hasBanner ? '' : 'none';
  const bannerNavItem = document.querySelector('.settings-nav-item[data-target="section-banner-display"]');
  if (bannerNavItem) bannerNavItem.style.display = hasBanner ? '' : 'none';
  if (bannerDisplay && bannerImg) {
    if (hasBanner) {
      bannerImg.src = this.serverSettings.server_banner;
      bannerDisplay.style.display = '';
      bannerDisplay.style.height = bannerHeight + 'px';
      bannerImg.style.objectPosition = 'center ' + bannerOffset + '%';
      mainEl?.classList.add('has-banner');
      mainEl?.classList.remove('banner-mode-shaded', 'banner-mode-minimal', 'banner-mode-transparent');
      if (headerMode !== 'full') {
        mainEl?.classList.add('banner-mode-' + headerMode);
      }
    } else {
      bannerDisplay.style.display = 'none';
      bannerImg.src = '';
      mainEl?.classList.remove('has-banner', 'banner-mode-shaded', 'banner-mode-minimal', 'banner-mode-transparent');
    }
  }
  // Banner header mode dropdown (user settings)
  const headerModeSelect = document.getElementById('banner-header-mode');
  if (headerModeSelect) headerModeSelect.value = headerMode;
  // Banner height slider (user settings)
  const heightSlider = document.getElementById('banner-height-slider');
  const heightValue = document.getElementById('banner-height-value');
  if (heightSlider) {
    heightSlider.value = bannerHeight;
    if (heightValue) heightValue.textContent = bannerHeight + 'px';
  }
  // Banner offset slider (user settings)
  const offsetSlider = document.getElementById('banner-offset-slider');
  const offsetValue = document.getElementById('banner-offset-value');
  if (offsetSlider) {
    offsetSlider.value = bannerOffset;
    if (offsetValue) offsetValue.textContent = bannerOffset + '%';
  }
  this._syncBannerDefaultControls(bannerPrefs);

  // Role icon display checkboxes
  const riSidebar = document.getElementById('role-icon-sidebar');
  if (riSidebar) riSidebar.checked = (this.serverSettings.role_icon_sidebar || 'true') === 'true';
  const riChat = document.getElementById('role-icon-chat');
  if (riChat) riChat.checked = this.serverSettings.role_icon_chat === 'true';
  const riAfter = document.getElementById('role-icon-after-name');
  if (riAfter) riAfter.checked = this.serverSettings.role_icon_after_name === 'true';

  // (#5461) Reflect the saved channel-creator-role choice.
  this._renderChannelCreatorRoleSelect();

  if (bannerPreview) {
    if (this.serverSettings.server_banner) {
      bannerPreview.innerHTML = `<img src="${this._escapeHtml(this.serverSettings.server_banner)}" style="max-width:100%;max-height:80px;border-radius:6px;object-fit:cover">`;
    } else {
      bannerPreview.innerHTML = `<span class="muted-text" style="font-size:0.6875rem">${t('settings.admin.no_banner')}</span>`;
    }
  }

  // Always update visual branding regardless of modal state
  this._applyServerBranding();

  // Re-render channels in case sort mode changed
  if (!localStorage.getItem('haven_server_sort_mode')) this._renderChannels();
},

/* ── Admin settings save / cancel ───────────────────── */

_syncSettingsNav() {
  // Dict of admin settings sections and the roles that can access them.
  // (Admin has access to all)
  //
  // Dict key: The section id to grant access to
  // Key value: A list of roles that can access the section, or a dictionary
  // of roles listing the sub-sections they can access. ('*' for all subsection access)
  const settingsSectionsAccess = {
    'section-branding':     ['manage_server'],
    'section-presence':     [],
    'section-members':      ['manage_server'],
    // Idle-online oversight (v3.46.0): moderators who can act on it see it too,
    // the same bar the server enforces. Keep this list in step with
    // _hasAnyAdminSettingsAccess in app.js, which gates the Admin tab switch.
    'section-moderation':   ['view_audit_log', 'ban_user', 'kick_user', 'view_all_members'],
    'section-security':     [],
    // The server lets Manage Server holders change Auto-mod
    // (_canManageAutomod in socketHandlers/admin.js), so they see it too.
    'section-automod':      ['manage_server'],
    'section-backup':       ['manage_server'],
    'section-uploads':      ['manage_server'],
    'section-custom-tos':   [],
    'section-emojis':       ['manage_emojis'],
    'section-stickers':     ['manage_stickers'],
    'section-gifs':         ['manage_server'],
    'section-roles':        ['manage_roles'],
    'section-audit-log':    ['view_audit_log']
  };
  
  // Use the canonical authoritative flag from the server, not DOM visibility.
  const isAdmin = !!(this.user && this.user.isAdmin);

  //Returns the actual access level for a settings section:
  //   '*'              = full access
  //   ['some-block']   = limited access to specific subsections
  //   null             = no access
  const getSectionAccess = (target) => {
    const access = settingsSectionsAccess[target];

    if (isAdmin) return '*';
    if (!access) return null;

    // Simple permission list: any matching permission grants full access.
    if (Array.isArray(access)) {
      return access.some(permission => this._hasPerm(permission)) ? '*' : null;
    }
    // Permission -> subsection access map.
    const allowedSubSections = new Set();
    for (const [permission, subSections] of Object.entries(access)) {
      if (!this._hasPerm(permission)) continue;

      // Any full-access permission wins, regardless of object order.
      if (subSections === '*') return '*';

      for (const subSection of subSections) {
        allowedSubSections.add(subSection);
      }
    }
    return allowedSubSections.size > 0 ? [...allowedSubSections] : null;
  };

  const canAccessSection = (target) => {
    return getSectionAccess(target) !== null;
  };

  // Determine whether the user has access to any admin settings.
  const hasAnyAdminAccess = isAdmin || Object.keys(settingsSectionsAccess).some(target => canAccessSection(target));

  // Admin settings navigation.
  // Unknown nav targets are hidden for non-admins.
  document.querySelectorAll('.settings-nav-item.settings-nav-admin').forEach(navItem => {
    if (isAdmin) {
      navItem.style.display = '';
      return;
    }
    navItem.style.display = canAccessSection(navItem.dataset.target) ? '' : 'none';
  });

  // Admin settings navigation group labels.
  document.querySelectorAll('.settings-nav-group-label.settings-nav-admin').forEach(label => {
    if (isAdmin) {
      label.style.display = '';
      return;
    }

    let hasVisibleItem = false;
    let sibling = label.nextElementSibling;
    while (sibling && !sibling.classList.contains('settings-nav-group-label')) {
      if (sibling.classList.contains('settings-nav-item') && sibling.classList.contains('settings-nav-admin') && sibling.style.display !== 'none') {
        hasVisibleItem = true;
        break;
      }
      sibling = sibling.nextElementSibling;
    }
    label.style.display = hasVisibleItem ? '' : 'none';
  });

  document.querySelectorAll('.settings-nav-admin-group').forEach(group => {
    group.style.display = hasAnyAdminAccess ? '' : 'none';
  });

  // Admin settings sections.
  // Every section must be explicitly represented in settingsSectionsAccess.
  // This prevents an unlisted admin section from becoming visible to
  // non-admin users simply because its nav item was hidden.
  document.querySelectorAll('#admin-mod-panel .admin-settings').forEach(section => {
    const access = getSectionAccess(section.id);
    section.style.display = (access === null) ? 'none' : '';
  });

  // Apply subsection restrictions.
  // Sections using object-form access can restrict access to specific
  // direct-child subsections.
  Object.entries(settingsSectionsAccess).forEach(([sectionId, access]) => {
    if (isAdmin || !access || Array.isArray(access)) return;

    const section = document.getElementById(sectionId);
    if (!section) return;

    const sectionAccess = getSectionAccess(sectionId);
    if (sectionAccess === null || sectionAccess === '*') return;

    section.querySelectorAll(':scope > *').forEach(subSection => {
      subSection.style.display = sectionAccess.includes(subSection.id) ? '' : 'none';
    });
  });

  const adminTab = document.querySelector('.settings-tab-admin');
  if (adminTab) {
    adminTab.style.display = hasAnyAdminAccess ? '' : 'none';
  }
  const adminPanel = document.getElementById('settings-body-admin');
  if (adminPanel) {
    adminPanel.style.display = hasAnyAdminAccess ? '' : 'none';
  }
  const saveBar = document.querySelector('.admin-save-bar');
  if (saveBar) {
    const adminTabActive = adminTab?.classList.contains('active');
    saveBar.style.display = (hasAnyAdminAccess && adminTabActive) ? '' : 'none';
  }
},

_snapshotAdminSettings() {
  this._adminSnapshot = {
    // Empty means "nothing stored", which is what lets SERVER_NAME (or the
    // built-in default) take over. Snapshotting it as 'HAVEN' made clearing
    // the box save the literal word instead of falling back. (#5489)
    server_name: this.serverSettings.server_name || '',
    server_title: this.serverSettings.server_title || '',
    welcome_message: this.serverSettings.welcome_message || '',
    member_visibility: this.serverSettings.member_visibility || 'online',
    referrer_policy: this.serverSettings.referrer_policy || 'same-origin', // must match DEFAULT_REFERRER_POLICY in server.js
    max_upload_mb: this.serverSettings.max_upload_mb || '25',
    max_attachments: this.serverSettings.max_attachments || '10',
    media_group_layout: this.serverSettings.media_group_layout || 'grid',
    max_tags_per_attachment: this.serverSettings.max_tags_per_attachment || '3',
    max_tag_len: this.serverSettings.max_tag_len || '20',
    max_sound_kb: this.serverSettings.max_sound_kb || '1024',
    max_avatar_mb: this.serverSettings.max_avatar_mb || '2',
    max_banner_mb: this.serverSettings.max_banner_mb || '5',
    max_emoji_kb: this.serverSettings.max_emoji_kb || '256',
    max_sticker_kb: this.serverSettings.max_sticker_kb || '1024',
    max_poll_options: this.serverSettings.max_poll_options || '10',
    blocked_upload_extensions: this.serverSettings.blocked_upload_extensions || '',
    session_duration_days: this.serverSettings.session_duration_days || '7',
    max_message_chars: this.serverSettings.max_message_chars || '2000',
    auto_away_visible_minutes: this.serverSettings.auto_away_visible_minutes || '5',
    auto_away_hidden_minutes: this.serverSettings.auto_away_hidden_minutes || '2',
    auto_away_enabled: this.serverSettings.auto_away_enabled || 'true',
    allow_self_purge: this.serverSettings.allow_self_purge || 'false',
    hide_disabled_channel_badges: this.serverSettings.hide_disabled_channel_badges || 'false',
    category_layout: this.serverSettings.category_layout || 'list',
    admin_password_reset_enabled: this.serverSettings.admin_password_reset_enabled || 'false',
    unicode_emoji_auto_update: this.serverSettings.unicode_emoji_auto_update || 'false',
    default_locale: this.serverSettings.default_locale || '',
    custom_tos: this.serverSettings.custom_tos || '',
    role_icon_sidebar: this.serverSettings.role_icon_sidebar || 'true',
    role_icon_chat: this.serverSettings.role_icon_chat || 'false',
    role_icon_after_name: this.serverSettings.role_icon_after_name || 'false',
    channel_creator_role: this.serverSettings.channel_creator_role || ''
  };
  const tosEl = document.getElementById('custom-tos-input');
  if (tosEl) tosEl.value = this._adminSnapshot.custom_tos;
  // _applyServerSettings skips its input pass while the modal is open, so
  // refresh the environment notes here too, otherwise they stay stale from
  // whenever the panel was last closed. (#5489)
  this._applyEnvSettingHints?.();
},

_saveAdminSettings() {
  if (!this.user?.isAdmin && !this._hasPerm('manage_server')) {
    document.getElementById('settings-modal').style.display = 'none';
    return;
  }
  const snap = this._adminSnapshot || {};
  let changed = false;

  const name = document.getElementById('server-name-input')?.value.trim() || '';
  if (name !== snap.server_name) {
    this.socket.emit('update-server-setting', { key: 'server_name', value: name });
    changed = true;
  }

  const title = document.getElementById('server-title-input')?.value.trim() || '';
  if (title !== (snap.server_title || '')) {
    this.socket.emit('update-server-setting', { key: 'server_title', value: title });
    changed = true;
  }

  const welcomeMsg = document.getElementById('welcome-message-input')?.value.trim() || '';
  if (welcomeMsg !== (snap.welcome_message || '')) {
    this.socket.emit('update-server-setting', { key: 'welcome_message', value: welcomeMsg });
    changed = true;
  }

  const vis = document.getElementById('member-visibility-select')?.value;
  if (vis && vis !== snap.member_visibility) {
    this.socket.emit('update-server-setting', { key: 'member_visibility', value: vis });
    changed = true;
  }

  const refPol = document.getElementById('referrer-policy-select')?.value;
  if (refPol && refPol !== snap.referrer_policy) {
    this.socket.emit('update-server-setting', { key: 'referrer_policy', value: refPol });
    changed = true;
  }

  const maxUpload = String(Math.max(1, Math.min(102400, parseInt(document.getElementById('max-upload-mb')?.value) || 25)));
  if (maxUpload !== (snap.max_upload_mb || '25')) {
    this.socket.emit('update-server-setting', { key: 'max_upload_mb', value: maxUpload });
    changed = true;
  }

  const maxAttach = String(Math.max(1, Math.min(50, parseInt(document.getElementById('max-attachments')?.value) || 10)));
  if (maxAttach !== (snap.max_attachments || '10')) {
    this.socket.emit('update-server-setting', { key: 'max_attachments', value: maxAttach });
    changed = true;
  }
  if (this._saveMediaLayoutAdmin?.(snap)) changed = true;

  const maxTagsPer = String(Math.max(1, Math.min(20, parseInt(document.getElementById('max-tags-per-attachment')?.value) || 3)));
  if (maxTagsPer !== (snap.max_tags_per_attachment || '3')) {
    this.socket.emit('update-server-setting', { key: 'max_tags_per_attachment', value: maxTagsPer });
    changed = true;
  }

  const maxTagLen = String(Math.max(1, Math.min(50, parseInt(document.getElementById('max-tag-len')?.value) || 20)));
  if (maxTagLen !== (snap.max_tag_len || '20')) {
    this.socket.emit('update-server-setting', { key: 'max_tag_len', value: maxTagLen });
    changed = true;
  }

  const maxSoundKb = String(Math.max(256, Math.min(10240, parseInt(document.getElementById('max-sound-kb')?.value) || 1024)));
  if (maxSoundKb !== (snap.max_sound_kb || '1024')) {
    this.socket.emit('update-server-setting', { key: 'max_sound_kb', value: maxSoundKb });
    changed = true;
  }

  const maxAvatarMb = String(Math.max(1, Math.min(10, parseInt(document.getElementById('max-avatar-mb')?.value) || 2)));
  if (maxAvatarMb !== (snap.max_avatar_mb || '2')) {
    this.socket.emit('update-server-setting', { key: 'max_avatar_mb', value: maxAvatarMb });
    changed = true;
  }

  const maxBannerMb = String(Math.max(1, Math.min(20, parseInt(document.getElementById('max-banner-mb')?.value) || 5)));
  if (maxBannerMb !== (snap.max_banner_mb || '5')) {
    this.socket.emit('update-server-setting', { key: 'max_banner_mb', value: maxBannerMb });
    changed = true;
  }

  const maxEmojiKb = String(Math.max(64, Math.min(1024, parseInt(document.getElementById('max-emoji-kb')?.value) || 256)));
  if (maxEmojiKb !== (snap.max_emoji_kb || '256')) {
    this.socket.emit('update-server-setting', { key: 'max_emoji_kb', value: maxEmojiKb });
    changed = true;
  }

  const maxStickerKb = String(Math.max(256, Math.min(10240, parseInt(document.getElementById('max-sticker-kb')?.value) || 1024)));
  if (maxStickerKb !== (snap.max_sticker_kb || '1024')) {
    this.socket.emit('update-server-setting', { key: 'max_sticker_kb', value: maxStickerKb });
    changed = true;
  }

  const maxPollOpts = String(Math.max(2, Math.min(25, parseInt(document.getElementById('max-poll-options')?.value) || 10)));
  if (maxPollOpts !== (snap.max_poll_options || '10')) {
    this.socket.emit('update-server-setting', { key: 'max_poll_options', value: maxPollOpts });
    changed = true;
  }

  // Blocked file types (#5833): the server cleans the list up
  const blockedTypesEl = document.getElementById('blocked-upload-types');
  if (blockedTypesEl) {
    const blockedTypes = blockedTypesEl.value.split(/[\s,;]+/).map(s => s.toLowerCase().replace(/^\*?\./, '')).filter(Boolean).join(',');
    if (blockedTypes !== (snap.blocked_upload_extensions || '')) {
      this.socket.emit('update-server-setting', { key: 'blocked_upload_extensions', value: blockedTypes });
      changed = true;
    }
  }

  // session_duration_days: 0 means "never expire"; 1 to 365 days otherwise (#5391)
  const sessionDurDays = String(Math.max(0, Math.min(365, parseInt(document.getElementById('session-duration-days')?.value) || 0)));
  if (sessionDurDays !== (snap.session_duration_days ?? '0')) {
    this.socket.emit('update-server-setting', { key: 'session_duration_days', value: sessionDurDays });
    changed = true;
  }

  const maxMsgChars = String(Math.max(200, Math.min(100000, parseInt(document.getElementById('max-message-chars')?.value) || 2000)));
  if (maxMsgChars !== (snap.max_message_chars || '2000')) {
    this.socket.emit('update-server-setting', { key: 'max_message_chars', value: maxMsgChars });
    changed = true;
  }

  for (const [key, id, fallback] of [
    ['auto_away_visible_minutes', 'auto-away-visible-minutes', '5'],
    ['auto_away_hidden_minutes', 'auto-away-hidden-minutes', '2']
  ]) {
    const value = String(Math.max(1, Math.min(60, parseInt(document.getElementById(id)?.value, 10) || Number(fallback))));
    if (value !== (snap[key] || fallback)) {
      this.socket.emit('update-server-setting', { key, value });
      changed = true;
    }
  }
  const autoAwayEnabled = document.getElementById('auto-away-enabled')?.checked ? 'true' : 'false';
  if (autoAwayEnabled !== (snap.auto_away_enabled || 'true')) {
    this.socket.emit('update-server-setting', { key: 'auto_away_enabled', value: autoAwayEnabled });
    changed = true;
  }

  const allowSelfPurge = document.getElementById('allow-self-purge')?.checked ? 'true' : 'false';
  if (allowSelfPurge !== (snap.allow_self_purge || 'false')) {
    this.socket.emit('update-server-setting', { key: 'allow_self_purge', value: allowSelfPurge });
    changed = true;
  }
  const hideDisabledBadges = document.getElementById('hide-disabled-badges')?.checked ? 'true' : 'false';
  if (hideDisabledBadges !== (snap.hide_disabled_channel_badges || 'false')) {
    this.socket.emit('update-server-setting', { key: 'hide_disabled_channel_badges', value: hideDisabledBadges });
    changed = true;
  }
  const categoryLayout = document.getElementById('category-layout-tabs')?.checked ? 'tabs' : 'list';
  if (categoryLayout !== (snap.category_layout || 'list')) {
    this.socket.emit('update-server-setting', { key: 'category_layout', value: categoryLayout });
    changed = true;
  }

  const adminPwReset = document.getElementById('admin-password-reset-enabled')?.checked ? 'true' : 'false';
  if (adminPwReset !== (snap.admin_password_reset_enabled || 'false')) {
    this.socket.emit('update-server-setting', { key: 'admin_password_reset_enabled', value: adminPwReset });
    changed = true;
  }

  const emojiAutoUpdate = document.getElementById('unicode-emoji-auto-update')?.checked ? 'true' : 'false';
  if (emojiAutoUpdate !== (snap.unicode_emoji_auto_update || 'false')) {
    this.socket.emit('update-server-setting', { key: 'unicode_emoji_auto_update', value: emojiAutoUpdate });
    changed = true;
  }

  const defaultLocale = document.getElementById('default-locale-select')?.value || '';
  if (defaultLocale !== (snap.default_locale || '')) {
    this.socket.emit('update-server-setting', { key: 'default_locale', value: defaultLocale });
    changed = true;
  }

  const customTos = document.getElementById('custom-tos-input')?.value.trim() || '';
  if (customTos !== (snap.custom_tos || '')) {
    this.socket.emit('update-server-setting', { key: 'custom_tos', value: customTos });
    changed = true;
  }

  const roleIconSidebar = document.getElementById('role-icon-sidebar')?.checked ? 'true' : 'false';
  if (roleIconSidebar !== (snap.role_icon_sidebar || 'true')) {
    this.socket.emit('update-server-setting', { key: 'role_icon_sidebar', value: roleIconSidebar });
    changed = true;
  }

  const roleIconChat = document.getElementById('role-icon-chat')?.checked ? 'true' : 'false';
  if (roleIconChat !== (snap.role_icon_chat || 'false')) {
    this.socket.emit('update-server-setting', { key: 'role_icon_chat', value: roleIconChat });
    changed = true;
  }

  const roleIconAfterName = document.getElementById('role-icon-after-name')?.checked ? 'true' : 'false';
  if (roleIconAfterName !== (snap.role_icon_after_name || 'false')) {
    this.socket.emit('update-server-setting', { key: 'role_icon_after_name', value: roleIconAfterName });
    changed = true;
  }

  // The Channel Creator Role select writes straight through on `change`, so by
  // the time Save runs the value is already stored. It still has to be counted
  // here or the panel reports "No changes to save" for an edit that plainly
  // happened. Comparing against the snapshot means re-picking the original
  // value still correctly counts as no change. (#5461)
  const ccrNow = (this.serverSettings?.channel_creator_role || '');
  if (ccrNow !== (snap.channel_creator_role || '')) changed = true;

  if (changed) {
    this._showToast(t('settings.admin.settings_saved'), 'success');
  } else {
    this._showToast(t('settings.admin.no_changes'), 'info');
  }
  document.getElementById('settings-modal').style.display = 'none';
},

_cancelAdminSettings() {
  const snap = this._adminSnapshot;
  if (snap) {
    const ni = document.getElementById('server-name-input');
    if (ni) ni.value = snap.server_name;
    const ti = document.getElementById('server-title-input');
    if (ti) ti.value = snap.server_title || '';
    const vis = document.getElementById('member-visibility-select');
    if (vis) vis.value = snap.member_visibility;
    const refPol = document.getElementById('referrer-policy-select');
    if (refPol) refPol.value = snap.referrer_policy;
    const mu = document.getElementById('max-upload-mb');
    if (mu) mu.value = snap.max_upload_mb || '25';
    const ma = document.getElementById('max-attachments');
    if (ma) ma.value = snap.max_attachments || '10';
    this._fillMediaLayoutAdmin?.(snap.media_group_layout);
    const mtpa = document.getElementById('max-tags-per-attachment');
    if (mtpa) mtpa.value = snap.max_tags_per_attachment || '3';
    const mtl = document.getElementById('max-tag-len');
    if (mtl) mtl.value = snap.max_tag_len || '20';
    const msk = document.getElementById('max-sound-kb');
    if (msk) msk.value = snap.max_sound_kb || '1024';
    const mam = document.getElementById('max-avatar-mb');
    if (mam) mam.value = snap.max_avatar_mb || '2';
    const mbm = document.getElementById('max-banner-mb');
    if (mbm) mbm.value = snap.max_banner_mb || '5';
    const mek = document.getElementById('max-emoji-kb');
    if (mek) mek.value = snap.max_emoji_kb || '256';
    const mstk = document.getElementById('max-sticker-kb');
    if (mstk) mstk.value = snap.max_sticker_kb || '1024';
    const mpo = document.getElementById('max-poll-options');
    if (mpo) mpo.value = snap.max_poll_options || '10';
    const but = document.getElementById('blocked-upload-types');
    if (but) but.value = (snap.blocked_upload_extensions || '').split(',').filter(Boolean).join(', ');
    const sdd = document.getElementById('session-duration-days');
    if (sdd) sdd.value = snap.session_duration_days ?? '0';
    const mmc = document.getElementById('max-message-chars');
    if (mmc) mmc.value = snap.max_message_chars || '2000';
    const asp = document.getElementById('allow-self-purge');
    if (asp) asp.checked = snap.allow_self_purge === 'true';
    const hdb = document.getElementById('hide-disabled-badges');
    if (hdb) hdb.checked = snap.hide_disabled_channel_badges === 'true';
    const dl = document.getElementById('default-locale-select');
    if (dl) dl.value = snap.default_locale || '';
    const ct = document.getElementById('custom-tos-input');
    if (ct) ct.value = snap.custom_tos || '';
  }
  document.getElementById('settings-modal').style.display = 'none';
},

// ═══════════════════════════════════════════════════════
};

// Moderation tools in Server Admin: the audit log, auto-mod, the idle
// members list, and message tags.

export default {

// ═══════════════════════════════════════════════════════
// ── Audit Log ──────────────────────────────────────────
// ═══════════════════════════════════════════════════════

_setupAuditLog() {
  if (this._auditLogSetup) return;
  this._auditLogSetup = true;

  const modal = document.getElementById('audit-log-modal');
  const listEl = document.getElementById('audit-log-list');
  const loadMoreBtn = document.getElementById('audit-log-load-more');
  const filterAction = document.getElementById('audit-log-filter-action');
  const filterActor = document.getElementById('audit-log-filter-actor');
  const refreshBtn = document.getElementById('audit-log-refresh-btn');
  const exportBtn = document.getElementById('audit-log-export-btn');
  const closeBtn = document.getElementById('close-audit-log-btn');
  const openBtn = document.getElementById('open-audit-log-btn');
  if (!modal || !listEl) return;

  this._auditRows = [];
  this._auditOldestId = 0;
  this._auditHasMore = false;

  // Every action reads as a phrase from the locale file; one with no phrase
  // yet shows its own name with spaces. The icon goes by what was acted on.
  const ICONS = {
    user_kick: '👢', user_ban: '🚫', user_unban: '✅', user_mute: '🔇', user_unmute: '🔊',
    user_warn: '⚠️', user_delete: '🗑️', user_scrub: '🧹', voice_kick: '🎙️', admin_transfer: '👑',
    admin_recover: '👑', roles_reset: '🎭', message_delete: '🗑️', messages_bulk_delete: '🗑️',
    message_pin: '📌', message_unpin: '📌', message_protect: '🛡️', message_unprotect: '🛡️',
    channel_create: '➕', channel_delete: '🗑️', channel_rename: '✏️', user_rename: '✏️',
    dm_delete: '🗑️', server_update: '⬆️', backup_restore: '💾',
  };
  const ICON_PREFIXES = [
    ['role_', '🎭'], ['user_', '👤'], ['channel_', '#️⃣'], ['message', '💬'], ['topic_', '💬'],
    ['webhook_', '🤖'], ['ferry_', '🌉'], ['badge_', '🏅'], ['tag_', '🏷️'], ['emoji_', '😀'],
    ['sticker_', '🖼️'], ['sound_', '🔉'], ['backup_', '💾'], ['ip_', '🚫'], ['automod_', '🤖'],
    ['invite_', '🔗'], ['server_', '⚙️'], ['whitelist_', '📋'], ['registration_', '📋'],
  ];
  const actionLabel = (action) => {
    const key = `modals.audit_log.actions.${action}`;
    const label = t(key);
    return label && label !== key ? label : String(action).replace(/_/g, ' ');
  };
  const actionIcon = (action) => ICONS[action] || (ICON_PREFIXES.find(([pre]) => action.startsWith(pre)) || [null, '•'])[1];

  const _esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const _formatTime = (iso) => {
    if (!iso) return '';
    try {
      const d = new Date(iso.endsWith('Z') ? iso : iso + 'Z');
      return this._fmtDateTime(d);
    } catch { return iso; }
  };
  // "autoAssignTakenFrom" reads "auto assign taken from".
  const keyLabel = (k) => String(k).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase();
  const valueText = (v) => {
    if (v === true) return t('modals.audit_log.on');
    if (v === false) return t('modals.audit_log.off');
    if (Array.isArray(v)) return v.map(valueText).join(', ');
    if (v && typeof v === 'object') {
      if ('from' in v && 'to' in v) return `${valueText(v.from)} → ${valueText(v.to)}`;
      return Object.entries(v).map(([k, x]) => `${keyLabel(k)}: ${valueText(x)}`).join(', ');
    }
    return String(v);
  };
  // What changed, one pair per line part. A setting entry names its key in
  // the target already, so the key is not repeated.
  const detailsHtml = (r) => {
    if (!r.details) return '';
    let obj;
    try { obj = JSON.parse(r.details); } catch {
      return `<div class="audit-details">${_esc(String(r.details).slice(0, 600))}</div>`;
    }
    if (!obj || typeof obj !== 'object') return '';
    const parts = [];
    for (const [k, v] of Object.entries(obj)) {
      if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) continue;
      if (k === 'key' && r.action === 'server_setting_update') continue;
      // false only matters for a value that was switched off.
      if (v === false && !['value', 'autoAssign', 'active', 'linked', 'enabled', 'canModerate', 'canUseVoice'].includes(k) && r.action !== 'channel_setting_update') continue;
      // Permission lists read as the names the role editor shows.
      const permLabel = (p) => { const k = `permissions.${p}`; const l = t(k); return l && l !== k ? l : p; };
      const text = Array.isArray(v) && ['added', 'removed', 'permissions', 'granted', 'denied'].includes(k)
        ? v.map(permLabel).join(', ')
        : valueText(v);
      parts.push(`<span class="audit-detail-pair"><b>${_esc(keyLabel(k))}:</b> ${_esc(text.length > 600 ? text.slice(0, 597) + '...' : text)}</span>`);
    }
    return parts.length ? `<div class="audit-details">${parts.join('')}</div>` : '';
  };

  const renderRows = (append = false) => {
    if (!append) listEl.innerHTML = '';
    if (!this._auditRows.length) {
      listEl.innerHTML = `<div class="audit-log-empty">${t('modals.audit_log.empty')}</div>`;
      loadMoreBtn.style.display = 'none';
      return;
    }
    const frag = document.createDocumentFragment();
    const start = append ? listEl.querySelectorAll('.audit-log-row').length : 0;
    for (let i = start; i < this._auditRows.length; i++) {
      const r = this._auditRows[i];
      const row = document.createElement('div');
      row.className = 'audit-log-row';
      row.innerHTML = `
        <span class="audit-icon">${actionIcon(r.action)}</span>
        <div class="audit-body">
          <div class="audit-line">
            <span class="audit-actor">${_esc(r.actor_username || t('modals.audit_log.system'))}</span>
            <span class="audit-action">${_esc(actionLabel(r.action))}</span>
            ${r.target_name ? `<span class="audit-target">${_esc(r.target_name)}</span>` : ''}
          </div>
          ${detailsHtml(r)}
          <div class="audit-meta">${_formatTime(r.created_at)} · #${r.id}</div>
        </div>`;
      frag.appendChild(row);
    }
    listEl.appendChild(frag);
    loadMoreBtn.style.display = this._auditHasMore ? '' : 'none';
  };

  // The filter list follows what the log holds, so an action logged for the
  // first time shows up on the next load, not only after a reload.
  const fillActions = (actions) => {
    const chosen = filterAction.value;
    while (filterAction.options.length > 1) filterAction.remove(1);
    const sorted = [...actions].sort((x, y) => actionLabel(x).localeCompare(actionLabel(y)));
    for (const a of sorted) {
      const opt = document.createElement('option');
      opt.value = a;
      opt.textContent = actionLabel(a);
      filterAction.appendChild(opt);
    }
    filterAction.value = sorted.includes(chosen) ? chosen : '';
  };

  const filters = () => ({
    action: filterAction.value || null,
    actorUsername: filterActor.value.trim() || null,
  });

  const load = (append = false) => {
    const opts = { limit: 50, ...filters(), beforeId: append ? this._auditOldestId : 0 };
    if (!append) {
      this._auditRows = [];
      this._auditOldestId = 0;
      listEl.innerHTML = `<div class="audit-log-empty">${t('modals.audit_log.loading')}</div>`;
    }
    this.socket.emit('get-audit-log', opts, (resp) => {
      if (!resp || resp.error) {
        listEl.innerHTML = `<div class="audit-log-empty">${_esc(resp && resp.error ? resp.error : t('modals.audit_log.load_failed'))}</div>`;
        loadMoreBtn.style.display = 'none';
        return;
      }
      if (resp.actions) fillActions(resp.actions);
      const rows = resp.rows || [];
      this._auditRows = append ? this._auditRows.concat(rows) : rows;
      if (rows.length) this._auditOldestId = rows[rows.length - 1].id;
      this._auditHasMore = !!resp.hasMore;
      renderRows(append);
    });
  };

  // Export saves every entry that matches the filters, not just the rows
  // loaded on screen: it pages through the log 200 at a time.
  const fetchAll = async () => {
    const all = [];
    let beforeId = 0;
    for (let page = 0; page < 500; page++) {
      const resp = await new Promise(res => this.socket.emit('get-audit-log', { limit: 200, ...filters(), beforeId }, res));
      if (!resp || resp.error) throw new Error(resp && resp.error ? resp.error : 'load failed');
      const rows = resp.rows || [];
      all.push(...rows);
      if (!resp.hasMore || !rows.length) break;
      beforeId = rows[rows.length - 1].id;
    }
    return all;
  };

  openBtn?.addEventListener('click', () => {
    modal.style.display = 'flex';
    load(false);
  });
  closeBtn?.addEventListener('click', () => { modal.style.display = 'none'; });
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.style.display = 'none'; });
  refreshBtn?.addEventListener('click', () => load(false));
  filterAction?.addEventListener('change', () => load(false));
  filterActor?.addEventListener('input', (() => {
    let timer = null;
    return () => { clearTimeout(timer); timer = setTimeout(() => load(false), 300); };
  })());
  loadMoreBtn?.addEventListener('click', () => load(true));
  exportBtn?.addEventListener('click', async () => {
    const label = exportBtn.textContent;
    exportBtn.disabled = true;
    exportBtn.textContent = t('modals.audit_log.exporting');
    try {
      const rows = await fetchAll();
      const out = rows.map(r => {
        let details = r.details;
        try { details = r.details ? JSON.parse(r.details) : null; } catch { /* older entries may hold plain text; kept as it is */ }
        return { ...r, action_label: actionLabel(r.action), details };
      });
      const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cv-chat-registro-moderacion-${new Date().toISOString().slice(0,10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      console.error('Audit log export failed:', err);
      this._showToast?.(t('modals.audit_log.load_failed'), 'error');
    } finally {
      exportBtn.disabled = false;
      exportBtn.textContent = label;
    }
  });
},

/* ── Auto-Mod (v3.42.0) ──────────────────────────────── */

// Wire the whole panel. Called once from the settings-modal setup.
_initAutomodPanel() {
  const on = (id, evt, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener(evt, fn);
  };
  const setKey = (key, value) => this.socket.emit('update-server-setting', { key, value });

  on('automod-enabled', 'change', (e) => {
    setKey('automod_enabled', e.target.checked ? 'true' : 'false');
    this._syncAutomodVisibility();
  });
  on('automod-link-mode', 'change', (e) => setKey('automod_link_mode', e.target.value));

  // Simple boolean toggles, all handled identically.
  [
    ['automod-scan-edits', 'automod_scan_edits'],
    ['automod-scan-dms', 'automod_scan_dms'],
    ['automod-scan-profile', 'automod_scan_profile'],
    ['automod-block-ip-urls', 'automod_block_ip_urls'],
    ['automod-block-punycode', 'automod_block_punycode'],
    ['automod-block-obfuscated', 'automod_block_obfuscated'],
    ['automod-preview-allowlist-only', 'automod_preview_allowlist_only'],
    ['automod-ban-ip', 'automod_ban_ip']
  ].forEach(([id, key]) => on(id, 'change', (e) => setKey(key, e.target.checked ? 'true' : 'false')));

  on('automod-min-account-hours', 'change', (e) => setKey('automod_link_min_account_hours', String(parseInt(e.target.value, 10) || 0)));
  on('automod-new-account-post-minutes', 'change', (e) => setKey('automod_new_account_post_minutes', String(Math.min(10080, Math.max(0, parseInt(e.target.value, 10) || 0)))));
  on('automod-exempt-level', 'change', (e) => setKey('automod_link_exempt_level', String(parseInt(e.target.value, 10) || 0)));
  on('automod-log-channel', 'change', (e) => setKey('automod_log_channel', e.target.value.trim()));

  // The five escalation fields are one JSON setting, so any change resends
  // the whole object. Server-side validation rejects incoherent ladders
  // (ban before mute, etc.), which surfaces as an error toast.
  const pushEscalation = () => {
    const num = (id, fallback) => {
      const v = parseInt(document.getElementById(id)?.value, 10);
      return Number.isFinite(v) ? v : fallback;
    };
    setKey('automod_escalation', JSON.stringify({
      windowHours: num('automod-window-hours', 24),
      warnAt: num('automod-warn-at', 1),
      muteAt: num('automod-mute-at', 3),
      muteMinutes: num('automod-mute-minutes', 60),
      banAt: num('automod-ban-at', 0)
    }));
  };
  ['automod-window-hours', 'automod-warn-at', 'automod-mute-at', 'automod-mute-minutes', 'automod-ban-at']
    .forEach(id => on(id, 'change', pushEscalation));

  // Word groups are one JSON setting, saved on the button (#5614).
  on('automod-word-add-group', 'click', () => this._addAutomodWordGroupRow({ name: '', words: [], strikes: 1 }));
  on('automod-word-save', 'click', () => {
    const groups = [...document.querySelectorAll('#automod-word-groups .automod-word-group')].map(row => ({
      name: row.querySelector('.awg-name').value.trim().slice(0, 40),
      strikes: Math.min(100, Math.max(1, parseInt(row.querySelector('.awg-strikes').value, 10) || 1)),
      words: row.querySelector('.awg-words').value.split(/\r?\n|,/).map(w => w.trim()).filter(Boolean).slice(0, 300)
    })).filter(g => g.words.length);
    setKey('automod_words', JSON.stringify(groups));
    this._showToast(t('settings.admin.automod_words_saved'), 'success');
  });

  on('voice-force-relay', 'change', (e) => setKey('voice_force_relay', e.target.checked ? 'true' : 'false'));
  on('fcm-enabled', 'change', (e) => setKey('fcm_enabled', e.target.checked ? 'true' : 'false'));
  on('fcm-hide-content', 'change', (e) => setKey('fcm_hide_content', e.target.checked ? 'true' : 'false'));
  on('member-list-needs-permission', 'change', (e) => setKey('member_list_needs_permission', e.target.checked ? 'true' : 'false'));
  on('media-proxy-enabled', 'change', (e) => {
    setKey('media_proxy_enabled', e.target.checked ? 'true' : 'false');
    // Re-read the token so images start (or stop) routing through the proxy
    // without needing a reload.
    setTimeout(() => this._loadMediaToken?.(), 300);
  });

  const addDomain = () => {
    const input = document.getElementById('automod-domain-input');
    const domain = (input?.value || '').trim();
    if (!domain) return;
    this.socket.emit('add-automod-domain', {
      domain,
      mode: document.getElementById('automod-domain-mode')?.value === 'deny' ? 'deny' : 'allow',
      includeSubdomains: document.getElementById('automod-include-subdomains')?.checked !== false
    });
    if (input) input.value = '';
  };
  on('automod-domain-add', 'click', addDomain);
  on('automod-domain-input', 'keydown', (e) => { if (e.key === 'Enter') addDomain(); });
  on('automod-refresh-log', 'click', () => this.socket.emit('get-automod-log', { limit: 100 }));

  this.socket.on('automod-domain-list', (rows) => this._renderAutomodDomains(rows));
  this.socket.on('automod-log', (data) => this._renderAutomodLog(data));
  this.socket.on('media-cache-stats', (s) => {
    const el = document.getElementById('media-cache-stats');
    if (!el) return;
    const mb = ((s?.bytes || 0) / 1048576).toFixed(1);
    const count = s?.items || 0;
    el.innerHTML = t(count === 1 ? 'settings.admin.media_cache_one' : 'settings.admin.media_cache_other', { count, size: mb }) +
      (this.user?.isAdmin ? ` <button class="btn-sm" id="media-cache-clear" style="margin-left:6px">${t('settings.admin.media_cache_clear')}</button>` : '');
    const clearBtn = document.getElementById('media-cache-clear');
    if (clearBtn) clearBtn.addEventListener('click', () => this.socket.emit('clear-media-cache'));
  });
  this.socket.emit('get-media-cache-stats');

  // Idle-online oversight (v3.46.0)
  const idleRefresh = document.getElementById('idle-online-refresh');
  if (idleRefresh) {
    idleRefresh.addEventListener('click', () => {
      const h = parseInt(document.getElementById('idle-online-hours')?.value, 10) || 4;
      this.socket.emit('get-idle-online', { hours: h });
    });
  }
  this.socket.on('idle-online-list', (data) => this._renderIdleOnline(data));
},

_renderIdleOnline(data) {
  const el = document.getElementById('idle-online-list');
  if (!el) return;
  const users = (data && data.users) || [];
  const hrs = (data && data.thresholdHours) || 4;
  if (users.length === 0) {
    el.innerHTML = `<p class="muted-text">${t('settings.admin.idle_online_empty', { hours: hrs })}</p>`;
    return;
  }
  const fmt = (ms) => {
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  };
  el.innerHTML = users.map(u => `
    <div class="whitelist-item" style="align-items:flex-start">
      <span class="whitelist-username" style="display:flex;flex-direction:column;gap:2px">
        <span><strong>${this._escapeHtml(u.username || t('settings.admin.idle_online_unknown'))}</strong>${u.isAdmin ? ` <span class="muted-text">${t('settings.admin.idle_online_admin')}</span>` : ''}</span>
        <span class="muted-text">${t('settings.admin.idle_online_status', { online: fmt(u.onlineForMs), silent: fmt(u.idleForMs) })}</span>
      </span>
    </div>
  `).join('');
},

// Grey out the rest of the panel when automod is off, so it is obvious that
// none of the settings below are doing anything.
_addAutomodWordGroupRow(g) {
  const host = document.getElementById('automod-word-groups');
  if (!host) return;
  const row = document.createElement('div');
  row.className = 'automod-word-group';
  row.innerHTML = `
    <div class="automod-word-group-head">
      <input type="text" class="settings-text-input awg-name" maxlength="40" placeholder="${this._escapeHtml(t('settings.admin.automod_words_name'))}" value="${this._escapeHtml(g.name || '')}">
      <label class="awg-strikes-label"><span>${t('settings.admin.automod_words_strikes')}</span><input type="number" class="awg-strikes" min="1" max="100" step="1" value="${Math.min(100, Math.max(1, parseInt(g.strikes, 10) || 1))}"></label>
      <button type="button" class="btn-sm danger awg-remove" title="${this._escapeHtml(t('settings.admin.automod_words_remove'))}">&times;</button>
    </div>
    <textarea class="settings-text-input awg-words" rows="3" placeholder="${this._escapeHtml(t('settings.admin.automod_words_placeholder'))}">${this._escapeHtml((g.words || []).join('\n'))}</textarea>`;
  row.querySelector('.awg-remove').addEventListener('click', () => row.remove());
  host.appendChild(row);
},

_renderAutomodWordGroups(raw) {
  const host = document.getElementById('automod-word-groups');
  if (!host) return;
  host.innerHTML = '';
  let groups = [];
  try { groups = JSON.parse(raw || '[]'); } catch (err) { console.warn('[Automod] word groups setting is not valid JSON', err); }
  (Array.isArray(groups) ? groups : []).forEach(g => this._addAutomodWordGroupRow(g || {}));
},

_syncAutomodVisibility() {
  const body = document.getElementById('automod-body');
  if (!body) return;
  const enabled = document.getElementById('automod-enabled')?.checked;
  body.style.opacity = enabled ? '1' : '0.45';
  body.style.pointerEvents = enabled ? '' : 'none';
},

_applyAutomodSettings() {
  const s = this.serverSettings || {};
  const bool = (id, key, dflt) => {
    const el = document.getElementById(id);
    if (el) el.checked = (s[key] !== undefined ? s[key] : dflt) === 'true';
  };
  const num = (id, key, dflt) => {
    const el = document.getElementById(id);
    if (el) el.value = s[key] !== undefined ? s[key] : dflt;
  };

  bool('automod-enabled', 'automod_enabled', 'false');
  const mode = document.getElementById('automod-link-mode');
  if (mode) mode.value = s.automod_link_mode || 'off';

  bool('automod-scan-edits', 'automod_scan_edits', 'true');
  bool('automod-scan-dms', 'automod_scan_dms', 'true');
  bool('automod-scan-profile', 'automod_scan_profile', 'true');
  bool('automod-block-ip-urls', 'automod_block_ip_urls', 'true');
  bool('automod-block-punycode', 'automod_block_punycode', 'true');
  bool('automod-block-obfuscated', 'automod_block_obfuscated', 'true');
  bool('automod-preview-allowlist-only', 'automod_preview_allowlist_only', 'true');
  bool('automod-ban-ip', 'automod_ban_ip', 'false');
  bool('voice-force-relay', 'voice_force_relay', 'false');
  bool('media-proxy-enabled', 'media_proxy_enabled', 'true');
  bool('fcm-enabled', 'fcm_enabled', 'true');
  bool('fcm-hide-content', 'fcm_hide_content', 'true');
  bool('member-list-needs-permission', 'member_list_needs_permission', 'false');

  num('automod-min-account-hours', 'automod_link_min_account_hours', '0');
  num('automod-new-account-post-minutes', 'automod_new_account_post_minutes', '0');
  num('automod-exempt-level', 'automod_link_exempt_level', '50');
  const logCh = document.getElementById('automod-log-channel');
  if (logCh) logCh.value = s.automod_log_channel || '';
  // Only redraw the word groups when the stored value changed, so an admin
  // mid-edit is not wiped by an unrelated setting arriving.
  if (this._automodWordsSeen !== (s.automod_words || '[]')) {
    this._automodWordsSeen = s.automod_words || '[]';
    this._renderAutomodWordGroups(this._automodWordsSeen);
  }

  try {
    const c = JSON.parse(s.automod_escalation || '{}');
    const put = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    put('automod-window-hours', c.windowHours ?? 24);
    put('automod-warn-at', c.warnAt ?? 1);
    put('automod-mute-at', c.muteAt ?? 3);
    put('automod-mute-minutes', c.muteMinutes ?? 60);
    put('automod-ban-at', c.banAt ?? 0);
  } catch { /* malformed JSON: leave the fields alone */ }

  this._syncAutomodVisibility();
},

_renderAutomodDomains(rows) {
  const el = document.getElementById('automod-domain-list');
  if (!el) return;
  if (!rows || rows.length === 0) {
    el.innerHTML = `<p class="muted-text">${t('settings.admin.automod_no_domains')}</p>`;
    return;
  }
  el.innerHTML = rows.map(r => `
    <div class="whitelist-item">
      <span class="whitelist-username">
        <strong style="color:${r.mode === 'deny' ? 'var(--danger, #e5534b)' : 'var(--accent, #5865f2)'}">
          ${t(r.mode === 'deny' ? 'settings.admin.automod_block_badge' : 'settings.admin.automod_allow_badge')}
        </strong>
        ${this._escapeHtml(r.domain)}${r.include_subdomains ? ` <span class="muted-text">${t('settings.admin.automod_subdomains')}</span>` : ''}
        ${r.note ? `<span class="muted-text"> (${this._escapeHtml(r.note)})</span>` : ''}
      </span>
      <button class="btn-sm btn-danger-sm automod-domain-remove-btn" data-domain="${this._escapeHtml(r.domain)}">✕</button>
    </div>
  `).join('');
  el.querySelectorAll('.automod-domain-remove-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      this.socket.emit('remove-automod-domain', { domain: btn.dataset.domain });
    });
  });
},

_renderAutomodLog(data) {
  const hostsEl = document.getElementById('automod-top-hosts');
  const listEl = document.getElementById('automod-log-list');
  const entries = (data && data.entries) || [];
  const hostCounts = (data && data.hostCounts) || [];

  // Most-blocked hosts get a one-click "allow" so a legitimate domain that
  // everyone keeps trying to share is trivial to fix. This is the feedback
  // loop that stops an over-tight allowlist from quietly frustrating people.
  if (hostsEl) {
    hostsEl.innerHTML = hostCounts.length
      ? `<small class="settings-hint">${t('settings.admin.automod_top_domains')}</small>
         <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px">
           ${hostCounts.map(h => `
             <button class="btn-sm automod-allow-host" data-host="${this._escapeHtml(h.host)}"
                      title="${t('settings.admin.automod_allow_host', { host: this._escapeHtml(h.host) })}">
               ${this._escapeHtml(h.host)} <span class="muted-text">${h.hits}</span>
             </button>`).join('')}
         </div>`
      : '';
    hostsEl.querySelectorAll('.automod-allow-host').forEach(btn => {
      btn.addEventListener('click', () => {
        this.socket.emit('add-automod-domain', { domain: btn.dataset.host, mode: 'allow', includeSubdomains: true });
        this.socket.emit('get-automod-log', { limit: 100 });
      });
    });
  }

  if (!listEl) return;
  if (entries.length === 0) {
    listEl.innerHTML = `<p class="muted-text">${t('settings.admin.automod_nothing_blocked')}</p>`;
    return;
  }
  listEl.innerHTML = entries.map(e => `
    <div class="whitelist-item" style="align-items:flex-start">
      <span class="whitelist-username" style="display:flex;flex-direction:column;gap:2px">
        <span><strong>${this._escapeHtml(e.username)}</strong>
          <span class="muted-text">${this._escapeHtml(e.rule)}</span>
          ${e.channel_name ? `<span class="muted-text">${t('settings.admin.automod_in_channel', { name: this._escapeHtml(e.channel_name) })}</span>` : ''}
        </span>
        ${e.host ? `<span class="muted-text">${this._escapeHtml(e.host)}</span>` : ''}
        <span class="muted-text">${this._formatTimestamp ? this._formatTimestamp(e.created_at) : this._escapeHtml(e.created_at)}</span>
      </span>
    </div>
  `).join('');
},

};

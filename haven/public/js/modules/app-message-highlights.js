// Official messages (src/messageHighlights.js): a role with Highlight
// Messages can post as that role. The message gets the role's colour down its
// side and a badge with the role's name. The composer button marks the next
// message; the message menu marks or unmarks one already sent.
//
// Keep official mode on (saved on the account, off unless someone picks it):
// the button stays armed, so every message goes out official until it is
// turned off. Pressing the button then sends just the next message plain.
// (CV Chat: los mensajes oficiales se ven igual para todos, con la insignia: el
// diseño fijo, etapa 3l, 18/12/2026; antes cada dispositivo podia elegir texto
// en color o como cualquier otro mensaje, haven_official_style)

export default {

_setupMessageHighlights() {
  document.getElementById('highlight-btn')?.addEventListener('click', () => {
    this._setHighlightArmed(!this._highlightArmed);
  });
  this.socket.on('message-highlight', (data) => {
    if (!data || data.channelCode !== this.currentChannel) return;
    document.querySelectorAll(`#messages [data-msg-id="${Number(data.messageId)}"]`)
      .forEach(el => this._applyMessageHighlight(el, data.highlight || null));
  });

  // Keep official mode on: the account's setting, from session-info, and
  // from any of this person's devices when it changes.
  const modeToggle = document.getElementById('official-mode-toggle');
  modeToggle?.addEventListener('change', () => this._setOfficialMode(modeToggle.checked));
  this.socket.on('session-info', () => this._syncOfficialMode());
  this.socket.on('roles-updated', (data) => {
    if (!data || !this.currentChannel) return;
    const ch = this.channels?.find(c => c.code === this.currentChannel);
    // A button pressed for the next message stays pressed while it is still
    // allowed; only losing the permission turns it off.
    const armed = this._highlightArmed;
    this._updateHighlightButton(!!ch?.is_dm);
    this._syncOfficialMode();
    if (armed && this._highlightAvailable) this._setHighlightArmed(true);
  });
  this.socket.on('official-mode-changed', (data) => {
    if (!data || typeof data.officialMode !== 'boolean') return;
    this.user.officialMode = data.officialMode;
    this._syncOfficialMode();
  });
},

_canHighlightMessages() {
  return !!(this.user?.isAdmin || this._hasPerm?.('highlight_messages'));
},

// Called on every channel switch: the button is for channels, not DMs, and
// a mark never carries over to another channel. With official mode kept on,
// the button starts armed instead.
_updateHighlightButton(isDm) {
  const hidden = isDm || !this._canHighlightMessages();
  const btn = document.getElementById('highlight-btn');
  const div = document.getElementById('highlight-divider');
  if (btn) btn.style.display = hidden ? 'none' : '';
  if (div) div.style.display = hidden ? 'none' : '';
  this._highlightAvailable = !hidden;
  this._setHighlightArmed(this._highlightDefault());
},

// Where the button rests: armed while official mode is kept on, otherwise
// off. After a message goes out the button comes back here.
_highlightDefault() {
  return !!(this._highlightAvailable && this.user?.officialMode);
},

_setHighlightArmed(on) {
  this._highlightArmed = !!on;
  const btn = document.getElementById('highlight-btn');
  if (!btn) return;
  btn.classList.toggle('active', this._highlightArmed);
  btn.setAttribute('aria-pressed', String(this._highlightArmed));
  const key = this.user?.officialMode
    ? (this._highlightArmed ? 'app.input_bar.highlight_btn_mode_on' : 'app.input_bar.highlight_btn_mode_skip')
    : (this._highlightArmed ? 'app.input_bar.highlight_btn_armed' : 'app.input_bar.highlight_btn');
  btn.title = t(key);
},

_setOfficialMode(on) {
  const before = !!this.user.officialMode;
  this.user.officialMode = !!on;
  this._syncOfficialMode();
  this.socket.emit('set-official-mode', { enabled: !!on }, (res) => {
    if (res && res.ok) return;
    this.user.officialMode = before;
    this._syncOfficialMode();
    if (res && res.error) this._showToast?.(res.error, 'error');
  });
},

// Brings the Settings switch and the composer button in line with the
// account's official mode. The switch only shows to people who can post
// official messages somewhere.
_syncOfficialMode() {
  const row = document.getElementById('official-mode-setting');
  if (row) {
    const perms = [...(this.user?.permissions || []), ...(this.user?.globalPermissions || [])];
    const can = !!(this.user?.isAdmin || perms.includes('*') || perms.includes('highlight_messages'));
    row.style.display = can ? '' : 'none';
  }
  const box = document.getElementById('official-mode-toggle');
  if (box) box.checked = !!this.user?.officialMode;
  this._setHighlightArmed(this._highlightDefault());
},

// Whether the official mark lets two messages from the same person share a
// group. An official message always shows who said it (the badge) and does
// not swallow the next one either.
_highlightGroups(msg, prevMsg) {
  return !msg.highlight && !prevMsg.highlight;
},

_highlightColor(h) {
  return this._safeColor(h && h.color, 'var(--accent)');
},

_highlightBadgeHtml(h) {
  const role = { name: h.role || '', color: h.color, color2: h.color2, color_shimmer: h.shimmer };
  const label = h.role ? this._roleNameHtml(role, h.role) : this._escapeHtml(t('app.messages.official'));
  const title = h.role ? t('app.messages.official_as', { role: h.role }) : t('app.messages.official');
  return `<span class="msg-highlight-badge" title="${this._escapeHtml(title)}">📣 ${label}</span>`;
},

// Adds, updates or removes the mark on a rendered message.
_applyMessageHighlight(el, h) {
  el.querySelectorAll(':scope .msg-highlight-badge').forEach(b => b.remove());
  if (!h) {
    el.classList.remove('message-highlighted');
    el.style.removeProperty('--hl-color');
    delete el.dataset.highlighted;
    return;
  }
  el.classList.add('message-highlighted');
  el.style.setProperty('--hl-color', this._highlightColor(h));
  el.dataset.highlighted = '1';
  const time = el.querySelector('.message-header .message-time');
  if (time) time.insertAdjacentHTML('beforebegin', this._highlightBadgeHtml(h));
  else el.querySelector('.message-content')?.insertAdjacentHTML('afterbegin', this._highlightBadgeHtml(h) + ' ');
},

};

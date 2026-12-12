// What is left of the server bar: the bounce of this server's icon when it is
// clicked, and the channel code settings modal (who sees the code and how it
// rotates). The list of other servers and its sync left on 12/12/2026.

export default {

_setupServerBar() {
  document.getElementById('home-server').addEventListener('click', () => {
    // Already home: pulse the icon for fun
    const el = document.getElementById('home-server');
    el.classList.add('bounce');
    setTimeout(() => el.classList.remove('bounce'), 400);
  });

  // ── Channel Code Settings Modal ─────────────────────
  document.getElementById('channel-code-settings-btn')?.addEventListener('click', () => {
    if (!this.currentChannel) return;
    const channel = this.channels.find(c => c.code === this.currentChannel);
    if (!channel || channel.is_dm) return;
    if (!this.user.isAdmin && !channel.canManageSettings) return; // (#5467) per channel, not "anywhere"

    document.getElementById('code-settings-channel-name').textContent = `# ${channel.name}`;
    document.getElementById('code-visibility-select').value = channel.code_visibility || 'public';
    document.getElementById('code-mode-select').value = channel.code_mode || 'static';
    document.getElementById('code-rotation-type-select').value = channel.code_rotation_type || 'time';
    document.getElementById('code-rotation-interval').value = channel.code_rotation_interval || 60;

    this._toggleCodeRotationFields();
    document.getElementById('code-settings-modal').style.display = 'flex';
  });

  document.getElementById('code-mode-select')?.addEventListener('change', () => this._toggleCodeRotationFields());
  document.getElementById('code-rotation-type-select')?.addEventListener('change', () => {
    const type = document.getElementById('code-rotation-type-select').value;
    const label = document.getElementById('rotation-interval-label');
    if (label) label.textContent = type === 'time' ? t('modals.code_settings.interval_label') : t('modals.code_settings.rotate_after_joins');
  });

  document.getElementById('code-settings-cancel-btn')?.addEventListener('click', () => {
    document.getElementById('code-settings-modal').style.display = 'none';
  });

  document.getElementById('code-settings-modal')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) e.currentTarget.style.display = 'none';
  });

  document.getElementById('code-settings-save-btn')?.addEventListener('click', () => {
    const channel = this.channels.find(c => c.code === this.currentChannel);
    if (!channel) return;

    this.socket.emit('update-channel-code-settings', {
      channelId: channel.id,
      code_visibility: document.getElementById('code-visibility-select').value,
      code_mode: document.getElementById('code-mode-select').value,
      code_rotation_type: document.getElementById('code-rotation-type-select').value,
      code_rotation_interval: parseInt(document.getElementById('code-rotation-interval').value) || 60
    });

    document.getElementById('code-settings-modal').style.display = 'none';
  });

  document.getElementById('code-rotate-now-btn')?.addEventListener('click', async () => {
    const channel = this.channels.find(c => c.code === this.currentChannel);
    if (!channel) return;

    if (!await this._confirm(t('confirm.rotate_channel_code'))) return;
    this.socket.emit('rotate-channel-code', { channelId: channel.id });
    document.getElementById('code-settings-modal').style.display = 'none';
  });
},

_toggleCodeRotationFields() {
  const isDynamic = document.getElementById('code-mode-select').value === 'dynamic';
  document.getElementById('rotation-type-group').style.display = isDynamic ? '' : 'none';
  document.getElementById('rotation-interval-group').style.display = isDynamic ? '' : 'none';
  // Update interval label based on rotation type
  const type = document.getElementById('code-rotation-type-select').value;
  const label = document.getElementById('rotation-interval-label');
  if (label) label.textContent = type === 'time' ? t('modals.code_settings.interval_label') : t('modals.code_settings.rotate_after_joins');
},

};

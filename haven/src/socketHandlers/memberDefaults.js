'use strict';

// Defaults for new members (#5739): the admin's controls. (CV Chat: sin la entrega de los valores de la cuenta, que
// eran el tema y los efectos de Haven, que no existen mas desde el 4/12/2026; los del dispositivo los aplica la app)

const memberDefaults = require('../memberDefaults');
const { createSettingEffects } = require('./settingEffects');

module.exports = function register(socket, ctx) {
  const { io, db, userHasPermission, automod, emitOnlineUsers, onReferrerPolicyChange, logAudit } = ctx;
  const { emitSettingChanged, auditSettingChange } = ctx.settingEffects
    || createSettingEffects({ io, automod, channelUsers: ctx.state?.channelUsers || new Map(), emitOnlineUsers, onReferrerPolicyChange, logAudit });

  // Same gate as the rest of the server settings. Any error denies.
  const canManage = () => {
    try {
      return !!(socket.user && (socket.user.isAdmin || userHasPermission(socket.user.id, 'manage_server')));
    } catch (err) {
      console.warn('[member-defaults] permission check failed:', err.message);
      return false;
    }
  };

  const saved = (value, message) => {
    emitSettingChanged(memberDefaults.SETTING_KEY, value);
    auditSettingChange(socket.user, memberDefaults.SETTING_KEY, value);
    socket.emit('toast', { message, type: 'success' });
  };

  socket.on('set-member-defaults', (data) => {
    if (!canManage()) return socket.emit('error-msg', 'Only admins can change server settings');
    if (!data || typeof data !== 'object') return;
    const value = memberDefaults.saveDefaults(db, data.settings);
    if (!value) return socket.emit('error-msg', 'Pick at least one setting to share');
    saved(value, 'Defaults for new members saved');
  });

  socket.on('clear-member-defaults', () => {
    if (!canManage()) return socket.emit('error-msg', 'Only admins can change server settings');
    saved(memberDefaults.clearDefaults(db), 'Defaults for new members cleared');
  });

  socket.on('push-member-defaults', () => {
    if (!canManage()) return socket.emit('error-msg', 'Only admins can change server settings');
    const value = memberDefaults.bumpDefaults(db);
    if (!value) return socket.emit('error-msg', 'Save some defaults first');
    saved(value, 'Sent to everyone. Settings people picked themselves stay as they are');
  });

};

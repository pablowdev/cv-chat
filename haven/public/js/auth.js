// ── Auth Page Logic (with theme support + i18n) ───────────────────────────

(async function () {
  // Preserve invite param across login/register so vanity invite links work for new users
  const _urlParams = new URLSearchParams(window.location.search);
  let _pendingInvite = _urlParams.get('invite') || sessionStorage.getItem('haven_pending_invite') || '';
  if (_pendingInvite) sessionStorage.setItem('haven_pending_invite', _pendingInvite);
  // Preserve channel/message deep-link params (?channel=CODE&message=ID) too
  const _pendingChannel = _urlParams.get('channel') || sessionStorage.getItem('haven_pending_channel') || '';
  const _pendingMessage = _urlParams.get('message') || sessionStorage.getItem('haven_pending_message') || '';
  if (_pendingChannel) sessionStorage.setItem('haven_pending_channel', _pendingChannel);
  if (_pendingMessage) sessionStorage.setItem('haven_pending_message', _pendingMessage);

  function _buildAppUrl() {
    const _appQuery = (() => {
      const parts = [];
      if (_pendingInvite) parts.push('invite=' + encodeURIComponent(_pendingInvite));
      if (_pendingChannel) parts.push('channel=' + encodeURIComponent(_pendingChannel));
      if (_pendingMessage) parts.push('message=' + encodeURIComponent(_pendingMessage));
      return parts.length ? '?' + parts.join('&') : '';
    })();
    return '/app' + _appQuery;
  }
  let _appUrl = _buildAppUrl();

  // If already logged in, redirect to app
  if (localStorage.getItem('haven_token')) {
    window.location.href = _appUrl;
    return;
  }

  // Initialise translations before rendering any UI text
  await window.i18n.init();

  // Opens the app after a password sign-in, with the key that unlocks the
  // encrypted-DM backup.
  async function enterApp(password) {
    sessionStorage.setItem('haven_e2e_wrap', await deriveE2EWrappingKey(password));
    window.location.href = _appUrl;
  }

  // ── E2E wrapping key derivation (mirrors HavenE2E.deriveWrappingKey) ───
  async function deriveE2EWrappingKey(password) {
    const enc = new TextEncoder();
    const raw = await crypto.subtle.importKey(
      'raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('haven-e2e-wrapping-v3'), iterations: 210_000 },
      raw, 256
    );
    return Array.from(new Uint8Array(bits)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  // ── Language switcher ─────────────────────────────────
  const langSelect = document.getElementById('auth-lang-select');
  if (langSelect) {
    langSelect.value = window.i18n.preference;
    window.i18n.buildLocalePicker(langSelect);
    langSelect.addEventListener('change', e => window.i18n.setLocale(e.target.value));
  }

  // (CV Chat: aca se pedia la version del servidor para mostrarla abajo de la tarjeta; CV Chat no la mostraba (la escondia
  // tools/puente/web/login.css) y desde el 18/12/2026 la pagina no la tiene)

  // The login page's look (#5819), from Settings > Branding: the server icon
  // as a logo, the banner as the background, a message, and the admin's CSS.
  // Adding ?nocss to the address skips the CSS, for when a style has hidden
  // the form. The CSS goes in as text, never markup, so it cannot add tags.
  function applyLoginBranding(d) {
    const skipCss = new URLSearchParams(location.search).has('nocss');
    const logo = document.getElementById('auth-server-logo');
    if (logo && d.login_logo) { logo.src = d.login_logo; logo.hidden = false; }
    const msg = document.getElementById('auth-login-message');
    if (msg && d.login_message) { msg.textContent = d.login_message; msg.hidden = false; }
    if (d.login_background && /^\/uploads\//.test(d.login_background)) {
      document.body.classList.add('auth-has-background');
      document.body.style.setProperty('--auth-background', `url("${d.login_background.replace(/["\\]/g, '')}")`);
    }
    if (d.login_css && !skipCss) {
      const style = document.createElement('style');
      style.id = 'login-custom-css';
      style.textContent = d.login_css;
      document.head.appendChild(style);
    }
  }

  // The login page's public config: its branding, the tab icon and the server's own terms.
  // (CV Chat: aca tambien se ponia el titulo de entrar de la administracion, server_title, abajo del logo; CV Chat lo
  // escondia (tools/puente/web/login.css) y desde el 18/12/2026 la pagina no lo tiene)
  fetch('/api/public-config').then(r => r.json()).then(async d => {
    applyLoginBranding(d);
    // (CV Chat: the tab title is the app's name, "CV Chat" (auth.page_title); the original set "Haven: <server>" here)
    // CV Chat: con el icono propio de la pestaña (/puente/icono-..., instalable.js) no se pone el del servidor (pesa
    // mucho y login.js lo volvia a cambiar), como en la app (app-branding.js)
    const iconoCv = document.querySelector('link[rel="icon"]');
    if (d.server_icon && !(iconoCv && (iconoCv.getAttribute('href') || '').indexOf('/puente/icono-') === 0)) {
      let link = document.querySelector('link[rel="icon"]');
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.removeAttribute('type');
      link.href = d.server_icon;
    }
    const terminos = (window.i18n.locale === 'en' && d.custom_tos_en) || d.custom_tos;
    if (terminos) {
      const section = document.getElementById('custom-tos-section');
      const content = document.getElementById('custom-tos-content');
      if (section && content) {
        // Render as plain text with paragraph breaks
        content.innerHTML = terminos.split(/\n\n+/).map(p =>
          '<p>' + p.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br>') + '</p>'
        ).join('');
        section.style.display = 'block';
      }
    }
  }).catch((err) => { console.warn('[Auth] could not load the public config', err); });

  // ── EULA ─────────────────────────────────────────────
  const ageCheckbox  = document.getElementById('age-checkbox');
  const eulaCheckbox = document.getElementById('eula-checkbox');
  const eulaModal = document.getElementById('eula-modal');
  const eulaLink = document.getElementById('eula-link');
  const eulaAcceptBtn = document.getElementById('eula-accept-btn');
  const eulaDeclineBtn = document.getElementById('eula-decline-btn');
  const eulaNotice = document.getElementById('eula-notice');

  // Restore EULA acceptance from localStorage (v2.0 requires re-acceptance)
  if (localStorage.getItem('haven_eula_accepted') === '2.0') {
    eulaCheckbox.checked = true;
    ageCheckbox.checked  = true;
  }

  eulaLink.addEventListener('click', (e) => {
    e.preventDefault();
    eulaModal.style.display = 'flex';
  });

  // The login consent note links to the same Terms popup. Its anchor is injected
  // via data-i18n-html and re-created on every language change, so bind it by
  // delegation instead of a direct reference a re-render would orphan.
  document.addEventListener('click', (e) => {
    if (e.target.closest?.('#login-tos-link')) {
      e.preventDefault();
      eulaModal.style.display = 'flex';
    }
  });

  eulaAcceptBtn.addEventListener('click', () => {
    eulaCheckbox.checked = true;
    ageCheckbox.checked  = true;
    localStorage.setItem('haven_eula_accepted', '2.0');
    eulaModal.style.display = 'none';
  });

  eulaDeclineBtn.addEventListener('click', () => {
    eulaCheckbox.checked = false;
    ageCheckbox.checked  = false;
    localStorage.removeItem('haven_eula_accepted');
    eulaModal.style.display = 'none';
  });

  eulaModal.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) eulaModal.style.display = 'none';
  });

  function checkEula() {
    if (!ageCheckbox.checked) {
      showError(t('auth.errors.must_be_18'));
      return false;
    }
    if (!eulaCheckbox.checked) {
      showError(t('auth.errors.must_accept_tos'));
      return false;
    }
    return true;
  }

  // ── Tab switching ─────────────────────────────────────
  const tabs = document.querySelectorAll('.auth-tab');
  const loginForm = document.getElementById('login-form');
  const registerForm = document.getElementById('register-form');
  const totpForm = document.getElementById('totp-form');
  const forcedChangeForm = document.getElementById('forced-change-form');
  const banAppealForm = document.getElementById('ban-appeal-form');
  const errorEl = document.getElementById('auth-error');

  // Pending TOTP challenge state (set after successful password auth)
  let _pendingChallenge = null; // { challengeToken, password }
  // Pending forced password change after admin reset (#5300).
  // Holds the temp-pw session token + the password the user typed (which
  // was the temp password). Cleared once the change-password flow completes.
  let _pendingForcedChange = null; // { token, user, originalPassword }
  // Pending ban appeal (#5457): the credentials the user just proved with a
  // successful password check, reused to authenticate the appeal submission.
  let _pendingBanAppeal = null; // { username, password }

  function showTotpForm() {
    loginForm.style.display = 'none';
    registerForm.style.display = 'none';
    totpForm.style.display = 'flex';
    document.querySelector('.auth-tabs').style.display = 'none';
    document.getElementById('totp-code').value = '';
    document.getElementById('totp-code').focus();
    hideError();
  }

  function hideTotpForm() {
    totpForm.style.display = 'none';
    loginForm.style.display = 'flex';
    document.querySelector('.auth-tabs').style.display = 'flex';
    _pendingChallenge = null;
    hideError();
  }

  function showForcedChangeForm() {
    loginForm.style.display = 'none';
    registerForm.style.display = 'none';
    totpForm.style.display = 'none';
    forcedChangeForm.style.display = 'flex';
    document.querySelector('.auth-tabs').style.display = 'none';
    document.getElementById('forced-new-password').value = '';
    document.getElementById('forced-confirm-password').value = '';
    document.getElementById('forced-old-password').value = '';
    document.getElementById('forced-change-recall').open = false;
    document.getElementById('forced-new-password').focus();
    hideError();
  }

  // (#5457) Shown when login is rejected because the account is banned. The
  // reason came back from the server only after the password was verified.
  function showBanAppeal(username, password, reason) {
    _pendingBanAppeal = { username, password };
    loginForm.style.display = 'none';
    registerForm.style.display = 'none';
    totpForm.style.display = 'none';
    forcedChangeForm.style.display = 'none';
    document.getElementById('recover-form').style.display = 'none';
    banAppealForm.style.display = 'flex';
    document.querySelector('.auth-tabs').style.display = 'none';
    const reasonEl = document.getElementById('ban-appeal-reason');
    if (reasonEl) {
      reasonEl.textContent = reason
        ? `${t('auth.ban_appeal.reason_prefix')} ${reason}`
        : t('auth.ban_appeal.no_reason');
    }
    document.getElementById('ban-appeal-text').value = '';
    errorEl.style.color = '';
    document.getElementById('ban-appeal-text').focus();
    hideError();
  }

  // function to swap the active tab and form
  function showTab(target) {
    tabs.forEach(t => {
      t.classList.toggle('active', t.dataset.tab === target);
    });

    loginForm.style.display = target === 'login' ? 'flex' : 'none';
    registerForm.style.display = target === 'register' ? 'flex' : 'none';
    totpForm.style.display = 'none';
    document.getElementById('recover-form').style.display = 'none';
    // The age / ToS checkboxes are only for creating an account, so they show on
    // the register tab and stay hidden on login (where the consent note
    // under the button covers re-affirmation). The guest flow re-shows them.
    if (eulaNotice) eulaNotice.style.display = (target === 'login') ? 'none' : '';
    hideError();
  }

  // listen for clicks on the login tabs to swap the tab and form
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      showTab(tab.dataset.tab);
    });
  });

  // Switch to registration page if an invite link is detected.
  if (_pendingInvite) {
    showTab('register');
  }

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.classList.remove('cv-ok');
    errorEl.style.color = '';
    errorEl.style.display = 'block';
  }

  // CV Chat: un "listo" (contraseña cambiada, apelación enviada) va como los avisos de CV (cv-chat.css, .auth-error.cv-ok),
  // no con letra verde adentro del recuadro rojo de los errores (el dueño, 18/12/2026: "carteles verdes de haven")
  function showOk(msg) {
    showError(msg);
    errorEl.classList.add('cv-ok');
  }

  function hideError() {
    errorEl.style.display = 'none';
  }

  // CV Chat: lo que contesta el servidor al entrar o al crear la cuenta, dicho por la pagina en su idioma. El servidor
  // manda el texto en ingles (tambien lo leen las paginas propias de los juegos) y, ademas, un codigo; hasta el
  // 21/12/2026 aca salia tal cual, en ingles
  const SERVER_ERRORS = {
    name_length: 'auth.guest.errors.name_length',
    name_chars: 'auth.guest.errors.name_chars',
    name_unusable: 'auth.errors.name_unusable',
    username_unavailable: 'auth.errors.name_taken',
    password_length: 'auth.errors.password_length',
    password_has_name: 'auth.errors.password_has_name',
    invalid_credentials: 'auth.errors.invalid_credentials',
    too_many: 'auth.guest.errors.too_many',
  };
  function serverErrorText(status, data) {
    const code = status === 429 ? 'too_many' : data && data.code;
    return typeof code === 'string' && Object.prototype.hasOwnProperty.call(SERVER_ERRORS, code) ? t(SERVER_ERRORS[code]) : '';
  }

  // ── Admin Recovery ────────────────────────────────────
  document.getElementById('admin-recover-show').addEventListener('click', (e) => {
    e.preventDefault();
    document.querySelector('.auth-recovery-links').style.display = 'none';
    document.getElementById('admin-recover-section').style.display = '';
  });

  document.addEventListener('click', async (e) => {
    if (e.target.id !== 'admin-recover-btn') return;
    hideError();
    const username = document.getElementById('login-username').value.trim();
    const password = document.getElementById('login-password').value;
    if (!username || !password) return showError(t('auth.errors.enter_admin_credentials'));
    const codeInput = document.getElementById('admin-recover-code');
    const code = codeInput ? codeInput.value.trim() : '';
    try {
      const res = await fetch('/api/auth/admin-recover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, ...(code ? { code } : {}) })
      });
      const data = await res.json();
      // An account with two-factor on asks for its code here too.
      if (data && data.needsCode && codeInput) {
        codeInput.style.display = '';
        codeInput.focus();
      }
      if (!res.ok) return showError(data.error || t('auth.errors.recovery_failed'));
      localStorage.setItem('haven_token', data.token);
      localStorage.setItem('haven_user', JSON.stringify(data.user));
      await enterApp(password);
    } catch {
      showError(t('auth.errors.connection_error'));
    }
  });

  // ── Forgot Password / Account Recovery ───────────────
  const recoverForm = document.getElementById('recover-form');

  function showRecoverForm() {
    loginForm.style.display = 'none';
    registerForm.style.display = 'none';
    totpForm.style.display = 'none';
    recoverForm.style.display = 'flex';
    document.querySelector('.auth-tabs').style.display = 'none';
    hideError();
  }

  function hideRecoverForm() {
    recoverForm.style.display = 'none';
    loginForm.style.display = 'flex';
    document.querySelector('.auth-tabs').style.display = 'flex';
    const recoveryLinks = document.querySelector('.auth-recovery-links');
    if (recoveryLinks) recoveryLinks.style.display = '';
    hideError();
  }

  document.getElementById('forgot-password-show').addEventListener('click', (e) => {
    e.preventDefault();
    showRecoverForm();
  });

  document.getElementById('recover-back-btn').addEventListener('click', (e) => {
    e.preventDefault();
    hideRecoverForm();
  });

  recoverForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideError();
    const username = document.getElementById('recover-username').value.trim();
    const code = document.getElementById('recover-code').value.trim().toUpperCase();
    const newPassword = document.getElementById('recover-new-password').value;
    const confirmPassword = document.getElementById('recover-confirm-password').value;
    if (!username || !code || !newPassword || !confirmPassword) return showError(t('auth.errors.all_fields_required'));
    if (newPassword.length < 8) return showError(t('auth.errors.password_too_short'));
    if (newPassword !== confirmPassword) return showError(t('auth.errors.passwords_no_match'));
    try {
      const res = await fetch('/api/auth/recover-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, code, newPassword })
      });
      const data = await res.json();
      if (!res.ok) return showError(data.error || t('auth.errors.recovery_failed'));
      // Success: go back to login with a success message
      hideRecoverForm();
      showOk(t('auth.errors.password_reset_success'));
      document.getElementById('login-username').value = username;
    } catch {
      showError(t('auth.errors.connection_error'));
    }
  });

  // ── Login ─────────────────────────────────────────────
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideError();
    // No EULA gate on login: an existing account already accepted at
    // registration (recorded server-side in eula_acceptances). The consent note
    // under the button covers re-affirmation of the current terms. The account-
    // creation flows (register / guest) still call checkEula().

    const username = document.getElementById('login-username').value.trim();
    const password = document.getElementById('login-password').value;

    if (!username || !password) return showError(t('auth.errors.fill_all_fields'));

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, eulaVersion: '2.0', ageVerified: true })
      });

      const data = await res.json();
      if (!res.ok) {
        // ── Banned: offer an appeal instead of a dead-end error (#5457) ──
        if (data.banned) {
          showBanAppeal(username, password, data.reason);
          return;
        }
        return showError(serverErrorText(res.status, data) || data.error || t('auth.errors.login_failed'));
      }

      // ── TOTP challenge ──
      if (data.requiresTOTP) {
        _pendingChallenge = { challengeToken: data.challengeToken, password };
        showTotpForm();
        return;
      }

      // ── Forced change-password after admin reset (#5300) ──
      if (data.mustChangePassword) {
        _pendingForcedChange = { token: data.token, user: data.user, originalPassword: password };
        showForcedChangeForm();
        return;
      }

      localStorage.setItem('haven_token', data.token);
      localStorage.setItem('haven_user', JSON.stringify(data.user));
      localStorage.setItem('haven_eula_accepted', '2.0');
      // The E2E key is derived here, client-side, and never sent anywhere.
      await enterApp(password);
    } catch (err) {
      showError(t('auth.errors.connection_error'));
    }
  });

  // ── Ban appeal submit (#5457) ─────────────────────────
  banAppealForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideError();
    if (!_pendingBanAppeal) return showError(t('auth.errors.session_expired'));
    const appeal = document.getElementById('ban-appeal-text').value.trim();
    if (!appeal) return showError(t('auth.ban_appeal.errors.empty'));
    try {
      const res = await fetch('/api/auth/ban-appeal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: _pendingBanAppeal.username,
          password: _pendingBanAppeal.password,
          appeal
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showError(data.error || t('auth.ban_appeal.errors.failed'));
      _pendingBanAppeal = null;
      document.getElementById('ban-appeal-text').value = '';
      document.getElementById('ban-appeal-text').disabled = true;
      showOk(t('auth.ban_appeal.submitted'));
    } catch (err) {
      showError(t('auth.errors.connection_error'));
    }
  });

  document.getElementById('ban-appeal-back-btn').addEventListener('click', (e) => {
    e.preventDefault();
    _pendingBanAppeal = null;
    banAppealForm.style.display = 'none';
    document.getElementById('ban-appeal-text').disabled = false;
    loginForm.style.display = 'flex';
    document.querySelector('.auth-tabs').style.display = 'flex';
    errorEl.style.color = '';
    hideError();
  });

  // ── TOTP verification ────────────────────────────────
  totpForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideError();
    if (!_pendingChallenge) return showError(t('auth.errors.session_expired'));

    const code = document.getElementById('totp-code').value.trim();
    if (!code) return showError(t('auth.errors.enter_auth_code'));

    try {
      const res = await fetch('/api/auth/totp/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeToken: _pendingChallenge.challengeToken, code })
      });

      const data = await res.json();
      if (!res.ok) return showError(data.error || t('auth.errors.verification_failed'));

      // ── Forced change-password after admin reset (#5300) ──
      if (data.mustChangePassword) {
        _pendingForcedChange = { token: data.token, user: data.user, originalPassword: _pendingChallenge.password };
        _pendingChallenge = null;
        showForcedChangeForm();
        return;
      }

      localStorage.setItem('haven_token', data.token);
      localStorage.setItem('haven_user', JSON.stringify(data.user));
      localStorage.setItem('haven_eula_accepted', '2.0');
      // The E2E key comes from the original password.
      const password = _pendingChallenge.password;
      _pendingChallenge = null;
      await enterApp(password);
    } catch (err) {
      showError(t('auth.errors.connection_error'));
    }
  });

  // Toggle between TOTP code and backup code mode
  const totpCodeInput = document.getElementById('totp-code');
  const backupToggle = document.getElementById('totp-use-backup');
  let _backupMode = false;
  if (backupToggle) {
    backupToggle.addEventListener('click', (e) => {
      e.preventDefault();
      _backupMode = !_backupMode;
      if (_backupMode) {
        totpCodeInput.placeholder = 'XXXX-XXXX';
        totpCodeInput.maxLength = 9;
        totpCodeInput.inputMode = 'text';
        totpCodeInput.removeAttribute('pattern');
        backupToggle.textContent = t('auth.totp.use_authenticator');
      } else {
        totpCodeInput.placeholder = '000000';
        totpCodeInput.maxLength = 6;
        totpCodeInput.inputMode = 'numeric';
        totpCodeInput.setAttribute('pattern', '[0-9]*');
        backupToggle.textContent = t('auth.totp.use_backup');
      }
      totpCodeInput.value = '';
      totpCodeInput.focus();
    });
  }

  // Back to login from TOTP form
  const totpBackBtn = document.getElementById('totp-back-btn');
  if (totpBackBtn) {
    totpBackBtn.addEventListener('click', (e) => {
      e.preventDefault();
      hideTotpForm();
    });
  }

  // ── Forced change-password after admin reset (#5300) ──
  // Two paths:
  //   • User remembers their original password, enters it in the recall
  //     section. Server clears the admin reset and the user signs in with
  //     their original password. We derive the E2E wrap key from THAT
  //     original password so existing DM history stays decryptable.
  //   • User just picks a new password. Server rotates password_hash.
  //     We derive a fresh E2E wrap key from the new password. Existing
  //     DM history is permanently unreadable on the client (warned about
  //     in the form copy).
  forcedChangeForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideError();
    if (!_pendingForcedChange) return showError(t('auth.errors.session_expired'));

    const newPw = document.getElementById('forced-new-password').value;
    const confirmPw = document.getElementById('forced-confirm-password').value;
    const oldPw = document.getElementById('forced-old-password').value;
    const useRecall = !!oldPw;

    if (!useRecall) {
      if (!newPw || newPw.length < 8) return showError(t('auth.forced_change.errors.too_short'));
      if (newPw !== confirmPw) return showError(t('auth.forced_change.errors.mismatch'));
    }

    try {
      const body = useRecall ? { oldPassword: oldPw }
                             : { newPassword: newPw };
      const res = await fetch('/api/auth/change-password-required', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${_pendingForcedChange.token}` },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === 'old_password_invalid') {
          return showError(t('auth.forced_change.errors.old_invalid'));
        }
        return showError(data.error || t('auth.errors.connection_error'));
      }

      // Derive wrap key from whichever password the account is now using.
      // preserved=true means password_hash was untouched, so the original
      // password remains the wrap key source. preserved=false means the
      // new password is now the wrap key source (DMs unrecoverable).
      const wrapSource = data.preserved ? oldPw : newPw;

      localStorage.setItem('haven_token', data.token);
      localStorage.setItem('haven_user', JSON.stringify(data.user));
      localStorage.setItem('haven_eula_accepted', '2.0');
      _pendingForcedChange = null;
      await enterApp(wrapSource);
    } catch (err) {
      showError(t('auth.errors.connection_error'));
    }
  });

  // ── Opt-in Turnstile CAPTCHA on registration ──────────
  // Rendered only when the server reports it enabled, on the register form
  // (the /register endpoint enforces the challenge server-side).
  let _captchaSiteKey = '';
  let _turnstileMain = null;

  function _loadTurnstileScript() {
    return new Promise((resolve, reject) => {
      if (window.turnstile) return resolve();
      let s = document.getElementById('cf-turnstile-script');
      if (s) { s.addEventListener('load', () => resolve()); s.addEventListener('error', () => reject(new Error('load failed'))); return; }
      s = document.createElement('script');
      s.id = 'cf-turnstile-script';
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true; s.defer = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('load failed'));
      document.head.appendChild(s);
    });
  }

  async function _initRegistrationCaptcha(siteKey) {
    _captchaSiteKey = siteKey;
    try { await _loadTurnstileScript(); } catch { return; }
    if (!window.turnstile) return;
    const mainBox = document.getElementById('reg-captcha');
    if (mainBox && _turnstileMain === null) {
      const g = document.getElementById('reg-captcha-group'); if (g) g.style.display = '';
      _turnstileMain = window.turnstile.render(mainBox, { sitekey: siteKey, theme: 'auto' });
    }
  }

  // null  = captcha not active (skip it);
  // ''    = active but the user hasn't solved it yet (block submit);
  // token = solved (send it).
  function _captchaTokenFor() {
    if (!_captchaSiteKey || !window.turnstile) return null;
    const id = _turnstileMain;
    if (id === null || id === undefined) return null;
    return window.turnstile.getResponse(id) || '';
  }
  function _resetCaptcha() {
    if (!window.turnstile) return;
    const id = _turnstileMain;
    if (id !== null && id !== undefined) { try { window.turnstile.reset(id); } catch { /* widget already removed */ } }
  }

  // ── Register ──────────────────────────────────────────
  // (#5344) If the server requires a registration token, reveal the
  // token field. Best-effort fetch: if it fails we just leave the
  // field hidden and the server will reject without the token.
  // field is also hidden if an invite link is used and is allowed to override the token requirement.
  async function _initRegistrationForm() {
    try {
      const r = await fetch('/api/auth/registration-info');
      if (!r.ok) return;
      const info = await r.json();
      if (info && info.requiresToken && (!_pendingInvite || !info.invitesBypassToken)) {
        const grp = document.getElementById('reg-token-group');
        const inp = document.getElementById('reg-token');
        if (grp) grp.style.display = '';
        if (inp) inp.required = true;
      }
      if (info && info.captchaEnabled && info.turnstileSiteKey) {
        _initRegistrationCaptcha(info.turnstileSiteKey);
      }
    } catch (err) { console.warn('[Auth] could not load registration info', err); }
  }
  _initRegistrationForm();

  registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideError();
    if (!checkEula()) return;

    const username = document.getElementById('reg-username').value.trim();
    const password = document.getElementById('reg-password').value;
    const confirm = document.getElementById('reg-confirm').value;
    const tokenInput = document.getElementById('reg-token');
    const registrationToken = tokenInput ? tokenInput.value.trim() : '';

    if (!username || !password || !confirm) return showError(t('auth.errors.fill_all_fields'));
    if (password !== confirm) return showError(t('auth.errors.passwords_no_match'));
    if (password.length < 8) return showError(t('auth.errors.password_too_short'));

    const captchaToken = _captchaTokenFor();
    if (captchaToken === '') return showError(t('auth.errors.captcha_incomplete'));

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, eulaVersion: '2.0', ageVerified: true, registrationToken, inviteCode: _pendingInvite, captchaToken: captchaToken || ''})
      });

      const data = await res.json();
      if (!res.ok) {
        _resetCaptcha();

        const error = data.error || t('auth.errors.registration_failed');

        // if registration error is due to an invalid invite link, display the invite error and show the registration key field if required.
        // This allows the user to attempt registration again, with the registration code, or a new invitation link.
        if (error.toLowerCase().includes('invite link')) {
          sessionStorage.removeItem('haven_pending_invite');
          _pendingInvite = '';

          const url = new URL(window.location.href);
          url.searchParams.delete('invite');
          window.history.replaceState({}, '', url.pathname + url.search + url.hash);
          _appUrl = _buildAppUrl();

          await _initRegistrationForm();
        }

        showError(serverErrorText(res.status, data) || error);
        return;
      }

      // Derive E2E wrapping key from password (client-side only, never sent to server)
      const e2eWrap = await deriveE2EWrappingKey(password);
      sessionStorage.setItem('haven_e2e_wrap', e2eWrap);

      localStorage.setItem('haven_token', data.token);
      localStorage.setItem('haven_user', JSON.stringify(data.user));
      localStorage.setItem('haven_eula_accepted', '2.0');
      window.location.href = _appUrl;
    } catch (err) {
      showError(t('auth.errors.connection_error'));
    }
  });

  // ── (#5381) Join as Guest ────────────────────────────────
  // Reveal the guest button only if the server has guests enabled.
  (async () => {
    try {
      const r = await fetch('/api/auth/guest-info');
      if (!r.ok) return;
      const info = await r.json();
      if (info && info.guestsEnabled) {
        const sec = document.getElementById('guest-login-section');
        if (sec) sec.style.display = '';
      }
    } catch (err) { console.warn('[Auth] could not check guest access', err); }
  })();

  const guestShowBtn = document.getElementById('guest-login-show-btn');
  const guestForm = document.getElementById('guest-form');
  const guestBackBtn = document.getElementById('guest-back-btn');
  // loginForm is already declared at the top of this IIFE (see line ~152).
  // Re-declaring with `const` here was a fatal SyntaxError that blanked the
  // entire login page (#5399 follow-up); reuse the outer binding.
  if (guestShowBtn && guestForm) {
    guestShowBtn.addEventListener('click', () => {
      hideError();
      if (loginForm) loginForm.style.display = 'none';
      if (registerForm) registerForm.style.display = 'none';
      guestForm.style.display = '';
      // Guest creation still requires consent (guest submit calls checkEula), so
      // the checkboxes hidden on the login tab must reappear here.
      if (eulaNotice) eulaNotice.style.display = '';
      const u = document.getElementById('guest-username');
      if (u) u.focus();
    });
  }
  if (guestBackBtn) {
    guestBackBtn.addEventListener('click', (e) => {
      e.preventDefault();
      hideError();
      if (guestForm) guestForm.style.display = 'none';
      if (loginForm) loginForm.style.display = '';
      if (eulaNotice) eulaNotice.style.display = 'none';
    });
  }
  // CV Chat: los rechazos que el servidor explica con un codigo (src/auth.js), con su texto en el idioma de la pagina, y el
  // de demasiados intentos por su estado (429); los demas, con el texto del servidor, como siempre. (Hasta el 18/12/2026
  // los traducia tools/puente/web/login.js por el texto en ingles.)
  const GUEST_ERRORS = {
    disabled: 'auth.guest.errors.disabled',
    name_required: 'auth.guest.errors.name_required',
    name_length: 'auth.guest.errors.name_length',
    name_chars: 'auth.guest.errors.name_chars',
    name_unusable: 'auth.guest.errors.name_unusable',
    name_member: 'auth.guest.errors.name_member',
    name_in_use: 'auth.guest.errors.name_in_use',
    accept: 'auth.guest.errors.accept',
    too_many: 'auth.guest.errors.too_many',
  };
  function guestErrorText(status, data) {
    const code = status === 429 ? 'too_many' : data && data.code;
    return typeof code === 'string' && Object.prototype.hasOwnProperty.call(GUEST_ERRORS, code) ? t(GUEST_ERRORS[code]) : '';
  }
  if (guestForm) {
    guestForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideError();
      if (!checkEula()) return;
      const username = document.getElementById('guest-username').value.trim();
      if (!username) return showError(t('auth.guest.errors.empty'));
      try {
        const res = await fetch('/api/auth/guest-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, eulaVersion: '2.0', ageVerified: true })
        });
        const data = await res.json();
        if (!res.ok) return showError(guestErrorText(res.status, data) || data.error || t('auth.guest.errors.failed'));
        // Guests have no password, so no E2E wrap key. DM tab is hidden
        // for them on the app side.
        localStorage.setItem('haven_token', data.token);
        localStorage.setItem('haven_user', JSON.stringify(data.user));
        localStorage.setItem('haven_eula_accepted', '2.0');
        sessionStorage.removeItem('haven_e2e_wrap');
        window.location.href = _appUrl;
      } catch {
        showError(t('auth.errors.connection_error'));
      }
    });
  }
})();

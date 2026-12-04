// Lo que tiene que estar antes de pintar: posicion de la pagina, interruptores, densidad, zoom y accesibilidad
(function() {
  // Disable browser scroll restoration. With body { overflow: hidden } the
  // app shouldn't ever be "scrolled" at the document level, but Android
  // Chrome can scroll the html element when the visual viewport changes
  // (URL bar / keyboard) and then persist that scroll across reloads.
  // That's what made the entire UI appear shifted up after a refresh in
  // issue #5285. Force-reset on every load.
  try { if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; } catch(e) { /* read-only in some embedded views: the reset below still runs */ }
  function resetDocScroll() {
    try {
      if (window.scrollY || window.scrollX) window.scrollTo(0, 0);
      if (document.documentElement) document.documentElement.scrollTop = 0;
      if (document.body) document.body.scrollTop = 0;
    } catch(e) { /* scroll reset is cosmetic */ }
  }
  resetDocScroll();
  window.addEventListener('load', resetDocScroll);
  window.addEventListener('pageshow', resetDocScroll);
  window.addEventListener('resize', resetDocScroll);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', resetDocScroll);
    window.visualViewport.addEventListener('scroll', resetDocScroll);
  }
  // Toggle style (sliders vs classic checkboxes). Applied before first paint
  // so on/off settings don't render as one shape and then swap to the other.
  // Sliders are the default, so only an explicit 'box' choice changes it.
  try {
    var _ts = localStorage.getItem('haven-toggle-style');
    document.documentElement.setAttribute('data-toggle-style', _ts === 'box' ? 'box' : 'switch');
  } catch (e) {
    document.documentElement.setAttribute('data-toggle-style', 'switch');
  }

  // Public density state is available before first paint. Layout plugins and
  // themes can react without reading Haven's private message geometry values.
  try {
    var _density = localStorage.getItem('haven-density');
    if (['compact', 'cozy', 'spacious'].indexOf(_density) < 0) _density = 'cozy';
    document.documentElement.setAttribute('data-density', _density);
    document.documentElement.setAttribute('data-haven-density', _density);
  } catch (e) {
    document.documentElement.setAttribute('data-density', 'cozy');
    document.documentElement.setAttribute('data-haven-density', 'cozy');
  }

 // Apply channel scroll behavior
  try {
    var _channelScroll = localStorage.getItem('haven-channel-scroll');
    if (['separate', 'combined'].indexOf(_channelScroll) < 0) _channelScroll = 'separate';
    document.documentElement.setAttribute('data-channel-scroll', _channelScroll);
  } catch (e) {
    document.documentElement.setAttribute('data-channel-scroll', 'separate');
  }

  // Apply the saved interface scale before first paint so the UI doesn't render
  // at 100% and then jump. Mirrors the slider logic in app-media.js and
  // migrates the retired 4-tier font-size setting.
  try {
    var _z = parseInt(localStorage.getItem('haven-zoom'), 10);
    if (!_z) {
      var _legacyZoom = { small: 85, normal: 100, large: 118, 'x-large': 138 };
      _z = _legacyZoom[localStorage.getItem('haven-fontsize')] || 100;
    }
    _z = Math.min(150, Math.max(70, _z));
    document.documentElement.style.setProperty('--ui-scale', _z + '%');
  } catch (e) { /* storage blocked: keep the 100% scale */ }

  // Accessibility options (Settings > Accessibility). Applied here, before
  // first paint, for the same reason as the zoom above: bigger text or a
  // calmer screen has to be there on the first frame, not arrive once
  // app.js has loaded. The settings page reads and applies through the same
  // two functions (window.HavenA11y), so there is one copy of the rules.
  //
  // Each option is a data- attribute on <html> that the CSS keys off. Reduce
  // motion is the exception: its pick (system / on / off) is an attribute,
  // and the result, after asking the OS when the pick is "system", is the
  // one class every motion rule checks, html.reduce-motion.
  var A11Y_CHOICES = {
    lineSpacing: ['normal', 'relaxed', 'loose'],
    letterSpacing: ['normal', 'wide'],
    font: ['theme', 'system', 'hyperlegible', 'dyslexic'],
    motion: ['system', 'on', 'off'],
    emoji: ['system', 'twemoji']
  };
  function _a11yPick(value, list) { return list.indexOf(value) >= 0 ? value : list[0]; }
  function _readA11y(storage) {
    var get = function(key) {
      try { return storage ? storage.getItem(key) : null; } catch (e) { return null; }
    };
    var size = parseInt(get('haven-text-size'), 10);
    return {
      textSize: size ? Math.min(200, Math.max(80, size)) : 100,
      lineSpacing: _a11yPick(get('haven-line-spacing'), A11Y_CHOICES.lineSpacing),
      letterSpacing: _a11yPick(get('haven-letter-spacing'), A11Y_CHOICES.letterSpacing),
      font: _a11yPick(get('haven-readable-font'), A11Y_CHOICES.font),
      emoji: _a11yPick(get('haven-emoji-style'), A11Y_CHOICES.emoji),
      highContrast: get('haven-contrast') === 'high',
      motion: _a11yPick(get('haven-reduce-motion'), A11Y_CHOICES.motion),
      underlineLinks: get('haven-underline-links') === '1',
      largeTargets: get('haven-large-targets') === '1'
    };
  }
  var _motionQuery = null;
  try { _motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null; } catch (e) { /* no media queries: treat the OS as not asking */ }
  var _a11yState = null;
  function _applyA11y(prefs) {
    var root = document.documentElement;
    root.style.setProperty('--msg-text-scale', String(prefs.textSize / 100));
    root.setAttribute('data-text-size', String(prefs.textSize));
    root.setAttribute('data-line-spacing', prefs.lineSpacing);
    root.setAttribute('data-letter-spacing', prefs.letterSpacing);
    root.setAttribute('data-readable-font', prefs.font);
    root.setAttribute('data-emoji-style', prefs.emoji);
    root.setAttribute('data-contrast', prefs.highContrast ? 'high' : 'normal');
    root.setAttribute('data-reduce-motion', prefs.motion);
    root.setAttribute('data-underline-links', prefs.underlineLinks ? 'on' : 'off');
    root.setAttribute('data-large-targets', prefs.largeTargets ? 'on' : 'off');
    var reduce = prefs.motion === 'on' || (prefs.motion === 'system' && !!(_motionQuery && _motionQuery.matches));
    var was = _a11yState ? _a11yState.reduce : null;
    if (reduce) root.classList.add('reduce-motion');
    else if (root.classList.remove) root.classList.remove('reduce-motion');
    _a11yState = { prefs: prefs, reduce: reduce };
    // Theme effects, animated pictures and the like are JavaScript, so they
    // hear about a change instead of reading the class on their own schedule.
    if (was !== null && was !== reduce && typeof CustomEvent === 'function') {
      document.dispatchEvent(new CustomEvent('haven:reduce-motion-change', { detail: { reduce: reduce } }));
    }
    return reduce;
  }
  window.HavenA11y = {
    read: function() {
      var storage = null;
      try { storage = typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { /* blocked: every option at its default */ }
      return _readA11y(storage);
    },
    apply: _applyA11y,
    reducedMotion: function() { return !!(_a11yState && _a11yState.reduce); }
  };
  try { _applyA11y(window.HavenA11y.read()); } catch (e) { /* the page still renders with the theme's own settings */ }
  // "Follow system" keeps following it while the page is open.
  if (_motionQuery) {
    var _onMotionQuery = function() { if (_a11yState) _applyA11y(_a11yState.prefs); };
    if (_motionQuery.addEventListener) _motionQuery.addEventListener('change', _onMotionQuery);
    else if (_motionQuery.addListener) _motionQuery.addListener(_onMotionQuery);
  }

  // CV Chat: sin los temas de Haven (4/12/2026): ni temas de archivo, ni los de Haven, ni efectos, ni colores propios,
  // ni el modo seguro de temas y complementos. La base de los colores es la de Haven ("haven", style-themes.css) y
  // los temas son los de CV Chat (cv-temas.js).
  document.documentElement.setAttribute('data-theme', 'haven');
})();

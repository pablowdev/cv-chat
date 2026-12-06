// Keeps the chat feed still while it changes height.
//
// Messages grow after they are drawn: link preview cards arrive, video
// embeds open, encrypted pictures decrypt, role colors and reactions fill in.
// The message list turns off the browser's own scroll anchoring (it fought
// the hand-made corrections for loading older history), so every one of those
// pushed the feed under the reader. Pictures had their own fix in the lazy
// loader; everything else jumped.
//
// This watches every message for a change in height. Someone reading the
// newest messages stays at the bottom. Anyone else keeps the message they
// are looking at in the same place: on each scroll the top visible message
// and where it sits are noted, and when anything above it grows or shrinks
// the scroll moves by exactly that much. The correction runs after layout and
// before the next paint, so nothing visibly moves.
//
// "At the bottom" goes by where the feed was just before the change, not
// only by the coupling flag. The flag is set from scroll events, and some
// moves never send one (a jump to a message already on screen), so a reader
// looking at the newest message could have a reaction or a picture push it
// out of view. Threads, forum topics and the DM window get the same rule.

// How close to the end counts as reading the newest messages.
const FEED_STICK_PX = 40;

// CV Chat: how far up a reader has to scroll for the feed to stay where they
// are reading (_setupReadingPlace).
const AWAY_PX = 80;

export default {

// Brings a message to the middle of its list: a reply's original, a quote's
// source. The jump is instant. A smooth scroll was cancelled the moment the
// feed corrected for a picture or preview growing above it on the way, so
// it stopped partway and took two or three clicks to arrive. Afterwards the
// message is kept in the middle while what is around it finishes loading,
// until the reader scrolls themselves.
_scrollToMessage(el) {
  if (!el || !el.isConnected) return;
  const sc = el.closest('#messages, #thread-messages, #dm-pip-messages') || el.parentElement;
  // A message taller than the list (a big picture, a grid of them) lines up
  // its top instead, so its name and the start of the picture show.
  const block = () => (sc && el.getBoundingClientRect().height > sc.clientHeight * 0.9 ? 'start' : 'center');
  el.scrollIntoView({ block: block() });
  if (!sc) return;
  if (this._jumpSettle) this._jumpSettle();
  const until = performance.now() + 1500;
  let done = false;
  const stop = () => {
    if (done) return;
    done = true;
    for (const ev of ['wheel', 'touchstart', 'keydown', 'mousedown']) sc.removeEventListener(ev, stop, true);
    if (this._jumpSettle === stop) this._jumpSettle = null;
  };
  for (const ev of ['wheel', 'touchstart', 'keydown', 'mousedown']) sc.addEventListener(ev, stop, { capture: true, passive: true });
  this._jumpSettle = stop;
  const tick = (now) => {
    if (done) return;
    if (!el.isConnected || now > until) { stop(); return; }
    const r = el.getBoundingClientRect();
    const box = sc.getBoundingClientRect();
    const mode = block();
    const off = mode === 'start' ? r.top - box.top : (r.top + r.height / 2) - (box.top + box.height / 2);
    if (Math.abs(off) > box.height * 0.25) el.scrollIntoView({ block: mode });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
},

// Whether a box stays at its end through a change in height. gapBefore is
// how far from the end it was just before the change. A chat box is read
// from the bottom up; a blog topic opens at its top, so there the reader
// has to have scrolled down to the end themselves.
_feedShouldStick({ live, coupled, gapBefore, startsAtEnd, scrolled }) {
  if (!live) return false;
  if (coupled) return true;
  return gapBefore <= FEED_STICK_PX && (startsAtEnd || scrolled);
},

// How far from its end a box was before its content grew by `grew`. Two
// readings: the scroll position as it is now, and as it was last seen.
// Something may have moved the scroll since (the picture loader holding its
// place), or the browser may have clamped it without saying so. The larger
// of the two is used, so a doubtful case keeps the reader where they are.
_feedGapBefore(sc, grew, lastTop) {
  const height = sc.scrollHeight - grew;
  const now = height - sc.scrollTop - sc.clientHeight;
  const seen = typeof lastTop === 'number' ? height - lastTop - sc.clientHeight : now;
  return Math.max(now, seen);
},

// The main feed shows its newest message, whatever the coupling flag says.
// The flag only changes on scroll events, so a jump to a message already on
// screen, or a scroll the browser never reported, can leave it stale.
_feedAtEnd() {
  const sc = document.getElementById('messages');
  if (!sc || this._noMoreFuture === false || this._isForumFeed?.()) return false;
  return sc.scrollHeight - sc.scrollTop - sc.clientHeight <= FEED_STICK_PX;
},

// CV Chat: the message being read. The first one that starts inside the box:
// the one at the top, cut by the edge, can barely be seen, and when something
// in it grew (a picture finishing, a preview, a video) it pushed down exactly
// what was being read. If none starts inside (one very tall message fills the
// box), the one that shows. The picture loader notes the same one
// (app-media.js, _lazyRecordAnchor), so their corrections never add up.
_feedReadingEl(sc) {
  const top = sc.getBoundingClientRect().top, bottom = top + sc.clientHeight;
  let first = null;
  for (const el of sc.querySelectorAll(':scope > [data-msg-id]')) {
    const r = el.getBoundingClientRect();
    if (r.height <= 0 || r.bottom <= top + 1) continue;
    if (!first) first = el;
    if (r.top >= top - 1) return r.top < bottom ? el : first;
  }
  return first;
},

// CV Chat: the "new messages" line stays where opening the channel put it.
// _renderMessages brings the line into view, but when the new messages fit
// on the screen the feed is also "at the bottom", and every picture or
// preview that finished loading under it stuck the feed to the bottom again,
// until the line was gone above the top. While the line is held, nothing
// couples the feed to the bottom (the scroll listener, the feed anchor, a new
// message), and the anchor and the picture loader keep the line still. It is
// let go when the reader scrolls, touches, clicks or types, when the line is
// gone (another channel, a new drawing), or after 12 seconds.
_pinNewDivider(el) {
  const sc = document.getElementById('messages');
  if (!el || !sc || !sc.contains(el) || sc.clientHeight <= 0) return;
  this._newDivider = { el, top: el.getBoundingClientRect().top, st: sc.scrollTop, until: Date.now() + 12000 };
  this._lazyRecordAnchor?.(sc);
},

// The held line, or null (letting it go when its time is up or it is gone).
_newDividerPinned() {
  const p = this._newDivider;
  if (!p) return null;
  const sc = document.getElementById('messages');
  if (!sc || !p.el.isConnected || !sc.contains(p.el) || Date.now() > p.until) { this._releaseNewDivider(); return null; }
  return p.el;
},

_releaseNewDivider() {
  if (!this._newDivider) return;
  this._newDivider = null;
  // Coupled again only if the feed really is at its end now.
  const sc = document.getElementById('messages');
  if (sc) this._coupledToBottom = this._noMoreFuture !== false && sc.scrollHeight - sc.clientHeight - sc.scrollTop < 200;
},

// CV Chat: someone who scrolled up to read stays where they are reading.
// Haven took the feed down to its end on its own: when a message came in
// while it was "near" the end, when pictures finished loading, and when the
// channel was drawn again after a reconnect. Once the reader has scrolled up
// by more than AWAY_PX themselves (a finger, the wheel, the scroll bar or the
// keys), the message being read stays put. The feed goes to the end with the
// jump button, when sending a message, when switching channels, or when the
// reader scrolls back down. (It was a layer over Haven in tools/puente/web/aviso.js.)
_setupReadingPlace() {
  const sc = document.getElementById('messages');
  if (!sc || this._readingPlace) return;
  const R = this._readingPlace = { away: false, code: null, id: null, top: 0, touching: false, gestureUntil: 0, allowUntil: 0, lastDraw: 0, restoringUntil: 0 };
  const dist = () => sc.scrollHeight - sc.clientHeight - sc.scrollTop;
  const userScrolling = () => R.touching || Date.now() < R.gestureUntil;
  sc.addEventListener('touchstart', () => { R.touching = true; }, { passive: true });
  // (a flick keeps the list moving for a while after the finger is up)
  const endTouch = () => { R.touching = false; R.gestureUntil = Date.now() + 2500; };
  sc.addEventListener('touchend', endTouch, { passive: true });
  sc.addEventListener('touchcancel', endTouch, { passive: true });
  sc.addEventListener('wheel', () => { R.gestureUntil = Date.now() + 800; }, { passive: true });
  // (the scroll bar)
  sc.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') R.gestureUntil = Date.now() + 1500; }, { passive: true });
  document.addEventListener('keydown', (e) => {
    if (['PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key) &&
        !(e.target instanceof Element && e.target.closest('input, textarea, [contenteditable="true"]'))) R.gestureUntil = Date.now() + 800;
  }, true);
  sc.addEventListener('scroll', () => {
    if (userScrolling()) {
      R.away = dist() > AWAY_PX;
      R.code = this.currentChannel;
      if (R.away) { this._coupledToBottom = false; this._saveReadingPlace(); }
      return;
    }
    // Haven took the reader to another message (a reply's original, a search
    // result): that one is being read now. Not right after a drawing.
    const now = Date.now();
    if (R.away && now > R.restoringUntil && now - R.lastDraw > 1000) this._saveReadingPlace();
  }, { passive: true });
  new MutationObserver(() => { R.lastDraw = Date.now(); }).observe(sc, { childList: true });
  // Sending a message does take the feed to the end, as in Discord.
  const allow = () => { R.allowUntil = Date.now() + 4000; R.away = false; };
  document.addEventListener('click', (e) => { if (e.target instanceof Element && e.target.closest('#send-btn')) allow(); }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && e.target instanceof Element && e.target.closest('#message-input-area')) allow();
  }, true);
},

// Whether the feed stays where the reader is (they scrolled up in this channel).
_readingAway() {
  const R = this._readingPlace;
  if (!R || !R.away) return false;
  if (R.code !== this.currentChannel || Date.now() < R.allowUntil) { R.away = false; return false; }
  return true;
},

_leaveReadingPlace() {
  if (this._readingPlace) this._readingPlace.away = false;
},

_saveReadingPlace() {
  const R = this._readingPlace, sc = document.getElementById('messages');
  if (!R || !sc) return;
  const el = this._feedReadingEl(sc);
  R.id = el ? el.dataset.msgId : null;
  R.top = el ? el.getBoundingClientRect().top - sc.getBoundingClientRect().top : 0;
},

// The message being read back where it was (after a drawing, or instead of going to the end).
_restoreReadingPlace() {
  const R = this._readingPlace, sc = document.getElementById('messages');
  if (!R || !R.id || !sc) return;
  const el = sc.querySelector(`[data-msg-id="${CSS.escape(R.id)}"]`);
  if (!el) return;
  const d = (el.getBoundingClientRect().top - sc.getBoundingClientRect().top) - R.top;
  if (Math.abs(d) > 1) { R.restoringUntil = Date.now() + 150; sc.scrollTop += d; }
},

_setupFeedAnchor() {
  const sc = document.getElementById('messages');
  if (!sc || this._feedAnchor || typeof ResizeObserver !== 'function' || typeof MutationObserver !== 'function') return;
  this._feedAnchor = this._watchFeedBox(sc, true);
  // CV Chat: the reader moving, touching, clicking or typing lets the "new messages" line go.
  for (const ev of ['wheel', 'touchstart', 'keydown', 'pointerdown']) {
    window.addEventListener(ev, () => this._releaseNewDivider(), { capture: true, passive: true });
  }
  // A thread, a forum topic and the DM window are read the same way. The
  // browser's own scroll anchoring is on there, so they only need help
  // staying at the bottom.
  for (const id of ['thread-messages', 'dm-pip-messages']) {
    const box = document.getElementById(id);
    if (box) this._watchFeedBox(box, false);
  }
},

_watchFeedBox(sc, main) {
  const A = { el: null, top: 0, st: sc.scrollTop, heights: new WeakMap(), ro: null, mo: null };

  // CV Chat: the message being read (_feedReadingEl), not the first one cut by the top edge.
  const record = () => {
    A.st = sc.scrollTop;
    if (!main) return;
    A.el = this._feedReadingEl(sc);
    A.top = A.el ? A.el.getBoundingClientRect().top : 0;
  };

  const stick = () => {
    sc.scrollTop = sc.scrollHeight;
    A.st = sc.scrollTop;
  };

  const hold = (grew) => {
    // A message whose edit box is being dragged taller keeps its top where
    // it is, so the box visibly grows downward. Sticking to the bottom here
    // slid the message up under the pointer instead.
    const pin = this._feedPinnedEdit;
    if (pin && pin.el.isConnected && sc.contains(pin.el)) {
      const drift = pin.el.getBoundingClientRect().top - pin.top;
      if (Math.abs(drift) >= 1) sc.scrollTop += drift;
      A.st = sc.scrollTop;
      return;
    }
    const gapBefore = this._feedGapBefore(sc, grew, A.st);
    if (!main) {
      const blog = sc.id === 'thread-messages' && !!this._forumBlogThread;
      if (this._feedShouldStick({ live: true, coupled: false, gapBefore, startsAtEnd: !blog, scrolled: A.st > 0 })) stick();
      else A.st = sc.scrollTop;
      return;
    }
    // Loading older history moves the scroll itself and realigns its own
    // anchor; leave that to it.
    if (this._suppressCoupleCheck) return;
    // CV Chat: the "new messages" line, held still (_pinNewDivider). A move
    // made on purpose since it was noted (the line brought into view again)
    // stands; anything that grew above it is made up for.
    const line = this._newDividerPinned();
    if (line) {
      const p = this._newDivider;
      if (Math.abs(sc.scrollTop - p.st) >= 1) { p.top = line.getBoundingClientRect().top; p.st = A.st = sc.scrollTop; return; }
      const drift = line.getBoundingClientRect().top - p.top;
      if (Math.abs(drift) >= 1) sc.scrollTop += drift;
      p.st = A.st = sc.scrollTop;
      p.top = line.getBoundingClientRect().top;
      return;
    }
    const live = this._noMoreFuture !== false && !this._isForumFeed?.();
    // CV Chat: someone who scrolled up to read is not taken to the end (_setupReadingPlace)
    if (this._feedShouldStick({ live, coupled: this._coupledToBottom && !this._readingAway?.(), gapBefore, startsAtEnd: true })) {
      // At the bottom is coupled, even when no scroll event said so.
      this._coupledToBottom = true;
      stick();
      return;
    }
    if (!A.el || !A.el.isConnected || !sc.contains(A.el)) { record(); return; }
    const drift = A.el.getBoundingClientRect().top - A.top;
    A.st = sc.scrollTop;
    if (Math.abs(drift) < 1) return;
    sc.scrollTop += drift;
    A.st = sc.scrollTop;
    A.top = A.el.getBoundingClientRect().top;
  };

  A.ro = new ResizeObserver((entries) => {
    // A closed thread or DM window reports every message at no height; the
    // sizes start over when it opens again.
    if (sc.clientHeight <= 0) {
      for (const e of entries) A.heights.delete(e.target);
      return;
    }
    let grew = 0;
    let changed = false;
    for (const e of entries) {
      const h = e.borderBoxSize?.[0]?.blockSize ?? e.contentRect.height;
      const before = A.heights.get(e.target);
      A.heights.set(e.target, h);
      // The first report for a new message is its starting size, not a change.
      if (before !== undefined && Math.abs(before - h) >= 0.5) {
        changed = true;
        grew += h - before;
      }
    }
    if (changed) hold(grew);
  });

  // The main feed's messages are its children. A forum topic nests its
  // pieces and comments in sections, so there every child counts; a child
  // laid over the list (a floating button) takes no room and is left out.
  const counts = (n) => {
    if (n.nodeType !== 1) return false;
    if (main) return !!n.dataset?.msgId;
    const pos = getComputedStyle(n).position;
    return pos !== 'absolute' && pos !== 'fixed';
  };
  const watch = (n) => { if (counts(n)) A.ro.observe(n); };
  const unwatch = (n) => { if (n.nodeType === 1) A.ro.unobserve(n); };
  [...sc.children].forEach(watch);
  A.mo = new MutationObserver((muts) => {
    for (const m of muts) {
      m.removedNodes.forEach(unwatch);
      m.addedNodes.forEach(watch);
    }
    // Drawing a channel or adding a message usually scrolls in the same
    // breath, and a scroll event may not follow before the next change
    // (a window in the background gets few frames).
    A.st = sc.scrollTop;
  });
  A.mo.observe(sc, { childList: true });

  sc.addEventListener('scroll', () => {
    // CV Chat: the held "new messages" line is noted again where it is now
    const line = main && this._newDividerPinned();
    if (line) { this._newDivider.top = line.getBoundingClientRect().top; this._newDivider.st = sc.scrollTop; }
    if (main && this._suppressCoupleCheck) { A.st = sc.scrollTop; return; }
    record();
  }, { passive: true });
  window.addEventListener('resize', record);

  // CV Chat: the list itself getting shorter or taller: the phone's keyboard
  // opening or closing (the app and Chrome shrink the page for it:
  // adjustResize, interactive-widget=resizes-content), the box to write in
  // growing, a reply bar showing, the window resized. Only the messages were
  // watched, so the list kept its top where it was and the keyboard covered
  // the newest messages (the owner, 5/12/2026: "debería empujar todo para
  // arriba"). Now the list's bottom edge stays put, as in Discord or WhatsApp:
  // what was just above the box to write in is still there, and the keyboard
  // pushes the rest up. Whoever was at the end stays at the end. A blog topic
  // (read from its top) and a held "new messages" line keep their top.
  // The bottom edge is noted from the list's own scrolls only: the window's
  // resize event comes before this and reading the scroll there already
  // gives the new, clamped one.
  const fondo = () => { A.fondo = sc.scrollTop + sc.clientHeight; };
  sc.addEventListener('scroll', fondo, { passive: true });
  fondo();
  A.alto = sc.clientHeight;
  A.caja = new ResizeObserver(() => {
    const h = sc.clientHeight;
    // (a closed thread or DM window has no height: nothing to keep)
    if (h <= 0) return;
    const antes = A.alto;
    A.alto = h;
    if (!antes || Math.abs(h - antes) < 1) return;
    if (this._feedPinnedEdit || (main && this._suppressCoupleCheck)) { A.st = sc.scrollTop; fondo(); return; }
    // How far from the end the bottom edge was just before the change
    const gapBefore = sc.scrollHeight - A.fondo;
    const live = !main || (this._noMoreFuture !== false && !this._isForumFeed?.());
    const blog = !main && sc.id === 'thread-messages' && !!this._forumBlogThread;
    // (with the "new messages" line held, only if the end really was in view)
    const line = main && this._newDividerPinned();
    const coupled = main && this._coupledToBottom && !this._readingAway?.() && !line;
    if (this._feedShouldStick({ live, coupled, gapBefore, startsAtEnd: !blog, scrolled: A.fondo > antes })) {
      if (main) this._coupledToBottom = true;
      stick();
    } else if (!blog && !line) {
      sc.scrollTop = Math.max(0, A.fondo - h);
    }
    record();
    fondo();
  });
  A.caja.observe(sc);

  record();
  return A;
},

};

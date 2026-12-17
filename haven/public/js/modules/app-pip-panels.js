// The thread panel: its buttons, its reply box (pasting and dropping files),
// and resizing and dragging it, also popped out. Opening a DM (_openDMPiP)
// opens the whole conversation.

import { fitPiPRect, rectToSave } from './pip-geometry.js?v=4.24.6.52869659';

export default {

_bindThreadAndDmPanels() {
  // Thread panel: close, send
  const threadCloseBtn = document.getElementById('thread-panel-close');
  if (threadCloseBtn) threadCloseBtn.addEventListener('click', () => this._closeThread());

  const threadPipBtn = document.getElementById('thread-panel-pip');
  if (threadPipBtn) threadPipBtn.addEventListener('click', () => this._toggleThreadPiP());

  // Thread @mention pill in the channel header
  const tmPill = document.getElementById('thread-mentions-pill');
  if (tmPill) tmPill.addEventListener('click', () => this._openMostRecentThreadMention?.());

  const threadSendBtn = document.getElementById('thread-send-btn');
  if (threadSendBtn) threadSendBtn.addEventListener('click', () => this._sendThreadMessage());

  // Thread emoji button: positions the picker above the button and targets the thread input
  const threadEmojiBtn = document.getElementById('thread-emoji-btn');
  if (threadEmojiBtn) {
    threadEmojiBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this._activeEditTextarea = document.getElementById('thread-input');
      this._emojiPickerContext = 'thread';
      this._toggleEmojiPicker(threadEmojiBtn);
    });
  }

  const threadInput = document.getElementById('thread-input');
  if (threadInput) {
    threadInput.addEventListener('keydown', (e) => {
      // Autocomplete navigation/insert hijacks first. (#5296)
      if (this._handleAutocompleteKeydown(e)) return;
      if (this._composerListKey(e, threadInput)) return;
      if (e.key === 'Enter' && !e.shiftKey && this._enterSends(e)) {
        e.preventDefault();
        this._sendThreadMessage();
        return;
      }
      // Up in an empty box edits your last reply here, as in the channel.
      if (e.key === 'ArrowUp' && !threadInput.value && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey
          && localStorage.getItem('haven_up_arrow_edit') !== 'false' && this._editLastThreadMessage()) {
        e.preventDefault();
        return;
      }
      // Markdown Formatting shortcuts
      if (this._handleMarkdownShortcuts(threadInput, e)) {
        e.preventDefault();
        return;
      }
    });
    threadInput.addEventListener('input', () => {
      this._checkMentionTrigger(threadInput);
      this._checkChannelTrigger(threadInput);
      this._checkEmojiTrigger(threadInput);
      this._checkSlashTrigger(threadInput);
      // Personas are not supported in threads, so omit _checkPersonaTrigger here
    });
    // Paste images / files into the thread input, upload then send as thread message
    threadInput.addEventListener('paste', (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      if (!this._activeThreadParent) return;
      // Hold them, don't post them. Flushed on send. (#thread-paste-instant)
      const files = this._pasteIsLinkWithPreview(e) ? [] : Array.from(items).filter(i => i.kind === 'file').map(i => i.getAsFile()).filter(Boolean);
      if (files.length) {
        e.preventDefault();
        this._queueThreadFiles(files);
        return;
      }

      // insert a markdown link when a link is pasted over selected text
      if (this._handleMarkdownLinkPaste(threadInput, e)) {
        e.preventDefault();
      }
    });

    // Drag & drop parity with the other composers: queue, never insta-post.
    // The whole panel takes the drop, not only the reply box: in a forum topic
    // people drop pictures onto the replies the way they would onto a chat
    // (#5684).
    const threadArea = threadInput.closest('.thread-panel') || threadInput.closest('.thread-input-area') || threadInput;
    const hasFiles = (e) => !!e.dataTransfer?.types?.includes('Files');
    threadArea.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); threadArea.classList.add('drag-over'); });
    threadArea.addEventListener('dragleave', (e) => { if (!threadArea.contains(e.relatedTarget)) threadArea.classList.remove('drag-over'); });
    threadArea.addEventListener('drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      threadArea.classList.remove('drag-over');
      if (!this._activeThreadParent) return;
      this._queueThreadFiles(e.dataTransfer?.files);
    });
  }

  const threadReplyCloseBtn = document.getElementById('thread-reply-close-btn');
  if (threadReplyCloseBtn) threadReplyCloseBtn.addEventListener('click', () => this._clearThreadReply());

  // Thread panel width resize (drag left edge)
  const threadPanel = document.getElementById('thread-panel');
  const threadResizer = document.getElementById('thread-panel-resizer');
  if (threadPanel) {
    const savedWidth = parseInt(localStorage.getItem('haven_thread_panel_width') || '', 10);
    if (Number.isFinite(savedWidth) && savedWidth >= 300 && savedWidth <= 920) {
      threadPanel.style.width = `${savedWidth}px`;
    }
  }
  if (threadPanel && threadResizer) {
    let resizing = false;
    const clampWidth = (w) => {
      const min = 300;
      const max = Math.min(920, window.innerWidth - 220);
      return Math.max(min, Math.min(max, w));
    };
    const onMove = (e) => {
      if (!resizing || threadPanel.classList.contains('pip')) return;
      const width = clampWidth(window.innerWidth - e.clientX);
      threadPanel.style.width = `${width}px`;
    };
    const onUp = () => {
      if (!resizing) return;
      resizing = false;
      document.body.classList.remove('resizing-thread-panel');
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      const current = parseInt(threadPanel.style.width || '', 10);
      if (Number.isFinite(current)) {
        localStorage.setItem('haven_thread_panel_width', String(clampWidth(current)));
      }
    };
    threadResizer.addEventListener('mousedown', (e) => {
      if (threadPanel.classList.contains('pip')) return;
      resizing = true;
      e.preventDefault();
      document.body.classList.add('resizing-thread-panel');
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
    window.addEventListener('resize', () => {
      if (threadPanel.classList.contains('pip')) return;
      const current = parseInt(threadPanel.style.width || '', 10);
      if (!Number.isFinite(current)) return;
      const width = clampWidth(current);
      if (width !== current) {
        threadPanel.style.width = `${width}px`;
        localStorage.setItem('haven_thread_panel_width', String(width));
      }
    });
  }

  // Thread panel PiP drag (drag by header)
  if (threadPanel) {
    const threadHeaderTop = threadPanel.querySelector('.thread-panel-header-top');
    let draggingPiP = false;
    let dragOffsetX = 0;
    let dragOffsetY = 0;

    const footerOffset = () => {
      const raw = getComputedStyle(document.body).getPropertyValue('--thread-footer-offset');
      const v = parseInt(raw, 10);
      return Number.isFinite(v) ? v : 0;
    };

    const clampPiPRect = (left, top, width, height) => {
      const maxLeft = Math.max(0, window.innerWidth - width);
      const maxTop = Math.max(0, window.innerHeight - footerOffset() - height);
      return {
        left: Math.max(0, Math.min(maxLeft, left)),
        top: Math.max(0, Math.min(maxTop, top))
      };
    };

    const savePiPRect = (change) => {
      if (!threadPanel.classList.contains('pip')) return;
      const saved = this._readPiPRect('haven_thread_panel_pip_rect');
      const rect = rectToSave(saved, threadPanel.getBoundingClientRect(), change);
      localStorage.setItem('haven_thread_panel_pip_rect', JSON.stringify(rect));
    };

    const onPiPMove = (e) => {
      if (!draggingPiP || !threadPanel.classList.contains('pip')) return;
      const r = threadPanel.getBoundingClientRect();
      const rawLeft = e.clientX - dragOffsetX;
      const rawTop = e.clientY - dragOffsetY;
      const pos = clampPiPRect(rawLeft, rawTop, r.width, r.height);
      threadPanel.style.left = `${pos.left}px`;
      threadPanel.style.top = `${pos.top}px`;
      threadPanel.style.right = 'auto';
      threadPanel.style.bottom = 'auto';
    };

    const onPiPUp = () => {
      if (!draggingPiP) return;
      draggingPiP = false;
      document.removeEventListener('mousemove', onPiPMove);
      document.removeEventListener('mouseup', onPiPUp);
      savePiPRect('move');
    };

    if (threadHeaderTop) {
      threadHeaderTop.addEventListener('mousedown', (e) => {
        if (!threadPanel.classList.contains('pip')) return;
        if (e.target.closest('button, input, textarea, a')) return;
        const r = threadPanel.getBoundingClientRect();
        draggingPiP = true;
        dragOffsetX = e.clientX - r.left;
        dragOffsetY = e.clientY - r.top;
        threadPanel.style.right = 'auto';
        threadPanel.style.bottom = 'auto';
        e.preventDefault();
        document.addEventListener('mousemove', onPiPMove);
        document.addEventListener('mouseup', onPiPUp);
      });
    }

    if (window.ResizeObserver) {
      const observer = new ResizeObserver(() => {
        if (!threadPanel.classList.contains('pip')) return;
        // Fitting it to a small window is not the user's choice: keep the saved size.
        if (!this._pipResizedByUser(threadPanel)) return;
        this._pipMarkSize(threadPanel);
        clearTimeout(this._threadPiPSaveTimer);
        this._threadPiPSaveTimer = setTimeout(() => {
          const r = threadPanel.getBoundingClientRect();
          const pos = clampPiPRect(r.left, r.top, r.width, r.height);
          threadPanel.style.left = `${pos.left}px`;
          threadPanel.style.top = `${pos.top}px`;
          savePiPRect('resize');
        }, 80);
      });
      observer.observe(threadPanel);
    }
    window.addEventListener('resize', () => {
      if (threadPanel.classList.contains('pip')) this._applyThreadPiPGeometry(threadPanel);
    });
  }

  // PiP input area height resize: drag the top handle upward to expand the textarea.
  // Used by the thread input AND the main channel composer (#5327).
  // We set both `height` and `min-height` inline so the auto-grow `input`
  // handler (which sets `height = 'auto'` then caps at a small default) can't
  // collapse the textarea back down after the user has manually expanded it.
  document.querySelectorAll('.pip-input-resizer').forEach(handle => this._bindInputResizer(handle));
},

// CV Chat: sin la ventanita flotante de mensajes directos. Lo que la abria (el boton de mensaje de un perfil, un enlace,
// la lista) abre la conversacion entera, como en Discord (era aviso.js).
_openDMPiP(code) {
  // CV Chat: una parte de CV Chat puede frenarlo (momento '_openDMPiP' de cv-base.js: las que se abren desde el hotel)
  if (this._cvAvisar && this._cvAvisar('_openDMPiP', code) === false) return;
  // CV Chat: se cierran los selectores de reacciones abiertos, lo que hacia aca cerrar la ventanita (que ya no esta)
  this._closeReactionPickers?.();
  if (!code || code === this.currentChannel) return;
  this.switchChannel(code);
  try { this._closeMobilePanels?.(); } catch { /* nada */ }
  try { this._closeProfilePopup?.(); } catch { /* nada */ }
  if (matchMedia('(pointer: coarse)').matches) {
    // (Haven pone el cursor en el cuadro de escribir: en un celular se sacaba, para que no aparezca el teclado)
    const soltar = () => { const a = document.activeElement; if (a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT')) a.blur(); };
    setTimeout(soltar, 50); setTimeout(soltar, 400);
  }
},

_readPiPRect(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; /* corrupt or blocked storage: use the default placement */ }
},

// Fitting a pop-out to the window writes its inline size, and so does the
// user's own resize (the CSS resize handle). Remembering the last size we
// know about tells the two apart, so only the user's resize is saved.
_pipMarkSize(panel) {
  panel.dataset.pipWidth = panel.style.width;
  panel.dataset.pipHeight = panel.style.height;
},

_pipResizedByUser(panel) {
  return panel.style.width !== panel.dataset.pipWidth || panel.style.height !== panel.dataset.pipHeight;
},

_placePiP(panel, rect) {
  panel.style.width = `${rect.width}px`;
  panel.style.height = `${rect.height}px`;
  panel.style.left = `${rect.left}px`;
  panel.style.top = `${rect.top}px`;
  this._pipMarkSize(panel);
},

// The pop-out refits from the saved rect on every window resize, so a window
// that shrank and grew again gives back the size and spot the user chose.
_applyThreadPiPGeometry(panel) {
  const footer = parseInt(getComputedStyle(document.body).getPropertyValue('--thread-footer-offset'), 10);
  const size = this._threadPiPDefaults || { width: 420, height: 460 };
  this._placePiP(panel, fitPiPRect(this._readPiPRect('haven_thread_panel_pip_rect'), {
    viewW: window.innerWidth, viewH: window.innerHeight - (Number.isFinite(footer) ? footer : 0),
    minW: 320, maxW: 760, minH: 240, width: size.width, height: size.height, gapX: 14, gapY: 14,
  }));
  panel.style.right = 'auto';
  panel.style.bottom = 'auto';
},

};

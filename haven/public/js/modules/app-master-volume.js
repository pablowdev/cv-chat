// Master volume (Settings, Sounds): one level for every notification sound,
// applied on top of each sound's own volume. Sliders in that section show their
// value, as a percent or, with "Show volumes in dB", in decibels. (CV Chat: sin
// el volumen de la voz ni el del soundboard, que no se mostraban: etapa 3j,
// 17/12/2026; lo guardado en cada dispositivo sigue valiendo)

export default {

_setupMasterVolume() {
  const notif = document.getElementById('notif-master-volume');
  if (notif && this.notifications) {
    notif.value = String(Math.round(this.notifications.master * 100));
    notif.addEventListener('input', () => this.notifications.setMasterVolume(notif.value / 100));
  }

  let showDb = false;
  try { showDb = localStorage.getItem('haven_volume_show_db') === '1'; } catch { /* storage blocked: show percent */ }
  // Notification sounds play at the slider's value squared (a gentler curve),
  // so their decibels are 40 log10.
  const format = (input) => {
    const pct = Number(input.value);
    if (!showDb) return `${pct}%`;
    if (pct <= 0) return t('settings.sounds_section.volume_off');
    const db = 40 * Math.log10(pct / 100);
    return `${db > 0.05 ? '+' : ''}${db.toFixed(1)} dB`;
  };
  const updates = [...document.querySelectorAll('#section-sounds input[type="range"]')].map((input) => {
    const out = document.createElement('output');
    out.className = 'vol-readout';
    input.after(out);
    const update = () => { out.textContent = format(input); };
    input.addEventListener('input', update);
    update();
    return update;
  });
  const toggle = document.getElementById('volume-show-db');
  if (toggle) {
    toggle.checked = showDb;
    toggle.addEventListener('change', () => {
      showDb = toggle.checked;
      try { localStorage.setItem('haven_volume_show_db', showDb ? '1' : '0'); } catch { /* storage blocked: the choice lasts until reload */ }
      updates.forEach(u => u());
    });
  }
},

};

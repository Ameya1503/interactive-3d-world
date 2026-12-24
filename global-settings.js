export function createGlobalSettings({ doc = document, music, onOpenChange, onReset }) {
  const get = id => doc.querySelector('#' + id);
  const toggle = get('settings-toggle'), panel = get('settings-panel'), backdrop = get('settings-backdrop');
  const volume = get('music-volume'), volumeValue = get('music-volume-value'), letter = get('letter-song');
  const confirmation = get('reset-confirmation'), status = get('settings-status');
  function sync() {
    volume.value = String(Math.round(music.getVolume() * 100)); volumeValue.textContent = volume.value + '%';
    const selected = music.getLetterSong(), tracks = music.getTracks();
    letter.replaceChildren();
    const option = (value, text) => { const item = doc.createElement('option'); item.value = value; item.textContent = text; letter.append(item); };
    option('', 'No background song');
    for (const track of tracks ?? []) option(track.file, track.title);
    if (selected && !tracks?.some(track => track.file === selected)) option(selected, tracks ? 'Selected song is missing' : 'Loading selected song…');
    letter.value = selected; letter.disabled = !tracks;
    get('letter-song-status').textContent = !tracks ? 'Loading songs…' : selected && !tracks.some(track => track.file === selected) ? 'Add that file again, or choose another song.' : '';
  }
  function close(restoreFocus = true) {
    if (panel.hidden) return;
    panel.hidden = backdrop.hidden = true; confirmation.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    if (restoreFocus) toggle.focus({ preventScroll: true });
    onOpenChange(false);
  }
  function open() {
    panel.hidden = backdrop.hidden = false; status.textContent = ''; confirmation.hidden = true;
    toggle.setAttribute('aria-expanded', 'true'); music.closePanel(); onOpenChange(true); sync();
    get('settings-close').focus({ preventScroll: true }); music.loadPlaylist(true).then(result => {
      if (panel.hidden) return;
      sync();
      if (!result) get('letter-song-status').textContent = 'Could not load songs. Close and reopen Settings to try again.';
    });
  }
  toggle.addEventListener('click', () => panel.hidden ? open() : close());
  get('settings-close').addEventListener('click', () => close()); backdrop.addEventListener('click', () => close());
  volume.addEventListener('input', () => { music.setVolume(Number(volume.value) / 100); volumeValue.textContent = volume.value + '%'; });
  letter.addEventListener('change', () => { music.setLetterSong(letter.value); sync(); });
  get('reset-discoveries').addEventListener('click', () => { confirmation.hidden = false; status.textContent = ''; get('reset-cancel').focus(); });
  get('reset-cancel').addEventListener('click', () => { confirmation.hidden = true; get('reset-discoveries').focus(); });
  get('reset-confirm').addEventListener('click', () => {
    onReset(); confirmation.hidden = true; status.textContent = 'Both discovery counters are reset. Your memories are safe.'; get('reset-discoveries').focus();
  });
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); close(); return; }
    if (event.key !== 'Tab') return;
    const controls = [...panel.querySelectorAll('button,input,select')].filter(element => !element.disabled && !element.closest('[hidden]'));
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey && doc.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && doc.activeElement === last) { event.preventDefault(); first?.focus(); }
  });
  sync(); return { close, sync, get isOpen() { return !panel.hidden; } };
}

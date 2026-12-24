import { publicUrl } from './src/public-url.js';
import { defaultLetterSong, defaultMusicVolume } from './src/music-settings.js';

// The letter temporarily borrows the one shared player, preserving the previous song.
export function createGlobalMusic({ toggle, panel, list, status, stop, audio, retry, onAction, onPanelChange, onTracks }) {
  let tracks = null, loading = null, activeTrack = null, playRequest = 0, letterSession = null;
  let volume = defaultMusicVolume, letterSong = defaultLetterSong;
  try {
    const stored = localStorage.getItem('cyril-music-volume');
    if (stored !== null && Number.isFinite(Number(stored))) volume = Math.max(0, Math.min(1, Number(stored)));
    letterSong = localStorage.getItem('cyril-letter-song') ?? defaultLetterSong;
  } catch { /* optional preferences */ }
  const save = (key, value) => { try { localStorage.setItem(key, String(value)); } catch { /* private browsing */ } };
  const applyVolume = () => { audio.volume = volume * (letterSession ? .7 : 1); };
  const hideRetry = () => { if (retry) retry.hidden = true; };
  audio.loop = false; applyVolume();
  function updatePlaying() {
    const playing = !audio.paused && !audio.ended;
    list.querySelectorAll('.global-track').forEach(button => button.classList.toggle('is-playing', playing && button.dataset.file === activeTrack?.file));
    stop.disabled = !playing;
    if (playing && activeTrack) status.textContent = (letterSession ? 'Letter music: ' : 'Now playing: ') + activeTrack.title;
    else if (status.dataset.playing === 'true') status.textContent = '';
    status.dataset.playing = String(playing);
  }
  async function play(track, { time = 0, autoplay = true } = {}) {
    const request = ++playRequest;
    activeTrack = track; audio.src = publicUrl('music/' + encodeURIComponent(track.file));
    const seek = () => { if (request === playRequest) { try { audio.currentTime = time; } catch { /* metadata pending */ } } };
    seek(); if (time > 0) audio.addEventListener('loadedmetadata', seek, { once: true });
    status.textContent = ''; hideRetry();
    try {
      if (autoplay) await audio.play(); else audio.pause();
      if (request === playRequest) updatePlaying();
    } catch (error) {
      if (request !== playRequest) return;
      updatePlaying();
      const blocked = error?.name === 'NotAllowedError';
      status.textContent = blocked ? 'Tap a song to allow music in this browser.' : 'This song could not play. Please try again.';
      if (letterSession && retry) { retry.textContent = blocked ? '♫ Play letter music' : '♫ Retry letter music'; retry.hidden = false; }
    }
  }
  function manualOverride() { letterSession = null; hideRetry(); applyVolume(); }
  function stopPlayback() {
    ++playRequest; audio.pause(); if (audio.readyState > 0) audio.currentTime = 0;
    activeTrack = null; updatePlaying(); status.textContent = '';
  }
  function render() {
    list.replaceChildren();
    if (!tracks.length) list.textContent = 'No songs have been added yet.';
    for (const track of tracks) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'global-track'; button.textContent = track.title; button.dataset.file = track.file;
      button.addEventListener('click', event => { manualOverride(); play(track); onAction?.(event); }); list.append(button);
    }
    updatePlaying(); onTracks?.(tracks);
  }
  async function loadPlaylist(force = false) {
    if (tracks && !force) return tracks;
    if (!loading) {
      if (!tracks) status.textContent = 'Loading playlist…';
      loading = fetch(publicUrl('music/manifest.json'), { cache: 'no-cache' })
        .then(response => { if (!response.ok) throw new Error('Playlist unavailable'); return response.json(); })
        .then(data => {
          if (!Array.isArray(data)) throw new Error('Invalid playlist');
          tracks = data.filter(track => track && typeof track.file === 'string' && track.file.trim() && !/[\\/]/.test(track.file))
            .map(track => ({ file: track.file, title: typeof track.title === 'string' ? track.title : track.file }));
          status.textContent = ''; render(); return tracks;
        })
        .catch(() => { status.textContent = 'Could not load the playlist. Close and reopen to try again.'; return null; })
        .finally(() => { loading = null; });
    }
    return loading;
  }
  function startLetterTrack(session) {
    if (session !== letterSession) return;
    const track = tracks?.find(item => item.file === letterSong);
    if (!track) { endLetter(); status.textContent = 'The letter song is missing. Choose another in Settings.'; return; }
    applyVolume(); return play(track);
  }
  function beginLetter() {
    if (letterSession || !letterSong) return;
    const session = { previous: activeTrack ? { track: activeTrack, time: audio.currentTime || 0, playing: !audio.paused && !audio.ended } : null };
    letterSession = session;
    // Cached metadata lets play() run in the original Enter click.
    if (tracks) return startLetterTrack(session);
    return loadPlaylist().then(() => startLetterTrack(session));
  }
  function endLetter() {
    if (!letterSession) return;
    const previous = letterSession.previous;
    letterSession = null; ++playRequest; hideRetry(); applyVolume();
    if (previous) return play(previous.track, { time: previous.time, autoplay: previous.playing });
    stopPlayback();
  }
  function closePanel() { const wasOpen = !panel.hidden; panel.hidden = true; toggle.setAttribute('aria-expanded', 'false'); if (wasOpen) onPanelChange?.(false); }
  toggle.addEventListener('click', () => {
    panel.hidden = !panel.hidden; toggle.setAttribute('aria-expanded', String(!panel.hidden)); onPanelChange?.(!panel.hidden);
    if (!panel.hidden) loadPlaylist(true);
  });
  stop.addEventListener('click', event => { manualOverride(); stopPlayback(); onAction?.(event); });
  retry?.addEventListener('click', () => { if (letterSession) startLetterTrack(letterSession); });
  ['playing', 'pause', 'ended'].forEach(event => audio.addEventListener(event, updatePlaying));
  audio.addEventListener('error', () => {
    if (!activeTrack) return;
    updatePlaying(); status.textContent = 'This song could not play. Please try again.';
    if (letterSession && retry) { retry.textContent = '♫ Retry letter music'; retry.hidden = false; }
  });
  loadPlaylist(); // Metadata only; never autoplay on page load.
  return {
    loadPlaylist, closePanel, beginLetter, endLetter,
    getTracks: () => tracks, getVolume: () => volume, getLetterSong: () => letterSong,
    setVolume(value) { if (!Number.isFinite(Number(value))) return; volume = Math.max(0, Math.min(1, Number(value))); save('cyril-music-volume', volume); applyVolume(); },
    setLetterSong(file) {
      letterSong = file; save('cyril-letter-song', file);
      if (letterSession) { if (file) startLetterTrack(letterSession); else endLetter(); }
    },
  };
}

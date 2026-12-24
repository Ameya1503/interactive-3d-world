import { createGlobalMusic } from './global-music.js';
import { createGlobalSettings } from './global-settings.js';
import { publicUrl } from './src/public-url.js';

// Each village runs its own app. The shell chooses which one is
// visible and delegates entry/Home to its existing buttons.
const frames = {
  town: document.querySelector('#town-frame'),
  market: document.querySelector('#market-frame'),
};
const sources = {
  town: publicUrl('worlds/town/index.html'),
  market: publicUrl('worlds/moonlight-market/index.html'),
};
const loading = document.querySelector('#world-loading');
const loadingKicker = document.querySelector('#loading-kicker');
const loadingTitle = document.querySelector('#loading-title');
const loadingMessage = document.querySelector('#loading-message');
const loadingRetry = document.querySelector('#loading-retry');
const cloudToggle = document.querySelector('#cloud-toggle');
const navigation = [...document.querySelectorAll('[data-world]')];
const loaded = new Map();
const entered = {town: false, market: false};
let selected = 'home', visible = 'town', request = 0;
const transitionDuration = 1300;
let cloudFollowing = true;
let settings;
let musicPanelOpen = false;
function syncShellInput() {
  const blocked = Boolean(settings?.isOpen || musicPanelOpen || !loading.hidden);
  Object.values(frames).forEach(frame => frame.contentWindow?.setShellInputBlocked?.(blocked));
}
try { cloudFollowing = localStorage.getItem('cyril-cloud-following') !== 'false'; } catch { /* preferences are optional */ }

function applyCloud(key) {
  try { frames[key].contentWindow?.setCloudFollowing?.(cloudFollowing); } catch { /* frame is still loading */ }
}
function updateCloudButton() {
  cloudToggle.setAttribute('aria-pressed', String(cloudFollowing));
  cloudToggle.title = cloudFollowing ? 'Cloud is following. Click to make Cloud stay.' : 'Cloud is staying. Click to follow again.';
  cloudToggle.querySelector('span').textContent = cloudFollowing ? 'Cloud follows' : 'Cloud stays';
}
function restoreWorldFocus(event) {
  if (!settings?.isOpen && !musicPanelOpen && event?.detail > 0 && selected !== 'home' && loading.hidden && frames[visible].contentDocument) {
    focusWorld(frames[visible], frames[visible].contentDocument);
  }
}
cloudToggle.addEventListener('click', event => {
  cloudFollowing = !cloudFollowing;
  try { localStorage.setItem('cyril-cloud-following', String(cloudFollowing)); } catch { /* preferences are optional */ }
  updateCloudButton();
  Object.keys(frames).forEach(applyCloud);
  restoreWorldFocus(event);
});
updateCloudButton();
const music = createGlobalMusic({
  toggle: document.querySelector('#global-music-toggle'),
  panel: document.querySelector('#global-music-panel'),
  list: document.querySelector('#global-music-list'),
  status: document.querySelector('#global-music-status'),
  stop: document.querySelector('#global-music-stop'),
  audio: document.querySelector('#global-music'),
  retry: document.querySelector('#letter-music-retry'),
  onAction: restoreWorldFocus,
  onPanelChange: open => { musicPanelOpen = open; if (open) settings?.close(false); syncShellInput(); if (!open) restoreWorldFocus({ detail: 1 }); },
  onTracks: () => settings?.sync(),
});
settings = createGlobalSettings({
  music,
  onOpenChange: open => {
    syncShellInput();
    if (!open) restoreWorldFocus({ detail: 1 });
  },
  onReset: () => { Object.values(frames).forEach(frame => frame.contentWindow?.resetDiscoveries?.()); },
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !settings.isOpen) { music.closePanel(); restoreWorldFocus({ detail: 1 }); }
});

function showLoading(key) {
  loading.dataset.theme = key === 'market' ? 'moonlight' : 'day';
  loadingKicker.textContent = key === 'market' ? 'A LITTLE AFTER DARK' : 'A LITTLE WORLD FOR YOU';
  loadingTitle.textContent = key === 'market' ? 'The lanterns are waking' : 'Opening our little town';
  loadingMessage.textContent = key === 'market' ? 'Finding our way to Moonlight Market…' : 'A little moment, just for you…';
  loadingRetry.hidden = true;
  loading.hidden = false;
  syncShellInput();
}
function waitForWorld(frame, doc) {
  return new Promise((resolve, reject) => {
    let timer;
    const finish = error => {
      clearTimeout(timer);
      frame.contentWindow.removeEventListener('world-status-change', check);
      if (error) reject(error); else resolve(doc);
    };
    const check = () => {
      if (doc.documentElement.dataset.worldStatus === 'ready') finish();
      else if (doc.documentElement.dataset.worldStatus === 'error') finish(new Error('The village assets could not load.'));
      else if (!doc.documentElement.dataset.worldStatus) finish(new Error('The village could not start.'));
    };
    frame.contentWindow.addEventListener('world-status-change', check);
    timer = setTimeout(() => finish(new Error('The village took too long to load.')), 90000);
    check();
  });
}
function focusWorld(frame, doc) {
  // Keep an open letter, game or telescope in control instead of stealing focus.
  const overlay = doc.querySelector('.memory-telescope:not([hidden])')
    || doc.querySelector('#anniversary-letter:not([hidden])')
    || doc.querySelector('.modal.is-open');
  const target = overlay ? overlay.querySelector('button:not(:disabled), textarea, input') : doc.querySelector('#world');
  frame.contentWindow.focus();
  target?.focus({preventScroll:true});
}

function updateNav() {
  navigation.forEach(button => {
    if (button.dataset.world === selected) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
}
function quietWorld(key) {
  const frame = frames[key];
  if (!loaded.has(key) || !frame.contentWindow) return;
  const doc = frame.contentDocument;
  if (!doc) return;
  if (key === 'town') {
    music.endLetter();
    if (doc.documentElement.dataset.letterOpen === 'true') doc.querySelector('#letter-close')?.click();
  }
  frame.contentWindow.setWorldVisible?.(false);
  frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('blur'));
  const pause = doc.querySelector('.telescope-pause');
  if (pause && pause.textContent === 'Pause slideshow') pause.click();
}
function prepareFrame(key) {
  if (loaded.has(key)) return loaded.get(key);
  const frame = frames[key];
  entered[key] = false;
  frame.dataset.telescopeOpen = 'false';
  frame.dataset.letterOpen = 'false';
  const ready = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('The village page did not respond.')), 90000);
    frame.addEventListener('load', () => {
      clearTimeout(timeout);
      try {
        const doc = frame.contentDocument;
        if (!doc?.querySelector('#enter-world')) throw new Error('The village could not load.');
        // Full-screen memories own the screen; the shared audio keeps playing.
        const syncTelescope = () => {
          frame.dataset.telescopeOpen = String(doc.documentElement.dataset.telescopeOpen === 'true');
        };
        frame.contentWindow.addEventListener('telescope-view-change', syncTelescope);
        syncTelescope();
        const syncLetter = () => {
          const open = doc.documentElement.dataset.letterOpen === 'true';
          frame.dataset.letterOpen = String(open);
          if (key === 'town') {
            if (open && !frame.hidden && selected === 'town') music.beginLetter();
            else music.endLetter();
          }
        };
        frame.contentWindow.addEventListener('anniversary-letter-change', syncLetter);
        syncLetter();
        const style = doc.createElement('style');
        style.textContent = '.topbar nav { visibility: hidden !important; pointer-events: none !important; } #sound-toggle,.music-panel { display:none !important; } @media(min-width:1051px){ .topbar-actions { padding-right:170px !important; } }';
        doc.head.append(style);
        applyCloud(key);
        syncShellInput();
        frame.contentWindow.setWorldVisible?.(!frame.hidden);
        // Keep the original village Home link and entry button in sync with
        // the shared navigation without editing either village.
        doc.addEventListener('click', event => {
          if (!event.isTrusted) return;
          if (event.target.closest('.brand')) {
            event.preventDefault();
            event.stopImmediatePropagation();
            selectWorld('home');
          } else if (key === 'town' && event.target.closest('#enter-world')) {
            selected = 'town';
            entered.town = true;
            updateNav();
          }
        }, true);
        waitForWorld(frame, doc).then(resolve, reject);
      } catch (error) { reject(error); }
    }, {once:true});
    frame.addEventListener('error', () => { clearTimeout(timeout); reject(new Error('The village could not load.')); }, {once:true});
    frame.src = sources[key];
  });
  loaded.set(key, ready);
  ready.catch(() => { if (loaded.get(key) === ready) loaded.delete(key); });
  return ready;
}
async function selectWorld(destination) {
  settings.close(false);
  music.closePanel();
  if (destination !== 'town') music.endLetter();
  const key = destination === 'market' ? 'market' : 'town';
  const currentRequest = ++request;
  const switchingWorld = key !== visible;
  const needsTransition = destination === 'market' && switchingWorld;
  selected = destination;
  updateNav();
  if (switchingWorld) quietWorld(visible);
  if (needsTransition || !loaded.has(key)) showLoading(key);
  try {
    const minimum = needsTransition ? new Promise(resolve => setTimeout(resolve, transitionDuration)) : Promise.resolve();
    const [doc] = await Promise.all([prepareFrame(key), minimum]);
    if (currentRequest !== request) return;
    frames.town.hidden = key !== 'town';
    frames.market.hidden = key !== 'market';
    visible = key;
    Object.entries(frames).forEach(([name, frame]) => frame.contentWindow?.setWorldVisible?.(name === key));
    if (destination === 'home') {
      doc.querySelector('[data-room="home"]').click();
    } else if (!entered[key]) {
      entered[key] = true;
      doc.querySelector('#enter-world').click();
    } else {
      doc.querySelector('[data-room="town"]').click();
    }
    loading.hidden = true;
    syncShellInput();
    if (destination !== 'home') focusWorld(frames[key], doc);
  } catch (error) {
    if (currentRequest !== request) return;
    console.error(error);
    loadingTitle.textContent = 'The lanterns need a moment';
    loadingMessage.textContent = 'This world could not open. Please try again.';
    loadingRetry.hidden = false;
    loading.hidden = false;
  }
}
navigation.forEach(button => button.addEventListener('click', () => selectWorld(button.dataset.world)));
loadingRetry.addEventListener('click', () => selectWorld(selected));
selectWorld('home');

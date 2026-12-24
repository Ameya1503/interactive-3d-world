import * as THREE from 'three';
import { groundHeight, movePlayer } from './village-physics.js';
import { anniversaryLetter } from './anniversary-letter.js';
import { createNightVillage } from './night-village.js';
import { createMemoryTelescope } from './memory-telescope.js';
import { worldSettings } from './world-settings.js';
import { createNightActivities } from './night-activities.js';
import { createCameraControls } from './camera-controls.js';
import { publicUrl } from './public-url.js';
import { findMemoryPhoto } from './memory-photos.js';
import { createCloudCompanion } from './cloud-companion.js';
import { createMobileControls } from './mobile-controls.js';
import './style.css';
import './night-theme.css';
import './mobile-controls.css';

document.documentElement.dataset.mobileTheme = 'night';

const canvas = document.querySelector('#world');
canvas.tabIndex = 0;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#111f38', 32, 85);
const camera = new THREE.PerspectiveCamera(innerWidth / innerHeight < .8 ? 60 : 52, innerWidth / innerHeight, 0.1, 120);
camera.position.set(0, 12, 18);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, matchMedia('(any-pointer: coarse)').matches ? 1.35 : 1.65));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const WORLD = new THREE.Group();
scene.add(WORLD);
const clickables = [];
const discovered = new Set();
let anniversaryLetterOpened = false;
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const memoryPhotoSlots = Array.from({ length: 12 }, (_, index) => index + 1);
const cameraControls = createCameraControls();
let worldActive = false;
const cameraLookAt = new THREE.Vector3(0, .8, 2);
const playerKeys = new Set();
const touchControls = createMobileControls({ onZoom: direction => cameraControls.nudgeZoom(direction) });
function syncTouchControls() { touchControls.setEnabled(worldActive && viewVisible && !cameraControls.blocked && !document.hidden); }
function material(color, roughness = .78) { return new THREE.MeshStandardMaterial({ color, roughness }); }
function register(object, id, title, subtitle) { object.userData = { ...object.userData, id, title, subtitle }; clickables.push(object); }
document.documentElement.dataset.worldStatus = 'loading';
const nightVillage = createNightVillage({ scene, world: WORLD, register });
const collisionWorld = nightVillage.collisionWorld;
nightVillage.ready.then(() => {
  document.querySelector('#world-status').hidden = true;
  document.querySelector('#enter-world').disabled = false;
  document.querySelector('[data-room="town"]').disabled = false;
  document.documentElement.dataset.worldStatus = 'ready';
  window.dispatchEvent(new Event('world-status-change'));
}).catch(error => {
  console.error(error);
  document.querySelector('#world-status').textContent = 'Some village models could not load. Please refresh to try again.';
  document.documentElement.dataset.worldStatus = 'error';
  window.dispatchEvent(new Event('world-status-change'));
});


// Original player character: Cyril is intentionally separate from the animal assets.
// The input scheme is adapted for this smaller, exploration-first world.
function createCyril() {
  const root = new THREE.Group();
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(.48, 24), new THREE.MeshBasicMaterial({ color: '#182238', transparent: true, opacity: .28, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = .02; root.add(shadow);
  const body = new THREE.Group(); body.position.y = .45; root.add(body);
  // Muted teal, cream, and apricot echo the village roofs and paths without blending into the grass.
  const skin = material('#d49a80'), hair = material('#493842'), skirtColor = material('#7e78ae'), cardigan = material('#b5a1cc'), cream = material('#fff0d8'), accent = material('#f0b790');
  const skirt = new THREE.Mesh(new THREE.ConeGeometry(.4, .7, 12), skirtColor); skirt.position.y = .02; skirt.castShadow = true; body.add(skirt);
  const torso = new THREE.Mesh(new THREE.SphereGeometry(.29, 16, 16), cardigan); torso.scale.set(1, 1.18, .78); torso.position.y = .42; torso.castShadow = true; body.add(torso);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(.18, .035, 8, 16), cream); collar.rotation.x = Math.PI / 2; collar.position.y = .61; body.add(collar);
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(.065, .3, 5, 10), cardigan); arm.position.set(side * .31, .38, 0); arm.rotation.z = side * -.2; arm.castShadow = true; body.add(arm);
    const shoe = new THREE.Mesh(new THREE.SphereGeometry(.105, 10, 10), material('#4b5557')); shoe.scale.set(1, .6, 1.35); shoe.position.set(side * .14, -.42, .08); shoe.castShadow = true; body.add(shoe);
  }
  const head = new THREE.Mesh(new THREE.SphereGeometry(.3, 18, 18), skin); head.position.y = .91; head.castShadow = true; body.add(head);
  const hairBack = new THREE.Mesh(new THREE.SphereGeometry(.325, 18, 18), hair); hairBack.scale.set(1.02, 1.12, .92); hairBack.position.set(0, .98, -.03); hairBack.castShadow = true; body.add(hairBack);
  const face = new THREE.Mesh(new THREE.SphereGeometry(.298, 18, 18), skin); face.position.set(0, .91, .05); face.castShadow = true; body.add(face);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.028, 8, 8), material('#312330')); eye.position.set(side * .1, .96, .285); body.add(eye);
    const fringe = new THREE.Mesh(new THREE.SphereGeometry(.115, 12, 12), hair); fringe.scale.set(.9, .48, .35); fringe.position.set(side * .115, 1.15, .25); body.add(fringe);
  }
  const hairBow = new THREE.Mesh(new THREE.SphereGeometry(.07, 10, 10), accent); hairBow.scale.set(1.6, .65, .35); hairBow.position.set(.28, 1.17, .03); body.add(hairBow);
  root.position.set(0, .075, 8.65); root.userData.body = body; root.userData.shadow = shadow;
  WORLD.add(root); return root;
}
const cyril = createCyril();

const cloudCompanion = createCloudCompanion({ world: WORLD, register });
let cloudFollowing = true;
window.setCloudFollowing = enabled => { cloudFollowing = Boolean(enabled); };

const data = {
  about: { kicker:'A NOTE FROM YOUR PERSON', title:'This place is yours.', body:`<p>For the girl who is gentle with everyone, works so hard, and deserves to be reminded every day that she is loved.</p><p>You do not have to earn rest, reassurance, or softness. You already deserve it.</p><p class="signature">— Always, from your person across the sea</p>` },
  apartment: { kicker:'COZY TOWN HOME', title:'Our little home.', body:`<p>One day there will be a real version of this: movie nights without a screen between us, study sessions at the same table, and cats deciding they own the couch.</p><div class="memory-grid"><button data-memory="study">✎<span>Study-call desk</span></button><button data-memory="comfort">♡<span>Comfort corner</span></button><button data-memory="future">✦<span>Future wish jar</span></button></div>` },
  nurse: { kicker:'A PROUD LITTLE CORNER', title:'Cyril Jacalne, Nurse.', body:`<p>You became a nurse last month. That is not a small thing—it is brave, generous, and extraordinary.</p><p>May you always remember: caring deeply is a strength. And someone far away is impossibly proud of you.</p>` },
  dance: { kicker:'DANCE CLOUD', title:'Let yourself take up space.', body:`<p>Dance when you’re happy. Dance when you need to shake off a long day. Dance because you are allowed to feel beautiful in your own body and completely alive.</p>` },
  cinema: { kicker:'OUR FAVORITE SEATS', title:'Movie nights, forever.', body:`<p>Especially the Christmas ones—the warm lights, the calls, the little feeling that distance could not reach us there.</p><p>This room is waiting for screenshots, favorite movies, and every future watch-list.</p>` },
  'sky': { kicker:'ONE SKY, TWO COUNTRIES', title:'India ↔ Philippines', body:`<p>We live beneath the same sky. Until every mile between us becomes a memory, this bridge will stay here.</p><p class="big-quote">“No distance changes where my heart feels at home.”</p>` },
  cloud: { kicker:'CLOUD THE COMFORT GUIDE', title:'Softness lives here.', body:`<p>Cloud is here for quiet days. If things feel heavy, find a warm drink, a kind message, and take one small breath at a time.</p>` },
  study: { kicker:'STUDY CALLS', title:'The quiet kind of love.', body:`<p>Two people doing their own work, but still choosing to keep each other company. This is one of our favorite memories to fill with real screenshots.</p>` },
  comfort: { kicker:'OPEN WHEN YOU NEED ME', title:'You are safe with me.', body:`<p>You are loved on your best days, your tired days, your unsure days, and the days you cannot see what everyone else sees in you.</p><p>You are beautiful. You are enough. You are not too much. You are never a burden to love.</p>` },
  future: { kicker:'THE WISH JAR', title:'Things we’ll do someday.', body:`<p>Pick a future memory: a real movie night, dancing in the same room, a café date, taking Casper and the cats on impossible adventures, and building a home full of laughter.</p>` }
};

const $ = s => document.querySelector(s);
const modal = $('#modal'); const roomPanel = $('#room-panel'); const homePanel = $('#home-panel'); const letterOverlay = $('#anniversary-letter'); const musicPanel = $('#music-panel'); const musicList = $('#music-list'); const musicPlayer = $('#town-music'); const musicStop = $('#music-stop');
let musicLoaded = false;
musicPlayer.loop = false;
function clearPlayingTrack() { document.querySelectorAll('.track-button').forEach(item => item.classList.remove('is-playing')); }
function stopMusic() { musicPlayer.pause(); musicPlayer.currentTime = 0; musicStop.disabled = true; clearPlayingTrack(); }
function renderPlaylist(tracks) {
  musicList.replaceChildren();
  if (!tracks.length) { musicList.textContent = 'Add songs to public/music, then list them in playlist.json.'; return; }
  tracks.forEach(track => {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'track-button'; button.textContent = track.title || track.file;
    button.addEventListener('click', async () => { musicPlayer.src = publicUrl(`music/${encodeURIComponent(track.file)}`); try { await musicPlayer.play(); clearPlayingTrack(); button.classList.add('is-playing'); musicStop.disabled = false; } catch { button.textContent = 'Could not play this file'; } });
    musicList.append(button);
  });
}
async function openMusicPanel() {
  musicPanel.hidden = !musicPanel.hidden;
  if (musicPanel.hidden || musicLoaded) return;
  musicLoaded = true;
  try { const response = await fetch(publicUrl('music/manifest.json')); const tracks = response.ok ? await response.json() : []; renderPlaylist(Array.isArray(tracks) ? tracks : []); }
  catch { renderPlaylist([]); }
}
musicStop.addEventListener('click', stopMusic);
musicPlayer.addEventListener('ended', () => { musicStop.disabled = true; clearPlayingTrack(); });
function showAnniversaryLetter() {
  suspendWorldInput('letter');
  $('#letter-date').textContent = anniversaryLetter.date;
  $('#letter-title').textContent = anniversaryLetter.title;
  $('#letter-greeting').textContent = anniversaryLetter.greeting;
  const body = $('#letter-body'); body.replaceChildren();
  anniversaryLetter.paragraphs.forEach(paragraph => { const line = document.createElement('p'); line.textContent = paragraph; body.append(line); });
  $('#letter-signature').textContent = anniversaryLetter.signature;
  letterOverlay.hidden = false;
  requestAnimationFrame(() => letterOverlay.classList.add('is-open'));
}
function hideAnniversaryLetter() { letterOverlay.classList.remove('is-open'); setTimeout(() => { letterOverlay.hidden = true; resumeWorldInput('letter'); }, 360); }
const memoryTelescope = createMemoryTelescope({
  loadPhotos: () => Promise.all(memoryPhotoSlots.map(slot => findMemoryPhoto(slot, worldSettings.telescopeAlbum))),
  onOpen: () => { suspendWorldInput('telescope'); recordDiscovery('telescope'); },
  onClose: () => resumeWorldInput('telescope'),
});
async function showPhotoGallery() {
  suspendWorldInput('modal');
  recordDiscovery('gallery');
  $('#modal-kicker').textContent = 'THE MEMORY TREE';
  $('#modal-title').textContent = 'Our little album.';
  $('#modal-content').innerHTML = '<p class="gallery-intro">The white frames on the tree hold our favorite moments. Add photos to make this room come alive.</p><div id="photo-gallery" class="photo-gallery" aria-live="polite"></div>';
  modal.classList.add('is-open'); modal.setAttribute('aria-hidden', 'false');
  const gallery = $('#photo-gallery');
  let photos;
  try { photos = await Promise.all(memoryPhotoSlots.map(slot => findMemoryPhoto(slot))); }
  catch {
    if (gallery.isConnected) gallery.textContent = 'The album could not load. Close and reopen it to try again.';
    return;
  }
  if (!modal.classList.contains('is-open') || !gallery.isConnected) return;
  gallery.replaceChildren();
  const found = photos.filter(Boolean);
  if (!found.length) {
    gallery.innerHTML = '<div class="empty-album">Your first 12 memories will appear here. See <code>public/memories/README.md</code> for the exact file names.</div>';
    return;
  }
  photos.forEach((url, index) => {
    if (!url) return;
    const button = document.createElement('button'); button.className = 'photo-tile'; button.type = 'button';
    const image = document.createElement('img'); image.src = url; image.alt = `Memory ${String(index + 1).padStart(2, '0')}`;
    button.append(image); button.addEventListener('click', () => showPhotoViewer(url, index + 1)); gallery.append(button);
  });
}
function showPhotoViewer(url, index) {
  $('#modal-kicker').textContent = `MEMORY ${String(index).padStart(2, '0')}`;
  $('#modal-title').textContent = 'A little us moment.';
  $('#modal-content').innerHTML = `<button class="gallery-back" type="button">← Back to the album</button><img class="photo-viewer" src="${url}" alt="Memory ${String(index).padStart(2, '0')}" />`;
  $('#modal-content .gallery-back').addEventListener('click', showPhotoGallery);
}
function updateProgress() { const count = discovered.size, total = worldSettings.discoveries.length; $('#progress-count').textContent = `${count} / ${total}`; $('#progress-fill').style.width = `${Math.min(count/total*100,100)}%`; }
function recordDiscovery(key) { if (worldSettings.discoveries.includes(key) && !discovered.has(key)) { discovered.add(key); updateProgress(); } }
window.resetDiscoveries = () => { closeModal(); discovered.clear(); updateProgress(); };
const nightActivities = createNightActivities({
  content: $('#modal-content'),
  open: (title,kicker) => { suspendWorldInput('modal'); $('#modal-title').textContent=title; $('#modal-kicker').textContent=kicker; modal.classList.add('is-open'); modal.setAttribute('aria-hidden','false'); },
  close: () => closeModal(),
  releaseWish: () => nightVillage.releaseWish(),
  discover: recordDiscovery,
});
function showModal(key) { nightActivities.cleanup(); if (nightActivities.open(key)) return; if (key === 'telescope') return memoryTelescope.open(); if (key === 'gallery') return showPhotoGallery(); const d=data[key]; if(!d)return; suspendWorldInput('modal'); $('#modal-kicker').textContent=d.kicker; $('#modal-title').textContent=d.title; $('#modal-content').innerHTML=d.body; modal.classList.add('is-open'); modal.setAttribute('aria-hidden','false'); if(['dance','cinema','comfort','apartment'].includes(key)) recordDiscovery(key); }
function closeModal(){nightActivities.cleanup();modal.classList.remove('is-open');modal.setAttribute('aria-hidden','true');resumeWorldInput('modal');canvas.focus({preventScroll:true});}
function selectRoom(key) {
  if(key==='home'){homePanel.classList.add('is-active');roomPanel.classList.remove('is-active');worldActive=false;playerKeys.clear();syncTouchControls();return;}
  if(key==='town'){homePanel.classList.remove('is-active');roomPanel.classList.remove('is-active');worldActive=true;syncTouchControls();return;}
  const d=data[key]; $('#room-kicker').textContent=d.kicker; $('#room-title').textContent=d.title; $('#room-description').textContent=key==='apartment'?'A soft place for every version of us.':d.body.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
  $('#room-actions').innerHTML=`<button class="primary-button" data-open-modal="${key}">Explore this place <span>→</span></button>`;
  homePanel.classList.remove('is-active');roomPanel.classList.add('is-active');
}
function setActiveNav(room) { document.querySelectorAll('.nav-button').forEach(button => button.classList.toggle('active', button.dataset.room === room)); }

$('#enter-world').addEventListener('click',()=>{homePanel.classList.remove('is-active'); worldActive = true; setActiveNav('town'); syncTouchControls(); if (worldSettings.entryLetter && anniversaryLetter.enabled && !anniversaryLetterOpened) { anniversaryLetterOpened = true; setTimeout(showAnniversaryLetter, 250); }});
$('#back-home').addEventListener('click',()=>{setActiveNav('town');selectRoom('town');});
document.addEventListener('click',e=>{const btn=e.target.closest('[data-open-modal]');if(btn)showModal(btn.dataset.openModal); if(e.target.closest('[data-close-modal]'))closeModal(); const memory=e.target.closest('[data-memory]');if(memory)showModal(memory.dataset.memory);});
$('#letter-close').addEventListener('click', hideAnniversaryLetter);
document.querySelectorAll('.nav-button').forEach(btn=>btn.addEventListener('click',()=>{setActiveNav(btn.dataset.room);selectRoom(btn.dataset.room)}));
$('#sound-toggle').addEventListener('click',openMusicPanel);
$('.brand').addEventListener('click', event => { event.preventDefault(); setActiveNav('home'); selectRoom('home'); });

function cancelWorldPointer() {
  const id = cameraControls.pointerId;
  cameraControls.cancelPointer();
  if (id !== null && canvas.hasPointerCapture?.(id)) canvas.releasePointerCapture(id);
  canvas.style.cursor = 'grab';
  $('#world-label').hidden = true;
}
function suspendWorldInput(id) {
  cancelWorldPointer();
  playerKeys.clear();
  cameraControls.suspend(id);
  syncTouchControls();
}
function resumeWorldInput(id) {
  cancelWorldPointer();
  playerKeys.clear();
  cameraControls.resume(id);
  syncTouchControls();
}
window.setShellInputBlocked = blocked => blocked ? suspendWorldInput('settings') : resumeWorldInput('settings');
function hitAt(event) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = (event.clientX - rect.left) / rect.width * 2 - 1;
  pointer.y = -(event.clientY - rect.top) / rect.height * 2 + 1;
  raycaster.setFromCamera(pointer,camera);
  return raycaster.intersectObjects(clickables,true)[0];
}
canvas.addEventListener('pointerdown', event => {
  if (!cameraControls.beginPointer(event)) return;
  $('#world-label').hidden = true;
  canvas.style.cursor = 'grabbing';
  canvas.setPointerCapture?.(event.pointerId);
});
canvas.addEventListener('pointermove', event => {
  if (cameraControls.blocked) return;
  if (cameraControls.movePointer(event)) {
    $('#world-label').hidden = true;
    canvas.style.cursor = 'grabbing';
    return;
  }
  if (event.pointerType === 'touch') return;
  const hit = hitAt(event);
  canvas.style.cursor = hit ? 'pointer' : 'grab';
  $('#world-label').hidden = !hit;
  if (hit) {
    $('#world-label').textContent = hit.object.userData.title || hit.object.parent.userData.title;
    $('#world-label').style.left = `${event.clientX+15}px`;
    $('#world-label').style.top = `${event.clientY-5}px`;
  }
});
canvas.addEventListener('pointerup', event => {
  const clicked = cameraControls.endPointer(event);
  if (canvas.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  canvas.style.cursor = 'grab';
  if (!clicked || (event.pointerType === 'touch' && Math.hypot(touchControls.axis.x, touchControls.axis.y) > .05)) return;
  const hit = hitAt(event);
  if (hit) showModal((hit.object.userData.id ? hit.object : hit.object.parent).userData.id);
});
canvas.addEventListener('pointercancel', event => { if (event.pointerId === cameraControls.pointerId) cancelWorldPointer(); });
canvas.addEventListener('lostpointercapture', event => { if (event.pointerId === cameraControls.pointerId) cancelWorldPointer(); });
canvas.addEventListener('pointerleave', () => { $('#world-label').hidden = true; });
canvas.addEventListener('wheel', event => {
  if (event.ctrlKey) return;
  event.preventDefault();
  cameraControls.zoom(event, worldActive);
}, { passive: false });
addEventListener('keydown', event => {
  if (event.key==='Escape' && modal.classList.contains('is-open')) { closeModal(); canvas.focus(); event.preventDefault(); return; }
  if (event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
  if (!worldActive || cameraControls.blocked) return;
  if (event.code==='KeyR' && !event.repeat) { cancelWorldPointer(); cameraControls.reset(); event.preventDefault(); return; }
  if (['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.code)) {
    playerKeys.add(event.code); event.preventDefault();
  }
});
addEventListener('keyup', event => playerKeys.delete(event.code));
addEventListener('blur', () => { playerKeys.clear(); cancelWorldPointer(); });
document.addEventListener('visibilitychange', () => { if(document.hidden){playerKeys.clear();cancelWorldPointer();} syncTouchControls(); });
addEventListener('resize',()=>{cancelWorldPointer();camera.aspect=innerWidth/innerHeight;camera.fov=camera.aspect<.8?60:52;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)});

let viewVisible = true;
window.setWorldVisible = value => { viewVisible = Boolean(value); if (!viewVisible) { playerKeys.clear(); cancelWorldPointer(); } syncTouchControls(); };
const clock = new THREE.Clock();
const renderSize = new THREE.Vector2();
function moveCyril(dt, t) {
  const yaw = cameraControls.state.yaw;
  const rightInput = (playerKeys.has('KeyD') || playerKeys.has('ArrowRight') ? 1 : 0) - (playerKeys.has('KeyA') || playerKeys.has('ArrowLeft') ? 1 : 0) + touchControls.axis.x;
  const forwardInput = (playerKeys.has('KeyW') || playerKeys.has('ArrowUp') ? 1 : 0) - (playerKeys.has('KeyS') || playerKeys.has('ArrowDown') ? 1 : 0) + touchControls.axis.y;
  const magnitude = Math.hypot(rightInput, forwardInput);
  const body = cyril.userData.body;
  if (magnitude) {
    // Same camera-relative basis as the source game: W always moves up-screen,
    // D always moves right-screen, regardless of the viewing angle.
    const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const direction = forward.multiplyScalar(forwardInput / magnitude).add(right.multiplyScalar(rightInput / magnitude));
    const stride = dt * 3.15 * Math.min(1, magnitude);
    const next = collisionWorld
      ? movePlayer(
          { x: cyril.position.x, z: cyril.position.z },
          { x: direction.x * stride, z: direction.z * stride },
          collisionWorld,
        )
      : { x: cyril.position.x + direction.x * stride, z: cyril.position.z + direction.z * stride };
    cyril.position.x = next.x;
    cyril.position.z = next.z;
    cyril.position.y = collisionWorld ? groundHeight(next, collisionWorld) : .04;
    cyril.rotation.y = Math.atan2(direction.x, direction.z);
    body.position.y = .45 + Math.abs(Math.sin(t * 11)) * .07;
    cyril.userData.shadow.scale.setScalar(.92 + Math.sin(t * 11) * .05);
  } else {
    body.position.y = .45 + Math.sin(t * 2.2) * .025;
    cyril.userData.shadow.scale.setScalar(1);
  }
}
function animate(){
  requestAnimationFrame(animate);
  const dt=Math.min(clock.getDelta(), .05),t=clock.elapsedTime;
  if (!viewVisible || document.hidden) return;
  cameraControls.step(dt);
  const { yaw, distance: cameraDistance } = cameraControls.state;
  WORLD.rotation.y=0;
  WORLD.position.y=0;
  if (worldActive && !cameraControls.blocked) moveCyril(dt,t);
  const playerY = collisionWorld ? groundHeight({ x: cyril.position.x, z: cyril.position.z }, collisionWorld) : 0;
  const desiredTarget = worldActive ? new THREE.Vector3(cyril.position.x, playerY + .8, cyril.position.z) : new THREE.Vector3(-1.6, .6, 0);
  const distance = worldActive ? cameraDistance : (innerWidth < 700 ? 28 : 23);
  const offset = new THREE.Vector3(Math.sin(yaw) * Math.cos(.78) * distance, Math.sin(.78) * distance, Math.cos(yaw) * Math.cos(.78) * distance);
  const smoothing = 1-Math.exp(-8*dt);
  cameraLookAt.lerp(desiredTarget,smoothing);
  camera.position.lerp(desiredTarget.add(offset),smoothing);
  if (cloudFollowing) {
    const followOffset = new THREE.Vector3(.62, 0, .72).applyAxisAngle(new THREE.Vector3(0, 1, 0), cyril.rotation.y);
    const cloudTarget = new THREE.Vector3(cyril.position.x + followOffset.x, .075, cyril.position.z + followOffset.z);
    cloudCompanion.position.lerp(cloudTarget, 1-Math.exp(-5*dt));
    cloudCompanion.position.y = collisionWorld ? groundHeight({ x: cloudCompanion.position.x, z: cloudCompanion.position.z }, collisionWorld) : .075;
    const cloudHeading = Math.atan2(cyril.position.x-cloudCompanion.position.x, cyril.position.z-cloudCompanion.position.z);
    const cloudTurn = Math.atan2(Math.sin(cloudHeading-cloudCompanion.rotation.y), Math.cos(cloudHeading-cloudCompanion.rotation.y));
    cloudCompanion.rotation.y += cloudTurn * (1-Math.exp(-9*dt));
  }
  camera.lookAt(cameraLookAt);
  nightVillage.update(t, dt, camera, renderer.getDrawingBufferSize(renderSize));
  renderer.render(scene,camera);
}
// Read-only development diagnostics; Vite removes this from production builds.
if (import.meta.env.DEV) window.__explorationTestState = () => ({
  x: cyril.position.x, z: cyril.position.z, ...cameraControls.state,
  blocked: cameraControls.blocked, axis: { ...touchControls.axis },
});
updateProgress(); animate();

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { groundHeight, movePlayer } from './village-physics.js';
import { anniversaryLetter } from './anniversary-letter.js';
import { createCameraControls } from '../../../src/camera-controls.js';
import { createTownActivities } from './town-activities.js';
import { publicUrl } from '../../../src/public-url.js';
import { findMemoryPhoto } from '../../../src/memory-photos.js';
import { createCloudCompanion } from '../../../src/cloud-companion.js';
import { createMobileControls } from '../../../src/mobile-controls.js';
import './style.css';
import './town-activities.css';
import '../../../src/mobile-controls.css';

const canvas = document.querySelector('#world');
canvas.tabIndex = 0;
const scene = new THREE.Scene();
// Base-game-style cream universe. The village itself supplies all of the visual depth.
scene.background = new THREE.Color('#f1efe2');
scene.fog = new THREE.Fog('#f1efe2', 22, 62);

const camera = new THREE.PerspectiveCamera(innerWidth / innerHeight < .8 ? 60 : 52, innerWidth / innerHeight, 0.1, 100);
// Starts on the player-facing game camera. It follows Cyril at a fixed, friendly angle
// and never allows an orbit below the island.
camera.position.set(0, 9.8, 15.9);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, matchMedia('(any-pointer: coarse)').matches ? 1.35 : 1.65));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.16;

// One illustrated background adds real atmosphere without a heavy 3D skybox.
const skyTexture = new THREE.TextureLoader().load(publicUrl('assets/world-sky-v1.png'));
skyTexture.colorSpace = THREE.SRGBColorSpace;
const sky = new THREE.Mesh(
  new THREE.PlaneGeometry(78, 46),
  new THREE.MeshBasicMaterial({ map: skyTexture, depthWrite: false, fog: false, transparent: true, opacity: .38 })
);
sky.position.set(0, 10, -29);
sky.scale.set(1.25, 1.25, 1);
scene.add(sky);

const WORLD = new THREE.Group();
scene.add(WORLD);
const clickables = [];
const discovered = new Set();
let anniversaryLetterOpened = false;
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const memoryPhotoSlots = Array.from({ length: 12 }, (_, index) => index + 1);
const cameraControls = createCameraControls(undefined, { defaultDistance: 11.8, minDistance: 10.2, maxDistance: 16 });
let worldActive = false, villageModeActive = false;
const cameraLookAt = new THREE.Vector3(0, .8, 8.2);
const animatedVillageObjects = [];
const gltfLoader = new GLTFLoader();
const playerKeys = new Set();
const touchControls = createMobileControls({ onZoom: direction => cameraControls.nudgeZoom(direction) });
function syncTouchControls() { touchControls.setEnabled(worldActive && viewVisible && !cameraControls.blocked && !document.hidden); }
let collisionWorld = null;
const criticalAssets = [];
const collisionReady = fetch(publicUrl('assets/duomaomao-world.json'))
  .then(response => response.ok ? response.json() : Promise.reject(new Error('Village collision map unavailable')))
  .then(world => {
    if (!Number.isFinite(world.radius) || !Array.isArray(world.solids)) throw new Error('Invalid collision map');
    collisionWorld = world;
  });
criticalAssets.push(collisionReady);

scene.add(new THREE.HemisphereLight('#fff7e5', '#aeb69c', 2.6));
const sun = new THREE.DirectionalLight('#fff0d5', 3);
sun.position.set(-9, 15, 7); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); scene.add(sun);

function material(color, roughness = .78) { return new THREE.MeshStandardMaterial({ color, roughness }); }
function mesh(geometry, color, position, options = {}) {
  const item = new THREE.Mesh(geometry, material(color, options.roughness));
  item.position.set(...position); item.castShadow = options.shadow ?? true; item.receiveShadow = true;
  if (options.scale) item.scale.set(...options.scale);
  WORLD.add(item); return item;
}
function glow(color, position, scale = 1) {
  const light = new THREE.PointLight(color, 1.7, 5); light.position.set(...position); WORLD.add(light);
  const orb = mesh(new THREE.SphereGeometry(.12 * scale, 20, 20), color, position, { roughness: .25, shadow: false });
  orb.userData.glow = true; return orb;
}
function labelText(canvasText, color = '#48635a') {
  const c = document.createElement('canvas'); c.width = 512; c.height = 160;
  const ctx = c.getContext('2d'); ctx.fillStyle = color; ctx.font = '700 52px Georgia'; ctx.textAlign = 'center';
  ctx.fillText(canvasText, 256, 95);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true }));
  sprite.scale.set(3.1, .97, 1); return sprite;
}
function addCloud(x, y, z, scale = 1) {
  const cloud = new THREE.Group();
  [[0,0,0,.72], [.65,.03,0,.5], [-.58,-.03,.06,.46], [.16,.29,0,.54]].forEach(([a,b,c,d]) => {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(d * scale, 16, 16), material('#d4d5e6'));
    puff.position.set(a * scale, b * scale, c * scale); cloud.add(puff);
  }); cloud.position.set(x,y,z); WORLD.add(cloud); return cloud;
}
function register(object, id, title, subtitle) { object.userData = { id, title, subtitle }; clickables.push(object); }
function loadWorldModel(name, position, scale = 1, options = {}) {
  gltfLoader.load(publicUrl(`assets/models/duomaomao/${name}.glb`), gltf => {
    const model = gltf.scene;
    model.position.set(...position);
    model.scale.setScalar(scale);
    if (options.rotation) model.rotation.set(...options.rotation);
    model.traverse(child => {
      if (!child.isMesh) return;
      child.castShadow = true;
      child.receiveShadow = true;
      if (options.interaction) register(child, options.interaction.id, options.interaction.title, options.interaction.subtitle);
    });
    model.visible = !villageModeActive;
    WORLD.add(model);
  }, undefined, error => console.warn(`Could not load ${name}.glb`, error));
}
function loadFullVillage() {
  const ready = gltfLoader.loadAsync(publicUrl('assets/models/duomaomao/village.glb')).then(async gltf => {
    const village = gltf.scene;
    const meadow = await new THREE.TextureLoader().loadAsync(publicUrl('assets/textures/duomaomao-meadow.png'));
    meadow.colorSpace = THREE.SRGBColorSpace;
    village.traverse(object => {
      if (object.name === 'windmill_sails') animatedVillageObjects.push(object);
      if (!object.isMesh) return;
      object.castShadow = true; object.receiveShadow = true;
      for (const surface of Array.isArray(object.material) ? object.material : [object.material]) {
        if (surface.name === 'meadow_grass') {
          surface.map = meadow; surface.color.set('#ffffff'); surface.needsUpdate = true;
        }
      }
    });
    WORLD.add(village);
  });
  criticalAssets.push(ready);
}
function addInteractionZone(position, size, interaction) {
  const zone = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  zone.position.set(...position); zone.userData = interaction; WORLD.add(zone); clickables.push(zone);
}
function flowerPatch(x, z, petals = 12) {
  for (let i = 0; i < petals; i++) {
    const angle = i * 2.399, radius = .18 + (i % 5) * .14;
    const px = x + Math.cos(angle) * radius, pz = z + Math.sin(angle) * radius;
    const stem = mesh(new THREE.CylinderGeometry(.012, .017, .18 + (i % 3) * .025, 5), '#46745f', [px, 1.0, pz], { shadow: false });
    const color = i % 4 === 0 ? '#f2c66d' : i % 3 ? '#d779a1' : '#aa8acb';
    for (let p = 0; p < 4; p++) {
      const petal = mesh(new THREE.SphereGeometry(.055, 8, 8), color, [px + Math.cos(p * Math.PI / 2) * .048, 1.105 + (i % 3) * .012, pz + Math.sin(p * Math.PI / 2) * .048], { shadow: false });
      petal.scale.set(1.25, .38, .72);
    }
    mesh(new THREE.SphereGeometry(.035, 8, 8), '#e6a85c', [px, 1.11 + (i % 3) * .012, pz], { shadow: false });
  }
}
function grassClump(x, z, scale = 1) {
  for (let i = 0; i < 5; i++) {
    const blade = mesh(new THREE.ConeGeometry(.035 * scale, (.26 + i * .025) * scale, 4), i % 2 ? '#3f725f' : '#578967', [x + (i - 2) * .045 * scale, .95 + .12 * scale, z + ((i % 3) - 1) * .035 * scale], { shadow: false });
    blade.rotation.z = (i - 2) * .17;
  }
}
function tree(x, z, size = 1) {
  mesh(new THREE.CylinderGeometry(.11 * size, .18 * size, .95 * size, 8), '#6d4c4b', [x, 1.2 * size, z]);
  [[0, 2.0, 0, .56], [.35, 1.88, .1, .42], [-.34, 1.84, .1, .4], [.03, 2.3, .04, .42]].forEach(([a,b,c,d]) => {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(d * size, 14, 14), material('#4f8066'));
    leaf.position.set(x + a * size, b * size, z + c * size); leaf.castShadow = true; WORLD.add(leaf);
  });
}

// Floating island
const island = mesh(new THREE.CylinderGeometry(7.2, 4.3, 1.35, 9), '#4e7e61', [0, .1, 0]);
const soil = mesh(new THREE.CylinderGeometry(6.7, 4.28, 1.23, 9), '#704b47', [0, -.3, 0]);
mesh(new THREE.ConeGeometry(3.8, 3.5, 8), '#513943', [0, -2.55, 0], { shadow: false });
mesh(new THREE.CylinderGeometry(7.08, 6.8, .17, 64), '#65976a', [0, .78, 0], { shadow: false });
// A substantial cloud bed conceals the rock underside from every permitted viewing angle.
for (const [x, y, z, s] of [[-4.8,-3.45,1.5,2.65],[-1.8,-3.55,.7,3.15],[1.6,-3.5,.9,3.35],[5.0,-3.42,1.8,2.45],[0,-3.72,-1.9,3.6]]) {
  addCloud(x, y, z, s);
}
for (let i = 0; i < 34; i++) {
  const angle = i * 2.4, radius = 2.2 + (i % 8) * .48;
  flowerPatch(Math.cos(angle) * radius, Math.sin(angle) * radius, 4 + i % 5);
}
for (let i = 0; i < 72; i++) {
  const angle = i * 2.17, radius = 1.8 + (i % 11) * .41;
  grassClump(Math.cos(angle) * radius, Math.sin(angle) * radius, .65 + (i % 4) * .1);
}
tree(-5.4, -1.25, .76); tree(5.25, 1.95, .66); tree(-.9, 4.8, .57); tree(5.3, -1.45, .53);
for (let i = 0; i < 13; i++) {
  const a = i / 13 * Math.PI * 2; const r = 6.2 + (i % 2) * .42;
  mesh(new THREE.ConeGeometry(.18 + (i % 3) * .05, .8, 7), '#d6b17b', [Math.cos(a)*r, -.75, Math.sin(a)*r], { shadow: false });
}

// water / glow garden
const pond = mesh(new THREE.CylinderGeometry(1.56, 1.56, .06, 32), '#3b7190', [-2.5, .81, .5], { roughness: .15 });
pond.rotation.x = 0; glow('#8cc5d6', [-2.5, 1.3, .5], 1.2);
for (let i=0;i<8;i++) { const a=i/8*Math.PI*2; mesh(new THREE.SphereGeometry(.14,12,12), i%2?'#d779a1':'#aa8acb', [-2.5+Math.cos(a)*1.2,.94,.5+Math.sin(a)*1.2], {shadow:false}); }

// bridge to distance
const bridge = new THREE.Group();
for (let i=0;i<8;i++) { const slab = new THREE.Mesh(new THREE.BoxGeometry(.8,.18,1.1), material(i%2?'#8c719e':'#d4ad67')); slab.position.set(0,.85,-3.3-i*.88); bridge.add(slab); }
WORLD.add(bridge);
const starPortal = mesh(new THREE.TorusGeometry(1.15,.15,16,36), '#9373b4', [0,2.25,-10.5], {roughness:.35});
starPortal.rotation.x = Math.PI/2; glow('#c4a7e0',[0,2.25,-10.5],1.4); register(starPortal,'sky','The long-distance sky','Every mile leads back to us.');
const skyLabel=labelText('INDIA  ✦  PHILIPPINES'); skyLabel.position.set(0,3.9,-10.5); skyLabel.visible = false;

// apartment portal
const house = new THREE.Group();
const houseBase = new THREE.Mesh(new THREE.BoxGeometry(3.85,2.65,2.95), material('#e7d3bd')); houseBase.position.set(3.1,2.05,.3); houseBase.castShadow=true; house.add(houseBase);
const roofShape = new THREE.Shape(); roofShape.moveTo(-2.35, 0); roofShape.lineTo(2.35, 0); roofShape.lineTo(0, 1.82); roofShape.lineTo(-2.35, 0);
const roof = new THREE.Mesh(new THREE.ExtrudeGeometry(roofShape, { depth: 3.32, bevelEnabled: true, bevelSegments: 2, bevelSize: .06, bevelThickness: .06 }), material('#604466'));
roof.position.set(3.1,3.32,-1.37); roof.castShadow=true; house.add(roof);
const chimney = new THREE.Mesh(new THREE.BoxGeometry(.48,1.38,.54), material('#a85e61')); chimney.position.set(4.23,4.55,.02); chimney.rotation.z=-.04; chimney.castShadow=true; house.add(chimney);
const chimneyTop = new THREE.Mesh(new THREE.BoxGeometry(.62,.12,.68), material('#d4ad67')); chimneyTop.position.set(4.23,5.25,.02); house.add(chimneyTop);
const door = new THREE.Mesh(new THREE.BoxGeometry(.9,1.48,.09), material('#38645d')); door.position.set(3.1,1.44,1.82); house.add(door);
const doorArch = new THREE.Mesh(new THREE.TorusGeometry(.45,.055,8,18,Math.PI), material('#d4ad67')); doorArch.position.set(3.1,2.18,1.88); house.add(doorArch);
for (const dx of [-1.05, 1.05]) {
  const window = new THREE.Mesh(new THREE.BoxGeometry(.62,.72,.09), material('#f0b85c', .22));
  window.position.set(3.1 + dx, 2.45, 1.82); house.add(window);
  const frameA = new THREE.Mesh(new THREE.BoxGeometry(.055,.81,.11), material('#704b47')); frameA.position.set(3.1 + dx,2.45,1.89); house.add(frameA);
  const frameB = new THREE.Mesh(new THREE.BoxGeometry(.71,.055,.11), material('#704b47')); frameB.position.set(3.1 + dx,2.45,1.89); house.add(frameB);
  const planter = new THREE.Mesh(new THREE.BoxGeometry(.86,.18,.28), material('#87504f')); planter.position.set(3.1 + dx,1.91,1.98); house.add(planter);
  for (let p=0;p<4;p++) { const bloom = new THREE.Mesh(new THREE.SphereGeometry(.07,8,8), material(p%2?'#d779a1':'#aa8acb')); bloom.position.set(3.1 + dx + (p-1.5)*.16,2.06,2.0); house.add(bloom); }
}
const porch = new THREE.Mesh(new THREE.BoxGeometry(1.65,.15,.85), material('#c99567')); porch.position.set(3.1,.98,2.2); house.add(porch);
const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(1.8,.12,.74), material('#80546f')); porchRoof.position.set(3.1,3.08,2.16); porchRoof.rotation.x=.32; house.add(porchRoof);
for (const dx of [-.72,.72]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(.045,.055,1.5,8),material('#a85e61')); post.position.set(3.1+dx,2.22,2.38);house.add(post); }
const lantern = new THREE.PointLight('#f0b85c',1.3,3);lantern.position.set(3.1,2.88,2.5);house.add(lantern);
house.position.y = 0; WORLD.add(house); glow('#ffe7a2',[3.1,2.1,2.2],.9); register(houseBase,'apartment','The Cozy Apartment','Movie nights, study calls, dancing, and all the soft places.');
const houseLabel=labelText('OUR LITTLE HOME'); houseLabel.position.set(3.1,5.35,.3); houseLabel.visible = false;

// nurse garden
const clinic = new THREE.Group();
const clinicBase = new THREE.Mesh(new THREE.CylinderGeometry(1.28,1.38,1.55,20), material('#fdf6e9')); clinicBase.position.set(-3.65,1.7,-2.1); clinicBase.castShadow = true; clinic.add(clinicBase);
const crossA = new THREE.Mesh(new THREE.BoxGeometry(.18,.78,.08),material('#91c9a7'));crossA.position.set(-3.65,2.12,-.72);clinic.add(crossA);
const crossB = new THREE.Mesh(new THREE.BoxGeometry(.78,.18,.08),material('#91c9a7'));crossB.position.set(-3.65,2.12,-.73);clinic.add(crossB);
WORLD.add(clinic); glow('#d6ffe1',[-3.65,2.7,-1.5]); register(clinicBase,'nurse','Nurse Cyril’s Garden','For the beautiful, brave nurse you became.');
const nurseLabel=labelText('NURSE CYRIL'); nurseLabel.position.set(-3.65,3.55,-2.1); nurseLabel.visible = false;

// dance platform
const dance = mesh(new THREE.CylinderGeometry(1.5,1.62,.25,20),'#dac9f3',[3.9,.98,-3.4]);
for(let i=0;i<4;i++){const note=mesh(new THREE.SphereGeometry(.19,12,12),'#f3a8c7',[3.9+Math.cos(i*1.57)*.88,1.4,-3.4+Math.sin(i*1.57)*.88],{shadow:false}); note.userData.bob=i;}
glow('#f8c2dc',[3.9,2.4,-3.4]); register(dance,'dance','Cyril’s Dance Cloud','Move like nobody is watching—because you make every room brighter.');
const danceLabel=labelText('DANCE CLOUD'); danceLabel.position.set(3.9,3.08,-3.4); danceLabel.visible = false;

// cinema
const cinema = new THREE.Group();
const screen = new THREE.Mesh(new THREE.BoxGeometry(2.6,1.45,.12),material('#f7f1e4')); screen.position.set(-3.7,2.2,2.8); cinema.add(screen);
const screenFrame=new THREE.Mesh(new THREE.BoxGeometry(2.84,1.7,.08),material('#b79670'));screenFrame.position.set(-3.7,2.2,2.72);cinema.add(screenFrame);
const seats=new THREE.Mesh(new THREE.BoxGeometry(2.4,.5,.7),material('#bd9bd2')); seats.position.set(-3.7,1.25,3.7);cinema.add(seats); WORLD.add(cinema);
glow('#ffe5a6',[-3.7,2.6,3.65]); register(screen,'cinema','Christmas Movie Nights','The best seats in the house were always wherever we watched together.');
const cinemaLabel=labelText('MOVIE NIGHTS'); cinemaLabel.position.set(-3.7,3.55,2.8); cinemaLabel.visible = false;

// Curated low-poly asset layer (Duomaomao art pack, MIT; license retained beside models).
// It replaces the blockout cottage and enriches the world without touching letters or interactions.
house.visible = false;
loadWorldModel('island', [0, .81, 0], .51);
loadWorldModel('cottage-mint', [3.1, .83, .3], 1.25, {
  interaction: { id: 'apartment', title: 'The Cozy Apartment', subtitle: 'Movie nights, study calls, dancing, and all the soft places.' }
});
loadWorldModel('pond', [-2.5, .84, .5], .62);
loadWorldModel('bridge', [-2.5, .9, .5], .6, { rotation: [0, Math.PI / 2, 0] });
loadWorldModel('oak', [-5.15, .84, -1.1], .74);
loadWorldModel('oak', [5.35, .84, 1.45], .58, { rotation: [0, .7, 0] });
loadWorldModel('pine', [-.95, .84, 4.7], .52, { rotation: [0, -.5, 0] });
loadWorldModel('pine', [5.25, .84, -1.4], .48, { rotation: [0, 1.1, 0] });
loadWorldModel('bench', [-4.2, .85, 2.5], .76, { rotation: [0, .3, 0] });
loadWorldModel('lamp', [2.05, .84, 2.55], .78);
loadWorldModel('lamp', [-3.2, .84, 2.1], .7, { rotation: [0, .4, 0] });
for (const [x, z, rotation] of [[-4.6,1.7,0],[1.25,3.9,.4],[4.75,-2.3,.8],[-.2,-1.9,1.1]]) {
  loadWorldModel('bush', [x, .84, z], .78, { rotation: [0, rotation, 0] });
}
for (const [x, z, rotation] of [[-4.45,.1,.2],[-1.1,3.2,.8],[1.45,-1.2,1.4],[4.8,2.9,.4],[-.5,4.5,1.8]]) {
  loadWorldModel('flowers', [x, .84, z], .76, { rotation: [0, rotation, 0] });
}
for (const [x, z] of [[-5.1,2.6],[-.35,2.6],[4.25,-.8]]) loadWorldModel('mushrooms', [x, .84, z], .6);

// Switch from the small prototype scene to the complete supplied town scene.
villageModeActive = true;
sky.visible = false;
WORLD.children.forEach(child => { child.visible = false; });
// Hidden prototype meshes remain ray-castable in Three.js, so discard their old targets.
clickables.length = 0;
loadFullVillage();
addInteractionZone([4.55, 1.35, -3.9], [2.3, 2.7, 2.2], { id: 'apartment', title: 'Our little home', subtitle: 'Movie nights, study calls, dancing, and all the soft places.' });
addInteractionZone([-5.65, 1.35, -1.8], [2.25, 2.7, 2.15], { id: 'cinema', title: 'Christmas movie nights', subtitle: 'The best seats in the house were always together.' });
addInteractionZone([-.5, 2.25, -3.3], [2.8, 4.5, 2.8], { id: 'nurse', title: 'Nurse Cyril’s garden', subtitle: 'A proud little corner for the beautiful, brave nurse you became.' });
addInteractionZone([4.3, 1.2, 3.5], [2.7, 2.3, 2.1], { id: 'dance', title: 'Cyril’s dance corner', subtitle: 'Move like nobody is watching.' });
addInteractionZone([-4.1, .42, 3.5], [3.25, .8, 2.25], { id: 'comfort', title: 'The comfort pond', subtitle: 'A quiet place when you need one.' });

// White album frames hang on the existing conical pine beside the windmill.
function createMemoryFrames() {
  const frames = new THREE.Group();
  const ornamentPositions = [[-.34,.84,.56], [.34,1.08,.54], [-.12,1.43,.45]];
  ornamentPositions.forEach(([x, y, z], index) => {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(.42, .54, .075), material('#fffdf8', .4));
    frame.position.set(x, y, z); frame.rotation.z = (index % 2 ? -.1 : .1); frame.castShadow = true;
    register(frame, 'gallery', 'The Memory Tree', 'Our little album is waiting inside.');
    frames.add(frame);
    const blankPortrait = new THREE.Mesh(new THREE.BoxGeometry(.32, .43, .012), material('#f4eff2', .55));
    blankPortrait.position.set(x, y, z + .045); blankPortrait.rotation.z = frame.rotation.z; frames.add(blankPortrait);
    const ribbon = new THREE.Mesh(new THREE.SphereGeometry(.045, 8, 8), material(index % 2 ? '#b99bd4' : '#e8c982'));
    ribbon.position.set(x, y + .28, z + .04); frames.add(ribbon);
  });
  frames.position.set(-8.159, .075, -4.38);
  WORLD.add(frames);
  return frames;
}
createMemoryFrames();

// Original player character: Cyril is intentionally separate from the animal assets.
// The input scheme is adapted for this smaller, exploration-first world.
function createCyril() {
  const root = new THREE.Group();
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(.48, 24), new THREE.MeshBasicMaterial({ color: '#182238', transparent: true, opacity: .28, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = .02; root.add(shadow);
  const body = new THREE.Group(); body.position.y = .45; root.add(body);
  // Muted teal, cream, and apricot echo the village roofs and paths without blending into the grass.
  const skin = material('#bd8068'), hair = material('#493832'), skirtColor = material('#547c79'), cardigan = material('#6f9189'), cream = material('#f5e7ce'), accent = material('#d99978');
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
  root.position.set(0, .04, 8.2); root.userData.body = body; root.userData.shadow = shadow;
  WORLD.add(root); return root;
}
const cyril = createCyril();

const cloudCompanion = createCloudCompanion({ world: WORLD, register });
let cloudFollowing = true;
window.setCloudFollowing = enabled => { cloudFollowing = Boolean(enabled); };

if (!villageModeActive) {
  for (const [x,y,z,s] of [[-11,8,-9,1.4],[9,9,-12,1.1],[-8,6,-15,.9],[10,4,-5,.7]]) addCloud(x,y,z,s);
  for(let i=0;i<95;i++){const star=mesh(new THREE.SphereGeometry(.018+(i%3)*.012,6,6),'#fff6c9',[(Math.random()-.5)*32,3+Math.random()*13,-11-Math.random()*21],{shadow:false});star.userData.star=true;}
}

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
  document.documentElement.dataset.letterOpen = 'true';
  window.dispatchEvent(new Event('anniversary-letter-change'));
  if (document.hasFocus()) $('#letter-close').focus({preventScroll:true});
  requestAnimationFrame(() => letterOverlay.classList.add('is-open'));
}
function hideAnniversaryLetter() {
  document.documentElement.dataset.letterOpen = 'false';
  window.dispatchEvent(new Event('anniversary-letter-change'));
  letterOverlay.classList.remove('is-open');
  setTimeout(() => { letterOverlay.hidden = true; resumeWorldInput('letter'); if(document.hasFocus())canvas.focus({preventScroll:true}); }, 360);
}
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
function updateProgress() { const count = discovered.size; $('#progress-count').textContent = `${count} / 6`; $('#progress-fill').style.width = `${Math.min(count/6*100,100)}%`; }
function recordDiscovery(key) { if (!discovered.has(key)) { discovered.add(key); updateProgress(); } }
window.resetDiscoveries = () => { closeModal(); discovered.clear(); updateProgress(); };
const townActivities = createTownActivities({
  content: $('#modal-content'),
  open: (title, kicker) => {
    suspendWorldInput('modal');
    $('#modal-title').textContent = title; $('#modal-kicker').textContent = kicker;
    modal.classList.add('is-open'); modal.setAttribute('aria-hidden', 'false');
  },
  discover: recordDiscovery,
});
function showModal(key) { townActivities.cleanup(); if (townActivities.open(key)) return; if (key === 'gallery') return showPhotoGallery(); const d=data[key]; if(!d)return; suspendWorldInput('modal'); $('#modal-kicker').textContent=d.kicker; $('#modal-title').textContent=d.title; $('#modal-content').innerHTML=d.body; modal.classList.add('is-open'); modal.setAttribute('aria-hidden','false'); if(['nurse','dance','cinema','comfort','apartment'].includes(key)) recordDiscovery(key); }
function closeModal(){townActivities.cleanup();modal.classList.remove('is-open');modal.setAttribute('aria-hidden','true');resumeWorldInput('modal');canvas.focus({preventScroll:true});}
function selectRoom(key) {
  if(key==='home'){if(!letterOverlay.hidden)hideAnniversaryLetter();homePanel.classList.add('is-active');roomPanel.classList.remove('is-active');worldActive=false;playerKeys.clear();syncTouchControls();return;}
  if(key==='town'){homePanel.classList.remove('is-active');roomPanel.classList.remove('is-active');worldActive=true;syncTouchControls();return;}
  const d=data[key]; $('#room-kicker').textContent=d.kicker; $('#room-title').textContent=d.title; $('#room-description').textContent=key==='apartment'?'A soft place for every version of us.':d.body.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
  $('#room-actions').innerHTML=`<button class="primary-button" data-open-modal="${key}">Explore this place <span>→</span></button>`;
  homePanel.classList.remove('is-active');roomPanel.classList.add('is-active');
}
function setActiveNav(room) { document.querySelectorAll('.nav-button').forEach(button => button.classList.toggle('active', button.dataset.room === room)); }

$('#enter-world').addEventListener('click',()=>{homePanel.classList.remove('is-active'); worldActive = true; setActiveNav('town'); syncTouchControls(); if (anniversaryLetter.enabled && !anniversaryLetterOpened) { anniversaryLetterOpened = true; showAnniversaryLetter(); }});
$('#back-home').addEventListener('click',()=>{setActiveNav('town');selectRoom('town');});
document.addEventListener('click',e=>{const btn=e.target.closest('[data-open-modal]');if(btn)showModal(btn.dataset.openModal); if(e.target.closest('[data-close-modal]'))closeModal(); const memory=e.target.closest('[data-memory]');if(memory)showModal(memory.dataset.memory);});
$('#letter-close').addEventListener('click', hideAnniversaryLetter);
document.querySelectorAll('.nav-button').forEach(btn=>btn.addEventListener('click',()=>{setActiveNav(btn.dataset.room);selectRoom(btn.dataset.room)}));
$('#sound-toggle').addEventListener('click',openMusicPanel);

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
  if (event.key==='Escape' && !letterOverlay.hidden) { hideAnniversaryLetter(); event.preventDefault(); return; }
  if (event.key==='Escape' && modal.classList.contains('is-open')) { closeModal(); event.preventDefault(); return; }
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
  const {yaw, distance: cameraDistance} = cameraControls.state;
  WORLD.rotation.y=0;
  WORLD.position.y=0;
  if (worldActive && !cameraControls.blocked) moveCyril(dt,t);
  const playerY = collisionWorld ? groundHeight({ x: cyril.position.x, z: cyril.position.z }, collisionWorld) : 0;
  const desiredTarget = new THREE.Vector3(cyril.position.x, playerY + .8, cyril.position.z);
  const offset = new THREE.Vector3(Math.sin(yaw) * Math.cos(.86) * cameraDistance, Math.sin(.86) * cameraDistance, Math.cos(yaw) * Math.cos(.86) * cameraDistance);
  const smoothing = 1-Math.exp(-8*dt);
  cameraLookAt.lerp(desiredTarget,smoothing);
  camera.position.lerp(desiredTarget.add(offset),smoothing);
  animatedVillageObjects.forEach(object=>{object.rotation.z += dt*.3;});
  if (cloudFollowing) {
    const followOffset = new THREE.Vector3(.62, 0, .72).applyAxisAngle(new THREE.Vector3(0, 1, 0), cyril.rotation.y);
    const cloudTarget = new THREE.Vector3(cyril.position.x + followOffset.x, .075, cyril.position.z + followOffset.z);
    cloudCompanion.position.lerp(cloudTarget, 1-Math.exp(-5*dt));
    cloudCompanion.position.y = collisionWorld ? groundHeight({ x: cloudCompanion.position.x, z: cloudCompanion.position.z }, collisionWorld) : .075;
    const cloudHeading = Math.atan2(cyril.position.x-cloudCompanion.position.x, cyril.position.z-cloudCompanion.position.z);
    const cloudTurn = Math.atan2(Math.sin(cloudHeading-cloudCompanion.rotation.y), Math.cos(cloudHeading-cloudCompanion.rotation.y));
    cloudCompanion.rotation.y += cloudTurn * (1-Math.exp(-9*dt));
  }
  WORLD.traverse(o=>{if(o.userData.glow)o.scale.setScalar(1+Math.sin(t*2)*.11);if(o.userData.star)o.visible=Math.sin(t*2+o.position.x)>-.25;});
  camera.lookAt(cameraLookAt);
  renderer.render(scene,camera);
}
Promise.all(criticalAssets).then(() => {
  $('#world-status').hidden = true;
  $('#enter-world').disabled = false;
  $('[data-room="town"]').disabled = false;
  document.documentElement.dataset.worldStatus = 'ready';
  window.dispatchEvent(new Event('world-status-change'));
}).catch(error => {
  console.error(error);
  $('#world-status').textContent = 'The town could not finish loading. Please refresh to try again.';
  document.documentElement.dataset.worldStatus = 'error';
  window.dispatchEvent(new Event('world-status-change'));
});
// Read-only development diagnostics; Vite removes this from production builds.
if (import.meta.env.DEV) window.__explorationTestState = () => ({
  x: cyril.position.x, z: cyril.position.z, ...cameraControls.state,
  blocked: cameraControls.blocked, axis: { ...touchControls.axis },
});
updateProgress(); animate();

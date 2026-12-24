import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createNightVillage } from '../src/night-village.js';
import { movePlayer, groundHeight } from '../src/village-physics.js';
import { worldSettings } from '../src/world-settings.js';
import { createRiverPetalSampler } from '../src/night-districts.js';

// Exercise actual model geometry and world construction without WebGL.
// Browser texture decoding and the final appearance still require visual review.
globalThis.ProgressEvent ??= class { constructor(type, values) { Object.assign(this, {type}, values); } };
globalThis.document = {
  createElement: () => ({
    getContext: () => ({
      createRadialGradient: () => ({ addColorStop() {} }),
      fillRect() {}, strokeRect() {}, fillText() {},
    }),
  }),
};
const loaded = new Set();
const textureLoads = [];
THREE.TextureLoader.prototype.loadAsync = async function(url) {
  textureLoads.push(url);
  assert.ok((await fs.stat(new URL('../public' + url, import.meta.url))).size > 0, 'Missing meadow texture');
  return new THREE.Texture();
};
GLTFLoader.prototype.loadAsync = async function(url) {
  const path = new URL('../public' + url, import.meta.url);
  const data = JSON.parse(await fs.readFile(path, 'utf8'));
  for (const image of data.images ?? []) {
    if (image.uri) assert.ok((await fs.stat(new URL(image.uri, path))).size > 0, 'Missing texture: ' + image.uri);
  }
  for (const buffer of data.buffers ?? []) {
    const binary = await fs.readFile(new URL(buffer.uri, path));
    assert.equal(binary.length, buffer.byteLength);
    buffer.uri = 'data:application/octet-stream;base64,' + binary.toString('base64');
  }
  // Skip only image decoding, retaining meshes, transforms and material factors.
  for (const surface of data.materials ?? []) {
    if (surface.pbrMetallicRoughness) delete surface.pbrMetallicRoughness.baseColorTexture;
  }
  loaded.add(url);
  return new Promise((resolve, reject) => this.parse(JSON.stringify(data), '', resolve, reject));
};
const scene = new THREE.Scene();
const world = new THREE.Group();
scene.add(world);
const interactions = new Set();
const village = createNightVillage({scene, world, register: (_, id) => interactions.add(id)});
await village.ready;
world.updateMatrixWorld(true);
const meadow=world.children.find(object=>object.userData.feature==='night-meadow');
assert.ok(meadow?.material.map, 'Night meadow must use the Town grass texture');
assert.equal(meadow.material.map.colorSpace, THREE.SRGBColorSpace);
assert.equal(meadow.geometry.type, 'BufferGeometry', 'Do not restore the separate circular meadow');
assert.equal(world.children.find(object=>object.userData.feature==='river-outer-bank')?.material, meadow.material, 'Banks and meadow must use the same grass shading');
assert.equal(meadow.material.map.wrapS, THREE.RepeatWrapping);
assert.deepEqual(textureLoads,['/assets/textures/duomaomao-meadow.png']);
assert.equal(loaded.size, 24, 'Unexpected missing or extra asset templates');
assert.ok(world.children.some(object=>object.userData.feature==='sandstone-road'),'Moonlight sandstone road is missing');
for (const id of worldSettings.discoveries) assert.ok(interactions.has(id), 'Missing interaction: ' + id);
assert.equal(worldSettings.entryLetter,false,'Night entry should skip the anniversary letter');
assert.notEqual(worldSettings.treeAlbum,worldSettings.telescopeAlbum,'World albums must be independent');
for(const album of [worldSettings.treeAlbum,worldSettings.telescopeAlbum]){
  const files=await fs.readdir(new URL('../public'+album+'/',import.meta.url));
  assert.ok(files.some(file=>/^memory-\d{2}\.(jpg|jpeg|png|webp)$/i.test(file)), 'Album has no numbered photos');
}
const collision = village.collisionWorld;
const pavilion=collision.solids.find(solid=>solid.id==='wishing-pavilion');
const gateLeft=collision.solids.find(solid=>solid.id==='shrine-gate-left');
const gateRight=collision.solids.find(solid=>solid.id==='shrine-gate-right');
assert.ok(pavilion && gateLeft && gateRight, 'The shrine and both gate bases need collision');
assert.equal(collision.playerRadius,.4,'Collision must account for Cyril\'s dress');
const isolatedShrine={radius:20,playerRadius:collision.playerRadius,solids:[pavilion,gateLeft,gateRight]};
for(const [x,label] of [[-.645,'left gate base'],[.645,'right gate base'],[0,'pavilion']]){
  let approach={x,z:-4.7};
  for(let i=0;i<80;i++)approach=movePlayer(approach,{x:0,z:-.04},isolatedShrine);
  const boundary=x===0 ? -7.4+1.25 : -5.9+.29;
  assert.ok(approach.z>=boundary+.26, label+' lets Cyril enter the visible structure: '+JSON.stringify(approach));
}
for(const [x,label] of [[-3,'left'],[3,'right']]){
  let approach={x,z:-7.4};
  for(let i=0;i<80;i++)approach=movePlayer(approach,{x:x<0?.04:-.04,z:0},isolatedShrine);
  assert.ok(Math.abs(approach.x)>=1.4+.26, label+' side allows clipping into the pavilion');
}
for(const house of world.children.filter(item=>item.userData.asset==='House_4x5')){
  const id=house.position.x<0?'cinema':'apartment';
  const solid=collision.solids.find(item=>item.id==='house:'+id);
  assert.ok(solid,'Rotated house is missing collision: '+id);
  assert.ok(Math.abs(solid.yaw-house.rotation.y)<1e-8,'House collision did not rotate with the house');
  const facing=new THREE.Vector2(Math.sin(house.rotation.y),Math.cos(house.rotation.y));
  assert.ok(facing.dot(new THREE.Vector2(0,1))>.999,'Lit facade should face straight toward the entrance torii');
}
// Check every visible gate-base vertex, rather than trusting collider constants.
// Approach the stone feet from both road directions and both sides.
for(const gate of world.children.filter(item=>item.userData.asset==='ToriGate')){
  const prefix=gate.position.z>0?'entrance-gate':'shrine-gate';
  for(const side of ['left','right']){
    const solid=collision.solids.find(item=>item.id===prefix+'-'+side);
    assert.ok(solid,'Missing gate collision: '+prefix+'-'+side);
    const vertex=new THREE.Vector3();
    gate.traverse(part=>{
      if(!part.isMesh)return;
      const positions=part.geometry.attributes.position;
      for(let i=0;i<positions.count;i++){
        vertex.fromBufferAttribute(positions,i).applyMatrix4(part.matrixWorld);
        if(vertex.y>gate.position.y+.6*gate.scale.y || (vertex.x<gate.position.x)!==(side==='left'))continue;
        assert.ok(Math.abs(vertex.x-solid.x)<=solid.halfX+1e-6 && Math.abs(vertex.z-solid.z)<=solid.halfZ+1e-6,'Visible stone extends outside gate collision');
      }
    });
    const isolated={radius:30,playerRadius:collision.playerRadius,solids:[solid]};
    for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]){
      let p={x:solid.x+dx*2,z:solid.z+dz*2};
      for(let i=0;i<100;i++){
        p=movePlayer(p,{x:-dx*.04,z:-dz*.04},isolated);
        const gapX=Math.max(0,Math.abs(p.x-solid.x)-solid.halfX);
        const gapZ=Math.max(0,Math.abs(p.z-solid.z)-solid.halfZ);
        assert.ok(Math.hypot(gapX,gapZ)>=.4-1e-5,'Cyril clips a torii base: '+solid.id);
      }
    }
  }
}
for(const name of ['MarketStall_Table_Flat','MarketStall_Table_Tiered']){
  const object=world.children.find(item=>item.userData.asset===name);
  const bounds=new THREE.Box3().setFromObject(object);
  const solid=collision.solids.find(item=>item.id===object.userData.layoutId);
  assert.ok(solid,'Shop is missing its collider: '+name);
  assert.ok(Math.abs((solid.x-solid.halfX)-bounds.min.x)<.001);
  assert.ok(Math.abs((solid.x+solid.halfX)-bounds.max.x)<.001);
  assert.ok(Math.abs((solid.z+solid.halfZ)-bounds.max.z)<.001);
  let approach={x:solid.x,z:0};
  for(let i=0;i<70;i++)approach=movePlayer(approach,{x:0,z:.06},collision);
  assert.ok(approach.z<bounds.min.z,'Player enters shop geometry: '+name);
}
let player = {x: 0, z: 8.65};
for (let i=0; i<100; i++) player = movePlayer(player, {x:0,z:-.09}, collision);
assert.ok(player.z < 0, 'Torii entrance or central route is obstructed');
for (let i=0; i<100; i++) player = movePlayer(player, {x:.09,z:0}, collision);
assert.ok(player.x > 8, 'East arm of the crossroads is obstructed: ' + JSON.stringify(player));
player={x:7,z:0};
for (let i=0; i<100; i++) player = movePlayer(player, {x:.09,z:0}, collision);
assert.ok(player.x<9,'Player walks through the telescope tripod');
player={x:0,z:8.65};
for (let i=0; i<100; i++) player = movePlayer(player, {x:0,z:.09}, collision);
assert.ok(Math.hypot(player.x,player.z) <= collision.radius-.27+1e-5, 'Boundary does not contain the player');
player={x:0,z:0};
for (let i=0; i<100; i++) player=movePlayer(player,{x:0,z:-.09},collision);
assert.ok(player.z > -6, 'Player walks into the wishing pavilion');
assert.equal(groundHeight(player,collision),.075);
for (const object of world.children) {
  if (object.isGroup) {
    const bounds=new THREE.Box3().setFromObject(object);
    assert.ok(Number.isFinite(bounds.min.x), 'Invalid model bounds');
  }
}
const camera=new THREE.PerspectiveCamera(52,1.5,.1,120);
camera.position.set(0,12,18); camera.lookAt(0,0,0); camera.updateMatrixWorld();
village.update(1,1/60,camera);
village.releaseWish();
village.update(3,1/60,camera,new THREE.Vector2(1280,720));
village.update(30,1/60,camera,new THREE.Vector2(1280,720));
const findFeature = name => world.children.find(object => object.userData.feature === name);
for (const name of ['vermilion-entrance', 'market-dango-display', 'market-japanese-sign', 'tea-bamboo-screen', 'telescope-compass', 'telescope-celestial', 'river-drifting-petals', 'entrance-drifting-petals', 'district-steam']) {
  assert.ok(findFeature(name), 'Missing district identity: ' + name);
}
assert.equal(world.children.filter(object => object.isPointLight).length, 8, 'Districts must reuse the original light budget');
assert.ok(findFeature('market-light').intensity > findFeature('tea-light').intensity * 3, 'Market should feel warmer/brighter than the tea nook');
assert.equal(findFeature('river-drifting-petals').count, 80, 'Petal pool must stay bounded');
for (const name of ['river-drifting-petals', 'entrance-drifting-petals']) {
  assert.ok([...findFeature(name).instanceMatrix.array].every(Number.isFinite), 'Invalid animated petal transforms');
}
const steam = findFeature('district-steam');
assert.equal(steam.geometry.attributes.position.count, 32, 'More visible steam must not increase particle count');
assert.equal(findFeature('market-japanese-sign').userData.text, '月夜の屋台');
for (const attribute of Object.values(steam.geometry.attributes)) assert.ok([...attribute.array].every(Number.isFinite));
const steamBefore = Array.from(steam.geometry.attributes.position.array);
village.update(34,1/60,camera,new THREE.Vector2(1280,720));
assert.notDeepEqual(Array.from(steam.geometry.attributes.position.array), steamBefore, 'Steam must animate');
for (const screen of collision.solids.filter(solid => solid.id?.startsWith('tea-screen:'))) {
  const isolated = { radius: 30, playerRadius: .4, solids: [screen] };
  let p = { x: screen.x, z: screen.z - 2 };
  for (let i = 0; i < 80; i++) p = movePlayer(p, { x: 0, z: .04 }, isolated);
  assert.ok(p.z < screen.z - .4, 'Tea screens need collision');
}
// A synthetic straight river makes downstream direction and bank containment
// measurable without coupling the animation test to a particular village layout.
const testRiver = new THREE.CatmullRomCurve3([new THREE.Vector3(-12,0,-20), new THREE.Vector3(-12,0,0), new THREE.Vector3(-12,0,40)]);
const samplePetal = createRiverPetalSampler(testRiver);
const petalSeed = { landing: .29, lane: .2, phase: .4, spread: .1, height: .2 };
const beforeLanding = samplePetal(.24 - 1e-7, petalSeed, new THREE.Vector3());
const landing = samplePetal(.24, petalSeed, new THREE.Vector3());
assert.ok(beforeLanding.distanceTo(landing) < .0001, 'Petals must not teleport from air to water');
assert.equal(landing.y, -.35);
let previous = landing;
for (let progress = .25; progress < 1; progress += .01) {
  const p = samplePetal(progress, petalSeed, new THREE.Vector3());
  assert.ok(p.z > previous.z, 'Floating petals must travel downstream');
  assert.ok(Math.abs(p.x + 12) < .5, 'Floating petals must remain within the river');
  assert.ok(p.y > -.362 && p.y < -.34, 'Petals must float above the animated water');
  previous = p;
}
assert.ok(!interactions.has('gallery'),'Moonlight Market should not have a Memory Tree');
console.log('PASS: 24 models plus sandstone road; 8 discoveries; independent albums; gates, shops and tea screen collisions; distinct district lighting with 8 lights; continuous tree-to-river petals, steam and celestial animation; no duplicate Memory Tree.');

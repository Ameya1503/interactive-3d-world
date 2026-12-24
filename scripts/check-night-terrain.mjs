import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createNightTerrain, meadowUV } from '../src/night-terrain.js';

const riverCurve = new THREE.CatmullRomCurve3([
  [-23,0,-13],[-16,0,-7],[-12.6,0,1],[-9,0,9],[0,0,12.6],[9,0,9],[13.4,0,1],[16,0,-8],[23,0,-15],
].map(p => new THREE.Vector3(...p)));
const material = new THREE.MeshStandardMaterial({ vertexColors: true });
const { meshes, bankPoint } = createNightTerrain({ riverCurve, material });
assert.equal(meshes.length, 3, 'Terrain must remain three inexpensive static draws');
const meadow = meshes.find(mesh => mesh.userData.feature === 'night-meadow');
let triangles = 0;
for (const mesh of meshes) {
  assert.equal(mesh.material, material, 'All grass must share identical texture and lighting');
  assert.equal(mesh.castShadow, false, 'Do not add terrain shadow-map cost');
  const { position, uv, color, normal } = mesh.geometry.attributes;
  for (const attribute of [position, uv, color, normal]) assert.ok([...attribute.array].every(Number.isFinite));
  for (let i = 0; i < position.count; i++) {
    const expected = meadowUV(position.getX(i), position.getZ(i));
    assert.ok(Math.abs(uv.getX(i) - expected[0]) < 1e-6 && Math.abs(uv.getY(i) - expected[1]) < 1e-6, 'Grass pattern must align everywhere');
  }
  triangles += mesh.geometry.index.count / 3;
  mesh.updateMatrixWorld(true);
}
assert.ok(triangles < 12000, 'Terrain should stay lightweight');
// The entire original collision disk remains flat and covered, not just the
// central path. Raycasts also catch reversed or missing triangles and cracks.
const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
function surface(x, z) {
  ray.ray.origin.set(x, 3, z);
  const hits = ray.intersectObject(meadow);
  assert.ok(hits.length, 'Missing ground at ' + [x, z]);
  return hits[0].point;
}
for (let ring = 0; ring <= 12; ring++) for (let i = 0; i < 180; i++) {
  const angle = i / 180 * Math.PI * 2, radius = ring / 12 * 10.35;
  assert.ok(Math.abs(surface(Math.cos(angle) * radius, Math.sin(angle) * radius).y - .055) < 1e-6, 'Playable meadow was moved or sloped');
}
// Check the bank continuously, especially where the old circle/ray
// intersection abruptly changed between overlapping and detached ribbons.
for (const sign of [-1, 1]) for (const t of [0, .125, .25, .5, .75, 1]) {
  let previous = bankPoint(0, sign, t);
  for (let i = 1; i <= 2200; i++) {
    const p = bankPoint(i / 2200, sign, t);
    assert.ok(previous.distanceTo(p) < .065, 'Bank has an abrupt notch or gap');
    previous = p;
  }
}
for (let i = 1; i < 220; i++) for (const t of [.1, .4, .7, 1]) {
  const p = bankPoint(i / 220, -1, t);
  const delta = Math.abs(surface(p.x, p.z).y - p.y);
  assert.ok(delta < .011, `Bank props no longer match the actual ground: f=${i / 220}, t=${t}, delta=${delta}`);
}
const { position, color, normal } = meadow.geometry.attributes;
for (let i = 0; i < position.count; i++) {
  // The first row is shared by the flat meadow and slope. Rear-edge vertices
  // are also flat. Both must retain untinted grass and an upward normal.
  if (i < 221 || i >= 221 * 9) {
    assert.ok(Math.abs(position.getY(i) - .055) < 1e-7);
    assert.equal(color.getX(i), 1); assert.equal(color.getY(i), 1); assert.equal(color.getZ(i), 1);
    assert.ok(normal.getY(i) > .9999, 'Meadow has an artificial shading seam');
  }
}
console.log(`PASS: continuous meadow/banks, flat playable ground, matching UVs/material, no abrupt bank edges; ${triangles} triangles / 3 draws.`);

import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createNightRoad } from '../src/night-road.js';

const road = createNightRoad();
assert.equal(road.children.length, 4, 'Road should stay within four draw calls');
const paving = road.getObjectByName('Broad sandstone pavers');
assert.equal(paving.userData.tileCount, 60, 'Use broad slabs, not dense cobblestones');
const normals = paving.geometry.getAttribute('normal');
for (let i = 0; i < normals.count; i++) assert.ok(normals.getY(i) > .999, 'Paving faces downwards');
let triangles = 0;
road.traverse(object => {
  assert.equal(Boolean(object.isLight), false, 'Road should not need extra lights');
  if (!object.isMesh) return;
  assert.equal(object.castShadow, false, 'Road must not add shadow-casting passes');
  assert.equal(Boolean(object.material.map), false, 'Road should not download a texture');
  for (const attribute of Object.values(object.geometry.attributes)) {
    assert.ok([...attribute.array].every(Number.isFinite), 'Invalid road geometry');
  }
  triangles += (object.geometry.index?.count ?? object.geometry.getAttribute('position').count) / 3 * (object.isInstancedMesh ? object.count : 1);
});
assert.ok(triangles < 1600, 'Road is unnecessarily detailed');
road.updateMatrixWorld(true);
const bounds = new THREE.Box3().setFromObject(road);
assert.ok(bounds.min.x > -9.4 && bounds.max.x < 9.4 && bounds.min.z > -9.4 && bounds.max.z < 9.4, 'Road changed its footprint');
const shading = road.getObjectByName('Soft road-edge contact shading');
const opacity = shading.geometry.getAttribute('edgeOpacity').array;
assert.equal(Math.min(...opacity), 0);
assert.ok(Math.max(...opacity) < .17, 'Boundary shading is too strong');
const again = createNightRoad();
assert.deepEqual(paving.geometry.getAttribute('position').array, again.getObjectByName('Broad sandstone pavers').geometry.getAttribute('position').array, 'Road should be deterministic across reloads');
console.log(`PASS: warm road, 60 broad pavers, four draw calls, ${triangles} triangles, soft feathered edges, unchanged footprint and no texture downloads.`);

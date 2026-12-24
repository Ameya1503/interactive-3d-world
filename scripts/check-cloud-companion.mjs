import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCloudCompanion } from '../src/cloud-companion.js';

const world = new THREE.Group(), registered = [];
const cloud = createCloudCompanion({ world, register: (mesh, id) => registered.push({ mesh, id }) });
assert.equal(cloud.parent, world);
assert.equal(registered.length, 1);
assert.equal(registered[0].id, 'cloud');
assert.equal(cloud.children.length, 6, 'Keep Cloud at five material batches and one shadow');
let triangles = 0;
for (const mesh of cloud.children) {
  assert.ok(mesh.isMesh);
  assert.ok(!mesh.material.map, 'Cloud must not need texture downloads');
  triangles += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3;
  for (const attr of Object.values(mesh.geometry.attributes)) assert.ok([...attr.array].every(Number.isFinite));
}
assert.ok(triangles < 2500, 'Cloud geometry exceeded the small-model budget: ' + triangles);
cloud.updateMatrixWorld(true);
const bounds = new THREE.Box3().setFromObject(cloud), size = bounds.getSize(new THREE.Vector3());
assert.ok(size.x < 1 && size.y < 1 && size.z < 1.3, 'Keep Cloud close to the original size');
assert.ok(bounds.min.y >= .075, 'Paws must not sink below the ground');
console.log('PASS: shared Cloud; 6 draw calls; ' + triangles + ' triangles; valid geometry, ground contact and existing interaction.');

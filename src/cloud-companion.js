import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// One shared, small silhouette for both villages. Static details are combined by
// material: five opaque meshes + a ground shadow, no textures or extra lights.
export function createCloudCompanion({ world, register }) {
  const root = new THREE.Group();
  root.name = 'Cloud';
  const colors = { fur: '#fffdf6', pink: '#e8b4b8', face: '#58625d', collar: '#91aba0', tag: '#d8bc86' };
  const batches = Object.fromEntries(Object.keys(colors).map(key => [key, []]));
  function part(color, geometry, position, scale = [1, 1, 1], rotation = [0, 0, 0]) {
    const transform = new THREE.Object3D();
    transform.position.set(...position); transform.scale.set(...scale); transform.rotation.set(...rotation); transform.updateMatrix();
    geometry.applyMatrix4(transform.matrix);
    // All primitive types use the same indexed position/normal/UV attributes.
    batches[color].push(geometry);
  }
  const sphere = (radius, segments = 10) => new THREE.SphereGeometry(radius, segments, 8);
  // +Z is forward, matching the existing follow/heading code in both worlds.
  part('fur', sphere(1, 12), [0, .29, -.07], [.25, .21, .36]);
  part('fur', sphere(.245, 12), [0, .59, .23], [1, 1, .92]);
  for (const side of [-1, 1]) {
    for (const z of [-.24, .2]) part('fur', sphere(1, 8), [side * .165, .105, z], [.09, .075, .125]);
    part('fur', new THREE.ConeGeometry(.095, .21, 4), [side * .156, .817, .2], [1, 1, .65], [0, Math.PI / 4, side * -.14]);
    part('pink', new THREE.ConeGeometry(.06, .132, 3), [side * .157, .817, .237], [1, 1, .25], [0, 0, side * -.14]);
    part('fur', sphere(.065, 8), [side * .05, .535, .435], [1, .7, .65]);
    part('face', sphere(.031, 8), [side * .092, .615, .442], [.85, 1.1, .55]);
    part('fur', sphere(.009, 6), [side * .092 - .006, .627, .46]);
  }
  part('pink', new THREE.ConeGeometry(.028, .035, 3), [0, .55, .486], [1, 1, .45], [0, 0, Math.PI]);
  // Short, fine whiskers and a tiny mouth, batched with the eyes.
  function line(a, b, radius = .003) {
    const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b), direction = end.clone().sub(start);
    const geometry = new THREE.CylinderGeometry(radius, radius, direction.length(), 4);
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()));
    geometry.translate(...start.add(end).multiplyScalar(.5).toArray());
    batches.face.push(geometry);
  }
  line([0, .54, .485], [0, .518, .484]);
  for (const side of [-1, 1]) {
    line([0, .518, .484], [side * .025, .525, .479]);
    for (const y of [.525, .55]) line([side * .1, y, .44], [side * .235, y + (y > .53 ? .02 : -.015), .4], .0025);
  }
  const tailCurve = new THREE.CatmullRomCurve3([
    [0, .29, -.36], [-.09, .34, -.5], [-.2, .49, -.55], [-.17, .65, -.5], [-.055, .65, -.47],
  ].map(point => new THREE.Vector3(...point)));
  part('fur', new THREE.TubeGeometry(tailCurve, 12, .043, 6, false), [0, 0, 0]);
  part('fur', sphere(.043, 8), [-.055, .65, -.47]);
  part('collar', new THREE.TorusGeometry(.172, .024, 6, 16), [0, .416, .2], [1, 1, 1], [Math.PI / 2, 0, 0]);
  part('tag', sphere(.033, 8), [0, .391, .381], [1, 1.15, .4]);
  for (const [name, geometries] of Object.entries(batches)) {
    const geometry = mergeGeometries(geometries);
    if (!geometry) throw new Error('Could not build Cloud: ' + name);
    geometries.forEach(source => source.dispose());
    const surface = new THREE.MeshStandardMaterial({
      color: colors[name], roughness: name === 'tag' ? .55 : .85,
      emissive: name === 'fur' ? '#a2a6ab' : '#000000', emissiveIntensity: .045,
    });
    const mesh = new THREE.Mesh(geometry, surface); mesh.name = 'cloud-' + name;
    mesh.castShadow = name === 'fur'; mesh.receiveShadow = true;
    root.add(mesh);
    if (name === 'fur') register(mesh, 'cloud', 'Cloud', 'Cloud is following along today.');
  }
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(.38, 20), new THREE.MeshBasicMaterial({ color: '#26313c', transparent: true, opacity: .13, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.set(0, .009, -.07); shadow.scale.set(.8, 1.15, 1); root.add(shadow);
  root.position.set(-.7, .075, 8.75);
  world.add(root);
  return root;
}

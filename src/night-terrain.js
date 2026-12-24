import * as THREE from 'three';

const SEGMENTS = 220;
const MEADOW_Y = .055;
const FLAT_RADIUS = 10.42;
const smooth = THREE.MathUtils.smoothstep;

// World-space mapping matches the original Town's illustrated meadow. All
// surfaces share one material/texture, including the land beside the river.
export function meadowUV(x, z) { return [.5 + z / 20.68, .5 + x / 20.68]; }

export function createNightTerrain({ riverCurve, material }) {
  function shorelineWidth(f, side) {
    return 1.38 + .17 * Math.sin(f * 11 + .4) + .12 * Math.sin(f * 27 + side * 1.1) + .045 * Math.sin(f * 61 + side * 2.2);
  }
  function riverFrame(f) {
    const point = riverCurve.getPointAt(f), tangent = riverCurve.getTangentAt(f);
    return { point, normal: new THREE.Vector3(-tangent.z, 0, tangent.x) };
  }
  function innerShore(f) {
    const { point, normal } = riverFrame(f);
    return point.addScaledVector(normal, -shorelineWidth(f, -1) + .09);
  }
  function innerPoint(shore, t, edgeY = -.405, inward = shore.clone().normalize().negate()) {
    const radius = Math.hypot(shore.x, shore.z);
    // Smoothly narrow the slope near the village without a ray/circle
    // intersection branch. The inset cannot encroach on the playable disk.
    const width = 1.5 - Math.exp(-Math.max(0, radius - FLAT_RADIUS - .5));
    return shore.clone().addScaledVector(inward, t * width)
      .setY(THREE.MathUtils.lerp(edgeY, MEADOW_Y, smooth(t, 0, .85)));
  }
  // Sample the same geometry for pebbles/reeds: no separate approximate bank.
  function bankPoint(f, sign, t) {
    if (sign === -1) return innerPoint(innerShore(f), t, -.405, riverFrame(f).normal.negate());
    const { point, normal } = riverFrame(f);
    const width = 1.85 + .5 * Math.sin(f * 17 + .6) + .23 * Math.sin(f * 43);
    const distance = shorelineWidth(f, sign) - .09 + t * width;
    const height = THREE.MathUtils.lerp(-.405, MEADOW_Y, smooth(t, 0, .82))
      - smooth(t, .76, 1) * .13 + Math.sin(f * 39 + sign) * .022 * Math.sin(t * Math.PI);
    return point.addScaledVector(normal, distance).setY(height);
  }

  function mesh(positions, colors, indices, feature) {
    const geometry = new THREE.BufferGeometry();
    const uvs = [];
    for (let i = 0; i < positions.length; i += 3) uvs.push(...meadowUV(positions[i], positions[i + 2]));
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const result = new THREE.Mesh(geometry, material);
    result.receiveShadow = true;
    result.castShadow = false;
    result.userData.feature = feature;
    return result;
  }
  const wet = new THREE.Color('#abb5a1'), white = new THREE.Color('#ffffff');
  function grassColor(t) { return wet.clone().lerp(white, smooth(t, 0, .55)); }

  // One continuous top, not a circular island overlapped by a second ribbon.
  // The flat interior and slope share the SAME shoulder vertices, so there
  // are no circular rims, cracks, competing surfaces or material boundaries.
  const positions = [], colors = [], indices = [], footprint = [];
  const count = SEGMENTS + 1, rows = 9;
  for (let row = 0; row < rows; row++) {
    for (let i = 0; i < count; i++) {
      const t = 1 - row / (rows - 1), p = bankPoint(i / SEGMENTS, -1, t);
      const color = grassColor(t);
      positions.push(p.x, p.y, p.z); colors.push(color.r, color.g, color.b);
      if (row === 0) footprint.push(p);
      if (row < rows - 1 && i < SEGMENTS) {
        const a = row * count + i, b = a + 1;
        indices.push(a, a + count, b, b, a + count, b + count);
      }
    }
  }
  // Close the open rear of the river with a rounded land silhouette. These
  // points sit on the landward side of the shoulders, not across the slopes.
  const first = footprint[0], last = footprint.at(-1);
  const rearCurve = new THREE.CatmullRomCurve3([
    last, new THREE.Vector3(17, MEADOW_Y, -18),
    new THREE.Vector3(10, MEADOW_Y, -13.4), new THREE.Vector3(0, MEADOW_Y, -11.4),
    new THREE.Vector3(-10, MEADOW_Y, -13), new THREE.Vector3(-17, MEADOW_Y, -16.5), first,
  ]);
  const rear = [], flatIndices = Array.from({ length: count }, (_, i) => i);
  for (let i = 1; i < 64; i++) {
    const p = rearCurve.getPointAt(i / 64);
    flatIndices.push(positions.length / 3);
    positions.push(p.x, MEADOW_Y, p.z); colors.push(1, 1, 1);
    footprint.push(p); rear.push(p);
  }
  const contour = footprint.map(p => new THREE.Vector2(p.x, -p.z));
  for (const face of THREE.ShapeUtils.triangulateShape(contour, [])) {
    indices.push(...face.map(i => flatIndices[i]));
  }
  const meadow = mesh(positions, colors, indices, 'night-meadow');
  const boundary = Array.from({ length: count }, (_, i) => bankPoint(i / SEGMENTS, -1, 0));
  boundary.push(last, ...rear, first);
  const boundaryColors = boundary.map((_, i) => i < count ? wet : white);

  const outerPositions = [], outerColors = [], outerIndices = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    for (let j = 0; j < 9; j++) {
      const t = j / 8, p = bankPoint(i / SEGMENTS, 1, t), color = grassColor(t);
      outerPositions.push(p.x, p.y, p.z); outerColors.push(color.r, color.g, color.b);
      if (i < SEGMENTS && j < 8) {
        const a = i * 9 + j, b = a + 9;
        outerIndices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const outerBank = mesh(outerPositions, outerColors, outerIndices, 'river-outer-bank');

  // A tapered earth edge follows the actual outline, never the old circle.
  // Its top vertices coincide with the grass; there is no pale rim or gap.
  const earthPositions = [], earthColors = [], earthIndices = [];
  const dark = new THREE.Color('#465044');
  function skirt(points, topColors, closed) {
    const offset = earthPositions.length / 3;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      for (let row = 0; row < 3; row++) {
        const color = topColors[i].clone().lerp(dark, row / 2);
        earthPositions.push(p.x * (1 - row * .009), p.y - row * .28, p.z * (1 - row * .009));
        earthColors.push(color.r, color.g, color.b);
      }
      if (i < points.length - 1 || closed) {
        const a = offset + i * 3, b = offset + ((i + 1) % points.length) * 3;
        for (let row = 0; row < 2; row++) earthIndices.push(a + row, a + row + 1, b + row, a + row + 1, b + row + 1, b + row);
      }
    }
  }
  skirt(boundary, boundaryColors, true);
  const farEdge = Array.from({ length: SEGMENTS + 1 }, (_, i) => bankPoint(i / SEGMENTS, 1, 1));
  skirt(farEdge, farEdge.map(() => white), false);
  const earth = mesh(earthPositions, earthColors, earthIndices, 'river-earth-edge');
  return { meshes: [meadow, outerBank, earth], bankPoint, riverFrame, shorelineWidth };
}

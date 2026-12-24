import * as THREE from 'three';

// Broad, quiet paving: four draw calls, no image downloads, lights or extra
// shadow maps. The outline keeps the existing road's width and endpoints.
export function createNightRoad({ color = '#cfb18b' } = {}) {
  const root = new THREE.Group();
  root.name = 'Sandstone crossroads'; root.userData.feature = 'sandstone-road';
  const half = 1.325, end = 9.1, rows = 7;
  const seed = n => { const v = Math.sin(n * 127.1 + 42.3) * 43758.5453; return v - Math.floor(v); };
  const rotate = (point, angle) => ({ x: point.x * Math.cos(angle) - point.z * Math.sin(angle), z: point.x * Math.sin(angle) + point.z * Math.cos(angle) });
  const topPositions = [], topColors = [], outline = [];
  const sandstone = new THREE.Color(color);
  let tileCount = 0;
  function tile(corners) {
    const center = corners.reduce((sum, p) => ({ x: sum.x + p.x / 4, z: sum.z + p.z / 4 }), { x: 0, z: 0 });
    // A fine joint and tiny clipped corners, not deep cracks or noisy texture.
    const inset = corners.map(p => {
      const length = Math.hypot(p.x - center.x, p.z - center.z);
      return { x: p.x + (center.x - p.x) * .012 / length, z: p.z + (center.z - p.z) * .012 / length };
    });
    const polygon = [];
    inset.forEach((p, i) => {
      for (const other of [inset[(i + 3) % 4], inset[(i + 1) % 4]]) {
        const amount = .035 / Math.hypot(other.x - p.x, other.z - p.z);
        polygon.push({ x: p.x + (other.x - p.x) * amount, z: p.z + (other.z - p.z) * amount });
      }
    });
    const tint = sandstone.clone().multiplyScalar(.97 + seed(tileCount + 3) * .055);
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i], b = polygon[(i + 1) % polygon.length];
      // Clockwise XZ winding gives an upward-facing surface.
      for (const p of [center, b, a]) {
        topPositions.push(p.x, .096, p.z); topColors.push(tint.r, tint.g, tint.b);
      }
    }
    tileCount++;
  }
  // The junction shares the arms' paving scale; no raised/overlapping cross model.
  for (let x = -1; x < 1; x++) for (let z = -1; z < 1; z++) {
    tile([{ x: x * half, z: z * half }, { x: (x + 1) * half, z: z * half },
      { x: (x + 1) * half, z: (z + 1) * half }, { x: x * half, z: (z + 1) * half }]);
  }
  for (let arm = 0; arm < 4; arm++) {
    const angle = -arm * Math.PI / 2;
    const boundaries = Array.from({ length: rows + 1 }, (_, i) => ({
      z: half + (end - half) * i / rows + (i && i < rows ? (seed(arm * 40 + i) - .5) * .07 : 0),
      left: -half + (i ? (seed(arm * 40 + i + 8) - .5) * .075 : 0),
      middle: i ? (seed(arm * 40 + i + 16) - .5) * .12 : 0,
      right: half + (i ? (seed(arm * 40 + i + 24) - .5) * .075 : 0),
    }));
    outline.push(...boundaries.map(row => rotate({ x: row.left, z: row.z }, angle)));
    outline.push(...[...boundaries].reverse().map(row => rotate({ x: row.right, z: row.z }, angle)));
    for (let row = 0; row < rows; row++) {
      const a = boundaries[row], b = boundaries[row + 1];
      for (const [left, right] of [['left', 'middle'], ['middle', 'right']]) {
        tile([{ x: a[left], z: a.z }, { x: a[right], z: a.z }, { x: b[right], z: b.z }, { x: b[left], z: b.z }].map(p => rotate(p, angle)));
      }
    }
  }
  // Remove duplicate vertices where neighbouring arms meet at the inside corner.
  const edge = outline.filter((p, i) => {
    const previous = outline[(i + outline.length - 1) % outline.length];
    return Math.hypot(p.x - previous.x, p.z - previous.z) > .0001;
  });
  const shape = new THREE.Shape(edge.map(p => new THREE.Vector2(p.x, -p.z)));
  const foundationGeometry = new THREE.ShapeGeometry(shape);
  foundationGeometry.rotateX(-Math.PI / 2);
  const foundation = new THREE.Mesh(foundationGeometry, new THREE.MeshStandardMaterial({ color: '#bba588', roughness: .98 }));
  foundation.position.y = .081; foundation.receiveShadow = true; root.add(foundation);
  const topGeometry = new THREE.BufferGeometry();
  topGeometry.setAttribute('position', new THREE.Float32BufferAttribute(topPositions, 3));
  topGeometry.setAttribute('color', new THREE.Float32BufferAttribute(topColors, 3));
  topGeometry.computeVertexNormals();
  const paving = new THREE.Mesh(topGeometry, new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: .96 }));
  paving.name = 'Broad sandstone pavers'; paving.receiveShadow = true;
  paving.userData.tileCount = tileCount; root.add(paving);

  // Fade a narrow contact shadow onto the meadow. Vertex opacity avoids a hard
  // dark outline and costs one small mesh rather than a screen-space AO pass.
  const shadePositions = [], shadeOpacity = [];
  const normals = edge.map((p, i) => {
    const next = edge[(i + 1) % edge.length], length = Math.hypot(next.x - p.x, next.z - p.z);
    return { x: -(next.z - p.z) / length, z: (next.x - p.x) / length };
  });
  const outer = edge.map((p, i) => {
    const previous = normals[(i + edge.length - 1) % edge.length], next = normals[i];
    const nx = previous.x + next.x, nz = previous.z + next.z, length = Math.hypot(nx, nz) || 1;
    const reach = Math.min(.28, .19 / Math.max(.6, (nx * next.x + nz * next.z) / length));
    return { x: p.x + nx / length * reach, z: p.z + nz / length * reach };
  });
  for (let i = 0; i < edge.length; i++) {
    const j = (i + 1) % edge.length;
    for (const [p, alpha] of [[edge[i], .16], [edge[j], .16], [outer[i], 0], [outer[i], 0], [edge[j], .16], [outer[j], 0]]) {
      shadePositions.push(p.x, .058, p.z); shadeOpacity.push(alpha);
    }
  }
  const shadeGeometry = new THREE.BufferGeometry();
  shadeGeometry.setAttribute('position', new THREE.Float32BufferAttribute(shadePositions, 3));
  shadeGeometry.setAttribute('edgeOpacity', new THREE.Float32BufferAttribute(shadeOpacity, 1));
  const shade = new THREE.Mesh(shadeGeometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { shadeColor: { value: new THREE.Color('#51452e') } },
    vertexShader: 'attribute float edgeOpacity; varying float vOpacity; void main(){ vOpacity=edgeOpacity; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform vec3 shadeColor; varying float vOpacity;
      void main(){ gl_FragColor=vec4(shadeColor,vOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  shade.name = 'Soft road-edge contact shading'; root.add(shade);

  // Retain the small edge stones, but embed and warm them to match the paving.
  const kerbs = new THREE.InstancedMesh(new THREE.BoxGeometry(.13, .04, .73), new THREE.MeshStandardMaterial({ color: '#c5b297', roughness: .94 }), 48);
  const transform = new THREE.Object3D(); let index = 0;
  for (let i = -7; i <= 7; i++) {
    if (Math.abs(i) < 2) continue;
    for (const side of [-1, 1]) for (const angle of [0, Math.PI / 2]) {
      const p = rotate({ x: side * (1.39 + (seed(index + 200) - .5) * .04), z: i * 1.14 }, angle);
      transform.position.set(p.x, .077, p.z);
      transform.rotation.y = angle + (seed(index + 220) - .5) * .07;
      transform.scale.set(1, 1, .86 + seed(index + 240) * .22);
      transform.updateMatrix(); kerbs.setMatrixAt(index++, transform.matrix);
    }
  }
  kerbs.name = 'Weathered sandstone edging'; kerbs.receiveShadow = true;
  kerbs.instanceMatrix.needsUpdate = true; root.add(kerbs);
  return root;
}

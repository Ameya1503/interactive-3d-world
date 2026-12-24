import * as THREE from 'three';

// Sample a continuous tree -> water -> downstream journey. Progress is based on
// elapsed time, not frame rate, and both phases meet at exactly the same point.
export function createRiverPetalSampler(curve) {
  const samples = 512, points = [], normals = [];
  for (let i = 0; i <= samples; i++) {
    points.push(curve.getPointAt(i / samples));
    const tangent = curve.getTangentAt(i / samples);
    normals.push(new THREE.Vector3(-tangent.z, 0, tangent.x));
  }
  const landing = new THREE.Vector3(), normal = new THREE.Vector3();
  function waterPoint(f, lane, target) {
    const index = THREE.MathUtils.clamp(f, 0, 1) * samples;
    const low = Math.min(samples - 1, Math.floor(index)), mix = index - low;
    target.copy(points[low]).lerp(points[low + 1], mix);
    normal.copy(normals[low]).lerp(normals[low + 1], mix).normalize();
    target.addScaledVector(normal, lane);
    target.y = -.35;
    return target;
  }
  return function sample(progress, seed, target) {
    const flightEnd = .24;
    waterPoint(seed.landing, seed.lane, landing);
    if (progress < flightEnd) {
      const u = progress / flightEnd, flutter = Math.sin(Math.PI * u);
      target.set(-5.9 + seed.spread, 2.9 + seed.height, 3.6 + seed.spread * .6);
      target.lerp(landing, u);
      // Stay above the meadow until the petal has crossed the bank.
      target.y = THREE.MathUtils.lerp(2.9 + seed.height, landing.y, u ** 3);
      target.x += Math.sin(u * 7 + seed.phase * 6) * .24 * flutter;
      target.z += Math.sin(u * 11 + seed.phase * 6) * .32 * flutter;
    } else {
      const u = (progress - flightEnd) / (1 - flightEnd);
      waterPoint(seed.landing + u * .22, seed.lane + Math.sin(u * 8) * .12, target);
      target.y += Math.sin(u * 24 + seed.phase * 6) * .004 * Math.min(1, u * 8);
    }
    return target;
  };
}

export function createNightDistricts({ world, add, mat, box, register, haloTexture, riverCurve }) {
  const dummy = new THREE.Object3D();
  let randomSeed = 671;
  function random() { randomSeed = (randomSeed * 1664525 + 1013904223) >>> 0; return randomSeed / 4294967296; }
  function feature(object, name) { object.userData.feature = name; return object; }
  function pool(x, z, width, depth, color, opacity, name) {
    const mesh = add(new THREE.PlaneGeometry(width, depth), new THREE.MeshBasicMaterial({
      map: haloTexture, color, transparent: true, opacity, depthWrite: false,
      blending: THREE.AdditiveBlending,
    }), x, .112, z);
    mesh.rotation.x = -Math.PI / 2;
    mesh.castShadow = mesh.receiveShadow = false;
    feature(mesh, name);
    return mesh;
  }
  // Light washes are local accents, not a brighter ambient light over the town.
  pool(0, 7.1, 4.8, 2.4, '#e99677', .11, 'entrance-light-wash');
  pool(-4.7, 2.1, 5.2, 3.5, '#ffb453', .22, 'market-light-wash');
  pool(5.2, 3.7, 3.3, 2.8, '#c5d7ca', .07, 'tea-light-wash');
  const telescopePool = pool(9, 0, 3.8, 3.8, '#f4cd7c', .23, 'telescope-light-wash');

  // A little upright display makes the market recognisable from the overview.
  // It remains within the existing stall footprint and opens the same activity.
  const food = feature(new THREE.Group(), 'market-dango-display');
  food.position.set(-3.79, .81, 2.04); world.add(food);
  add(new THREE.BoxGeometry(.54, .045, .26), mat('#9f6850'), 0, .025, 0, food);
  const flavours = ['#cbd58c', '#ffe7c3', '#e6a1ad'].map(color => mat(color, { emissive: color, emissiveIntensity: .12 }));
  const stick = mat('#c4a174'), dumplingGeometry = new THREE.SphereGeometry(.072, 8, 6);
  for (let i = 0; i < 3; i++) {
    const skewer = new THREE.Group(); skewer.position.x = (i - 1) * .17; skewer.rotation.z = (i - 1) * -.09; food.add(skewer);
    add(new THREE.CylinderGeometry(.009, .009, .52, 5), stick, 0, .26, 0, skewer);
    for (let j = 0; j < 3; j++) add(dumplingGeometry, flavours[j], 0, .19 + j * .135, 0, skewer);
  }
  food.traverse(object => { if (object.isMesh) register(object, 'dango', 'The dango stall', ''); });

  // A small hanging sign uses the existing right-hand lantern post. Its bottom
  // clears Cyril's head, so no new ground obstacle or invisible collider is added.
  const sign = feature(new THREE.Group(), 'market-japanese-sign');
  sign.position.set(-2.4, 2.25, 1.57); sign.rotation.x = -.12; world.add(sign);
  sign.userData.text = '月夜の屋台'; // Moonlit food stalls.
  const signWood = mat('#805b45');
  add(new THREE.BoxGeometry(1.46, .075, .1), signWood, -2.42, 2.72, 1.5);
  for (const x of [-.49, .49]) add(new THREE.CylinderGeometry(.014, .014, .25, 5), mat('#b79d71'), x, .365, -.02, sign);
  add(new THREE.BoxGeometry(1.36, .62, .085), signWood, 0, 0, 0, sign);
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#efdfb7'; ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = '#b59a65'; ctx.lineWidth = 5; ctx.strokeRect(14, 14, 484, 228);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#684b3c'; ctx.font = 'bold 68px "Yu Gothic", Meiryo, "Noto Sans CJK JP", sans-serif';
  ctx.fillText('月夜の屋台', 256, 102);
  ctx.fillStyle = '#84734e'; ctx.font = '32px "Yu Gothic", Meiryo, "Noto Sans CJK JP", sans-serif';
  ctx.fillText('おだんご・お茶', 256, 190);
  const signTexture = new THREE.CanvasTexture(canvas); signTexture.colorSpace = THREE.SRGBColorSpace; signTexture.anisotropy = 2;
  const signFace = add(new THREE.PlaneGeometry(1.24, .54), mat('#ffffff', { map: signTexture, emissiveMap: signTexture, emissive: '#ffffff', emissiveIntensity: .2 }), 0, 0, .046, sign);
  signFace.castShadow = false;

  // A low, open-backed tea nook. Screens sit behind the chairs, not on the road
  // or the dance platform, and receive matching collision footprints.
  const bamboo = mat('#b5b787', { emissive: '#8e9566', emissiveIntensity: .12 });
  const wood = mat('#7a7059'), planter = mat('#7a7a64');
  const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(.033, .045, 1, 6), bamboo, 14);
  const leaves = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), mat('#acb88f', { emissive: '#819367', emissiveIntensity: .18 }), 28);
  feature(stems, 'tea-bamboo-screen'); feature(leaves, 'tea-bamboo-leaves');
  let stemIndex = 0;
  for (const [x, z, yaw] of [[5.75, 5.05, 0], [6.9, 4.15, Math.PI / 2]]) {
    const screen = new THREE.Group(); screen.position.set(x, 0, z); screen.rotation.y = yaw; world.add(screen);
    add(new THREE.BoxGeometry(1.62, .25, .3), planter, 0, .19, 0, screen);
    add(new THREE.BoxGeometry(1.5, .035, .22), mat('#4f5d50'), 0, .325, 0, screen);
    for (const y of [.65, 1.02]) add(new THREE.BoxGeometry(1.6, .035, .06), wood, 0, y, .035, screen);
    box(x, z, .81, .15, yaw, 'tea-screen:' + x);
    for (let i = 0; i < 7; i++) {
      const height = 1.04 + random() * .32, localX = (i - 3) * .22;
      const px = x + localX * Math.cos(yaw), pz = z - localX * Math.sin(yaw);
      dummy.position.set(px, .3 + height / 2, pz); dummy.rotation.set(0, yaw, .03 * Math.sin(i));
      dummy.scale.set(1, height, 1); dummy.updateMatrix(); stems.setMatrixAt(stemIndex, dummy.matrix);
      for (let j = 0; j < 2; j++) {
        dummy.position.set(px + (j ? .1 : -.1), height + .2 - j * .16, pz);
        dummy.rotation.set(.2, yaw + j * 1.1, j ? -1.05 : 1.05); dummy.scale.set(.09, .29, .045);
        dummy.updateMatrix(); leaves.setMatrixAt(stemIndex * 2 + j, dummy.matrix);
      }
      stemIndex++;
    }
  }
  stems.castShadow = true; world.add(stems, leaves);
  const teaBorder = add(new THREE.RingGeometry(1.53, 1.58, 40), mat('#92a599'), 5.2, .073, 3.65);
  teaBorder.rotation.x = -Math.PI / 2; teaBorder.castShadow = false;

  // One draw call for all soft steam wisps; no smoke textures or extra lights.
  const steamSeeds = Array.from({ length: 32 }, (_, i) => ({ phase: random(), angle: random() * Math.PI * 2, market: i < 24 }));
  const steamGeometry = new THREE.BufferGeometry();
  const steamPositions = new Float32Array(32 * 3), steamSizes = new Float32Array(32), steamAlphas = new Float32Array(32);
  steamGeometry.setAttribute('position', new THREE.BufferAttribute(steamPositions, 3).setUsage(THREE.DynamicDrawUsage));
  steamGeometry.setAttribute('aSize', new THREE.BufferAttribute(steamSizes, 1).setUsage(THREE.DynamicDrawUsage));
  steamGeometry.setAttribute('aAlpha', new THREE.BufferAttribute(steamAlphas, 1).setUsage(THREE.DynamicDrawUsage));
  const steamMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { projectionScale: { value: 800 } },
    vertexShader: `attribute float aSize; attribute float aAlpha; uniform float projectionScale;
      varying float vAlpha; void main(){vAlpha=aAlpha; vec4 p=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*p; gl_PointSize=clamp(aSize*projectionScale/max(1.,-p.z),1.,64.);}`,
    fragmentShader: `varying float vAlpha; void main(){vec2 p=gl_PointCoord*2.-1.;
      float soft=pow(max(0.,1.-dot(p,p)),1.65); gl_FragColor=vec4(vec3(.92,.9,.85),soft*vAlpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const steam = feature(new THREE.Points(steamGeometry, steamMaterial), 'district-steam');
  steam.frustumCulled = false; world.add(steam);

  // A small brass compass and suspended celestial orbits identify the telescope
  // without a sign, a beam across the sky, or an oversized clickable hit area.
  const gold = mat('#dcbf7e', { metalness: .5, roughness: .4, emissive: '#e6b96f', emissiveIntensity: .28 });
  const compass = feature(new THREE.Group(), 'telescope-compass'); compass.position.set(9, 0, 0); world.add(compass);
  const rim = add(new THREE.TorusGeometry(.85, .026, 6, 48), gold, 0, .145, 0, compass); rim.rotation.x = Math.PI / 2;
  for (let i = 0; i < 12; i++) {
    const angle = i / 12 * Math.PI * 2;
    const tick = add(new THREE.BoxGeometry(.018, .012, i % 3 === 0 ? .18 : .08), gold, Math.sin(angle) * .72, .14, Math.cos(angle) * .72, compass);
    tick.rotation.y = angle; tick.castShadow = false;
  }
  const celestial = feature(new THREE.Group(), 'telescope-celestial'); celestial.position.set(9, 2.4, 0); world.add(celestial);
  const orbitMaterial = new THREE.MeshBasicMaterial({ color: '#e9c98e', transparent: true, opacity: .4, depthWrite: false });
  for (const [radius, tilt] of [[.73, 1.06], [.55, -.65]]) {
    const orbit = add(new THREE.TorusGeometry(radius, .009, 5, 64), orbitMaterial, 0, 0, 0, celestial);
    orbit.rotation.set(tilt, .3, .2); orbit.castShadow = false;
  }
  const starShape = new THREE.Shape();
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, radius = i % 2 ? .26 : 1;
    if (!i) starShape.moveTo(Math.cos(a) * radius, Math.sin(a) * radius);
    else starShape.lineTo(Math.cos(a) * radius, Math.sin(a) * radius);
  }
  starShape.closePath();
  const starGeometry = new THREE.ShapeGeometry(starShape);
  const starMaterial = new THREE.MeshBasicMaterial({ color: '#ffe9b5', side: THREE.DoubleSide, transparent: true, opacity: .88, depthWrite: false });
  const stars = Array.from({ length: 5 }, (_, i) => {
    const star = new THREE.Mesh(starGeometry, starMaterial); star.scale.setScalar(i === 0 ? .12 : .075);
    celestial.add(star); return star;
  });
  const lensGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture, color: '#ffe0a3', transparent: true, opacity: .4, depthWrite: false }));
  lensGlow.position.set(9.477, 1.673, 0); lensGlow.scale.setScalar(.65); world.add(lensGlow);

  const petalGeometry = new THREE.IcosahedronGeometry(.065, 0);
  const petalMaterial = mat('#efbbd0', { emissive: '#b585a5', emissiveIntensity: .3 });
  const riverPetals = feature(new THREE.InstancedMesh(petalGeometry, petalMaterial, 80), 'river-drifting-petals');
  riverPetals.instanceMatrix.setUsage(THREE.DynamicDrawUsage); riverPetals.frustumCulled = false;
  const riverSeeds = Array.from({ length: 80 }, () => ({
    phase: random(), landing: .275 + random() * .04, lane: (random() - .5) * .65,
    spread: (random() - .5) * 1.1, height: random() * .45, duration: 53 + random() * 9,
  }));
  const sampleRiverPetal = createRiverPetalSampler(riverCurve);
  world.add(riverPetals);
  const entrancePetals = feature(new THREE.InstancedMesh(petalGeometry, petalMaterial, 16), 'entrance-drifting-petals');
  entrancePetals.instanceMatrix.setUsage(THREE.DynamicDrawUsage); entrancePetals.frustumCulled = false;
  const entranceSeeds = Array.from({ length: 16 }, () => ({ phase: random(), offset: random(), duration: 19 + random() * 5 }));
  world.add(entrancePetals);

  function update(t, camera, viewport) {
    if (viewport) steamMaterial.uniforms.projectionScale.value = viewport.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    steamSeeds.forEach((seed, i) => {
      const age = (seed.phase + t / (seed.market ? 4.8 : 6.5)) % 1, n = i * 3;
      // Most wisps rise from the exposed skewers; the left tree otherwise hides
      // the basket's steam from the normal entrance camera. Keep a smaller curl there.
      const foodTray = i < 16;
      steamPositions[n] = (seed.market ? (foodTray ? -3.72 : -4.3) + age * .38 : 5.35) + Math.sin(age * 5 + seed.angle) * age * .16;
      steamPositions[n + 1] = (seed.market ? (foodTray ? 1.34 : 1.08) : 1.13) + age * (seed.market ? 1.5 : .55);
      steamPositions[n + 2] = (seed.market ? (foodTray ? 2.08 : 1.9) : 3.5) + Math.cos(age * 4 + seed.angle) * age * .12;
      steamSizes[i] = seed.market ? .29 + age * .4 : .1 + age * .28;
      steamAlphas[i] = Math.sin(age * Math.PI) ** 2 * (seed.market ? .36 : .08);
    });
    for (const attribute of Object.values(steamGeometry.attributes)) attribute.needsUpdate = true;
    celestial.rotation.y = t * .075;
    stars.forEach((star, i) => {
      const angle = t * .18 + i * Math.PI * 2 / stars.length;
      star.position.set(Math.cos(angle) * .73, Math.sin(angle) * .3, Math.sin(angle) * .55);
      // Account for the slowly rotating parent so each four-point star faces us.
      star.quaternion.copy(celestial.quaternion).invert().multiply(camera.quaternion);
      star.scale.setScalar((i === 0 ? .12 : .075) * (.9 + Math.sin(t * 1.2 + i) * .1));
    });
    telescopePool.material.opacity = .22 + Math.sin(t * .8) * .025;
    lensGlow.material.opacity = .36 + Math.sin(t * 1.1) * .06;
    riverSeeds.forEach((seed, i) => {
      const progress = (seed.phase + t / seed.duration) % 1;
      sampleRiverPetal(progress, seed, dummy.position);
      const flight = 1 - THREE.MathUtils.smoothstep(progress, .17, .24);
      dummy.rotation.set(Math.sin(t * 1.5 + i) * flight, t * .22 + i, Math.cos(t + i) * flight * .8);
      const fade = THREE.MathUtils.smoothstep(progress, 0, .025) * (1 - THREE.MathUtils.smoothstep(progress, .94, 1));
      dummy.scale.set(1.35 * fade, .2 * fade, .85 * fade); dummy.updateMatrix(); riverPetals.setMatrixAt(i, dummy.matrix);
    });
    riverPetals.instanceMatrix.needsUpdate = true;
    entranceSeeds.forEach((seed, i) => {
      const p = (seed.phase + t / seed.duration) % 1;
      dummy.position.set(-5.9 + p * 9 + Math.sin(p * 9 + i) * .2, 3.1 - p * 2.9, 3.6 + p * 4.2 + Math.sin(p * 8 + i) * .3 + seed.offset * .5);
      dummy.rotation.set(t * .6 + i, t * .3 + i, Math.sin(t + i) * .5);
      const fade = THREE.MathUtils.smoothstep(p, 0, .05) * (1 - THREE.MathUtils.smoothstep(p, .86, 1));
      dummy.scale.set(fade, .24 * fade, .7 * fade); dummy.updateMatrix(); entrancePetals.setMatrixAt(i, dummy.matrix);
    });
    entrancePetals.instanceMatrix.needsUpdate = true;
  }
  return { update };
}

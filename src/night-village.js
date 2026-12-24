import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { publicUrl } from './public-url.js';
import { createNightDistricts } from './night-districts.js';
import { createNightRoad } from './night-road.js';
import { createNightTerrain } from './night-terrain.js';

// All layout coordinates are in the same units as Cyril and the original town.
// The daytime town is preserved in the sibling backup directory.
export function createNightVillage({ scene, world, register }) {
  const collisionWorld = { radius: 10.35, playerRadius: .4, solids: [] };
  const loader = new GLTFLoader();
  const templates = new Map();
  const pending = [];
  const lanterns = [];
  const palette = {
    grass: '#829365', edge: '#a29276', soil: '#665d4f', stone: '#cfb18b',
    wood: '#7e626d', roof: '#667499', pink: '#e3abc9', glow: '#ffcf8e',
  };
  function mat(color, options = {}) {
    return new THREE.MeshStandardMaterial({ color, roughness: .88, ...options });
  }
  function add(geometry, surface, x, y, z, parent = world) {
    const object = new THREE.Mesh(geometry, surface);
    object.position.set(x, y, z);
    object.castShadow = true;
    object.receiveShadow = true;
    parent.add(object);
    return object;
  }
  function box(x, z, halfX, halfZ, yaw = 0, id = undefined) {
    collisionWorld.solids.push({ kind: 'box', x, z, halfX, halfZ, yaw, id });
  }
  function circle(x, z, radius) {
    collisionWorld.solids.push({ kind: 'circle', x, z, radius });
  }
  // Cache each GLTF once; trees, lanterns and buildings share geometries/textures.
  function model(name, x, z, scale = 1, yaw = 0, options = {}) {
    if (!templates.has(name)) templates.set(name, loader.loadAsync(publicUrl('assets/models/japanese/' + name + '.gltf')));
    const task = templates.get(name).then(gltf => {
      const root = gltf.scene.clone(true);
      root.userData.asset=name;
      root.userData.layoutId=name+'@'+x+','+z;
      root.scale.setScalar(scale);
      root.position.set(x, options.y ?? .075, z);
      root.rotation.y = yaw;
      if (options.solid) {
        root.updateMatrixWorld(true);
        const bounds=new THREE.Box3().setFromObject(root);
        collisionWorld.solids.push({id:name+'@'+x+','+z,kind:'box',x:(bounds.min.x+bounds.max.x)/2,z:(bounds.min.z+bounds.max.z)/2,halfX:(bounds.max.x-bounds.min.x)/2,halfZ:(bounds.max.z-bounds.min.z)/2,yaw:0});
      }
      root.traverse(child => {
        if (!child.isMesh) return;
        child.castShadow = true;
        child.receiveShadow = true;
        if (options.surface) child.material = options.surface;
        if (options.interaction) {
          register(child, options.interaction[0], options.interaction[1], '');
        }
      });
      world.add(root);
      return root;
    });
    pending.push(task);
    return task;
  }

  function torii(x, z, scale, id) {
    const ready = model('ToriGate', x, z, scale).then(root => {
      if (id === 'entrance-gate') {
        root.userData.feature = 'vermilion-entrance';
        root.traverse(part => {
          if (!part.isMesh) return;
          // Preserve the atlas's black timber/stone and enhance its red lacquer.
          // Clone: the smaller shrine gate shares this model's source material.
          part.material = part.material.clone();
          part.material.emissiveMap = part.material.map;
          part.material.emissive.set('#db5437');
          part.material.emissiveIntensity = .3;
          part.material.roughness = .67;
        });
      }
      root.updateMatrixWorld(true);
      const bases = [new THREE.Box3(), new THREE.Box3()];
      const vertex = new THREE.Vector3();
      root.traverse(part => {
        if (!part.isMesh) return;
        const positions = part.geometry.attributes.position;
        for (let i = 0; i < positions.count; i++) {
          vertex.fromBufferAttribute(positions, i).applyMatrix4(part.matrixWorld);
          // Measure the actual stone feet, excluding the overhead crossbeam.
          if (vertex.y <= root.position.y + .6 * scale) {
            bases[vertex.x < x ? 0 : 1].expandByPoint(vertex);
          }
        }
      });
      bases.forEach((bounds, side) => {
        if (bounds.isEmpty()) throw new Error('Missing torii base geometry: ' + id);
        const center = bounds.getCenter(new THREE.Vector3());
        const size = bounds.getSize(new THREE.Vector3());
        box(center.x, center.z, size.x / 2, size.z / 2, 0, id + (side ? '-right' : '-left'));
      });
    });
    pending.push(ready);
  }

  // Cool, restrained fill; warm pools of lantern light now lead the eye.
  scene.add(new THREE.HemisphereLight('#b5c8f4', '#55465e', .65));
  const moonlight = new THREE.DirectionalLight('#b5caff', .8);
  moonlight.position.set(-8, 18, -10);
  moonlight.castShadow = true;
  moonlight.shadow.mapSize.set(2048, 2048);
  Object.assign(moonlight.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: .5, far: 50 });
  moonlight.shadow.bias = -.00035;
  moonlight.shadow.normalBias = .035;
  scene.add(moonlight);
  const fill = new THREE.DirectionalLight('#dab5d0', .16);
  fill.position.set(8, 7, 12);
  scene.add(fill);

  // A single inexpensive gradient sky encloses every camera angle.
  const sky = new THREE.Mesh(new THREE.SphereGeometry(95, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: {
      zenith: { value: new THREE.Color('#060e26') },
      horizon: { value: new THREE.Color('#172744') },
      time: { value: 0 },
      viewport: { value: new THREE.Vector2(1280,720) },
    },
    vertexShader: 'varying vec3 vDirection; void main(){vDirection=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `
      uniform vec3 zenith;
      uniform vec3 horizon;
      uniform float time;
      uniform vec2 viewport;
      varying vec3 vDirection;
      float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float starLayer(vec2 uv,float grid) {
        vec2 cell=floor(uv*grid), local=fract(uv*grid);
        float seed=hash(cell);
        vec2 center=vec2(.15)+vec2(hash(cell+1.7),hash(cell+9.3))*.7;
        float d=length(local-center);
        float radius=mix(.012,.034,seed);
        return step(.64,seed)*(1.-smoothstep(radius*.3,radius,d))*(.72+.28*sin(time*.7+seed*30.));
      }
      float meteor(vec2 uv,float delay,float cycle) {
        float age=mod(time+cycle,24.)-4.-delay;
        if(age<0. || age>1.65) return 0.;
        float turn=floor((time+cycle)/24.);
        vec2 start=vec2(.12+hash(vec2(turn,delay))*.55,.84+delay*.045);
        vec2 head=start+vec2(.26,-.2)*age;
        vec2 tail=head-vec2(.12,-.092);
        vec2 ab=head-tail;
        float along=clamp(dot(uv-tail,ab)/dot(ab,ab),0.,1.);
        float distance=length(uv-(tail+ab*along));
        return (1.-smoothstep(.0004,.0018,distance))*along*sin(age/1.65*3.14159);
      }
      void main() {
        float h=smoothstep(-0.6,0.65,normalize(vDirection).y);
        vec2 uv=gl_FragCoord.xy/viewport;
        vec2 aspectUV=gl_FragCoord.xy/viewport.y;
        float stars=starLayer(aspectUV,16.)+starLayer(aspectUV+5.7,29.)*.55;
        float showers=meteor(uv,0.,0.)+meteor(uv,.45,0.)*.7+meteor(uv,.9,0.)*.5;
        vec3 skyColor=mix(horizon,zenith,h);
        skyColor+=vec3(.85,.9,1.)*stars*2.2+vec3(.65,.8,1.)*showers*2.;
        gl_FragColor=vec4(skyColor,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }));
  scene.add(sky);
  function radialTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, '#fff7dbee');
    gradient.addColorStop(.25, '#ffe3ae77');
    gradient.addColorStop(1, '#ffe3ae00');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
  }
  const haloTexture = radialTexture();
  const moon = new THREE.Group();
  const moonDisc = new THREE.Mesh(new THREE.SphereGeometry(1.15, 24, 16), new THREE.MeshBasicMaterial({ color: '#fff4d4', fog: false }));
  moon.add(moonDisc);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture, transparent: true, depthWrite: false, fog: false }));
  halo.scale.setScalar(6.8); moon.add(halo);
  scene.add(moon);

  // Keep the river route (and drifting petals) unchanged. The meadow and its
  // inner bank are now one continuous surface, with one shared grass material.
  const riverCurve=new THREE.CatmullRomCurve3([
    [-23,0,-13],[-16,0,-7],[-12.6,0,1],[-9,0,9],[0,0,12.6],[9,0,9],[13.4,0,1],[16,0,-8],[23,0,-15],
  ].map(p=>new THREE.Vector3(...p)));
  const meadowSurface=mat(palette.grass,{vertexColors:true,emissive:'#454c2a',emissiveIntensity:.18});
  const {meshes:terrain,bankPoint,riverFrame,shorelineWidth}=createNightTerrain({riverCurve,material:meadowSurface});
  world.add(...terrain);
  pending.push(new THREE.TextureLoader().loadAsync(publicUrl('assets/textures/duomaomao-meadow.png'))
    .then(texture=>{
      texture.colorSpace=THREE.SRGBColorSpace;
      texture.anisotropy=4;
      texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
      meadowSurface.map=texture;
      meadowSurface.color.set('#ffffff');
      meadowSurface.needsUpdate=true;
    })
    .catch(error=>console.warn('The meadow texture could not load; using the grass colour instead.',error)));
  const shoreNoise=n=>{const v=Math.sin(n*127.1+31.7)*43758.5453;return v-Math.floor(v);};
  function riverStrip(y) {
    const positions=[],uvs=[],indices=[];
    for(let i=0;i<=220;i++) {
      const f=i/220,{point:p,normal:side}=riverFrame(f);
      for(const sign of [-1,1]){
        const w=shorelineWidth(f,sign);
        positions.push(p.x+side.x*w*sign,y,p.z+side.z*w*sign);uvs.push(f,(sign+1)/2);
      }
      if(i<220){const n=i*2;indices.push(n,n+1,n+2,n+1,n+3,n+2);}
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
    geometry.setIndex(indices); geometry.computeVertexNormals();
    return geometry;
  }
  const riverMaterial=new THREE.ShaderMaterial({
    side:THREE.DoubleSide,
    uniforms:{time:{value:0}},
    vertexShader:`
      varying vec2 vUv;
      uniform float time;
      void main(){vUv=uv;vec3 p=position;p.y+=sin(uv.x*95.-time*.4+uv.y*6.)*.008;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}
    `,
    fragmentShader:`
      uniform float time;
      varying vec2 vUv;
      void main(){
        float shore=smoothstep(.68,1.,abs(vUv.y-.5)*2.);
        float wave=sin(vUv.x*190.-time*.65+sin(vUv.y*19.)*2.5);
        float ripple=smoothstep(.94,1.,wave)*(.35+.65*sin(vUv.y*37.+vUv.x*90.)*sin(vUv.y*37.+vUv.x*90.));
        vec3 water=mix(vec3(.035,.125,.15),vec3(.15,.235,.20),shore*.68);
        water+=vec3(.16,.26,.25)*ripple*.14*(1.-shore*.65);
        gl_FragColor=vec4(water,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  add(riverStrip(-.37),riverMaterial,0,0,0).castShadow=false;
  // Small pebble pockets leave most of the shoreline open. Their height is
  // sampled from the slope so they sit in the ground rather than float above it.
  const shorePockets=[[.18,1],[.3,-1],[.38,1],[.53,1],[.63,-1],[.72,1],[.84,-1]];
  const rocks=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),mat('#ffffff'),35);
  const bankMarker=new THREE.Object3D();
  for(let i=0;i<35;i++){
    const [center,sign]=shorePockets[Math.floor(i/5)];
    const f=center+(shoreNoise(i+3)-.5)*.028;
    const p=bankPoint(f,sign,.14+shoreNoise(i+8)*.3);
    const size=.07+shoreNoise(i+14)*.19;
    bankMarker.position.copy(p);bankMarker.position.y+=size*.15;
    bankMarker.rotation.set(shoreNoise(i+22)*.3,shoreNoise(i+42)*Math.PI*2,0);
    bankMarker.scale.set(size*(1+shoreNoise(i+48)*.6),size*.5,size*(.8+shoreNoise(i+54)*.5));
    bankMarker.updateMatrix(); rocks.setMatrixAt(i,bankMarker.matrix);
    rocks.setColorAt(i,new THREE.Color(i%3===0?'#9da18e':i%3===1?'#8c9c80':'#b4b09a'));
  }
  rocks.castShadow=false;world.add(rocks);
  // Delicate, curved reeds in a handful of tufts, rendered as one mesh.
  const reedPositions=[],reedColors=[],reedIndices=[];
  for(let tuft=0;tuft<14;tuft++){
    const [center,sign]=shorePockets[Math.floor(tuft/2)];
    const f=center+(tuft%2?-.019:.022),base=bankPoint(f,sign,.43);
    for(let blade=0;blade<5;blade++){
      const n=tuft*5+blade,angle=shoreNoise(n+70)*Math.PI*2,height=.22+shoreNoise(n+81)*.25;
      const bend=.09+shoreNoise(n+88)*.12,offset=reedPositions.length/3;
      const dx=Math.cos(angle),dz=Math.sin(angle);
      for(let segment=0;segment<=3;segment++){
        const t=segment/3,width=.026*(1-t)+.001;
        const color=new THREE.Color('#688765').lerp(new THREE.Color('#adb98a'),t);
        for(const side of [-1,1]){
          reedPositions.push(base.x+dx*(.04+t*t*bend)-dz*width*side,base.y+t*height,base.z+dz*(.04+t*t*bend)+dx*width*side);
          reedColors.push(color.r,color.g,color.b);
        }
        if(segment<3){const a=offset+segment*2;reedIndices.push(a,a+1,a+2,a+1,a+3,a+2);}
      }
    }
  }
  const reedGeometry=new THREE.BufferGeometry();
  reedGeometry.setAttribute('position',new THREE.Float32BufferAttribute(reedPositions,3));
  reedGeometry.setAttribute('color',new THREE.Float32BufferAttribute(reedColors,3));
  reedGeometry.setIndex(reedIndices);reedGeometry.computeVertexNormals();
  add(reedGeometry,mat('#ffffff',{vertexColors:true,side:THREE.DoubleSide}),0,0,0).castShadow=false;

  // Four clear arms lead from the torii to a small central crossroads.
  world.add(createNightRoad({ color: palette.stone }));
  // The entrance stays walkable between the full stone bases.
  torii(0, 7.1, .87, 'entrance-gate');

  // Two homes and a small open shrine give each end of the town its own identity.
  const homes = [
    [-5.1, -3.9, .69, 'cinema', 'The lantern house'],
    [5.1, -3.9, .69, 'apartment', 'Our moonlit home'],
  ];
  homes.forEach(([x, z, scale, id, title]) => {
    // Both illuminated fronts face straight down the village toward the
    // entrance torii (+Z), as seen from the initial camera angle.
    const yaw=0;
    model('House_4x5', x, z, scale, yaw, { interaction: [id, title] });
    box(x, z, 2.55 * scale, 2.9 * scale, yaw, 'house:'+id);
    // Warm shoji panels on the front, set within a dark timber frame.
    const front = new THREE.Group(); front.position.set(x, .075, z); front.rotation.y = yaw; front.scale.setScalar(scale);
    world.add(front);
    for (const side of [-1, 1]) {
      add(new THREE.BoxGeometry(.9, .95, .08), mat('#ffdfa3', { emissive: '#ffb956', emissiveIntensity: .65 }), side * 1.05, 1.7, 2.51, front);
      for (const d of [-.28, 0, .28]) add(new THREE.BoxGeometry(.035, .97, .1), mat('#806574'), side * 1.05 + d, 1.7, 2.57, front);
      add(new THREE.BoxGeometry(.94, .045, .1), mat('#806574'), side * 1.05, 1.7, 2.58, front);
    }
  });

  const shrineWood = mat('#9c7373');
  const shrineRoof = mat('#505d80');
  const shrine = new THREE.Group(); shrine.position.set(0,0,-7.4); world.add(shrine);
  const plinth = add(new THREE.BoxGeometry(2.8,.22,2.5),mat('#9292a6'),0,.13,0,shrine);
  plinth.userData.feature='pavilion-plinth';
  for(const x of [-1.1,1.1]) for(const z of [-.95,.95]) add(new THREE.CylinderGeometry(.075,.09,2.15,8),shrineWood,x,1.28,z,shrine);
  const shrineTop = add(new THREE.CylinderGeometry(.4,2.25,.85,4),shrineRoof,0,2.72,0,shrine);
  shrineTop.rotation.y=Math.PI/4;
  const shrineRidge = add(new THREE.BoxGeometry(1,.14,.22),shrineWood,0,3.2,0,shrine);
  const basin = add(new THREE.CylinderGeometry(.47,.32,.52,10),mat('#9e91a6'),0,.5,0,shrine);
  add(new THREE.CylinderGeometry(.4,.4,.025,20),mat('#638db0',{metalness:.25,roughness:.2}),0,.77,0,shrine);
  [plinth,shrineTop,shrineRidge,basin].forEach(part=>register(part,'wish','Release a wish lantern',''));
  // Cyril's movement radius includes the full width of her dress.
  box(0,-7.4,1.53,1.38,0,'wishing-pavilion');
  torii(0,-5.9,.43,'shrine-gate');

  function lantern(x, z, lighting) {
    model('StoneLantern', x, z, .8);
    circle(x, z, .22);
    // The model's four openings are at .951..1.126 local Y (scale .8),
    // below the roof. Keep their glow visible even in the quieter districts.
    const orb = add(new THREE.BoxGeometry(.143, .132, .294), mat(palette.glow, { emissive: '#ffbd72', emissiveIntensity: 1.6 }), x, .906, z);
    orb.rotation.y = -.019;
    orb.castShadow = false;
    const otherWindows = orb.clone(); otherWindows.rotation.y += Math.PI / 2; world.add(otherWindows);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture, transparent: true, depthWrite: false }));
    sprite.position.set(x, .906, z); sprite.scale.setScalar(.85); world.add(sprite);
    lanterns.push(sprite);
    // Limit real point lights; other lanterns use emissive surfaces and halos.
    if (lighting) {
      const lamp = new THREE.PointLight(lighting.color, lighting.intensity, lighting.range, 2);
      lamp.position.set(...(lighting.position ?? [x, 1.45, z]));
      lamp.userData.feature = lighting.feature;
      world.add(lamp);
    }
  }
  // Rebalance the same eight point lights instead of adding more GPU lights.
  for (const x of [-2.15, 2.15]) lantern(x, 6.5, { color: '#f3b69b', intensity: 5.5, range: 4.6, feature: 'entrance-light' });
  lantern(-1.9, 1.9, { color: '#ffbd74', intensity: 18, range: 6, position: [-4.7, 2.1, 2.1], feature: 'market-light' });
  lantern(1.9, 1.9, { color: '#ead8bb', intensity: 3.8, range: 4.5, position: [5.1, 2.1, 4], feature: 'tea-light' });
  for (const x of [-1.9, 1.9]) lantern(x, -1.9, { color: '#ffc38b', intensity: 8, range: 5.4, feature: 'house-light' });
  lantern(-1.8, -7.2, { color: '#ffcf98', intensity: 10, range: 5.7, feature: 'pavilion-light' });
  lantern(8, 1.45, { color: '#ffe0a0', intensity: 7, range: 4, position: [9, 1.6, 0], feature: 'telescope-light' });

  // Paper lanterns and drooping strings add small festival details above head height.
  function paperLantern(x,y,z,rose=false,quiet=false) {
    const shade=quiet
      ? mat('#d7dfca',{emissive:'#d8c9a2',emissiveIntensity:.42})
      : mat(rose?'#f3a6a5':'#ffd098',{emissive:rose?'#ed7e78':'#ffb35d',emissiveIntensity:1.15});
    const bulb=add(new THREE.SphereGeometry(.19,10,8),shade,x,y,z);
    bulb.scale.set(.85,1.22,.85); bulb.castShadow=false;
    for(const dy of [-.2,.2]) add(new THREE.CylinderGeometry(.085,.085,.045,8),mat('#6d5260'),x,y+dy,z);
    add(new THREE.CylinderGeometry(.008,.008,.23,4),mat('#8a7182'),x,y+.33,z);
  }
  function lanternString(x1,z1,x2,z2,count,quiet=false) {
    const a=new THREE.Vector3(x1,2.65,z1), b=new THREE.Vector3(x2,2.65,z2);
    for(const p of [a,b]) {
      add(new THREE.CylinderGeometry(.04,.06,2.75,6),shrineWood,p.x,1.45,p.z);
      circle(p.x,p.z,.07);
    }
    const points=[];
    for(let i=0;i<=24;i++){const q=a.clone().lerp(b,i/24);q.y-=Math.sin(i/24*Math.PI)*.4;points.push(q);}
    const wire=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:'#908093'}));
    world.add(wire);
    for(let i=1;i<=count;i++){const f=i/(count+1),q=a.clone().lerp(b,f);paperLantern(q.x,2.3-Math.sin(f*Math.PI)*.4,q.z,i%3===0,quiet);}
  }
  lanternString(-6.8,1.5,-2.9,1.5,5);
  lanternString(3,5.8,6.1,5.8,4,true);
  paperLantern(0,2,-6.7);

  // Flowering trees are decorative here; the Memory Tree belongs to Town.
  const trees = [[-5.9,3.6,.84],[7.6,3.8,.77],[-7.3,-6.1,.68],[7.5,-6.1,.73],[-3.5,-8.4,.55]];
  trees.forEach(([x,z,s], i) => {
    model('Tree_RedPlum',x,z,s, i*.7);
    circle(x,z,.19*s);
  });

  // Tea and dango garden on the right; a tiny pavilion is the dance corner.
  model('Table_Circular',5.1,3.5,1.15,0,{interaction:['tea','Brew a little cup of calm']});
  circle(5.1,3.5,.65);
  model('Chair',4.05,3.5,.95,Math.PI/2);
  model('Chair',6.15,3.5,.95,-Math.PI/2);
  box(4.05,3.5,.25,.25); box(6.15,3.5,.25,.25);
  model('Sweets_RiceDumpling_Spring',5.1,3.5,1,0,{y:.92});
  model('CeremicPot',5.35,3.5,.35,0,{y:.92});
  const stage = add(new THREE.CylinderGeometry(1.2,1.25,.1,12),mat('#a395b2'),3.5,.09,5.6);
  register(stage,'dance','A dance under the stars','');
  model('MarketStall_Table_Flat',-4,1.9,1.45,0,{solid:true,interaction:['dango','The dango stall']});
  model('Basket_L',-4.3,1.9,.6,0,{y:.81});
  model('Sweets_RiceDumpling_SoySauce',-3.65,1.9,1,0,{y:.81,interaction:['dango','The dango stall']});
  model('MarketStall_Table_Tiered',-6.5,1.9,.8,0,{solid:true,interaction:['dango','The little night market']});
  model('Basket_S',-6.7,1.65,.5,0,{y:.72});
  model('Tomato',-6.1,1.6,.8,0,{y:.72});
  model('Carrot_Orange',-6.4,1.65,.85,Math.PI/2,{y:.72});
  model('RiceBin',-3,2.15,.75); box(-3,2.15,.3,.3);
  // A small vegetable patch replaces a repeated tree in the north-east garden.
  const garden=add(new THREE.BoxGeometry(2.05,.09,1.8),mat('#64566a'),3.65,.09,-7.5);
  for(let row=0;row<3;row++){
    add(new THREE.BoxGeometry(1.8,.065,.14),mat('#927d83'),3.65,.17,-8.05+row*.55);
    for(let col=0;col<3;col++) model(row===1?'Corn':'Sprout',3.05+col*.6,-8.05+row*.55,row===1?.4:.6);
  }
  model('WoodenCrate_S',4.9,-7.2,.65); box(4.9,-7.2,.3,.3);
  model('Mallet',4.9,-7.2,.7,0,{y:.65});
  model('WoodenBox_Stack',-6.7,-1.8,.65);
  box(-6.7,-1.8,.45,.4);
  model('Barrel',6.9,-1.8,.65); circle(6.9,-1.8,.32);
  model('LogStorage',-7.1,-3.1,.6);
  box(-7.1,-3.1,.65,.5);
  // A low fence outlines the two gardens but leaves entrances on the path.
  for (const [x,z,yaw] of [[-5,6.6,0],[6.4,1.8,0],[-8,3.9,Math.PI/2],[8.6,-2.8,Math.PI/2]]) {
    model('Fence_Wood',x,z,.65,yaw); box(x,z,1.3,.08,yaw);
  }
  const bench = add(new THREE.BoxGeometry(1.45,.18,.52),mat('#b79da6'),-4.6,.49,5.1);
  add(new THREE.BoxGeometry(.15,.43,.4),mat(palette.wood),-5.15,.24,5.1);
  add(new THREE.BoxGeometry(.15,.43,.4),mat(palette.wood),-4.05,.24,5.1);
  box(-4.6,5.1,.73,.26); register(bench,'comfort','A quiet moment','');

  // Brass memory telescope at the eastern end of the right-hand road.
  const telescope = new THREE.Group(); telescope.position.set(9,0,0); world.add(telescope);
  const brass=mat('#d4b07d',{metalness:.55,roughness:.35});
  const darkMetal=mat('#434c6e',{metalness:.45,roughness:.4});
  add(new THREE.CylinderGeometry(.85,.9,.08,16),mat('#626b83'),0,.09,0,telescope);
  function rodBetween(a,b,r,surface,parent) {
    const direction=b.clone().sub(a);
    const rod=add(new THREE.CylinderGeometry(r,r,direction.length(),8),surface,0,0,0,parent);
    rod.position.copy(a).add(b).multiplyScalar(.5);
    rod.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),direction.normalize());
    return rod;
  }
  for(let i=0;i<3;i++){const a=i/3*Math.PI*2;rodBetween(new THREE.Vector3(Math.cos(a)*.55,.15,Math.sin(a)*.55),new THREE.Vector3(0,1.12,0),.045,brass,telescope);}
  const tube=new THREE.Group(); tube.position.y=1.38; tube.rotation.z=-1.02; telescope.add(tube);
  add(new THREE.CylinderGeometry(.18,.14,1.1,12),brass,0,0,0,tube);
  for(const y of [-.45,.4]) add(new THREE.CylinderGeometry(.195,.195,.07,12),darkMetal,0,y,0,tube);
  add(new THREE.CylinderGeometry(.065,.065,.28,10),darkMetal,0,-.65,0,tube);
  add(new THREE.CylinderGeometry(.15,.15,.025,16),mat('#a3d8f1',{emissive:'#619ac4',emissiveIntensity:.55,metalness:.45,roughness:.12}),0,.56,0,tube);
  telescope.traverse(part=>{if(part.isMesh)register(part,'telescope','The Memory Telescope','Our memories, among the stars.');});
  circle(9,0,.48);
  const districts = createNightDistricts({ world, add, mat, box, register, haloTexture, riverCurve });

  // Small instanced planting details keep the village light to render.
  let seed = 37;
  function random() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
  const matrix = new THREE.Object3D();
  const petals = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.055,0),mat('#eebcce'),100);
  for(let i=0;i<100;i++){
    const tree=trees[i%trees.length], a=random()*Math.PI*2, r=random()*1.9;
    matrix.position.set(tree[0]+Math.cos(a)*r,.08,tree[1]+Math.sin(a)*r); matrix.rotation.set(0,a,0); matrix.scale.set(1,.23,.65); matrix.updateMatrix(); petals.setMatrixAt(i,matrix.matrix);
  }
  world.add(petals);
  // A fixed pool of petals falls continuously from the two garden trees.
  const fallingPetals = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.065,0),mat('#f6bdd4',{emissive:'#975574',emissiveIntensity:.16}),64);
  fallingPetals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  fallingPetals.frustumCulled=false;
  const petalSeeds=Array.from({length:64},(_,i)=>({tree:trees[i%2],phase:random(),angle:random()*Math.PI*2,radius:random()*1.35,speed:.1+random()*.055}));
  world.add(fallingPetals);
  const fireflyGeometry = new THREE.BufferGeometry();
  const fireflyPositions = new Float32Array(26*3);
  const fireflyOrigins = [];
  for(let i=0;i<26;i++) fireflyOrigins.push([(random()-.5)*18,.7+random()*1.3,(random()-.5)*16]);
  fireflyGeometry.setAttribute('position',new THREE.BufferAttribute(fireflyPositions,3));
  const fireflies = new THREE.Points(fireflyGeometry,new THREE.PointsMaterial({color:'#ffdfb0',map:haloTexture,size:.16,transparent:true,depthWrite:false}));
  world.add(fireflies);
  // Stars and occasional meteor clusters are part of the sky shader itself,
  // so distant point sizes or the overhead camera cannot hide them.
  let elapsed=0,wishIndex=0;
  const wishLanterns=Array.from({length:4},()=>{
    const group=new THREE.Group();
    const shade=new THREE.MeshBasicMaterial({color:'#ffd69d',transparent:true});
    const paper=add(new THREE.CylinderGeometry(.23,.18,.45,8),shade,0,0,0,group);
    paper.castShadow=false;
    add(new THREE.CylinderGeometry(.19,.19,.035,8),mat('#93664e'),0,-.23,0,group);
    const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:haloTexture,transparent:true,depthWrite:false}));
    glow.scale.setScalar(1.25);group.add(glow);
    world.add(group);group.visible=false;
    return {group,shade,glow,born:-100};
  });
  const moonPosition = new THREE.Vector3();
  return {
    collisionWorld,
    ready: Promise.all(pending),
    releaseWish() {
      const lantern=wishLanterns[wishIndex++%wishLanterns.length];
      lantern.born=elapsed;
      lantern.group.position.set(0,1.8,-7.4);
      lantern.group.visible=true;
    },
    update(t,dt,camera,viewport) {
      elapsed=t;
      districts.update(t, camera, viewport);
      riverMaterial.uniforms.time.value=t;
      sky.material.uniforms.time.value=t;
      if(viewport)sky.material.uniforms.viewport.value.copy(viewport);
      for(const lantern of wishLanterns){
        const age=t-lantern.born;
        lantern.group.visible=age>=0&&age<12;
        if(!lantern.group.visible)continue;
        lantern.group.position.set(Math.sin(age*.5)*.45,1.8+age*.65,-7.4-age*.18);
        lantern.group.rotation.z=Math.sin(age*1.5)*.07;
        lantern.shade.opacity=Math.min(1,(12-age)/2);
        lantern.glow.material.opacity=lantern.shade.opacity*.8;
      }
      // The illustrated moon sits in the background corner as the camera follows.
      moonPosition.set(.71,.64,.95).unproject(camera).sub(camera.position).normalize().multiplyScalar(56).add(camera.position);
      moon.position.copy(moonPosition);
      sky.position.copy(camera.position);
      petalSeeds.forEach((seed,i)=>{
        const phase=(seed.phase+t*seed.speed)%1;
        const angle=seed.angle+t*.24;
        matrix.position.set(seed.tree[0]+Math.cos(angle)*seed.radius+phase*.55,.12+(1-phase)*3.25,seed.tree[1]+Math.sin(angle)*seed.radius+Math.sin(t*.7+i)*.18);
        matrix.rotation.set(t*.8+i,angle,t*.6+i);
        matrix.scale.set(1.2,.24,.7);
        matrix.updateMatrix(); fallingPetals.setMatrixAt(i,matrix.matrix);
      });
      fallingPetals.instanceMatrix.needsUpdate=true;
      lanterns.forEach((sprite,i)=>sprite.material.opacity=.72+Math.sin(t*1.3+i)*.07);
      for(let i=0;i<fireflyOrigins.length;i++){
        const origin=fireflyOrigins[i];
        fireflyPositions[i*3]=origin[0]+Math.sin(t*.33+i)*.35;
        fireflyPositions[i*3+1]=origin[1]+Math.sin(t*.6+i)*.18;
        fireflyPositions[i*3+2]=origin[2]+Math.cos(t*.27+i)*.3;
      }
      fireflyGeometry.attributes.position.needsUpdate=true;
    },
  };
}

import * as THREE from 'three';
import { bitumen, masonry } from './surfaces-textures.js';
import { randomStream } from './specs.js';

export const createMaterials = masonry;

const rainShader = /* glsl */ `
  varying vec3 streetPos;
  varying float crossStreet;
  uniform sampler2D pavementGrain, pavementWear, streetReflection;
  uniform mat4 reflectionProjection;
  uniform float secondsAfterRain, reflectionGain;

  vec2 dropWaves(vec2 p) {
    vec2 cell = floor(p);
    vec3 h = fract(cell.xyx * vec3(.1031, .1030, .0973));
    h += dot(h, h.yzx + 33.33);
    h = fract((h.xxy + h.yzz) * h.zyx);
    float age = fract(secondsAfterRain * (.37 + h.y * .28) + h.x);
    vec2 d = fract(p) - (.28 + .44 * h.yz);
    float radius = length(d);
    float ring = radius - .45 * age;
    float impulse = sin(ring * 203.) * (1. - smoothstep(.008,.058,abs(ring)));
    return d / max(.02, radius) * impulse * (1. - smoothstep(.02, .53, age));
  }
`;

const composition = /* glsl */ `
  vec2 roadUV = streetPos.xz;
  vec4 stones = texture2D(pavementGrain, roadUV * .49);
  vec4 gravel = texture2D(pavementGrain, roadUV.yx * vec2(.12,-.12));
  vec4 wear = texture2D(pavementWear, roadUV * .128);
  vec4 drift = texture2D(pavementWear, roadUV.yx * vec2(-.045,.051));
  float rut = abs(abs(crossStreet + (drift.r-.5)*.28) - .74);
  float kerb = smoothstep(1.58,1.96,abs(crossStreet));
  float poolLevel = wear.r + (drift.r-.5) * .65 + (gravel.b-.44)*.08
                  + .09 * (1.-smoothstep(.02,.31,rut)) + kerb*.048
                  + .074 * smoothstep(-.3,1.05,crossStreet);
  float crack = min(1., wear.b * 1.4);
  float fill = smoothstep(.53,.62,poolLevel + (.43-stones.b) * .12 + crack * .06);
  float wetness = smoothstep(.14,.57,poolLevel + (.43-stones.b) * .18);
  float repair = smoothstep(.625,.67,wear.g + .07 * (gravel.b-.4));
  float pavementValue = (.048 + .124 * stones.b + .058 * (gravel.b-.4))
                     * mix(1.,.37,wetness) * (1. - .49*fill)
                     * (1.-.72*crack) * (1.-.59*kerb) * mix(1.,.68,repair);
  diffuseColor.rgb *= mix(vec3(.92,.96,1.),vec3(1.12,1.,.86),drift.g) * max(pavementValue,.004);
  float roadRough = mix(.91, .34, wetness) * (.55 + stones.a*.69);
  roadRough = mix(roadRough, .074, fill);
  vec2 microSlope = (stones.rg - .5) + (gravel.rg - .5) * .41;
  vec2 waves = dropWaves(roadUV * .93);
  vec2 roadSlope = microSlope * mix(.63,.01,fill) + waves * .021 * fill;
`;

const reflectShader = /* glsl */ `
  vec4 proj = reflectionProjection * vec4(streetPos,1.);
  vec2 mirrorUv = proj.xy / max(.001, proj.w);
  vec2 roughSlope = microSlope * mix(.82,.006,fill) + waves * .06 * fill;
  mirrorUv += roughSlope * vec2(.032, .13);
  float edgeFade = smoothstep(0.,.018,min(min(mirrorUv.x,mirrorUv.y),min(1.-mirrorUv.x,1.-mirrorUv.y)));
  vec2 blurAxis = vec2(.0008, .022) * roadRough;
  vec3 mirrorColor = texture2D(streetReflection,mirrorUv).rgb * .44;
  mirrorColor += (texture2D(streetReflection,mirrorUv+blurAxis).rgb
               + texture2D(streetReflection,mirrorUv-blurAxis).rgb) * .2;
  mirrorColor += (texture2D(streetReflection,mirrorUv+2.55*blurAxis).rgb
               + texture2D(streetReflection,mirrorUv-2.55*blurAxis).rgb) * .08;
  float cosEye = clamp(normalize(cameraPosition-streetPos).y,0.,1.);
  float waterFresnel = .061 + .9 * pow(1.-cosEye, 3.8);
  float clearCoat = mix(.02,.42,wetness * wetness);
  clearCoat = mix(clearCoat,1.,fill) * edgeFade * mix(1.,.53,crack);
  outgoingLight -= reflectedLight.indirectSpecular * (.55 + .45 * clearCoat);
  outgoingLight = mix(outgoingLight, mirrorColor * reflectionGain, waterFresnel * clearCoat);
  // Grazing illumination stretches into a broad longitudinal lobe in the rough water film.
  // Evaluate the point lights separately, including lamps outside the reflection frustum.
  #if NUM_POINT_LIGHTS > 0
    vec3 E = normalize(cameraPosition-streetPos);
    vec3 tangentRay = normalize(vec3(E.x, .00001, E.z));
    vec3 acrossRay = vec3(-tangentRay.z,0.,tangentRay.x);
    float filmAmount = (.16+.84*wetness) * (.61+.39*stones.b) * (1.-.65*crack);
    for (int i=0; i<NUM_POINT_LIGHTS; i++) {
      vec3 toLamp = (pointLights[i].position+vViewPosition)*mat3(viewMatrix);
      float d2 = dot(toLamp,toLamp);
      float cutoff = max(.01,pointLights[i].distance);
      vec3 L = toLamp * inversesqrt(max(.001,d2));
      vec3 H = normalize(L+E);
      vec2 spread = vec2(dot(H,acrossRay),dot(H,tangentRay));
      spread += microSlope * mix(.107,.014,fill);
      spread /= mix(vec2(.09,.48),vec2(.03,.27),fill);
      float lobe = 1. / (1.+dot(spread,spread));
      float falloff = (1.-smoothstep(.45,1.,d2/(cutoff*cutoff)))/(1.+d2);
      outgoingLight += pointLights[i].color * (lobe*lobe*falloff*filmAmount*.64);
    }
  #endif
`;

// Footfalls use the same tiled depressions, aggregate, cracks and wheel ruts as the shader.
// Read the original CPU arrays once per step without stalling the GPU for a framebuffer read.
function waterSampler({ aggregate, wear }, center) {
  function channel({image:{data,width:n}}, u, v, ch) {
    const x = Math.floor(u*n) & (n-1), y = Math.floor(v*n) & (n-1);
    return data[(y*n+x)*4+ch]/255;
  }
  const smooth = THREE.MathUtils.smoothstep;
  return (x,z) => {
    const lateral = x-center(-z);
    if (Math.abs(lateral)>1.95) return 0;
    const drift = channel(wear,-z*.045,x*.051,0)-.5;
    const rut = Math.abs(Math.abs(lateral+drift*.28)-.74);
    const grain = channel(aggregate,x*.49,z*.49,2);
    const crack = Math.min(1,channel(wear,x*.128,z*.128,2)*1.4);
    const pool = channel(wear,x*.128,z*.128,0)+drift*.65
      + (channel(aggregate,z*.12,-x*.12,2)-.44)*.08
      + .09*(1-smooth(rut,.02,.31)) + smooth(Math.abs(lateral),1.58,1.96)*.048
      + .074*smooth(lateral,-.3,1.05);
    return smooth(pool+(.43-grain)*.12+crack*.06,.53,.62);
  };
}

function wetPavement(mirror, time, strength, { aggregate, wear }) {
  const asphalt = new THREE.MeshStandardMaterial({ name: 'Rain darkened bitumen' });
  asphalt.customProgramCacheKey = () => 'jiangnan-wet-road-1';
  asphalt.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      pavementGrain: { value: aggregate }, pavementWear: { value: wear },
      streetReflection: { value: mirror.texture }, reflectionProjection: { value: mirror.matrix },
      secondsAfterRain: time, reflectionGain: strength,
    });
    shader.vertexShader = 'varying vec3 streetPos; varying float crossStreet;\n' + shader.vertexShader
      .replace('#include <project_vertex>', `
        #include <project_vertex>
        streetPos = (modelMatrix * vec4(transformed,1.)).xyz;
        crossStreet = uv.x;
      `);
    shader.fragmentShader = rainShader + shader.fragmentShader
      .replace('#include <map_fragment>', composition)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roadRough;')
      .replace('#include <normal_fragment_maps>', `
        normal = normalize(normal + mat3(viewMatrix) * vec3(roadSlope.x,0.,roadSlope.y));
      `)
      .replace('#include <opaque_fragment>', reflectShader + '\n#include <opaque_fragment>');
  };
  return asphalt;
}

function roadway(center) {
  const p = [], uv = [], index = [];
  for (let s = -18; s <= 70; s += .25) {
    const j = p.length / 3;
    for (const x of [-1.95, 1.95]) {
      p.push(center(s) + x, 0, -s);
      uv.push(x, s);
    }
    if (j) index.push(j - 2, j - 1, j, j, j - 1, j + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

export function buildRoad(scene, spec, mats, mirror) {
  const time = { value: 0 }, strength = { value: 1 };
  const maps = bitumen();
  const mesh = new THREE.Mesh(roadway(spec.center), wetPavement(mirror, time, strength, maps));
  mesh.name = 'Wet carriageway';
  mesh.receiveShadow = true;
  scene.add(mesh);
  // Close the ground beneath the distant blocks, outside the reflection pass.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(66,124).rotateX(-Math.PI/2),
    new THREE.MeshStandardMaterial({color:0x48453f,roughness:1}));
  ground.position.set(0,-.125,-34);
  mesh.add(ground);
  streetDetails(mesh, spec.center, mats, time);
  const drops=drippingWater(mesh,spec.center);
  return { mesh, strength, waterAt: waterSampler(maps,spec.center), update(t) {
    time.value = t;
    drops(t);
  } };
}

function drippingWater(road,center) {
  const random=randomStream(616);
  const sources=[];
  // Droplets leave the fabric scallops and the two trees overhanging the street.
  const slope=(center(11)-center(5))/6, norm=Math.hypot(1,slope);
  for(const i of [-11.5,-8.5,-3.5,2.5,6.5,10.5]) {
    const u=i*.21;
    sources.push([center(8)-2.85+(1.306+u*slope)/norm,2.265,-8+(1.306*slope-u)/norm]);
  }
  for(const [s,side] of [[2.72,1],[19.57,-1]]) {
    for(let i=0;i<12;i++) {
      const d=s+(random()-.5)*3.4;
      sources.push([center(d)+side*(.75+random()*1.14),4.9+random(),-d]);
    }
  }
  const drips=new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial({color:0xe4f5ff,transparent:true,opacity:.43,depthWrite:false}),sources.length);
  drips.frustumCulled=false;
  road.add(drips);
  const intervals=sources.map(()=>[1.75+random()*4.2,random()*7]);
  const m=new THREE.Matrix4();
  return t=>{
    let count=0;
    for(let i=0;i<sources.length;i++){
      const [x,y,z]=sources[i], [period,offset]=intervals[i];
      const age=(t+offset)%period, h=y-4.905*age*age;
      if(h<.02)continue;
      drips.setMatrixAt(count++,m.makeScale(.0035,.006+age*.028,.0035).setPosition(x,h,z));
    }
    drips.count=count;
    drips.instanceMatrix.needsUpdate=true;
  };
}

function streetDetails(scene, center, mats, time) {
  const random = randomStream(803);
  const group = new THREE.Group();
  group.name = 'Gullies, paving and street litter';
  scene.add(group);
  const batches = new Map();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const matrix = new THREE.Matrix4(), q = new THREE.Quaternion();
  const pos = new THREE.Vector3(), scale = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  function place(geometry, material, x, y, z, w, h, d, angle, color) {
    let byGeometry = batches.get(material);
    if (!byGeometry) batches.set(material, byGeometry = new Map());
    let items = byGeometry.get(geometry);
    if (!items) byGeometry.set(geometry, items = []);
    matrix.compose(pos.set(x, y, z), q.setFromAxisAngle(up, angle), scale.set(w, h, d));
    items.push({ matrix: matrix.clone(), color });
  }
  const iron = new THREE.MeshStandardMaterial({ color: 0x514c46, roughness: .39, metalness: .62 });
  const deep = new THREE.MeshStandardMaterial({ color: 0x151914, roughness: .29 });
  const runoff = new THREE.MeshStandardMaterial({color:0x293338,roughness:.18,metalness:.29});
  runoff.onBeforeCompile=shader=>{
    shader.uniforms.flowTime=time;
    shader.fragmentShader='uniform float flowTime;\n'+shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',`
        vec3 world = cameraPosition - vViewPosition*mat3(viewMatrix);
        float stream = world.z*23. + flowTime*5.;
        normal = normalize(normal + mat3(viewMatrix)*vec3(
          .044*sin(world.x*107.+stream),0.,.075*sin(stream)*cos(stream*.67+world.x*20.)));
      `);
  };
  const concrete = mats.concrete;
  // Exact-width strips follow the curved gutter. Geometry is split at each expansion joint.
  for (const side of [-1, 1]) {
    const paving = [], uvs = [], indices = [], colors = [];
    function slab(a, b, lo, hi, y0, y1, shade) {
      const x0 = Math.min(lo * side, hi * side), x1 = Math.max(lo * side, hi * side);
      const L = b - a, W = x1 - x0, H = y1 - y0;
      const verts = [
        [center(a)+x0,y1,-a],[center(a)+x1,y1,-a],[center(b)+x1,y1,-b],[center(b)+x0,y1,-b],
        [center(a)+x0,y0,-a],[center(a)+x1,y0,-a],[center(b)+x1,y0,-b],[center(b)+x0,y0,-b],
      ];
      function face(i0, i1, i2, i3, width, depth, tint) {
        const j = paving.length / 3;
        paving.push(...verts[i0], ...verts[i1], ...verts[i2], ...verts[i3]);
        const u = a * .1, v = a / 3;
        uvs.push(u,v,u+width/3,v,u+width/3,v+depth/3,u,v+depth/3);
        for (let i = 0; i < 4; i++) colors.push(tint, tint, tint*.94);
        indices.push(j,j+1,j+2,j,j+2,j+3);
      }
      face(0,1,2,3,W,L,shade);
      face(4,5,1,0,W,H,shade*.6);
      face(5,6,2,1,L,H,shade*.53);
      face(6,7,3,2,W,H,shade*.6);
      face(7,4,0,3,L,H,shade*.53);
    }
    for (let i = -36; i < 140; i++) {
      const s = i * .5, end = s + .5;
      const lane = side === 1 && s >= 13 && s < 16;
      const yard = side === 1 ? s >= 1 && s < 6 : s >= 16 && s < 21;
      const finish = lane ? 14 : yard ? 7 : 4.5;
      slab(s, end, 2.15, finish, -.2, .089, .25);
      slab(s+.003, end-.003, 2.15, 2.31, .089, .10, .57 + random()*.4);
      slab(s+.004, end-.004, 2.316, finish, .089, .10, .43 + random()*.35);
      slab(s, end, 1.95, 2.15, -.16, -.063, .06);
      slab(s, end, 1.95, 1.975, -.071, .001, .46);
      const mid = s + .25, x = center(mid) + side * 2.06;
      const dx = center(end) - center(s), angle = -Math.atan2(dx, .5);
      place(box,runoff,x,-.033,-mid,.177,.006,Math.hypot(.5,dx),angle);
      if (i % 9 === 0 || i % 9 === 1) {
        for (let j = 0; j < 10; j++) {
          const step = s + .025 + j * .05;
          place(box, iron, center(step)+side*2.06, -.008, -step, .18, .018, .022, angle);
        }
        for (const off of [-.073,.073]) place(box, iron, x+off, -.014, -mid, .019, .027, .51, angle);
      } else if (random() > .3 || lane) {
        slab(s+.006,end-.006,1.978,2.146,-.042,.003, .27+random()*.41);
        place(box, deep, x, .0038, -mid, .018, .0018, .073, angle);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(paving,3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs,2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const material = concrete.clone();
    material.vertexColors = true;
    material.roughness = .77;
    const pavingMesh = new THREE.Mesh(geometry, material);
    pavingMesh.receiveShadow = true;
    group.add(pavingMesh);
  }
  const disc = new THREE.CylinderGeometry(1,1,1,48);
  const ring = new THREE.TorusGeometry(1,.017,6,48).rotateX(-Math.PI/2);
  for (const [s, off] of [[-6,.36],[3.8,-.87],[18.9,.23],[35,-.7],[52,.64]]) {
    const x = center(s) + off;
    place(disc, deep, x, -.006, -s, .371, .016, .371, 0);
    place(disc, iron, x, .001, -s, .338, .008, .338, 0);
    for (const radius of [.352,.317,.303,.13,.117,.058]) place(ring,iron,x,.005,-s,radius,.21,radius,0);
    for (let i = -6; i <= 6; i++) {
      for (let j = -6; j <= 6; j++) {
        const r = Math.hypot(i,j);
        if (r < 3.2 || r > 6.6) continue;
        place(box,iron,x+i*.043,.006,-s+j*.043,.009,.006,.032,((i+j)&1) ? .68 : -.68);
      }
    }
    for (const side of [-1,1]) place(box,deep,x+side*.096,.0056,-s,.016,.002,.045,0);
  }
  const litter = new THREE.MeshStandardMaterial({ roughness: .58, side: THREE.DoubleSide });
  const leaf = new THREE.BufferGeometry();
  leaf.setAttribute('position', new THREE.Float32BufferAttribute([
    0,.05,-.55, -.48,.34,-.1, 0,.45,-.07, .48,.32,-.1,
    -.36,.11,.26, 0,.19,.26, .4,.05,.26, 0,0,.54,
  ],3));
  leaf.setIndex([0,1,2,0,2,3,1,4,5,1,5,2,2,5,6,2,6,3,4,7,5,5,7,6]);
  leaf.computeVertexNormals();
  const shades = [0x68532b,0x928043,0x81812b,0x51351c,0xae682b,0x4f592c,0x625e29];
  for (let i = 0; i < 760; i++) {
    const s = random()*82-16;
    const bias = random() < .7 ? 1.88 - random() ** 3 * .64 : random() * 1.85;
    const x = center(s) + (random()<.5 ? -bias : bias);
    const len = .032 + random() ** 2 * .118;
    place(leaf,litter,x,.0015,-s,len*.49,.018,len,random()*6.28,shades[Math.floor(random()*shades.length)]);
  }
  for (const [material, byGeometry] of batches) {
    for (const [geometry, items] of byGeometry) {
      const batch = new THREE.InstancedMesh(geometry, material, items.length);
      items.forEach(({matrix, color}, i) => {
        batch.setMatrixAt(i, matrix);
        if (color !== undefined) batch.setColorAt(i, new THREE.Color(color));
      });
      batch.receiveShadow = true;
      group.add(batch);
    }
  }
}

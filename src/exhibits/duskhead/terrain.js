import * as T from 'three';
import { getTerrainHeight, getRoadFactor, getRoadCenterX, SEA_LEVEL, GATEHOUSE_SPEC, TAVERN_SPEC, localToWorld } from './specs.js';
import { createRng, fbm2D, noise2D, computeCreasedNormals } from './geometry.js';

/**
 * 脊状多分形噪声（Ridged Multifractal）：雕刻棱角分明、带冲沟与峻峰的中世纪海岸群山。
 */
function ridgedFbm(x, z, octaves = 4) {
  let sum = 0;
  let amp = 0.55;
  let freq = 1.0;
  let weight = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = noise2D(x * freq, z * freq);
    let signal = 1.0 - Math.abs(n * 2.0 - 1.0);
    signal = signal * signal * weight;
    weight = Math.max(0.15, Math.min(1.0, signal * 1.8));
    sum += signal * amp;
    norm += amp;
    freq *= 2.08;
    amp *= 0.48;
  }
  return sum / Math.max(0.001, norm);
}

/**
 * 构建单一层级的脊状海岸山脉体块（自带顶点色彩分层：山脚深苔绿 -> 山腰冷青灰岩 -> 山脊薄雾冷亮边）
 */
function createMountainRangeMesh({
  name,
  width,
  depth,
  segX = 56,
  segZ = 44,
  centerX,
  centerZ,
  baseY = SEA_LEVEL - 2.5,
  peakHeight = 32,
  ridgeAxisAngle = 0,
  peaks = [],
  seedOffset = 0,
  material,
  colorLow = '#2c4c48',
  colorMid = '#587882',
  colorHigh = '#98becb',
}) {
  const geo = new T.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const cLow = new T.Color(colorLow);
  const cMid = new T.Color(colorMid);
  const cHigh = new T.Color(colorHigh);
  const tmp = new T.Color();

  const cosA = Math.cos(ridgeAxisAngle);
  const sinA = Math.sin(ridgeAxisAngle);

  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const lz = pos.getZ(i);
    const nx = lx / (width * 0.5);
    const nz = lz / (depth * 0.5);

    // 柔和椭圆边界衰减，保证群山边缘自然沉入地面或海面，绝无生硬切边
    const edgeFadeX = Math.max(0, 1 - Math.pow(Math.abs(nx), 2.2));
    const edgeFadeZ = Math.max(0, 1 - Math.pow(Math.abs(nz), 2.2));
    const edgeEnv = Math.pow(edgeFadeX * edgeFadeZ, 0.85);

    // 多主峰叠加包络（构成连绵错落的群山天际线）
    let peakEnv = 0.22;
    for (const pk of peaks) {
      const dx = (nx - pk.nx) / pk.rx;
      const dz = (nz - pk.nz) / pk.rz;
      const d2 = dx * dx + dz * dz;
      peakEnv = Math.max(peakEnv, pk.w * Math.exp(-d2 * 1.45));
    }

    const rx = lx * cosA - lz * sinA;
    const rz = lx * sinA + lz * cosA;
    // 结合舒展的海岸高地 FBM 与克制的脊状分形，塑出雄浑舒缓、层叠自然的海岸群山（绝不产生尖锐锯齿锥刺！）
    const broadMass = fbm2D(rx * 0.018 + seedOffset, rz * 0.016 - seedOffset * 0.7, 4);
    const softRidge = ridgedFbm(rx * 0.028 - seedOffset * 0.5, rz * 0.024 + seedOffset * 0.4, 3);
    const rockDetail = fbm2D(rx * 0.065 + seedOffset * 1.1, rz * 0.065 - seedOffset * 0.8, 3);

    const hNorm = Math.max(0, edgeEnv * peakEnv * (0.38 + broadMass * 0.44 + softRidge * 0.24 + (rockDetail - 0.5) * 0.14));
    const y = baseY + hNorm * peakHeight;
    pos.setY(i, y);

    // 山麓深青绿 -> 山腰冷岩青 -> 山脊柔雾蓝，自然融于海岸云霭
    const elevFactor = Math.max(0, Math.min(1, hNorm * 1.2));
    const ridgeShade = 0.88 + softRidge * 0.20;
    tmp.copy(cLow).lerp(cMid, Math.min(1, elevFactor * 1.35));
    if (elevFactor > 0.45) {
      tmp.lerp(cHigh, (elevFactor - 0.45) * 1.25);
    }
    tmp.multiplyScalar(ridgeShade);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new T.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new T.Mesh(geo, material);
  mesh.name = name;
  mesh.position.set(centerX, 0, centerZ);
  mesh.receiveShadow = false;
  return mesh;
}

/**
 * 构建主山坡地形、弯曲双车辙土路、多层次海岸脊状群山、远景多道海岬、水粉海面与碎岩群。
 */
export function buildTerrain(materials) {
  const root = new T.Group();
  root.name = 'Terrain_Root';

  // =========================================================================
  // 1. 连续海岸半岛主地形网格（260m × 260m：x ∈ [-130, 130], z ∈ [-190, 70]，
  //    包含村落高地、弯曲土路、东侧阶梯悬崖礁滩以及北侧连续延伸入海的自然长岬！）
  // =========================================================================
  const xMin = -130, xMax = 130;
  const zMin = -190, zMax = 70;
  const segX = 176;
  const segZ = 176;

  const terrainGeo = new T.PlaneGeometry(xMax - xMin, zMax - zMin, segX, segZ);
  terrainGeo.rotateX(-Math.PI / 2);
  terrainGeo.translate((xMin + xMax) * 0.5, 0, (zMin + zMax) * 0.5);

  const pos = terrainGeo.getAttribute('position');
  const uv = terrainGeo.getAttribute('uv');
  const colors = new Float32Array(pos.count * 3);

  const cGrassDark = new T.Color('#132d22');
  const cGrassMid = new T.Color('#3b5b51');
  const cGrassLit = new T.Color('#648270');
  const cRoadLight = new T.Color('#a49d8d');
  const cRoadRut = new T.Color('#777568');
  const cRoadEdge = new T.Color('#5a675c');
  const cCliffRock = new T.Color('#6c7f82');
  const cColor = new T.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);

    uv.setXY(i, (x - xMin) / (xMax - xMin), (z - zMin) / (zMax - zMin));

    const road = getRoadFactor(x, z);
    const n1 = fbm2D(x * 0.08 + 4.2, z * 0.08 - 2.1, 3);
    const n2 = fbm2D(x * 0.25 - 1.5, z * 0.25 + 3.7, 2);

    const leftShade = Math.max(0, Math.min(1, (-x - 3.5) / 22));
    const midLight = Math.max(0, Math.min(1, (16 - Math.abs(z + 22)) / 24)) * (1 - leftShade * 0.55);
    cColor.copy(cGrassMid).lerp(cGrassDark, leftShade * 0.78);
    cColor.lerp(cGrassLit, midLight * 0.42 + (n1 - 0.5) * 0.24);

    // 悬崖与左坡陡峭处露岩色
    const dx = getTerrainHeight(x + 0.8, z) - y;
    const dz = getTerrainHeight(x, z + 0.8) - y;
    const slope = Math.hypot(dx, dz) / 0.8;
    if (slope > 0.5 || y < 0.1) {
      const rockMix = Math.min(1, Math.max((slope - 0.44) * 1.4, (0.4 - y) * 0.24));
      cColor.lerp(cCliffRock, rockMix * 0.72);
    }

    // 弯曲双车辙土路（前景中心草带 + 两侧压实车辙 + 暖土斑驳）
    if (road > 0.02) {
      const cx = getRoadCenterX(z);
      const distFromCenter = Math.abs(x - cx);
      const centerGrassStrip =
        z > 8.5 && distFromCenter < 0.75 ? (1 - distFromCenter / 0.75) * 0.62 * Math.min(1, (z - 8.5) / 8) : 0;

      const rutTone = cRoadEdge.clone().lerp(cRoadLight, Math.min(1, road * 1.15 + (n2 - 0.5) * 0.28));
      if (distFromCenter > 0.55 && distFromCenter < 1.55 && z > 6) {
        rutTone.lerp(cRoadRut, 0.28);
      }
      const nearDoor = Math.max(0, 1 - Math.hypot(x + 9.4, z + 4.4) / 7.5);
      rutTone.offsetHSL(-0.015 * nearDoor, 0.09 * nearDoor, 0.05 * nearDoor);

      const finalRoadMix = Math.max(0, Math.min(1, road * 0.95 - centerGrassStrip));
      cColor.lerp(rutTone, finalRoadMix);
    }

    colors[i * 3] = cColor.r;
    colors[i * 3 + 1] = cColor.g;
    colors[i * 3 + 2] = cColor.b;
  }

  terrainGeo.setAttribute('color', new T.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMesh = new T.Mesh(terrainGeo, materials.terrain);
  terrainMesh.name = 'Terrain_Hillside';
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = false;
  root.add(terrainMesh);

  // =========================================================================
  // 2. 多层次脊状海岸群山（经 3D 反投影精准布局：近山肩 + 左上角锯齿雾峰群 + 远海环湾群山）
  // =========================================================================
  const mountainGroup = new T.Group();
  mountainGroup.name = 'Terrain_LeftMountainRidge';

  // 2.1 近中景左侧起伏草岩山肩（紧贴酒馆左后坡，舒展承托前景左斜坡）
  mountainGroup.add(
    createMountainRangeMesh({
      name: 'Mountain_NearLeftShoulder',
      width: 100,
      depth: 96,
      segX: 56,
      segZ: 48,
      centerX: -54,
      centerZ: -26,
      baseY: -1.5,
      peakHeight: 33.5,
      ridgeAxisAngle: 0.28,
      peaks: [
        { nx: -0.34, nz: 0.16, rx: 0.52, rz: 0.54, w: 1.06 },
        { nx: 0.08, nz: -0.08, rx: 0.44, rz: 0.46, w: 0.72 },
        { nx: -0.58, nz: -0.26, rx: 0.52, rz: 0.54, w: 0.96 },
      ],
      seedOffset: 4.1,
      material: materials.mountainNear,
      colorLow: '#1c3b33',
      colorMid: '#3f6365',
      colorHigh: '#7ba2ad',
    }),
  );

  // 2.2 中远景左上角雄浑连绵海岸高地群山（宽阔斜坡从左上角雾霭中优雅层叠倾泻至酒馆后方！）
  mountainGroup.add(
    createMountainRangeMesh({
      name: 'Mountain_MidLeftPeaks',
      width: 215,
      depth: 160,
      segX: 72,
      segZ: 54,
      centerX: -90,
      centerZ: -88,
      baseY: SEA_LEVEL - 1.5,
      peakHeight: 62.0,
      ridgeAxisAngle: -0.20,
      peaks: [
        { nx: -0.36, nz: 0.16, rx: 0.46, rz: 0.48, w: 1.12 },
        { nx: -0.02, nz: 0.08, rx: 0.44, rz: 0.46, w: 0.80 },
        { nx: 0.28, nz: -0.06, rx: 0.40, rz: 0.42, w: 0.48 },
        { nx: -0.64, nz: -0.16, rx: 0.48, rz: 0.50, w: 1.10 },
        { nx: -0.14, nz: -0.36, rx: 0.46, rz: 0.48, w: 0.78 },
      ],
      seedOffset: 17.6,
      material: materials.mountainMid,
      colorLow: '#48717c',
      colorMid: '#7aa4b1',
      colorHigh: '#bfe2ee',
    }),
  );

  // 2.3 远景环湾连绵雾山群（开阔柔和的远海高地群山，半隐于淡蓝雾海天际，360° 环绕无比自然！）
  mountainGroup.add(
    createMountainRangeMesh({
      name: 'Mountain_FarCoastalRange',
      width: 340,
      depth: 195,
      segX: 76,
      segZ: 52,
      centerX: -88,
      centerZ: -175,
      baseY: SEA_LEVEL - 3.0,
      peakHeight: 64.0,
      ridgeAxisAngle: 0.16,
      peaks: [
        { nx: -0.44, nz: 0.10, rx: 0.46, rz: 0.48, w: 1.12 },
        { nx: -0.12, nz: 0.12, rx: 0.44, rz: 0.46, w: 0.82 },
        { nx: 0.18, nz: 0.04, rx: 0.42, rz: 0.44, w: 0.46 },
        { nx: 0.46, nz: -0.08, rx: 0.40, rz: 0.42, w: 0.28 },
        { nx: -0.68, nz: -0.22, rx: 0.48, rz: 0.50, w: 1.00 },
      ],
      seedOffset: 33.9,
      material: materials.distantLand,
      colorLow: '#72a1b0',
      colorMid: '#9ac6d7',
      colorHigh: '#caebf9',
    }),
  );

  root.add(mountainGroup);

  // =========================================================================
  // 3. 远海岛岬与海湾外礁（主海岬已融入连续主半岛地形；此处仅在远湾海域补充 2 座遥远雾岛剪影）
  // =========================================================================
  const headlandGroup = new T.Group();
  headlandGroup.name = 'Terrain_CoastalHeadland';

  const makeHeadland = (lenX, lenZ, height, posX, posZ, rotY, mat, seedOff = 0) => {
    const g = new T.PlaneGeometry(lenX, lenZ, 32, 22);
    g.rotateX(-Math.PI / 2);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const lx = p.getX(i);
      const lz = p.getZ(i);
      const nx = lx / (lenX * 0.5);
      const nz = lz / (lenZ * 0.5);
      const r2 = nx * nx + nz * nz;
      const radial = Math.max(0, 1 - r2);
      const taper = Math.max(0, 1 - Math.max(0, nx) * 0.55);
      const rNoise = ridgedFbm(lx * 0.04 + seedOff, lz * 0.04 - seedOff, 3);
      const h = Math.pow(radial, 1.48) * taper * height * (0.65 + rNoise * 0.52);
      p.setY(i, SEA_LEVEL - 1.8 + h);
    }
    g.computeVertexNormals();
    const mesh = new T.Mesh(g, mat);
    mesh.position.set(posX, 0, posZ);
    mesh.rotation.y = rotY;
    return mesh;
  };

  // 远海淡雾岛岬（遥映海湾天际线，近景与主半岛无孤立切块穿帮）
  headlandGroup.add(makeHeadland(96, 40, 10.2, 96, -242, -0.22, materials.headlandFar, 9.8));
  headlandGroup.add(makeHeadland(104, 38, 9.4, 24, -254, 0.08, materials.headlandFar, 18.4));
  root.add(headlandGroup);

  // =========================================================================
  // 4. 广阔海岸水粉海面（y = SEA_LEVEL）
  // =========================================================================
  const seaGeo = new T.PlaneGeometry(1100, 920, 48, 48);
  seaGeo.rotateX(-Math.PI / 2);
  seaGeo.translate(160, SEA_LEVEL, -310);
  const seaMesh = new T.Mesh(seaGeo, materials.sea);
  seaMesh.name = 'Terrain_CoastalSea';
  seaMesh.receiveShadow = false;
  root.add(seaMesh);

  // =========================================================================
  // 5. 建筑基座、悬崖岩礁与前景土路边微碎石
  // =========================================================================
  const rocksGroup = new T.Group();
  rocksGroup.name = 'Terrain_Rocks';
  const rng = createRng(90412);

  const createRockGeo = (radius, seedOffset) => {
    const g = new T.IcosahedronGeometry(radius, 1);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i);
      const vy = p.getY(i);
      const vz = p.getZ(i);
      const k = 0.72 + fbm2D(vx * 1.4 + seedOffset, vz * 1.4 + vy * 1.1, 2) * 0.56;
      p.setXYZ(i, vx * k * 1.25, vy * k * 0.74, vz * k * 1.12);
    }
    return computeCreasedNormals(g, 28);
  };

  const addRock = (x, z, radius, yOffset = -0.15, mat = materials.rock, seedOffset = 0) => {
    const geo = createRockGeo(radius, seedOffset);
    const mesh = new T.Mesh(geo, mat);
    const groundY = getTerrainHeight(x, z);
    mesh.position.set(x, groundY + yOffset, z);
    mesh.rotation.set((rng() - 0.5) * 0.25, rng() * Math.PI * 2, (rng() - 0.5) * 0.25);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    rocksGroup.add(mesh);
  };

  const tw = GATEHOUSE_SPEC.watchtower.center;
  const towerRockOffsets = [
    [-2.7, 2.2, 1.05, 0.0],
    [-1.4, 3.0, 0.85, -0.05],
    [0.5, 3.3, 1.15, 0.05],
    [2.5, 2.8, 1.35, 0.1],
    [3.9, 1.6, 1.55, -0.08],
    [4.4, -0.5, 1.45, -0.15],
    [3.6, -2.5, 1.25, -0.15],
    [-3.1, 0.4, 0.9, -0.1],
    [4.9, 2.6, 1.05, -0.22],
    [2.1, 4.0, 0.8, -0.15],
    [5.8, 0.9, 1.15, -0.38],
    // 东侧悬崖阶地与潮间带礁石群（增强高空与等轴测沙盘的真实海岸岩崖感）
    [13.5, -18.0, 2.1, -0.45],
    [16.2, -32.0, 2.4, -0.55],
    [18.5, -8.0, 1.9, -0.4],
    [24.0, 10.0, 2.3, -0.5],
  ];
  towerRockOffsets.forEach(([ox, oz, rad, yOff], idx) => {
    addRock(tw[0] + ox, tw[2] + oz, rad, yOff, materials.rockLight, idx * 3.7);
  });

  const chimneyBaseWorld = localToWorld(
    [TAVERN_SPEC.mainChimney.localPos[0] + 0.45, 0, TAVERN_SPEC.mainChimney.localPos[2] + 0.95],
    TAVERN_SPEC.origin,
    TAVERN_SPEC.yawDeg,
  );
  addRock(chimneyBaseWorld[0], chimneyBaseWorld[2], 0.72, -0.12, materials.rock, 41.2);
  addRock(chimneyBaseWorld[0] + 0.85, chimneyBaseWorld[2] - 0.5, 0.48, -0.14, materials.rock, 45.9);
  addRock(chimneyBaseWorld[0] - 0.78, chimneyBaseWorld[2] + 0.45, 0.54, -0.16, materials.rock, 51.3);

  addRock(-1.9, -35.2, 0.72, -0.12, materials.rockLight, 61.1);
  addRock(-0.7, -34.8, 0.5, -0.16, materials.rockLight, 66.4);

  // 土路车辙边缘小碎石（InstancedMesh 增添前景路面微质感，告别光滑塑料感）
  const pebbleGeo = createRockGeo(0.11, 88.2);
  const pebbleCoords = [];
  for (let i = 0; i < 65; i++) {
    const z = 26 - rng() * 34;
    const cx = getRoadCenterX(z);
    const side = rng() > 0.5 ? 1 : -1;
    const x = cx + side * (1.1 + rng() * 1.6);
    const rf = getRoadFactor(x, z);
    if (rf > 0.08 && rf < 0.78) {
      pebbleCoords.push([x, getTerrainHeight(x, z) - 0.02, z, 0.6 + rng() * 1.15]);
    }
  }
  const pebbleInst = new T.InstancedMesh(pebbleGeo, materials.rock, Math.max(1, pebbleCoords.length));
  pebbleInst.name = 'Terrain_RoadsidePebbles';
  pebbleInst.receiveShadow = true;
  const dummy = new T.Object3D();
  for (let i = 0; i < pebbleCoords.length; i++) {
    const [px, py, pz, s] = pebbleCoords[i];
    dummy.position.set(px, py, pz);
    dummy.rotation.set(rng() * 0.4, rng() * Math.PI * 2, rng() * 0.4);
    dummy.scale.set(s * 1.2, s * 0.55, s);
    dummy.updateMatrix();
    pebbleInst.setMatrixAt(i, dummy.matrix);
  }
  pebbleInst.instanceMatrix.needsUpdate = true;
  rocksGroup.add(pebbleInst);

  root.add(rocksGroup);
  return root;
}

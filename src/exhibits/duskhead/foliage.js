import * as T from 'three';
import { getTerrainHeight, getRoadFactor, getRoadCenterX, TAVERN_SPEC, localToWorld } from './specs.js';
import { createRng, fbm2D } from './geometry.js';

/**
 * 紧凑暗色灌木内芯（仅占灌木体积 52% 作为内部深暗阴影核，避免看穿同时杜绝光滑绿球感）。
 */
function createBushInnerCoreGeo(radius, seedOffset) {
  const geo = new T.IcosahedronGeometry(radius * 0.52, 1);
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const v = new T.Vector3();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = fbm2D(x * 1.6 + seedOffset, z * 1.6 + y * 1.2 + seedOffset, 2);
    const k = 0.78 + n * 0.44;
    pos.setXYZ(i, x * k, y * k * 0.9, z * k);
    v.set(x, y + radius * 0.35, z).normalize();
    norm.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  norm.needsUpdate = true;
  return geo;
}

/**
 * 三面交叉厚涂叶簇卡片几何（统一朝上柔和法线，360° 无穿帮且呈厚涂锯齿笔触）。
 */
function createCrossedLeafClusterGeo() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  const planes = [0, Math.PI * 0.38, Math.PI * 0.76];
  for (const ang of planes) {
    const base = positions.length / 3;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const hw = 0.56;
    const h = 1.08;
    const verts = [
      [-hw, -0.18, 0, 0, 0],
      [hw, -0.18, 0, 1, 0],
      [hw, h - 0.18, 0, 1, 1],
      [-hw, h - 0.18, 0, 0, 1],
    ];
    for (const [lx, ly, lz, u, v] of verts) {
      positions.push(lx * c + lz * s, ly, -lx * s + lz * c);
      normals.push(0, 1, 0);
      uvs.push(u, v);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * 单株弧形弯曲 GPU 草叶几何（3 三角面、5 顶点，参照 Ghost of Tsushima / SimonDev Quick_Grass 方案）
 * 结合顶点着色器海风波浪与地形色无缝过渡，可高效渲染 10,000+ 株动态草海。
 */
function createCurvedGrassBladeGeo() {
  const positions = new Float32Array([
    -0.052, 0.0, 0.0,
     0.052, 0.0, 0.0,
    -0.036, 0.24, 0.045,
     0.036, 0.24, 0.045,
     0.0,   0.52, 0.16,
  ]);
  const normals = new Float32Array([
    0, 1, 0,
    0, 1, 0,
    0, 1, 0,
    0, 1, 0,
    0, 1, 0,
  ]);
  const uvs = new Float32Array([
    0.0, 0.0,
    1.0, 0.0,
    0.15, 0.48,
    0.85, 0.48,
    0.5, 1.0,
  ]);
  const indices = [0, 1, 2, 1, 3, 2, 2, 3, 4];

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new T.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new T.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * 纤细高茎海岸野草/苇草簇几何（对应原画前景左坡与路缘的高挑弯折细草茎）
 */
function createCoastalReedGeo() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const stalks = [
    { rot: 0.1, h: 1.15, bend: 0.34, w: 0.032, ox: 0, oz: 0 },
    { rot: 2.2, h: 0.92, bend: 0.28, w: 0.028, ox: 0.07, oz: 0.04 },
    { rot: 4.3, h: 1.05, bend: 0.38, w: 0.03, ox: -0.06, oz: -0.05 },
  ];
  for (const s of stalks) {
    const base = positions.length / 3;
    const c = Math.cos(s.rot);
    const sn = Math.sin(s.rot);
    const pts = [
      [-s.w, 0, 0, 0, 0],
      [s.w, 0, 0, 1, 0],
      [-s.w * 0.7, s.h * 0.48, s.bend * 0.3, 0, 0.48],
      [s.w * 0.7, s.h * 0.48, s.bend * 0.3, 1, 0.48],
      [0, s.h, s.bend, 0.5, 1.0],
    ];
    for (const [lx, ly, lz, u, v] of pts) {
      positions.push(s.ox + lx * c + lz * sn, ly, s.oz - lx * sn + lz * c);
      normals.push(0, 1, 0);
      uvs.push(u, v);
    }
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * 构建带有机分叉木质枝干的海岸灌木骨架（仅用于模型 A：前景风蚀大灌木，增加近景与剪影层次）
 */
function buildBranchSkeleton(group, cx, cz, radius, scaleY, rng, woodMat) {
  const groundY = getTerrainHeight(cx, cz);
  const branchCount = 5;
  for (let b = 0; b < branchCount; b++) {
    const ang = (b / branchCount) * Math.PI * 2 + rng() * 0.6;
    const len = radius * (0.9 + rng() * 0.5) * scaleY;
    const tilt = 0.25 + rng() * 0.38;
    const stemGeo = new T.CylinderGeometry(0.028, 0.075, len, 5);
    stemGeo.translate(0, len * 0.5, 0);
    const stem = new T.Mesh(stemGeo, woodMat);
    stem.position.set(cx + Math.cos(ang) * radius * 0.14, groundY - 0.12, cz + Math.sin(ang) * radius * 0.14);
    stem.rotation.set(Math.sin(ang) * tilt, rng() * Math.PI, -Math.cos(ang) * tilt);
    stem.castShadow = true;
    group.add(stem);
  }
}

/**
 * 检查世界点 (x, z) 是否落入酒馆建筑室内投影范围（避免草叶穿入酒馆地板内）
 */
function isInsideTavernFootprint(x, z) {
  const [ox, , oz] = TAVERN_SPEC.origin;
  const rad = (-TAVERN_SPEC.yawDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const dx = x - ox;
  const dz = z - oz;
  const lx = dx * c + dz * s;
  const lz = -dx * s + dz * c;
  return lx > -5.1 && lx < 5.1 && lz < 0.6 && lz > -18.5;
}

/**
 * 构建全场景升级植被体系（Foliage_Root）：
 * 1. 模型 A · 海岸风蚀分枝大灌木（含木质枝干骨架 + 分层碎叶与伸展枝梢）
 * 2. 模型 B · 贴坡匍匐矮灌丛（含远左山坡与岩缝散落灌丛）
 * 3. 模型 C · 极左深绿框景树丛 & 纤细高茎海岸野草/苇草（Foliage_CoastalReeds）
 * 4. GPU 实例化万株风吹草海（Foliage_GrassMeadow，无缝融合脚下地形色）
 */
export function buildFoliage(materials) {
  const root = new T.Group();
  root.name = 'Foliage_Root';
  const rng = createRng(77319);

  // 三类差异化灌木配置（覆盖原画所有标志性前景/中景/极左框景及 360° 后山灌木）
  const bushClusters = [
    // 模型 A：风蚀分枝大灌木（带内部木枝骨架与高挑不规则碎梢！）
    { name: 'Bush_FgRightHero', type: 'A', x: 5.72, z: 16.5, radius: 1.12, lobes: 6, scaleY: 1.22 },
    { name: 'Bush_BottomRightCorner', type: 'A', x: 8.85, z: 20.6, radius: 0.88, lobes: 5, scaleY: 1.42 },
    { name: 'Bush_FarLeftEdge', type: 'A', x: -18.6, z: 13.8, radius: 2.15, lobes: 7, scaleY: 1.48 },

    // 模型 B：低矮贴坡匍匐灌丛（石阶旁、塔基旁、远脊与左坡隐约灌木）
    { name: 'Bush_LeftSlope', type: 'B', x: -12.6, z: 7.4, radius: 1.2, lobes: 5, scaleY: 0.92 },
    { name: 'Bush_MidRightTower', type: 'B', x: 7.4, z: -8.5, radius: 0.82, lobes: 4, scaleY: 1.16 },
    { name: 'Bush_FarRightSmall', type: 'B', x: 14.2, z: 2.2, radius: 0.5, lobes: 3, scaleY: 0.88 },
    { name: 'Bush_TavernFarCorner', type: 'B', x: -5.2, z: -18.8, radius: 0.78, lobes: 4, scaleY: 1.02 },
    // 补全原画酒馆左侧更上方山坡的小灌木点缀（增加左坡生态丰富度）
    { name: 'Bush_LeftUpperSlope1', type: 'B', x: -24.5, z: 5.5, radius: 1.45, lobes: 4, scaleY: 1.18 },
    { name: 'Bush_LeftUpperSlope2', type: 'B', x: -22.0, z: -6.0, radius: 1.25, lobes: 4, scaleY: 1.05 },
    // 360° 后山与海湾环绕自然衔接灌木
    { name: 'Bush_RearHill1', type: 'B', x: -18.5, z: -22.5, radius: 1.65, lobes: 5, scaleY: 1.1 },
    { name: 'Bush_RearHill2', type: 'B', x: -12.5, z: -48.0, radius: 1.5, lobes: 4, scaleY: 1.0 },
    { name: 'Bush_CliffEdgeExtra', type: 'B', x: 12.2, z: -22.0, radius: 0.72, lobes: 3, scaleY: 0.95 },
  ];

  const leafMatrices = [];
  const leafColors = [];
  const dummy = new T.Object3D();
  const cShadow = new T.Color('#163326');
  const cDark = new T.Color('#234636');
  const cMid = new T.Color('#426853');
  const cTip = new T.Color('#7ca185');
  const cCoolScrub = new T.Color('#2c4b44');
  const tmpColor = new T.Color();

  for (let cIdx = 0; cIdx < bushClusters.length; cIdx++) {
    const cfg = bushClusters[cIdx];
    const clusterGroup = new T.Group();
    clusterGroup.name = cfg.name;

    if (cfg.type === 'A') {
      buildBranchSkeleton(clusterGroup, cfg.x, cfg.z, cfg.radius, cfg.scaleY, rng, materials.shrubWood);
    }

    for (let l = 0; l < cfg.lobes; l++) {
      const ang = (l / cfg.lobes) * Math.PI * 2 + rng() * 0.7;
      const dist = l === 0 ? 0 : cfg.radius * (0.36 + rng() * 0.45);
      const lx = cfg.x + Math.cos(ang) * dist;
      const lz = cfg.z + Math.sin(ang) * dist;
      const r = cfg.radius * (l === 0 ? 0.78 : 0.44 + rng() * 0.36);
      const groundY = getTerrainHeight(lx, lz);

      const coreMesh = new T.Mesh(createBushInnerCoreGeo(r, cIdx * 13.7 + l * 4.1), materials.bushCore);
      coreMesh.position.set(lx, groundY + r * 0.42 * cfg.scaleY - 0.1, lz);
      coreMesh.scale.set(1.0, cfg.scaleY, 1.0);
      coreMesh.castShadow = true;
      clusterGroup.add(coreMesh);

      const tuftCount = Math.round((cfg.type === 'A' ? 32 : 24) + r * 18);
      for (let t = 0; t < tuftCount; t++) {
        const theta = rng() * Math.PI * 2;
        const u = rng();
        const phi = Math.acos(1 - u * 1.12);
        // 模型 A 额外加入 20% 向上蹿出的蓬松细梢叶簇，复刻原画右下角灌木奔放的碎枝剪影！
        const isSprayTip = cfg.type === 'A' && rng() < 0.22;
        const layerR = r * (isSprayTip ? 0.92 + rng() * 0.38 : 0.42 + rng() * 0.62);
        const tx = lx + Math.cos(theta) * Math.sin(phi) * layerR;
        const ty =
          groundY +
          Math.max(
            0.05,
            Math.cos(phi) * layerR * cfg.scaleY * (isSprayTip ? 1.24 : 1.0) + r * 0.42 * cfg.scaleY,
          );
        const tz = lz + Math.sin(theta) * Math.sin(phi) * layerR;

        dummy.position.set(tx, ty, tz);
        dummy.rotation.set((rng() - 0.5) * 0.48, rng() * Math.PI * 2, (rng() - 0.5) * 0.48);
        const s = (isSprayTip ? 0.42 + rng() * 0.38 : 0.56 + rng() * 0.64) * Math.min(1.4, r * 0.88);
        dummy.scale.set(s, s * (isSprayTip ? 1.25 + rng() * 0.35 : 0.95 + rng() * 0.38), s);
        dummy.updateMatrix();
        leafMatrices.push(dummy.matrix.clone());

        const heightNorm = Math.max(0, Math.min(1, (ty - groundY) / (r * 1.5 * cfg.scaleY)));
        const sunSide = Math.max(0, Math.cos(theta - 0.55));
        tmpColor.copy(cShadow).lerp(cDark, Math.min(1, heightNorm * 1.3));
        tmpColor.lerp(cfg.type === 'B' ? cCoolScrub : cMid, heightNorm * 0.65 + sunSide * 0.22);
        if (heightNorm > 0.52 && (sunSide > 0.28 || rng() > 0.62)) {
          tmpColor.lerp(cTip, 0.48 + rng() * 0.3);
        }
        leafColors.push(tmpColor.clone());
      }
    }
    root.add(clusterGroup);
  }

  const leafGeo = createCrossedLeafClusterGeo();
  const leafInst = new T.InstancedMesh(leafGeo, materials.bushLeaf, leafMatrices.length);
  leafInst.name = 'Foliage_BushLeafTufts';
  leafInst.castShadow = true;
  leafInst.receiveShadow = true;
  for (let i = 0; i < leafMatrices.length; i++) {
    leafInst.setMatrixAt(i, leafMatrices[i]);
    leafInst.setColorAt(i, leafColors[i]);
  }
  leafInst.instanceMatrix.needsUpdate = true;
  if (leafInst.instanceColor) leafInst.instanceColor.needsUpdate = true;
  root.add(leafInst);

  // =========================================================================
  // GPU 实例化万株风吹草海（Foliage_GrassMeadow：~10,500 株弯曲草叶，草根无缝融合地形色！）
  // =========================================================================
  const grassEntries = [];
  const maxGrassTarget = 10500;
  let attempts = 0;

  while (grassEntries.length < maxGrassTarget && attempts < 42000) {
    attempts++;
    // 权重采样：65% 集中于前景和中近景画面核心区域，35% 铺满中远草坡（保证近景茂密绵延！）
    const isNearZone = rng() < 0.68;
    const z = isNearZone ? 29.0 - rng() * 34.0 : -4.0 - rng() * 40.0;
    const x = isNearZone ? -22.0 + rng() * 42.0 : -18.0 + rng() * 34.0;

    if (isInsideTavernFootprint(x, z)) continue;

    const road = getRoadFactor(x, z);
    const cx = getRoadCenterX(z);
    const distFromCenter = Math.abs(x - cx);

    // 精确留出压实车辙与酒馆门口土坪，在路缘 (road ∈ [0.06, 0.62]) 和前景路心草脊极度茂密生长！
    const isCenterTrackGrass = z > 10.5 && distFromCenter < 0.68 && road > 0.55;
    if (road > 0.64 && !isCenterTrackGrass) continue;
    if (road > 0.48 && !isCenterTrackGrass && rng() > 0.32) continue;

    // 路缘加密：紧贴土路两侧 2m 带宽内保留 100%，开阔远坡按自然密度疏密有致
    const onVerge = road >= 0.05 && road <= 0.58;
    if (!onVerge && !isCenterTrackGrass && z < 8 && rng() > 0.45) continue;

    const y = getTerrainHeight(x, z);
    if (y < 0.3) continue; // 不长在悬崖海面下

    const patchN = fbm2D(x * 0.22 + 2.3, z * 0.22 - 1.7, 2);
    // 精确还原原画草高节奏：土路两侧与路心草脊野性高挑 (0.78~1.35)，开阔右草丘与中远山坡为低矮丝绒草坪 (0.34~0.66)！
    const baseH =
      onVerge || isCenterTrackGrass
        ? 0.76 + rng() * 0.58
        : x > 2.0
          ? 0.26 + rng() * 0.30
          : 0.42 + rng() * 0.40;
    grassEntries.push({
      x,
      y,
      z,
      sx: 0.72 + rng() * 0.58,
      sy: baseH * (0.76 + patchN * 0.52),
      rotY: rng() * Math.PI * 2,
      lean: (rng() - 0.5) * 0.24,
      onVerge,
      patchN,
    });
  }

  const grassGeo = createCurvedGrassBladeGeo();
  const grassInst = new T.InstancedMesh(grassGeo, materials.grassBlade, Math.max(1, grassEntries.length));
  grassInst.name = 'Foliage_GrassMeadow';
  grassInst.receiveShadow = true;

  const gDarkLeft = new T.Color('#183629');
  const gMid = new T.Color('#3b5d4e');
  const gLitRight = new T.Color('#5a7965');
  const gWarmEdge = new T.Color('#6b7b5d');

  for (let i = 0; i < grassEntries.length; i++) {
    const gp = grassEntries[i];
    dummy.position.set(gp.x, gp.y - 0.04, gp.z);
    dummy.rotation.set(gp.lean, gp.rotY, gp.lean * 0.6);
    dummy.scale.set(gp.sx, gp.sy, gp.sx);
    dummy.updateMatrix();
    grassInst.setMatrixAt(i, dummy.matrix);

    // 与地形色严格同步：左阴坡深墨绿、中右草坡温和青绿、土路边缘微带暖枯橄榄绿
    const leftBias = Math.max(0, Math.min(1, (-gp.x - 2.0) / 18.0));
    tmpColor.copy(gMid).lerp(gDarkLeft, leftBias * 0.78);
    tmpColor.lerp(gLitRight, (1 - leftBias) * gp.patchN * 0.55);
    if (gp.onVerge && (i % 3 === 0)) {
      tmpColor.lerp(gWarmEdge, 0.36);
    }
    grassInst.setColorAt(i, tmpColor);
  }
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  root.add(grassInst);

  // =========================================================================
  // 模型 C · 纤细高茎海岸野草/苇草（Foliage_CoastalReeds：原画前景灌木与路缘的标志性细长草丝）
  // =========================================================================
  const reedEntries = [];
  for (let i = 0; i < 240; i++) {
    const z = 26.0 - rng() * 24.0;
    const x = -14.5 + rng() * 27.0;
    if (isInsideTavernFootprint(x, z)) continue;
    const road = getRoadFactor(x, z);
    // 集中长在土路两旁草缘与前景灌木脚下
    if (road > 0.52) continue;
    if (road < 0.04 && rng() > 0.35) continue;
    const y = getTerrainHeight(x, z);
    if (y < 0.5) continue;
    reedEntries.push({
      x,
      y,
      z,
      scale: 0.75 + rng() * 0.75,
      rotY: rng() * Math.PI * 2,
    });
  }

  const reedGeo = createCoastalReedGeo();
  const reedInst = new T.InstancedMesh(reedGeo, materials.coastalReed, Math.max(1, reedEntries.length));
  reedInst.name = 'Foliage_CoastalReeds';
  const rDark = new T.Color('#274739');
  const rGold = new T.Color('#738468');
  for (let i = 0; i < reedEntries.length; i++) {
    const rp = reedEntries[i];
    dummy.position.set(rp.x, rp.y - 0.04, rp.z);
    dummy.rotation.set((rng() - 0.5) * 0.14, rp.rotY, (rng() - 0.5) * 0.14);
    dummy.scale.set(rp.scale, rp.scale * (0.85 + rng() * 0.4), rp.scale);
    dummy.updateMatrix();
    reedInst.setMatrixAt(i, dummy.matrix);
    tmpColor.copy(rDark).lerp(rGold, 0.25 + rng() * 0.55);
    reedInst.setColorAt(i, tmpColor);
  }
  reedInst.instanceMatrix.needsUpdate = true;
  if (reedInst.instanceColor) reedInst.instanceColor.needsUpdate = true;
  root.add(reedInst);

  return root;
}

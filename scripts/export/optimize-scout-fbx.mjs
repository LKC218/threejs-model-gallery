import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';

const DEFAULT_FBX = process.env.SCOUT_FBX_PATH || '';
const fbxPath = process.argv[2] || DEFAULT_FBX;
if (!fbxPath || !fs.existsSync(fbxPath)) {
  console.error('请传入原始 FBX 文件路径: node scripts/export/optimize-scout-fbx.mjs <fbxPath>（或设置环境变量 SCOUT_FBX_PATH）');
  process.exit(1);
}
const outAssetDir = path.resolve('src/exhibits/scout/assets');
fs.mkdirSync(outAssetDir, { recursive: true });

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scout-fbx-opt-'));
const extractedBlobs = [];
const blobTasks = [];

globalThis.window = globalThis;
globalThis.document = {
  createElementNS: () => ({ style: {}, addEventListener() {}, removeEventListener() {} }),
  createElement: () => ({ style: {}, addEventListener() {}, removeEventListener() {}, getContext: () => null }),
};
globalThis.URL.createObjectURL = blob => {
  const id = extractedBlobs.length;
  const url = `blob:fbx_tex_${id}`;
  const entry = { id, url, buf: null };
  extractedBlobs.push(entry);
  if (blob && typeof blob.arrayBuffer === 'function') {
    blobTasks.push(
      blob.arrayBuffer().then(ab => {
        entry.buf = Buffer.from(ab);
      }),
    );
  }
  return url;
};
globalThis.URL.revokeObjectURL = () => {};

const fbxBytes = fs.readFileSync(fbxPath);
const group = new FBXLoader().parse(
  fbxBytes.buffer.slice(fbxBytes.byteOffset, fbxBytes.byteOffset + fbxBytes.byteLength),
  '',
);
await Promise.all(blobTasks);
group.updateMatrixWorld(true);

const rawBox = new THREE.Box3().setFromObject(group);
const rawCenter = new THREE.Vector3();
rawBox.getCenter(rawCenter);
const S = 0.01; // 100 FBX units = 1.0 m

let srcMesh = null;
group.traverse(obj => {
  if (obj.isMesh && !srcMesh) srcMesh = obj;
});
if (!srcMesh) throw new Error('FBX 中未找到有效网格');

const posAttr = srcMesh.geometry.attributes.position;
const nrmAttr = srcMesh.geometry.attributes.normal;
const uvAttr = srcMesh.geometry.attributes.uv;
const triCount = posAttr.count / 3;
const nMat = new THREE.Matrix3().getNormalMatrix(srcMesh.matrixWorld);

// 1. 提取世界空间归一化顶点并按空间连通性拆分 57 个闭合子壳
const spatialMap = new Map();
const uniquePts = [];
const triVertIds = new Array(triCount);
const vTmp = new THREE.Vector3();

for (let t = 0; t < triCount; t++) {
  const ids = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const idx = t * 3 + k;
    vTmp.fromBufferAttribute(posAttr, idx).applyMatrix4(srcMesh.matrixWorld);
    const x = (vTmp.x - rawCenter.x) * S;
    const y = (vTmp.y - rawBox.min.y) * S;
    const z = (vTmp.z - rawCenter.z) * S;
    const key = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
    let vi = spatialMap.get(key);
    if (vi === undefined) {
      vi = uniquePts.length;
      spatialMap.set(key, vi);
      uniquePts.push([x, y, z]);
    }
    ids[k] = vi;
  }
  triVertIds[t] = ids;
}

const uf = Int32Array.from({ length: uniquePts.length }, (_, i) => i);
const find = a => {
  while (uf[a] !== a) {
    uf[a] = uf[uf[a]];
    a = uf[a];
  }
  return a;
};
const unite = (a, b) => {
  const ra = find(a);
  const rb = find(b);
  if (ra !== rb) uf[ra] = rb;
};
for (const [a, b, c] of triVertIds) {
  unite(a, b);
  unite(b, c);
}

const compMap = new Map();
for (let t = 0; t < triCount; t++) {
  const rootId = find(triVertIds[t][0]);
  let comp = compMap.get(rootId);
  if (!comp) {
    comp = { triIndices: [], min: [9, 9, 9], max: [-9, -9, -9] };
    compMap.set(rootId, comp);
  }
  comp.triIndices.push(t);
  for (const vi of triVertIds[t]) {
    const p = uniquePts[vi];
    for (let a = 0; a < 3; a++) {
      if (p[a] < comp.min[a]) comp.min[a] = p[a];
      if (p[a] > comp.max[a]) comp.max[a] = p[a];
    }
  }
}

const comps = [...compMap.values()].map(c => {
  const ctr = [0, 1, 2].map(a => (c.min[a] + c.max[a]) * 0.5);
  return { ...c, tris: c.triIndices.length, ctr };
});
// 确定性排序（先按三角面数降序，再按质心 X/Y/Z 排序，彻底消除平局不确定性）
comps.sort((a, b) => {
  if (b.tris !== a.tris) return b.tris - a.tris;
  if (Math.abs(a.ctr[0] - b.ctr[0]) > 1e-4) return a.ctr[0] - b.ctr[0];
  if (Math.abs(a.ctr[1] - b.ctr[1]) > 1e-4) return a.ctr[1] - b.ctr[1];
  return a.ctr[2] - b.ctr[2];
});

if (comps.length !== 57) {
  throw new Error(`期望 57 个连通分量，实测 ${comps.length}`);
}

// 2. 语义分类全部 57 个分量到 18 个可绑定子网格
function classifyComponent(c) {
  const [cx, cy, cz] = c.ctr;
  const tris = c.tris;

  // 大件直接按几何质心+面数确定性识别
  if (tris === 3238) return 'Hull_MainChassis';
  if (tris === 2740) return 'Hull_FrontCanopy';
  if (tris === 928) return 'Radar_Panel';
  if (tris === 452) return 'Radar_Pedestal';
  if (tris === 348) return 'Optic_AmberEye';
  if (tris === 312) return 'Hull_MainChassis';
  if (tris === 208) return 'Hull_OpticBezel';
  if (tris === 188 || tris === 166) return 'Hull_MainChassis';
  if (tris === 124) return 'Radar_ClevisNeck';
  if (tris === 84 || tris === 76) return 'Hull_RearDetails';
  if (tris === 78 || tris === 52 && cy < 0.50) return 'Hull_DeckAndSensors';
  if (tris === 52 && cy > 0.54) return 'Radar_Stanchion';

  // 尾部左右双圆孔（185 tris, z < -0.27）
  if (tris === 185 && cz < -0.25) return 'Hull_RearDetails';
  // 两侧上部传感器圆盖（118 tris, y > 0.38）
  if (tris === 118 && cy > 0.38) return 'Hull_DeckAndSensors';
  // 髋部固定衬套圈（740 / 158 / 146 tris）
  if (tris === 740 || tris === 158 || tris === 146) return 'Hull_HipMounts';
  // 雷达旋转铰链细小销钉（28 tris）
  if (tris === 28) return cy > 0.525 ? 'Radar_ClevisNeck' : 'Radar_Pedestal';

  // 四足分段归类（按象限划分，零模棱两可）
  const legId = `${cz > 0 ? 'F' : 'R'}${cx < 0 ? 'L' : 'R'}`;
  // 足部：最低点贴近地面（minY < 0.01）且面数 ~445..447
  if (c.min[1] < 0.01 && tris >= 440 && tris <= 455) return `${legId}_Foot`;
  // 小腿（含下端小插件 72 tris 及主体 719..725 tris）
  if (Math.abs(cx) > 0.25 && cy < 0.22) return `${legId}_Shin`;
  // 大腿（含主体 756..896、内髋盖 105..108、膝鼓轴盖 46..51）
  return `${legId}_Femur`;
}

const buckets = new Map();
for (const c of comps) {
  const partName = classifyComponent(c);
  if (!buckets.has(partName)) buckets.set(partName, []);
  buckets.get(partName).push(...c.triIndices);
}

// 校验全部 20,850 个三角面精准覆盖 18 个语义零件，零遗漏、零重复
let totalAssignedTris = 0;
for (const [name, list] of buckets) {
  totalAssignedTris += list.length;
  console.log(`  PART ${name.padEnd(22)} tris=${String(list.length).padStart(4)}`);
}
if (totalAssignedTris !== triCount || buckets.size !== 23) {
  throw new Error(`语义拆分校验失败: parts=${buckets.size}, tris=${totalAssignedTris} vs ${triCount}`);
}

// 3. 定义精确的机械枢轴（基于实际子壳重叠中心，与原 FBX 严丝合缝）
const EYE_PIVOT = [0, 0.3108, 0.3104];
const RADAR_YAW_PIVOT = [0, 0.5059, -0.1440];
const RADAR_PITCH_PIVOT = [0, 0.5543, -0.1440];

// 四足精确关节中心（左右镜像严格对称）
const LEGS_META = {
  FL: {
    id: 'FL',
    side: -1,
    isFront: true,
    H: [-0.1596, 0.2453, 0.1639],
    K: [-0.2554, 0.2544, 0.1916],
    A: [-0.3234, 0.0540, 0.2362],
    footShiftY: 0,
  },
  FR: {
    id: 'FR',
    side: 1,
    isFront: true,
    H: [0.1596, 0.2453, 0.1639],
    K: [0.2554, 0.2544, 0.1916],
    A: [0.3234, 0.0540, 0.2362],
    footShiftY: 0,
  },
  RL: {
    id: 'RL',
    side: -1,
    isFront: false,
    H: [-0.1511, 0.2525, -0.2207],
    K: [-0.2528, 0.2586, -0.2189],
    A: [-0.3167, 0.0572, -0.2643],
    footShiftY: -0.00258, // 修正原 FBX 后足悬空 +2.58mm
  },
  RR: {
    id: 'RR',
    side: 1,
    isFront: false,
    H: [0.1511, 0.2525, -0.2207],
    K: [0.2528, 0.2586, -0.2189],
    A: [0.3167, 0.0572, -0.2643],
    footShiftY: -0.00258,
  },
};

for (const leg of Object.values(LEGS_META)) {
  const dxHA = leg.A[0] - leg.H[0];
  const dzHA = leg.A[2] - leg.H[2];
  const restYaw = Math.atan2(-dzHA, dxHA);
  const cosY = Math.cos(-restYaw);
  const sinY = Math.sin(-restYaw);
  const toLegPlane = (p, origin) => {
    const x = p[0] - origin[0];
    const y = p[1] - origin[1];
    const z = p[2] - origin[2];
    return [x * cosY + z * sinY, y, -x * sinY + z * cosY];
  };
  const kRelH = toLegPlane(leg.K, leg.H);
  const aRelK = toLegPlane(leg.A, leg.K);
  const aRelH = toLegPlane(leg.A, leg.H);
  leg.restYaw = restYaw;
  leg.kLocal = kRelH;
  leg.aLocal = aRelK;
  leg.L1 = Math.hypot(kRelH[0], kRelH[1]);
  leg.L2 = Math.hypot(aRelK[0], aRelK[1]);
  leg.restA1 = Math.atan2(kRelH[1], kRelH[0]);
  leg.restA2 = Math.atan2(aRelK[1], aRelK[0]) - leg.restA1;
  leg.restFoot = [leg.A[0], 0, leg.A[2]];
  leg.footHeight = leg.A[1];
  leg.aPlaneR = aRelH[0];
}

function getTransformForPart(partName) {
  if (partName === 'Optic_AmberEye') {
    return { origin: EYE_PIVOT, yaw: 0, shiftY: 0 };
  }
  if (partName === 'Radar_ClevisNeck') {
    return { origin: RADAR_YAW_PIVOT, yaw: 0, shiftY: 0 };
  }
  if (partName === 'Radar_Stanchion' || partName === 'Radar_Panel') {
    return { origin: RADAR_PITCH_PIVOT, yaw: 0, shiftY: 0 };
  }
  const m = partName.match(/^(FL|FR|RL|RR)_(Femur|Shin|Foot)$/);
  if (m) {
    const leg = LEGS_META[m[1]];
    const seg = m[2];
    const origin = seg === 'Femur' ? leg.H : seg === 'Shin' ? leg.K : leg.A;
    const shiftY = seg === 'Foot' ? leg.footShiftY : 0;
    return { origin, yaw: leg.restYaw, shiftY };
  }
  return { origin: [0, 0, 0], yaw: 0, shiftY: 0 };
}

function getScheme2Config(partName) {
  if (partName === 'Hull_FrontCanopy') {
    return { creaseDeg: 34, smoothIters: 4, maxDisp: 0.0018 };
  }
  if (partName === 'Hull_MainChassis') {
    return { creaseDeg: 35, smoothIters: 3, maxDisp: 0.0015 };
  }
  if (partName === 'Hull_HipMounts' || partName === 'Optic_AmberEye') {
    return { creaseDeg: 52, smoothIters: 1, maxDisp: 0.0008 };
  }
  if (/^(FL|FR|RL|RR)_Foot$/.test(partName)) {
    return { creaseDeg: 38, smoothIters: 1, maxDisp: 0.0008 };
  }
  if (/^(FL|FR|RL|RR)_Shin$/.test(partName)) {
    return { creaseDeg: 40, smoothIters: 2, maxDisp: 0.0012 };
  }
  if (/^(FL|FR|RL|RR)_Femur$/.test(partName)) {
    return { creaseDeg: 38, smoothIters: 2, maxDisp: 0.0012 };
  }
  return { creaseDeg: 35, smoothIters: 2, maxDisp: 0.0014 };
}

function getLocalCreaseDeg(partName, mx, my, mz, baseDeg) {
  // 车前罩顶部双扶手保留 52° 软过渡阈值，防止圆柱抓手被切出硬棱
  if (partName === 'Hull_FrontCanopy' && my > 0.462 && Math.abs(mx) < 0.132 && mz < 0.175) {
    return 52;
  }
  return baseDeg;
}

function optimizePartScheme2(partName, triList, posAttr, nrmAttr, uvAttr, matrixWorld, nMat) {
  const { origin, yaw, shiftY } = getTransformForPart(partName);
  const cfg = getScheme2Config(partName);
  const cosY = Math.cos(-yaw);
  const sinY = Math.sin(-yaw);

  const triCountPart = triList.length;
  const cornerOrigNrm = new Float64Array(triCountPart * 9);
  const cornerUv = new Float64Array(triCountPart * 6);
  const triSp = new Int32Array(triCountPart * 3);

  const spKeyMap = new Map();
  const spSum = [];
  const spCnt = [];
  const spCorners = [];
  let minPartY = Infinity;

  const cornerPosTmp = new Float64Array(triCountPart * 9);

  for (let ti = 0; ti < triCountPart; ti++) {
    const t = triList[ti];
    for (let k = 0; k < 3; k++) {
      const idx = t * 3 + k;
      const cIdx = ti * 3 + k;

      vTmp.fromBufferAttribute(posAttr, idx).applyMatrix4(matrixWorld);
      const wx = (vTmp.x - rawCenter.x) * S - origin[0];
      const wy = (vTmp.y - rawBox.min.y) * S - origin[1] + shiftY;
      const wz = (vTmp.z - rawCenter.z) * S - origin[2];
      const lx = wx * cosY + wz * sinY;
      const ly = wy;
      const lz = -wx * sinY + wz * cosY;
      if (ly < minPartY) minPartY = ly;

      nVec.fromBufferAttribute(nrmAttr, idx).applyMatrix3(nMat).normalize();
      if (!Number.isFinite(nVec.x) || nVec.lengthSq() < 0.1) nVec.set(0, 1, 0);
      const nx = nVec.x * cosY + nVec.z * sinY;
      const ny = nVec.y;
      const nz = -nVec.x * sinY + nVec.z * cosY;

      cornerPosTmp[cIdx * 3] = lx;
      cornerPosTmp[cIdx * 3 + 1] = ly;
      cornerPosTmp[cIdx * 3 + 2] = lz;

      cornerOrigNrm[cIdx * 3] = nx;
      cornerOrigNrm[cIdx * 3 + 1] = ny;
      cornerOrigNrm[cIdx * 3 + 2] = nz;

      cornerUv[cIdx * 2] = uvAttr.getX(idx);
      cornerUv[cIdx * 2 + 1] = uvAttr.getY(idx);

      const pKey = `${Math.round(lx * 1e4)},${Math.round(ly * 1e4)},${Math.round(lz * 1e4)}`;
      let sp = spKeyMap.get(pKey);
      if (sp === undefined) {
        sp = spSum.length / 3;
        spKeyMap.set(pKey, sp);
        spSum.push(lx, ly, lz);
        spCnt.push(1);
        spCorners.push([cIdx]);
      } else {
        spSum[sp * 3] += lx;
        spSum[sp * 3 + 1] += ly;
        spSum[sp * 3 + 2] += lz;
        spCnt[sp] += 1;
        spCorners[sp].push(cIdx);
      }
      triSp[cIdx] = sp;
    }
  }

  const spCount = spCnt.length;
  const origPos = new Float64Array(spCount * 3);
  for (let s = 0; s < spCount; s++) {
    const inv = 1 / spCnt[s];
    origPos[s * 3] = spSum[s * 3] * inv;
    origPos[s * 3 + 1] = spSum[s * 3 + 1] * inv;
    origPos[s * 3 + 2] = spSum[s * 3 + 2] * inv;
  }

  // 构建空间边拓扑表与邻接顶点表
  const edgeMap = new Map();
  const neighborSets = Array.from({ length: spCount }, () => new Set());
  const triEdgeIds = new Array(triCountPart * 3);

  for (let ti = 0; ti < triCountPart; ti++) {
    const s0 = triSp[ti * 3];
    const s1 = triSp[ti * 3 + 1];
    const s2 = triSp[ti * 3 + 2];
    const verts = [s0, s1, s2];
    for (let e = 0; e < 3; e++) {
      const a = verts[e];
      const b = verts[(e + 1) % 3];
      if (a === b) continue;
      neighborSets[a].add(b);
      neighborSets[b].add(a);
      const lo = a < b ? a : b;
      const hi = a < b ? b : a;
      const ek = `${lo}_${hi}`;
      let rec = edgeMap.get(ek);
      if (!rec) {
        rec = { a: lo, b: hi, tris: [], isHard: false };
        edgeMap.set(ek, rec);
      }
      rec.tris.push(ti);
      triEdgeIds[ti * 3 + e] = rec;
    }
  }

  const neighbors = neighborSets.map(set => Array.from(set));

  function computeFaceMetrics(posArr) {
    const fNrm = new Float64Array(triCountPart * 3);
    const fArea = new Float64Array(triCountPart);
    const cAngle = new Float64Array(triCountPart * 3);
    for (let ti = 0; ti < triCountPart; ti++) {
      const s0 = triSp[ti * 3];
      const s1 = triSp[ti * 3 + 1];
      const s2 = triSp[ti * 3 + 2];
      const ax = posArr[s0 * 3], ay = posArr[s0 * 3 + 1], az = posArr[s0 * 3 + 2];
      const bx = posArr[s1 * 3], by = posArr[s1 * 3 + 1], bz = posArr[s1 * 3 + 2];
      const cx = posArr[s2 * 3], cy = posArr[s2 * 3 + 1], cz = posArr[s2 * 3 + 2];

      const e01x = bx - ax, e01y = by - ay, e01z = bz - az;
      const e02x = cx - ax, e02y = cy - ay, e02z = cz - az;
      const nx = e01y * e02z - e01z * e02y;
      const ny = e01z * e02x - e01x * e02z;
      const nz = e01x * e02y - e01y * e02x;
      const dblArea = Math.hypot(nx, ny, nz);
      fArea[ti] = 0.5 * dblArea;
      if (dblArea > 1e-12) {
        const inv = 1 / dblArea;
        fNrm[ti * 3] = nx * inv;
        fNrm[ti * 3 + 1] = ny * inv;
        fNrm[ti * 3 + 2] = nz * inv;
      }

      const pts = [
        [ax, ay, az],
        [bx, by, bz],
        [cx, cy, cz],
      ];
      for (let k = 0; k < 3; k++) {
        const p = pts[k];
        const p1 = pts[(k + 1) % 3];
        const p2 = pts[(k + 2) % 3];
        const ux = p1[0] - p[0], uy = p1[1] - p[1], uz = p1[2] - p[2];
        const vx = p2[0] - p[0], vy = p2[1] - p[1], vz = p2[2] - p[2];
        const lu = Math.hypot(ux, uy, uz);
        const lv = Math.hypot(vx, vy, vz);
        if (lu > 1e-12 && lv > 1e-12) {
          const dot = Math.max(-1, Math.min(1, (ux * vx + uy * vy + uz * vz) / (lu * lv)));
          cAngle[ti * 3 + k] = Math.acos(dot);
        }
      }
    }
    return { fNrm, fArea, cAngle };
  }

  function avgDevDeg(fNrm, fArea, nrmPerCorner) {
    let sumDeg = 0;
    let cnt = 0;
    for (let ti = 0; ti < triCountPart; ti++) {
      if (fArea[ti] <= 1e-11) continue;
      const fx = fNrm[ti * 3], fy = fNrm[ti * 3 + 1], fz = fNrm[ti * 3 + 2];
      for (let k = 0; k < 3; k++) {
        const c = ti * 3 + k;
        const dot = Math.max(
          -1,
          Math.min(1, fx * nrmPerCorner[c * 3] + fy * nrmPerCorner[c * 3 + 1] + fz * nrmPerCorner[c * 3 + 2]),
        );
        sumDeg += (Math.acos(dot) * 180) / Math.PI;
        cnt += 1;
      }
    }
    return cnt ? sumDeg / cnt : 0;
  }

  // 初始面法线、硬边初判、特征锁点标记与修改前法线偏离度
  const beforeMetrics = computeFaceMetrics(origPos);
  const devBefore = avgDevDeg(beforeMetrics.fNrm, beforeMetrics.fArea, cornerOrigNrm);

  const locked = new Uint8Array(spCount);
  const isFoot = /_Foot$/.test(partName);
  for (let s = 0; s < spCount; s++) {
    const sx = origPos[s * 3], sy = origPos[s * 3 + 1], sz = origPos[s * 3 + 2];
    if (partName === 'Hull_FrontCanopy' && sy > 0.462 && Math.abs(sx) < 0.132 && sz < 0.175) {
      locked[s] = 1;
    }
    if (isFoot && sy <= minPartY + 0.003) {
      locked[s] = 1;
    }
  }

  for (const rec of edgeMap.values()) {
    if (rec.tris.length !== 2) {
      rec.isHard = true;
      locked[rec.a] = 1;
      locked[rec.b] = 1;
      continue;
    }
    const t0 = rec.tris[0], t1 = rec.tris[1];
    const dot = Math.max(
      -1,
      Math.min(
        1,
        beforeMetrics.fNrm[t0 * 3] * beforeMetrics.fNrm[t1 * 3] +
          beforeMetrics.fNrm[t0 * 3 + 1] * beforeMetrics.fNrm[t1 * 3 + 1] +
          beforeMetrics.fNrm[t0 * 3 + 2] * beforeMetrics.fNrm[t1 * 3 + 2],
      ),
    );
    const deg = (Math.acos(dot) * 180) / Math.PI;
    const mx = 0.5 * (origPos[rec.a * 3] + origPos[rec.b * 3]);
    const my = 0.5 * (origPos[rec.a * 3 + 1] + origPos[rec.b * 3 + 1]);
    const mz = 0.5 * (origPos[rec.a * 3 + 2] + origPos[rec.b * 3 + 2]);
    if (deg >= getLocalCreaseDeg(partName, mx, my, mz, cfg.creaseDeg)) {
      rec.isHard = true;
      locked[rec.a] = 1;
      locked[rec.b] = 1;
    }
  }

  // 锁边局部保边 Taubin 双步熨平（位移严格限幅 <= cfg.maxDisp <= 1.8 mm）
  const curPos = Float64Array.from(origPos);
  const nextPos = Float64Array.from(origPos);

  function taubinHalfStep(src, dst, factor) {
    dst.set(src);
    for (let s = 0; s < spCount; s++) {
      if (locked[s]) continue;
      const nb = neighbors[s];
      if (!nb.length) continue;
      let ax = 0, ay = 0, az = 0;
      for (let j = 0; j < nb.length; j++) {
        const nIdx = nb[j];
        ax += src[nIdx * 3];
        ay += src[nIdx * 3 + 1];
        az += src[nIdx * 3 + 2];
      }
      const invN = 1 / nb.length;
      const sx = src[s * 3], sy = src[s * 3 + 1], sz = src[s * 3 + 2];
      let cx = sx + factor * (ax * invN - sx);
      let cy = sy + factor * (ay * invN - sy);
      let cz = sz + factor * (az * invN - sz);

      const ox = origPos[s * 3], oy = origPos[s * 3 + 1], oz = origPos[s * 3 + 2];
      const dx = cx - ox, dy = cy - oy, dz = cz - oz;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > cfg.maxDisp) {
        const scale = cfg.maxDisp / dist;
        cx = ox + dx * scale;
        cy = oy + dy * scale;
        cz = oz + dz * scale;
      }
      dst[s * 3] = cx;
      dst[s * 3 + 1] = cy;
      dst[s * 3 + 2] = cz;
    }
  }

  for (let it = 0; it < cfg.smoothIters; it++) {
    taubinHalfStep(curPos, nextPos, 0.46);
    taubinHalfStep(nextPos, curPos, -0.48);
  }

  let maxDispM = 0;
  for (let s = 0; s < spCount; s++) {
    const d = Math.hypot(
      curPos[s * 3] - origPos[s * 3],
      curPos[s * 3 + 1] - origPos[s * 3 + 1],
      curPos[s * 3 + 2] - origPos[s * 3 + 2],
    );
    if (d > maxDispM) maxDispM = d;
  }
  const maxDispMm = maxDispM * 1000;
  if (maxDispMm > 1.801) {
    throw new Error(`${partName} 局部保边平滑超限: ${maxDispMm.toFixed(3)} mm > 1.800 mm`);
  }

  // 基于熨平后几何重新判别硬边并计算分区加权顶点法线 (area^1.35 * cornerAngle)
  const afterMetrics = computeFaceMetrics(curPos);
  let totalSharedEdges = 0;
  let hardEdges = 0;

  for (const rec of edgeMap.values()) {
    if (rec.tris.length !== 2) {
      rec.isHard = true;
      continue;
    }
    totalSharedEdges += 1;
    const t0 = rec.tris[0], t1 = rec.tris[1];
    const dot = Math.max(
      -1,
      Math.min(
        1,
        afterMetrics.fNrm[t0 * 3] * afterMetrics.fNrm[t1 * 3] +
          afterMetrics.fNrm[t0 * 3 + 1] * afterMetrics.fNrm[t1 * 3 + 1] +
          afterMetrics.fNrm[t0 * 3 + 2] * afterMetrics.fNrm[t1 * 3 + 2],
      ),
    );
    const deg = (Math.acos(dot) * 180) / Math.PI;
    const mx = 0.5 * (curPos[rec.a * 3] + curPos[rec.b * 3]);
    const my = 0.5 * (curPos[rec.a * 3 + 1] + curPos[rec.b * 3 + 1]);
    const mz = 0.5 * (curPos[rec.a * 3 + 2] + curPos[rec.b * 3 + 2]);
    rec.isHard = deg >= getLocalCreaseDeg(partName, mx, my, mz, cfg.creaseDeg);
    if (rec.isHard) hardEdges += 1;
  }

  // 对每个空间顶点按软边连通扇区做 BFS，扇区内执行面积加权法线 (area^1.35 * cornerAngle)
  const finalCornerNrm = new Float64Array(triCountPart * 9);
  for (let s = 0; s < spCount; s++) {
    const corners = spCorners[s];
    const triToLocal = new Map();
    for (let i = 0; i < corners.length; i++) {
      triToLocal.set(Math.floor(corners[i] / 3), i);
    }
    const adj = Array.from({ length: corners.length }, () => []);
    for (let i = 0; i < corners.length; i++) {
      const cIdx = corners[i];
      const ti = Math.floor(cIdx / 3);
      const k = cIdx % 3;
      const ePrev = triEdgeIds[ti * 3 + ((k + 2) % 3)];
      const eNext = triEdgeIds[ti * 3 + k];
      for (const rec of [ePrev, eNext]) {
        if (!rec || rec.isHard || rec.tris.length !== 2) continue;
        const otherTi = rec.tris[0] === ti ? rec.tris[1] : rec.tris[0];
        const j = triToLocal.get(otherTi);
        if (j !== undefined && j !== i) {
          adj[i].push(j);
        }
      }
    }

    const visited = new Uint8Array(corners.length);
    for (let start = 0; start < corners.length; start++) {
      if (visited[start]) continue;
      const queue = [start];
      visited[start] = 1;
      for (let q = 0; q < queue.length; q++) {
        const u = queue[q];
        const uAdj = adj[u];
        for (let m = 0; m < uAdj.length; m++) {
          const v = uAdj[m];
          if (!visited[v]) {
            visited[v] = 1;
            queue.push(v);
          }
        }
      }

      let wx = 0, wy = 0, wz = 0;
      for (let q = 0; q < queue.length; q++) {
        const cIdx = corners[queue[q]];
        const ti = Math.floor(cIdx / 3);
        const area = afterMetrics.fArea[ti];
        const ang = Math.max(afterMetrics.cAngle[cIdx], 1e-4);
        const w = area > 1e-12 ? Math.pow(area, 1.35) * ang : 0;
        if (w > 0) {
          wx += afterMetrics.fNrm[ti * 3] * w;
          wy += afterMetrics.fNrm[ti * 3 + 1] * w;
          wz += afterMetrics.fNrm[ti * 3 + 2] * w;
        }
      }
      let len = Math.hypot(wx, wy, wz);
      if (len < 1e-12) {
        wx = wy = wz = 0;
        for (let q = 0; q < queue.length; q++) {
          const cIdx = corners[queue[q]];
          wx += cornerOrigNrm[cIdx * 3];
          wy += cornerOrigNrm[cIdx * 3 + 1];
          wz += cornerOrigNrm[cIdx * 3 + 2];
        }
        len = Math.hypot(wx, wy, wz) || 1;
      }
      const nx = wx / len, ny = wy / len, nz = wz / len;
      for (let q = 0; q < queue.length; q++) {
        const cIdx = corners[queue[q]];
        finalCornerNrm[cIdx * 3] = nx;
        finalCornerNrm[cIdx * 3 + 1] = ny;
        finalCornerNrm[cIdx * 3 + 2] = nz;
      }
    }
  }

  const devAfter = avgDevDeg(afterMetrics.fNrm, afterMetrics.fArea, finalCornerNrm);

  // 最终按 (pos, newNormal, uv) 焊接导出紧凑索引网格
  const vertMap = new Map();
  const posOut = [];
  const nrmOut = [];
  const uvOut = [];
  const idxOut = [];

  for (let ti = 0; ti < triCountPart; ti++) {
    for (let k = 0; k < 3; k++) {
      const cIdx = ti * 3 + k;
      const sp = triSp[cIdx];
      const lx = locked[sp] ? cornerPosTmp[cIdx * 3] : curPos[sp * 3];
      const ly = locked[sp] ? cornerPosTmp[cIdx * 3 + 1] : curPos[sp * 3 + 1];
      const lz = locked[sp] ? cornerPosTmp[cIdx * 3 + 2] : curPos[sp * 3 + 2];

      const nx = finalCornerNrm[cIdx * 3];
      const ny = finalCornerNrm[cIdx * 3 + 1];
      const nz = finalCornerNrm[cIdx * 3 + 2];

      const u = cornerUv[cIdx * 2];
      const v = cornerUv[cIdx * 2 + 1];

      const vKey =
        `${Math.round(lx * 1e4)},${Math.round(ly * 1e4)},${Math.round(lz * 1e4)}|` +
        `${Math.round(nx * 1e3)},${Math.round(ny * 1e3)},${Math.round(nz * 1e3)}|` +
        `${Math.round(u * 1e4)},${Math.round(v * 1e4)}`;

      let vi = vertMap.get(vKey);
      if (vi === undefined) {
        vi = posOut.length / 3;
        vertMap.set(vKey, vi);
        posOut.push(lx, ly, lz);
        nrmOut.push(nx, ny, nz);
        uvOut.push(u, v);
      }
      idxOut.push(vi);
    }
  }

  return {
    posOut,
    nrmOut,
    uvOut,
    idxOut,
    stats: {
      totalSharedEdges,
      hardEdges,
      devBefore,
      devAfter,
      maxDispMm,
      triWeight: triCountPart,
    },
  };
}

// 4. 分区软硬边 + 面积加权法线 + 锁边局部保边熨平 (<= 1.8 mm) 并焊接打包
const binaryChunks = [];
let byteCursor = 0;
const meshSpecs = {};
let totalWeldedVerts = 0;
let sumSharedEdges = 0;
let sumHardEdges = 0;
let weightedDevBefore = 0;
let weightedDevAfter = 0;
let weightedTriTotal = 0;
let globalMaxDispMm = 0;
const nVec = new THREE.Vector3();

for (const [partName, triList] of buckets) {
  const { posOut, nrmOut, uvOut, idxOut, stats } = optimizePartScheme2(
    partName,
    triList,
    posAttr,
    nrmAttr,
    uvAttr,
    srcMesh.matrixWorld,
    nMat,
  );
  sumSharedEdges += stats.totalSharedEdges;
  sumHardEdges += stats.hardEdges;
  weightedDevBefore += stats.devBefore * stats.triWeight;
  weightedDevAfter += stats.devAfter * stats.triWeight;
  weightedTriTotal += stats.triWeight;
  if (stats.maxDispMm > globalMaxDispMm) globalMaxDispMm = stats.maxDispMm;

  const vCount = posOut.length / 3;
  totalWeldedVerts += vCount;
  if (vCount >= 65535) throw new Error(`${partName} 顶点数超出 Uint16 上限: ${vCount}`);

  const posBuf = Buffer.from(new Float32Array(posOut).buffer);
  const nrmBuf = Buffer.from(new Float32Array(nrmOut).buffer);
  const uvBuf = Buffer.from(new Float32Array(uvOut).buffer);
  const idxBuf = Buffer.from(new Uint16Array(idxOut).buffer);
  const padLen = idxBuf.byteLength % 4 === 0 ? 0 : 4 - (idxBuf.byteLength % 4);
  const padBuf = padLen ? Buffer.alloc(padLen) : Buffer.alloc(0);

  const posOffset = byteCursor;
  byteCursor += posBuf.byteLength;
  const nrmOffset = byteCursor;
  byteCursor += nrmBuf.byteLength;
  const uvOffset = byteCursor;
  byteCursor += uvBuf.byteLength;
  const idxOffset = byteCursor;
  byteCursor += idxBuf.byteLength + padLen;

  binaryChunks.push(posBuf, nrmBuf, uvBuf, idxBuf, padBuf);
  meshSpecs[partName] = {
    vertexCount: vCount,
    triCount: triList.length,
    indexCount: idxOut.length,
    posOffset,
    nrmOffset,
    uvOffset,
    idxOffset,
  };
}

const hardEdgeRatioPct = Number(((sumHardEdges / Math.max(sumSharedEdges, 1)) * 100).toFixed(1));
const avgNormalDevDegBefore = Number((weightedDevBefore / Math.max(weightedTriTotal, 1)).toFixed(2));
const avgNormalDevDegAfter = Number((weightedDevAfter / Math.max(weightedTriTotal, 1)).toFixed(2));
const maxSmoothDispMm = Number(globalMaxDispMm.toFixed(2));

const fullMeshBuffer = Buffer.concat(binaryChunks);
console.log(
  `MESH WELDED & NORMAL-OPTIMIZED: ${posAttr.count} corner verts -> ${totalWeldedVerts} indexed verts (-${(((posAttr.count - totalWeldedVerts) / posAttr.count) * 100).toFixed(1)}%), hardEdges=${sumHardEdges}/${sumSharedEdges} (${hardEdgeRatioPct}%), normalDev=${avgNormalDevDegBefore}° -> ${avgNormalDevDegAfter}°, maxDisp=${maxSmoothDispMm}mm, binary=${fullMeshBuffer.byteLength} bytes`,
);

// 5. 提取并识别全部 4 张 4K 嵌入式贴图 -> Python Pillow 转 WebP 并合成高精度自发光遮罩
for (const entry of extractedBlobs) {
  if (!entry.buf) continue;
  fs.writeFileSync(path.join(tmpDir, `tex_${entry.id}.jpg`), entry.buf);
}

const pyScript = `
import json, os
import numpy as np
from PIL import Image, ImageFilter

tmp = r"${tmpDir.replace(/\\/g, '\\\\')}"
files = sorted([f for f in os.listdir(tmp) if f.startswith("tex_") and f.endswith(".jpg")])
classified = {}

for f in files:
    p = os.path.join(tmp, f)
    im = Image.open(p)
    arr = np.asarray(im)
    if im.mode == "L":
        m = float(arr.mean())
        if m > 80.0:
            classified["roughness"] = im
        else:
            classified["metallic"] = im
    else:
        b_mean = float(arr[:, :, 2].mean())
        if b_mean > 215.0:
            classified["normal"] = im
        else:
            classified["albedo"] = im

assert set(classified.keys()) == {"albedo", "normal", "roughness", "metallic"}, f"贴图分类失败: {classified.keys()}"

# 1. Albedo & Normal -> 2048x2048 WebP (高保真且离线总包体积紧凑)
albedo_2k = classified["albedo"].convert("RGB").resize((2048, 2048), Image.Resampling.LANCZOS)
normal_2k = classified["normal"].convert("RGB").resize((2048, 2048), Image.Resampling.LANCZOS)

# 2. Roughness & Metallic -> 1024x1024 WebP（金属度微增益 1.5x 增强暗铁倒角高光）
rough_1k = classified["roughness"].convert("L").resize((1024, 1024), Image.Resampling.LANCZOS)
metal_arr = np.asarray(classified["metallic"].convert("L"), dtype=np.float32) * 1.5
metal_1k = Image.fromarray(np.clip(metal_arr, 0, 255).astype(np.uint8), mode="L").resize((1024, 1024), Image.Resampling.LANCZOS)

# 3. Synthesize Emissive WebP (1024x1024) strictly from the 3 luminous UV islands of Albedo
alb_1k = classified["albedo"].convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
a = np.asarray(alb_1k, dtype=np.float32)
H, W, _ = a.shape
em = np.zeros_like(a)

def set_island(u0, u1, y0, y1, mask_fn, gain=1.0):
    x0, x1 = int(u0 * W), int(u1 * W)
    yy0, yy1 = int(y0 * H), int(y1 * H)
    sub = a[yy0:yy1, x0:x1]
    m = mask_fn(sub).astype(np.float32)[..., None]
    em[yy0:yy1, x0:x1] = np.maximum(em[yy0:yy1, x0:x1], sub * m * gain)

# (a) 琥珀独眼中心光晕 (u=0.398..0.456, y=0.048..0.108)
set_island(0.398, 0.456, 0.048, 0.108, lambda s: ((s[:,:,0] > 170) & ((s[:,:,0] - s[:,:,2]) > 42)) | ((s[:,:,0] > 235) & (s[:,:,1] > 218)), 1.05)
# (b) 下颌正灯条 (u=0.968..0.990, y=0.171..0.225)
set_island(0.968, 0.990, 0.171, 0.225, lambda s: (s[:,:,0] > 218) & (s[:,:,1] > 202) & (s[:,:,2] > 168), 1.0)
# (c) 下颌两侧辅助灯条 (u=0.066..0.175, y=0.425..0.460)
set_island(0.066, 0.175, 0.425, 0.460, lambda s: (s[:,:,0] > 218) & (s[:,:,1] > 202) & (s[:,:,2] > 168), 1.0)

em_img = Image.fromarray(np.clip(em, 0, 255).astype(np.uint8), mode="RGB").filter(ImageFilter.GaussianBlur(radius=1.1))

outputs = {
    "albedo": (albedo_2k, "webp", 88),
    "normal": (normal_2k, "webp", 90),
    "roughness": (rough_1k, "webp", 86),
    "metallic": (metal_1k, "webp", 86),
    "emissive": (em_img, "webp", 90),
}
sizes = {}
for k, (img, fmt, q) in outputs.items():
    out_p = os.path.join(tmp, f"{k}.webp")
    img.save(out_p, format="WEBP", quality=q, method=6)
    sizes[k] = os.path.getsize(out_p)
print("WEBP SIZES:", json.dumps(sizes))
`;

const pyOut = execFileSync('python', ['-c', pyScript], { encoding: 'utf8' });
console.log(pyOut.trim());

// 6. 写入 ESM 资源模块
const manifest = {
  sourceTris: triCount,
  sourceCornerVerts: posAttr.count,
  weldedVerts: totalWeldedVerts,
  meshByteLength: fullMeshBuffer.byteLength,
  totalSharedEdges: sumSharedEdges,
  hardEdges: sumHardEdges,
  hardEdgeRatioPct,
  avgNormalDevDegBefore,
  avgNormalDevDegAfter,
  maxSmoothDispMm,
  pivots: {
    eye: EYE_PIVOT,
    radarYaw: RADAR_YAW_PIVOT,
    radarPitch: RADAR_PITCH_PIVOT,
  },
  legs: LEGS_META,
  meshes: meshSpecs,
};

fs.writeFileSync(
  path.join(outAssetDir, 'scout-manifest.js'),
  `// 自动生成：请勿手改，运行 node scripts/optimize-scout-fbx.mjs 重新生成\nexport const SCOUT_MANIFEST = ${JSON.stringify(manifest, null, 2)};\n`,
  'utf8',
);

const meshB64 = fullMeshBuffer.toString('base64');
fs.writeFileSync(
  path.join(outAssetDir, 'scout-mesh-data.js'),
  `// 自动生成：57 个原始 FBX 闭合子壳焊接后的紧凑二进制几何数据\nconst MESH_BASE64 = "${meshB64}";\n\nexport function getScoutMeshBuffer() {\n  if (typeof Buffer !== 'undefined') {\n    const b = Buffer.from(MESH_BASE64, 'base64');\n    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);\n  }\n  const bin = atob(MESH_BASE64);\n  const out = new Uint8Array(bin.length);\n  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);\n  return out.buffer;\n}\n`,
  'utf8',
);

const texUrls = {};
let totalTexBytes = 0;
for (const key of ['albedo', 'normal', 'roughness', 'metallic', 'emissive']) {
  const buf = fs.readFileSync(path.join(tmpDir, `${key}.webp`));
  totalTexBytes += buf.byteLength;
  texUrls[key] = `data:image/webp;base64,${buf.toString('base64')}`;
}
fs.writeFileSync(
  path.join(outAssetDir, 'scout-textures.js'),
  `// 自动生成：原始 FBX 四张 4K 贴图修复重建的五通道 WebP PBR 贴图\nexport const TEXTURE_DATA_URLS = ${JSON.stringify(texUrls, null, 2)};\n`,
  'utf8',
);

fs.rmSync(tmpDir, { recursive: true, force: true });
console.log(
  `ASSETS EMITTED -> ${outAssetDir} (mesh=${(fullMeshBuffer.byteLength / 1024).toFixed(1)} KB, webp=${(totalTexBytes / 1024).toFixed(1)} KB)`,
);

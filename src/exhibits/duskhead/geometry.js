import * as T from 'three';

/**
 * 确定性伪随机数生成器（Mulberry32），确保程序化建模与贴图跨次运行 100% 一致。
 */
export function createRng(seed = 20261203) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 确定性 2D/3D 空间哈希噪声（无需外部库，可用于手工扰动顶点与程序化纹理）。
 */
export function hash2(ix, iy) {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function hash3(ix, iy, iz) {
  const n = Math.sin(ix * 127.1 + iy * 311.7 + iz * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function noise2D(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function fbm2D(x, y, octaves = 4) {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += amp * noise2D(x * freq, y * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return value / norm;
}

/**
 * 位置哈希手工微扰动：按顶点空间位置计算偏移，重合顶点偏移一致，绝不撕裂接缝。
 */
export function applyOrganicWarp(geometry, { ampX = 0.04, ampY = 0.04, ampZ = 0.04, freq = 0.85, lockBottomY = null } = {}) {
  const pos = geometry.getAttribute('position');
  if (!pos) return geometry;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (lockBottomY !== null && y <= lockBottomY + 0.02) continue;
    const weight = lockBottomY !== null ? Math.min(1, Math.max(0, (y - lockBottomY) * 0.65)) : 1;
    const nx = (noise2D(x * freq + z * 0.71, y * freq + 1.3) - 0.5) * 2;
    const ny = (noise2D(y * freq + x * 0.53, z * freq + 7.1) - 0.5) * 2;
    const nz = (noise2D(z * freq + y * 0.67, x * freq + 13.7) - 0.5) * 2;
    pos.setXYZ(i, x + nx * ampX * weight, y + ny * ampY * weight, z + nz * ampZ * weight);
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * 按二面角计算折痕法线（满足技能红线：硬棱锐利、小倒角与缓曲面平滑）。
 */
export function computeCreasedNormals(sourceGeometry, creaseAngleDeg = 34) {
  const geo = sourceGeometry.index ? sourceGeometry.toNonIndexed() : sourceGeometry.clone();
  const pos = geo.getAttribute('position');
  const triCount = Math.floor(pos.count / 3);
  const cosThreshold = Math.cos((creaseAngleDeg * Math.PI) / 180);

  const a = new T.Vector3();
  const b = new T.Vector3();
  const c = new T.Vector3();
  const ab = new T.Vector3();
  const ac = new T.Vector3();
  const faceNormals = new Array(triCount);
  const faceAreas = new Float32Array(triCount);
  const vertexBuckets = new Map();

  const quantizeKey = (x, y, z) =>
    `${Math.round(x * 2000)},${Math.round(y * 2000)},${Math.round(z * 2000)}`;

  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i0 + 1);
    c.fromBufferAttribute(pos, i0 + 2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    const n = new T.Vector3().crossVectors(ab, ac);
    const area = n.length() * 0.5;
    if (area > 1e-8) n.normalize();
    else n.set(0, 1, 0);
    faceNormals[t] = n;
    faceAreas[t] = Math.max(area, 1e-6);

    for (let k = 0; k < 3; k++) {
      const vi = i0 + k;
      const key = quantizeKey(pos.getX(vi), pos.getY(vi), pos.getZ(vi));
      let list = vertexBuckets.get(key);
      if (!list) {
        list = [];
        vertexBuckets.set(key, list);
      }
      list.push(t);
    }
  }

  const normals = new Float32Array(pos.count * 3);
  const accum = new T.Vector3();
  for (let t = 0; t < triCount; t++) {
    const fn = faceNormals[t];
    const i0 = t * 3;
    for (let k = 0; k < 3; k++) {
      const vi = i0 + k;
      const key = quantizeKey(pos.getX(vi), pos.getY(vi), pos.getZ(vi));
      const neighbors = vertexBuckets.get(key);
      accum.set(0, 0, 0);
      for (let j = 0; j < neighbors.length; j++) {
        const nt = neighbors[j];
        if (fn.dot(faceNormals[nt]) >= cosThreshold) {
          accum.addScaledVector(faceNormals[nt], faceAreas[nt]);
        }
      }
      if (accum.lengthSq() < 1e-10) accum.copy(fn);
      else accum.normalize();
      normals[vi * 3] = accum.x;
      normals[vi * 3 + 1] = accum.y;
      normals[vi * 3 + 2] = accum.z;
    }
  }

  geo.setAttribute('normal', new T.BufferAttribute(normals, 3));
  return geo;
}

/**
 * 使用 THREE.Shape + holes 创建带真实挖空门窗洞口的墙体（杜绝共面 Z-fighting）。
 * 墙面位于局部 XY 平面，厚度沿 Z 方向居中 [-thickness/2, +thickness/2]。
 * openings: [{ x, y, w, h, archTop?: boolean }]，其中 x 为洞口中心，y 为洞口底边。
 */
export function createWallWithOpenings(width, height, thickness, openings = []) {
  const shape = new T.Shape();
  const hw = width / 2;
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw, height);
  shape.lineTo(-hw, height);
  shape.closePath();

  for (const op of openings) {
    const ox0 = op.x - op.w / 2;
    const ox1 = op.x + op.w / 2;
    const oy0 = Math.max(0.01, op.y);
    const oy1 = Math.min(height - 0.02, op.y + op.h);
    const hole = new T.Path();
    hole.moveTo(ox0, oy0);
    hole.lineTo(ox1, oy0);
    if (op.archTop) {
      const archR = op.w * 0.5;
      const straightTop = Math.max(oy0 + 0.1, oy1 - archR * 0.65);
      hole.lineTo(ox1, straightTop);
      hole.quadraticCurveTo(ox1, oy1, op.x, oy1);
      hole.quadraticCurveTo(ox0, oy1, ox0, straightTop);
    } else {
      hole.lineTo(ox1, oy1);
      hole.lineTo(ox0, oy1);
    }
    hole.closePath();
    shape.holes.push(hole);
  }

  const geo = new T.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 8,
  });
  geo.translate(0, 0, -thickness / 2);

  // 重新规划世界尺度盒状 UV，确保贴图在墙面与洞口内壁上无拉伸
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  const scale = 0.28;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    if (nx > 0.6) uv.setXY(i, pz * scale, py * scale);
    else if (ny > 0.6) uv.setXY(i, px * scale, pz * scale);
    else uv.setXY(i, px * scale, py * scale);
  }
  uv.needsUpdate = true;
  return computeCreasedNormals(geo, 35);
}

/**
 * 构建梯形收分石柱 / 烟囱（支持顶部偏心 leanX、分段高度与手工石块感）
 */
export function createTaperedPrism(bottomW, bottomD, topW, topD, height, { leanX = 0, leanZ = 0, heightSegs = 6 } = {}) {
  const positions = [];
  const uvs = [];
  const indices = [];

  const ringPoints = (t) => {
    const w = bottomW + (topW - bottomW) * t;
    const d = bottomD + (topD - bottomD) * t;
    const cx = leanX * t;
    const cz = leanZ * t;
    const y = height * t;
    return [
      [cx - w / 2, y, cz + d / 2],
      [cx + w / 2, y, cz + d / 2],
      [cx + w / 2, y, cz - d / 2],
      [cx - w / 2, y, cz - d / 2],
    ];
  };

  // 四侧面展开（每面独立顶点以便清晰 UV 与折痕）
  const perim = (bottomW + bottomD) * 2;
  let uCursor = 0;
  const sideWidths = [bottomW, bottomD, bottomW, bottomD];

  for (let side = 0; side < 4; side++) {
    const nextSide = (side + 1) % 4;
    const u0 = uCursor / perim;
    uCursor += sideWidths[side];
    const u1 = uCursor / perim;

    const baseIndex = positions.length / 3;
    for (let s = 0; s <= heightSegs; s++) {
      const t = s / heightSegs;
      const ring = ringPoints(t);
      const p0 = ring[side];
      const p1 = ring[nextSide];
      positions.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2]);
      uvs.push(u0 * 2.2, t * (height * 0.25), u1 * 2.2, t * (height * 0.25));
    }
    for (let s = 0; s < heightSegs; s++) {
      const r0 = baseIndex + s * 2;
      const r1 = r0 + 2;
      indices.push(r0, r0 + 1, r1 + 1, r0, r1 + 1, r1);
    }
  }

  // 顶盖与底盖
  const addCap = (ring, flip) => {
    const base = positions.length / 3;
    for (let i = 0; i < 4; i++) {
      positions.push(ring[i][0], ring[i][1], ring[i][2]);
      uvs.push(i === 1 || i === 2 ? 1 : 0, i >= 2 ? 1 : 0);
    }
    if (!flip) indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  };
  addCap(ringPoints(1), false);
  addCap(ringPoints(0), true);

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return computeCreasedNormals(geo, 32);
}

/**
 * 构建双坡山墙建筑屋顶（支持不对称屋脊 ridgeOffsetX、屋檐出挑、屋脊轻度手绘微垂曲线）
 */
export function createGabledRoof({
  xMin,
  xMax,
  ridgeX,
  wallHeight,
  ridgeHeight,
  zStart,
  zEnd,
  eaveOverhang = 0.65,
  gableOverhang = 0.55,
  thickness = 0.24,
  sag = 0.14,
  zSegs = 10,
}) {
  const z0 = Math.max(zStart, zEnd) + gableOverhang;
  const z1 = Math.min(zStart, zEnd) - gableOverhang;

  // 沿左右坡面方向外延 eaveOverhang
  const leftDx = xMin - ridgeX;
  const leftDy = wallHeight - ridgeHeight;
  const leftLen = Math.hypot(leftDx, leftDy);
  const leftExtX = xMin + (leftDx / leftLen) * eaveOverhang;
  const leftExtY = wallHeight + (leftDy / leftLen) * eaveOverhang;

  const rightDx = xMax - ridgeX;
  const rightDy = wallHeight - ridgeHeight;
  const rightLen = Math.hypot(rightDx, rightDy);
  const rightExtX = xMax + (rightDx / rightLen) * eaveOverhang;
  const rightExtY = wallHeight + (rightDy / rightLen) * eaveOverhang;

  // 截面轮廓：5个外表面点（左檐 -> 屋脊 -> 右檐）再加厚底面形成闭合实体
  const positions = [];
  const uvs = [];
  const indices = [];

  const buildSlab = (pA, pB, flipNormal) => {
    const dx = pB[0] - pA[0];
    const dy = pB[1] - pA[1];
    const len = Math.hypot(dx, dy);
    // 向外法线（屋顶坡面朝上）
    let nx = -dy / len;
    let ny = dx / len;
    if (ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    const tx = -nx * thickness;
    const ty = -ny * thickness;

    const ringCount = zSegs + 1;
    // 四个纵贯边缘点：0=A顶, 1=B顶, 2=B底, 3=A底
    const profileAt = (u) => {
      const z = z0 + (z1 - z0) * u;
      // 手绘屋脊中段微下垂与末端微翘
      const sagDrop = -Math.sin(u * Math.PI) * sag;
      const ridgeNoise = (noise2D(u * 6.5, pA[0] * 0.4) - 0.5) * 0.08;
      const aDrop = (pA[1] > pB[1] ? sagDrop : sagDrop * 0.45) + ridgeNoise;
      const bDrop = (pB[1] > pA[1] ? sagDrop : sagDrop * 0.45) + ridgeNoise;
      return [
        [pA[0], pA[1] + aDrop, z],
        [pB[0], pB[1] + bDrop, z],
        [pB[0] + tx, pB[1] + ty + bDrop, z],
        [pA[0] + tx, pA[1] + ty + aDrop, z],
      ];
    };

    const zSpan = Math.abs(z1 - z0);
    const faces = [
      [0, 1, len],
      [1, 2, thickness],
      [2, 3, len],
      [3, 0, thickness],
    ];

    for (const [k0, k1, spanW] of faces) {
      const base = positions.length / 3;
      for (let s = 0; s < ringCount; s++) {
        const u = s / zSegs;
        const prof = profileAt(u);
        const q0 = prof[k0];
        const q1 = prof[k1];
        positions.push(q0[0], q0[1], q0[2], q1[0], q1[1], q1[2]);
        uvs.push(u * zSpan * 0.28, 0, u * zSpan * 0.28, spanW * 0.28);
      }
      for (let s = 0; s < zSegs; s++) {
        const r0 = base + s * 2;
        const r1 = r0 + 2;
        if (!flipNormal) indices.push(r0, r1, r1 + 1, r0, r1 + 1, r0 + 1);
        else indices.push(r0, r1 + 1, r1, r0, r0 + 1, r1 + 1);
      }
    }

    // 前后端封口
    const capAt = (u, invert) => {
      const prof = profileAt(u);
      const base = positions.length / 3;
      for (let i = 0; i < 4; i++) {
        positions.push(prof[i][0], prof[i][1], prof[i][2]);
        uvs.push(i === 1 || i === 2 ? 1 : 0, i >= 2 ? 1 : 0);
      }
      const flip = flipNormal ? !invert : invert;
      if (!flip) indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      else indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
    };
    capAt(0, false);
    capAt(1, true);
  };

  buildSlab([leftExtX, leftExtY], [ridgeX, ridgeHeight], false);
  buildSlab([ridgeX, ridgeHeight], [rightExtX, rightExtY], false);

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return computeCreasedNormals(geo, 32);
}

/**
 * 创建建筑山墙三角形封板（位于 wallHeight 到 ridgeHeight 之间，厚度为 thickness）
 */
export function createGableTriangle(xMin, xMax, ridgeX, wallHeight, ridgeHeight, thickness) {
  const shape = new T.Shape();
  shape.moveTo(xMin, wallHeight);
  shape.lineTo(xMax, wallHeight);
  shape.lineTo(ridgeX, ridgeHeight);
  shape.closePath();

  const geo = new T.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geo.translate(0, 0, -thickness / 2);

  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) * 0.25, pos.getY(i) * 0.25);
  }
  uv.needsUpdate = true;
  return computeCreasedNormals(geo, 35);
}

/**
 * 创建一个木梁 / 柱（两点之间沿真实方向对齐的右手正交系盒体，绝不使用负缩放）
 */
export function createTimberStrut(pA, pB, width, depth, material, name = 'Timber_Strut') {
  const a = new T.Vector3(...pA);
  const b = new T.Vector3(...pB);
  const dir = new T.Vector3().subVectors(b, a);
  const length = dir.length();
  const geo = new T.BoxGeometry(width, length, depth);
  const mesh = new T.Mesh(geo, material);
  mesh.name = name;
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  const up = new T.Vector3(0, 1, 0);
  const quat = new T.Quaternion().setFromUnitVectors(up, dir.normalize());
  mesh.quaternion.copy(quat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * 构建小老虎窗（带真实凹陷窗洞与人字小顶，可直接附着到屋顶坡面）
 */
export function createRoofDormer({
  width = 1.25,
  wallH = 0.95,
  ridgeH = 1.62,
  depth = 1.7,
  wallMat,
  roofMat,
  timberMat,
  windowMat,
  glowing = false,
  name = 'Dormer',
}) {
  const group = new T.Group();
  group.name = name;

  // 主盒体（向后延伸穿入坡面防悬空）
  const body = new T.Mesh(new T.BoxGeometry(width, wallH, depth), wallMat);
  body.position.set(0, wallH / 2, -depth / 2);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 前山墙三角
  const tri = new T.Mesh(
    createGableTriangle(-width / 2, width / 2, 0, wallH, ridgeH, 0.14),
    timberMat,
  );
  tri.position.z = -0.07;
  group.add(tri);

  // 人字小顶
  const roof = new T.Mesh(
    createGabledRoof({
      xMin: -width / 2,
      xMax: width / 2,
      ridgeX: 0,
      wallHeight: wallH,
      ridgeHeight: ridgeH,
      zStart: 0.18,
      zEnd: -depth - 0.15,
      eaveOverhang: 0.24,
      gableOverhang: 0.18,
      thickness: 0.12,
      sag: 0.02,
      zSegs: 3,
    }),
    roofMat,
  );
  roof.castShadow = true;
  roof.receiveShadow = true;
  group.add(roof);

  // 凹陷窗框 + 发光或暗色玻璃
  const frameT = 0.09;
  const winW = width * 0.62;
  const winH = wallH * 0.68;
  const frame = new T.Mesh(
    createWallWithOpenings(width + 0.06, wallH + 0.04, 0.12, [
      { x: 0, y: wallH * 0.16, w: winW, h: winH },
    ]),
    timberMat,
  );
  frame.position.z = 0.06;
  group.add(frame);

  const pane = new T.Mesh(new T.PlaneGeometry(winW + 0.02, winH + 0.02), windowMat);
  pane.position.set(0, wallH * 0.16 + winH / 2, 0.02);
  if (glowing) pane.userData.isEmissivePane = true;
  group.add(pane);

  // 窗棂竖杠
  const mullion = new T.Mesh(new T.BoxGeometry(frameT * 0.75, winH, 0.08), timberMat);
  mullion.position.set(0, wallH * 0.16 + winH / 2, 0.06);
  group.add(mullion);

  return group;
}

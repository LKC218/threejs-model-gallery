import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function mesh(parent, name, geometry, material) {
  const part = new T.Mesh(geometry, material);
  part.name = name;
  part.castShadow = part.receiveShadow = true;
  parent.add(part);
  return part;
}

export function block(parent, name, center, size, material, bevel = 0.02, segments = 2) {
  const [x, y, z] = size;
  const radius = Math.min(bevel, x * 0.35, y * 0.35, z * 0.35);
  const geometry = radius > 0 ? new RoundedBoxGeometry(x, y, z, segments, radius) : new T.BoxGeometry(x, y, z);
  const part = mesh(parent, name, geometry, material);
  part.position.set(...center);
  return part;
}

export function cylinder(parent, name, a, b, rA, rB, material, segments = 20) {
  const start = new T.Vector3(...a);
  const end = new T.Vector3(...b);
  const axis = end.clone().sub(start);
  const length = axis.length();
  const geometry = new T.CylinderGeometry(rB, rA, length, segments);
  const part = mesh(parent, name, geometry, material);
  part.position.copy(start).lerp(end, 0.5);
  part.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), axis.normalize());
  return part;
}

export function extrudeProfileZ(parent, name, pointsXY, depthTotal, material, bevel = 0.02, bevelSegments = 2) {
  const shape = new T.Shape(pointsXY.map(([x, y]) => new T.Vector2(x, y)));
  const depth = Math.max(0.002, depthTotal - bevel * 2);
  const geometry = new T.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments,
    curveSegments: 8,
    steps: 1,
  });
  geometry.translate(0, 0, -depth / 2);
  geometry.computeVertexNormals();
  return mesh(parent, name, geometry, material);
}

// 辅助函数：构造外法线严格朝外的闭合多截面放样网格
// rings: 每个截面是逆时针排列（从截面法向正方向俯看）的 N 个三维点
// axisDir: 从 rings[0] 指向 rings[last] 的大致前进方向向量，用于自动校验每个三角形外法线！
function buildLoftGeometry(rings, options = {}) {
  const { closeStart = true, closeEnd = true, openingStartRing = null, openingEndRing = null } = options;
  const n = rings[0].length;
  const positions = [];
  const uvs = [];

  // 自动检测 rings 自身的绕序（用中间截面与中心点判断）
  const mid = rings[Math.floor(rings.length / 2)];
  const center = [0, 0, 0];
  for (const p of mid) {
    center[0] += p[0] / n;
    center[1] += p[1] / n;
    center[2] += p[2] / n;
  }

  const vA = new T.Vector3();
  const vB = new T.Vector3();
  const vC = new T.Vector3();
  const e1 = new T.Vector3();
  const e2 = new T.Vector3();
  const norm = new T.Vector3();
  const radial = new T.Vector3();

  function pushTri(a, b, c) {
    for (const p of [a, b, c]) {
      positions.push(p[0], p[1], p[2]);
      uvs.push((p[2] + 1.5) * 0.35, (p[1] + 0.5) * 0.45);
    }
  }

  function pushOutwardTri(a, b, c, refCenter) {
    vA.set(a[0], a[1], a[2]);
    vB.set(b[0], b[1], b[2]);
    vC.set(c[0], c[1], c[2]);
    e1.subVectors(vB, vA);
    e2.subVectors(vC, vA);
    norm.crossVectors(e1, e2);
    radial.set(
      (a[0] + b[0] + c[0]) / 3 - refCenter[0],
      (a[1] + b[1] + c[1]) / 3 - refCenter[1],
      (a[2] + b[2] + c[2]) / 3 - refCenter[2],
    );
    if (norm.dot(radial) >= 0) pushTri(a, b, c);
    else pushTri(a, c, b);
  }

  // 计算整体体积中心用于外法线定向
  const bodyCenter = [0, 0, 0];
  let totalPts = 0;
  for (const ring of rings) {
    for (const p of ring) {
      bodyCenter[0] += p[0];
      bodyCenter[1] += p[1];
      bodyCenter[2] += p[2];
      totalPts++;
    }
  }
  bodyCenter[0] /= totalPts;
  bodyCenter[1] /= totalPts;
  bodyCenter[2] /= totalPts;

  // 1. 侧面蒙皮（按每段自身中点自动定向外法线，杜绝任何翻转！）
  for (let i = 0; i < rings.length - 1; i++) {
    const a = rings[i];
    const b = rings[i + 1];
    const segCenter = [0, 0, 0];
    for (let j = 0; j < n; j++) {
      segCenter[0] += (a[j][0] + b[j][0]) / (2 * n);
      segCenter[1] += (a[j][1] + b[j][1]) / (2 * n);
      segCenter[2] += (a[j][2] + b[j][2]) / (2 * n);
    }
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      pushOutwardTri(a[j], a[k], b[k], segCenter);
      pushOutwardTri(a[j], b[k], b[j], segCenter);
    }
  }

  // 2. 起始端面封口或中空框
  const first = rings[0];
  const last = rings[rings.length - 1];
  const startCenter = [0, 0, 0];
  const endCenter = [0, 0, 0];
  for (let j = 0; j < n; j++) {
    startCenter[0] += first[j][0] / n;
    startCenter[1] += first[j][1] / n;
    startCenter[2] += first[j][2] / n;
    endCenter[0] += last[j][0] / n;
    endCenter[1] += last[j][1] / n;
    endCenter[2] += last[j][2] / n;
  }
  // 端面参考内部点（稍微退进壳体内部，确保外法线指向端面外侧）
  const startInnerRef = [
    startCenter[0] + (bodyCenter[0] - startCenter[0]) * 0.25,
    startCenter[1] + (bodyCenter[1] - startCenter[1]) * 0.25,
    startCenter[2] + (bodyCenter[2] - startCenter[2]) * 0.25,
  ];
  const endInnerRef = [
    endCenter[0] + (bodyCenter[0] - endCenter[0]) * 0.25,
    endCenter[1] + (bodyCenter[1] - endCenter[1]) * 0.25,
    endCenter[2] + (bodyCenter[2] - endCenter[2]) * 0.25,
  ];

  if (openingStartRing) {
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      pushOutwardTri(first[j], first[k], openingStartRing[k], startInnerRef);
      pushOutwardTri(first[j], openingStartRing[k], openingStartRing[j], startInnerRef);
    }
    // 从同一个口沿环向内翻边，让内腔单面朝向空腔。前端可沿 Z 的任一方向开口。
    let outer = openingStartRing;
    for (const inner of options.liningRings ?? []) {
      const forward = inner[0][2] < outer[0][2];
      for (let j = 0; j < n; j++) {
        const k = (j + 1) % n;
        if (forward) {
          pushTri(outer[j], outer[k], inner[k]);
          pushTri(outer[j], inner[k], inner[j]);
        } else {
          pushTri(outer[j], inner[k], outer[k]);
          pushTri(outer[j], inner[j], inner[k]);
        }
      }
      outer = inner;
    }
  } else if (closeStart) {
    for (let i = 1; i < n - 1; i++) pushOutwardTri(first[0], first[i], first[i + 1], startInnerRef);
  }

  if (openingEndRing) {
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      pushOutwardTri(last[j], last[k], openingEndRing[k], endInnerRef);
      pushOutwardTri(last[j], openingEndRing[k], openingEndRing[j], endInnerRef);
    }
  } else if (closeEnd) {
    for (let i = 1; i < n - 1; i++) pushOutwardTri(last[0], last[i], last[i + 1], endInnerRef);
  }

  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

// 沿 Z 轴放样多边形截面壳体（外法线自动保证朝外；options.bevelSteps >= 2 时启用多段圆角过渡）
export function loftChassisZ(parent, name, sections, material, options = {}) {
  const bevelSteps = Math.max(1, Math.round(options.bevelSteps ?? 1));

  const toRing = (s, zOverride) => {
    const z = zOverride ?? s.z;
    const x0 = s.xMin, x1 = s.xMax, y0 = s.yMin, y1 = s.yMax;
    const ctL = s.ctL ?? s.ct ?? 0.04;
    const ctR = s.ctR ?? s.ct ?? 0.04;
    const cbL = s.cbL ?? s.cb ?? 0.04;
    const cbR = s.cbR ?? s.cb ?? 0.04;
    const dtL = s.dtL ?? ctL;
    const dtR = s.dtR ?? ctR;
    const dbL = s.dbL ?? cbL;
    const dbR = s.dbR ?? cbR;

    if (bevelSteps === 1) {
      return [
        [x0 + ctL, y1, z],
        [x0, y1 - dtL, z],
        [x0, y0 + dbL, z],
        [x0 + cbL, y0, z],
        [x1 - cbR, y0, z],
        [x1, y0 + dbR, z],
        [x1, y1 - dtR, z],
        [x1 - ctR, y1, z],
      ];
    }

    const ring = [];
    const pushArc = (cx, cy, rx, ry, a0, a1) => {
      for (let i = 0; i <= bevelSteps; i++) {
        const a = a0 + ((a1 - a0) * i) / bevelSteps;
        ring.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a), z]);
      }
    };
    pushArc(x0 + ctL, y1 - dtL, ctL, dtL, Math.PI * 0.5, Math.PI);
    pushArc(x0 + cbL, y0 + dbL, cbL, dbL, Math.PI, Math.PI * 1.5);
    pushArc(x1 - cbR, y0 + dbR, cbR, dbR, Math.PI * 1.5, Math.PI * 2);
    pushArc(x1 - ctR, y1 - dtR, ctR, dtR, 0, Math.PI * 0.5);
    return ring;
  };

  const rings = sections.map(s => toRing(s));
  const openingStartRing = options.openingStart ? toRing(options.openingStart, sections[0].z) : null;
  const openingEndRing = options.openingEnd ? toRing(options.openingEnd, sections[sections.length - 1].z) : null;

  const geometry = buildLoftGeometry(rings, {
    closeStart: options.closeStart ?? true,
    closeEnd: options.closeEnd ?? true,
    openingStartRing,
    openingEndRing,
    liningRings: options.lining?.map(section => toRing(section)),
  });
  return mesh(parent, name, geometry, material);
}

// 沿局部 Y 轴放样八边形截面（非常适合制作宽厚立体折面的大腿护盾、多面体外壳！）
// sections: [{ y, uMin, uMax, wMin, wMax, cFront, cBack }]
export function loftShieldY(parent, name, sections, material) {
  const rings = sections.map(s => {
    const y = s.y;
    const u0 = s.uMin, u1 = s.uMax;
    const w0 = s.wMin ?? -s.hw, w1 = s.wMax ?? s.hw;
    const cf = s.cFront ?? 0.045;
    const cb = s.cBack ?? 0.045;
    const df = s.dFront ?? cf;
    const db = s.dBack ?? cb;
    return [
      [u1, y, w0 + cf],
      [u1 - df, y, w0],
      [u0 + db, y, w0],
      [u0, y, w0 + cb],
      [u0, y, w1 - cb],
      [u0 + db, y, w1],
      [u1 - df, y, w1],
      [u1, y, w1 - cf],
    ];
  });
  const geometry = buildLoftGeometry(rings, { closeStart: true, closeEnd: true });
  return mesh(parent, name, geometry, material);
}

// 沿局部 Y 轴按自定义截面顶点环放样闭合壳体（用于共边无缝拼合的双折面护盾）
export function loftSectionsY(parent, name, rings, material) {
  const geometry = buildLoftGeometry(rings, { closeStart: true, closeEnd: true });
  return mesh(parent, name, geometry, material);
}

// 创建圆角矩形细刻线框
export function panelGroove(parent, name, width, height, thickness, depth, material) {
  const g = new T.Group();
  g.name = name;
  const hw = width / 2;
  const hh = height / 2;
  block(g, 'top', [0, hh, 0], [width, thickness, depth], material, 0.002, 1);
  block(g, 'bot', [0, -hh, 0], [width, thickness, depth], material, 0.002, 1);
  block(g, 'left', [-hw, 0, 0], [thickness, height, depth], material, 0.002, 1);
  block(g, 'right', [hw, 0, 0], [thickness, height, depth], material, 0.002, 1);
  parent.add(g);
  return g;
}

// 将子级中共享同材质、阴影与图层设置的静态实体网格安全合批为单个 Draw Call，保留受保护命名网格和子 Group 层级
export function batchSurfaces(group, options = {}) {
  const keepNames = options.keepNames ?? new Set();
  const buckets = new Map();
  let nextMatId = 0;
  const matIds = new WeakMap();

  for (const child of [...group.children]) {
    if (
      !child.isMesh ||
      child.isInstancedMesh ||
      child.material.transparent ||
      Array.isArray(child.material) ||
      keepNames.has(child.name)
    ) {
      continue;
    }
    let matId = matIds.get(child.material);
    if (matId === undefined) {
      matId = nextMatId++;
      matIds.set(child.material, matId);
    }
    const key = `${matId}:${child.castShadow ? 1 : 0}:${child.receiveShadow ? 1 : 0}:${child.layers.mask}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: child.material,
        castShadow: child.castShadow,
        receiveShadow: child.receiveShadow,
        layersMask: child.layers.mask,
        items: [],
      };
      buckets.set(key, bucket);
    }
    bucket.items.push(child);
  }

  for (const bucket of buckets.values()) {
    if (bucket.items.length < 2) continue;
    const parts = [];
    for (const child of bucket.items) {
      child.updateMatrix();
      const g = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
      g.clearGroups();
      for (const attr of Object.keys(g.attributes)) {
        if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') g.deleteAttribute(attr);
      }
      if (!g.getAttribute('uv')) {
        const count = g.getAttribute('position').count;
        g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(count * 2), 2));
      }
      g.applyMatrix4(child.matrix);
      parts.push(g);
    }
    const merged = mergeGeometries(parts, false);
    parts.forEach(p => p.dispose());
    if (!merged) continue;

    for (const child of bucket.items) {
      group.remove(child);
      child.geometry.dispose();
    }
    const batched = mesh(group, `${bucket.material.name || 'mesh'}_合批`, merged, bucket.material);
    batched.castShadow = bucket.castShadow;
    batched.receiveShadow = bucket.receiveShadow;
    batched.layers.mask = bucket.layersMask;
  }
}

// 跨子 Group 刚体合批：将 rootGroup 子树下（跳过 stopGroups 与 keepNames）同材质/阴影的实体 Mesh 合并至 rootGroup 坐标系
export function batchSubtree(rootGroup, options = {}) {
  const keepNames = options.keepNames ?? new Set();
  const stopGroups = options.stopGroups ?? new Set();
  const buckets = new Map();
  let nextMatId = 0;
  const matIds = new WeakMap();

  rootGroup.updateMatrixWorld(true);
  const rootInv = rootGroup.matrixWorld.clone().invert();

  function visit(node) {
    for (const child of [...node.children]) {
      if (stopGroups.has(child)) continue;
      if (child.isGroup || (!child.isMesh && child.children.length > 0)) {
        visit(child);
        continue;
      }
      if (
        !child.isMesh ||
        child.isInstancedMesh ||
        child.material.transparent ||
        Array.isArray(child.material) ||
        keepNames.has(child.name)
      ) {
        continue;
      }
      let matId = matIds.get(child.material);
      if (matId === undefined) {
        matId = nextMatId++;
        matIds.set(child.material, matId);
      }
      const key = `${matId}:${child.castShadow ? 1 : 0}:${child.receiveShadow ? 1 : 0}:${child.layers.mask}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          material: child.material,
          castShadow: child.castShadow,
          receiveShadow: child.receiveShadow,
          layersMask: child.layers.mask,
          items: [],
        };
        buckets.set(key, bucket);
      }
      bucket.items.push(child);
    }
  }

  visit(rootGroup);

  const rel = new T.Matrix4();
  for (const bucket of buckets.values()) {
    if (bucket.items.length < 2) continue;
    const parts = [];
    for (const child of bucket.items) {
      rel.multiplyMatrices(rootInv, child.matrixWorld);
      const g = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
      g.clearGroups();
      for (const attr of Object.keys(g.attributes)) {
        if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') g.deleteAttribute(attr);
      }
      if (!g.getAttribute('uv')) {
        const count = g.getAttribute('position').count;
        g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(count * 2), 2));
      }
      g.applyMatrix4(rel);
      parts.push(g);
    }
    const merged = mergeGeometries(parts, false);
    parts.forEach(p => p.dispose());
    if (!merged) continue;

    for (const child of bucket.items) {
      child.parent?.remove(child);
      child.geometry.dispose();
    }
    const batched = mesh(rootGroup, `${bucket.material.name || 'mesh'}_合批`, merged, bucket.material);
    batched.castShadow = bucket.castShadow;
    batched.receiveShadow = bucket.receiveShadow;
    batched.layers.mask = bucket.layersMask;
  }
}

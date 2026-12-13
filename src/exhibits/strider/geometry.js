import * as T from 'three';

const UP = new T.Vector3(0, 1, 0);

// 创建圆角矩形 2D Shape（以中心为原点）
export function roundedRectShape(width, height, radius) {
  const hw = width / 2;
  const hh = height / 2;
  const r = Math.min(radius, hw * 0.95, hh * 0.95);
  const s = new T.Shape();
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

// 创建八边形切角矩形 2D Shape（四个角等距 45° 切角）
export function chamferRectShape(width, height, chamferTop, chamferBot = chamferTop) {
  const hw = width / 2;
  const hh = height / 2;
  const ct = Math.min(chamferTop, hw * 0.9, hh * 0.9);
  const cb = Math.min(chamferBot, hw * 0.9, hh * 0.9);
  const s = new T.Shape();
  s.moveTo(-hw + cb, -hh);
  s.lineTo(hw - cb, -hh);
  s.lineTo(hw, -hh + cb);
  s.lineTo(hw, hh - ct);
  s.lineTo(hw - ct, hh);
  s.lineTo(-hw + ct, hh);
  s.lineTo(-hw, hh - ct);
  s.lineTo(-hw, -hh + cb);
  s.closePath();
  return s;
}

// 通用倒角长方体（默认居中，沿 Z 挤出再居中，保留清晰工业倒角高光）
export function bevelBox(w, h, d, bevel = 0.008, radius = bevel * 1.4, curveSegments = 4, bevelSegments = 2) {
  const b = Math.min(bevel, w * 0.25, h * 0.25, d * 0.35);
  const innerW = Math.max(0.002, w - 2 * b);
  const innerH = Math.max(0.002, h - 2 * b);
  const depth = Math.max(0.002, d - 2 * b);
  const shape = roundedRectShape(innerW, innerH, Math.max(0.001, radius - b));
  const geo = new T.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: b > 0,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments,
    curveSegments,
  });
  geo.translate(0, 0, -depth / 2);
  geo.computeVertexNormals();
  return geo;
}

// 从 2D 多边形点集挤出并沿 Z 居中
export function extrudePolygon(points, depth, bevel = 0, bevelSegments = 2) {
  const shape = new T.Shape();
  points.forEach(([x, y], i) => {
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  shape.closePath();
  const b = bevel > 0 ? Math.min(bevel, depth * 0.35) : 0;
  const innerD = Math.max(0.001, depth - 2 * b);
  const geo = new T.ExtrudeGeometry(shape, {
    depth: innerD,
    bevelEnabled: b > 0,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments,
    curveSegments: 4,
  });
  geo.translate(0, 0, -innerD / 2);
  geo.computeVertexNormals();
  return geo;
}

// 带中空窗洞的挤出外框（用于真凹口，消除共面重影）
export function extrudeFrame(outerPts, holePts, depth, bevel = 0) {
  const shape = new T.Shape();
  outerPts.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  shape.closePath();
  const hole = new T.Path();
  holePts.forEach(([x, y], i) => (i === 0 ? hole.moveTo(x, y) : hole.lineTo(x, y)));
  hole.closePath();
  shape.holes.push(hole);
  const b = bevel > 0 ? Math.min(bevel, depth * 0.3) : 0;
  const innerD = Math.max(0.001, depth - 2 * b);
  const geo = new T.ExtrudeGeometry(shape, {
    depth: innerD,
    bevelEnabled: b > 0,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 2,
    curveSegments: 4,
  });
  geo.translate(0, 0, -innerD / 2);
  geo.computeVertexNormals();
  return geo;
}

// 多站位闭合放样：每个 station = { ring: [[x,y,z], ...] }，所有 ring 顶点数相同且按逆时针（从 +Z 看）排列
// 当 sharpSeams = true 时，使用非索引独立面或按角分面以获得清晰硬边与平滑倒角高光。
export function loftClosedRings(rings, { capStart = true, capEnd = true, smoothAngle = 32 } = {}) {
  const nRings = rings.length;
  const nPts = rings[0].length;
  const positions = [];
  const uvs = [];

  const pushTri = (a, b, c, ua, ub, uc) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    uvs.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  };

  for (let r = 0; r < nRings - 1; r++) {
    const r0 = rings[r];
    const r1 = rings[r + 1];
    const v0 = r / (nRings - 1);
    const v1 = (r + 1) / (nRings - 1);
    for (let i = 0; i < nPts; i++) {
      const j = (i + 1) % nPts;
      const u0 = i / nPts;
      const u1 = (i + 1) / nPts;
      // r0 在前(+Z) -> r1 在后(-Z)，逆时针环向保证法线朝外
      const p00 = r0[i];
      const p01 = r0[j];
      const p11 = r1[j];
      const p10 = r1[i];
      pushTri(p00, p10, p11, [u0, v0], [u0, v1], [u1, v1]);
      pushTri(p00, p11, p01, [u0, v0], [u1, v1], [u1, v0]);
    }
  }

  const addCap = (ring, reverse) => {
    const c = [0, 0, 0];
    for (const p of ring) {
      c[0] += p[0];
      c[1] += p[1];
      c[2] += p[2];
    }
    c[0] /= ring.length;
    c[1] /= ring.length;
    c[2] /= ring.length;
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length;
      if (!reverse) {
        pushTri(c, ring[i], ring[j], [0.5, 0.5], [i / ring.length, 0], [j / ring.length, 0]);
      } else {
        pushTri(c, ring[j], ring[i], [0.5, 0.5], [j / ring.length, 1], [i / ring.length, 1]);
      }
    }
  };

  if (capStart) addCap(rings[0], false);
  if (capEnd) addCap(rings[nRings - 1], true);

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));

  // 按二面角阈值计算折痕法线：平直面锐利，小倒角面顺滑
  computeCreasedNormals(geo, smoothAngle);
  return geo;
}

// 对非索引三角网格按相邻三角面夹角计算加权法线（< angleDeg 平滑，否则锐边）
export function computeCreasedNormals(geometry, angleDeg = 32) {
  const pos = geometry.getAttribute('position');
  const count = pos.count;
  const triCount = Math.floor(count / 3);
  const cosThresh = Math.cos(T.MathUtils.degToRad(angleDeg));

  const faceNormals = new Float32Array(triCount * 3);
  const a = new T.Vector3();
  const b = new T.Vector3();
  const c = new T.Vector3();
  const ab = new T.Vector3();
  const ac = new T.Vector3();
  const fn = new T.Vector3();

  // 量化顶点坐标做空间哈希，收集共享同一位置的三角面索引
  const vertexMap = new Map();
  const keyOf = (x, y, z) => `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;

  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i0 + 1);
    c.fromBufferAttribute(pos, i0 + 2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    fn.crossVectors(ab, ac);
    const len = fn.length();
    if (len > 1e-10) fn.divideScalar(len);
    faceNormals[t * 3] = fn.x;
    faceNormals[t * 3 + 1] = fn.y;
    faceNormals[t * 3 + 2] = fn.z;

    for (let k = 0; k < 3; k++) {
      const idx = i0 + k;
      const key = keyOf(pos.getX(idx), pos.getY(idx), pos.getZ(idx));
      let list = vertexMap.get(key);
      if (!list) {
        list = [];
        vertexMap.set(key, list);
      }
      list.push(t);
    }
  }

  const normals = new Float32Array(count * 3);
  for (let t = 0; t < triCount; t++) {
    const nx = faceNormals[t * 3];
    const ny = faceNormals[t * 3 + 1];
    const nz = faceNormals[t * 3 + 2];
    for (let k = 0; k < 3; k++) {
      const idx = t * 3 + k;
      const key = keyOf(pos.getX(idx), pos.getY(idx), pos.getZ(idx));
      const neighbors = vertexMap.get(key);
      let sx = 0;
      let sy = 0;
      let sz = 0;
      for (const nt of neighbors) {
        const onx = faceNormals[nt * 3];
        const ony = faceNormals[nt * 3 + 1];
        const onz = faceNormals[nt * 3 + 2];
        if (nx * onx + ny * ony + nz * onz >= cosThresh) {
          sx += onx;
          sy += ony;
          sz += onz;
        }
      }
      const slen = Math.hypot(sx, sy, sz);
      if (slen > 1e-8) {
        normals[idx * 3] = sx / slen;
        normals[idx * 3 + 1] = sy / slen;
        normals[idx * 3 + 2] = sz / slen;
      } else {
        normals[idx * 3] = nx;
        normals[idx * 3 + 1] = ny;
        normals[idx * 3 + 2] = nz;
      }
    }
  }
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
}

// 辅助添加 Mesh 并统一开启阴影
export function addMesh(parent, name, geometry, material, { cast = true, receive = true } = {}) {
  const m = new T.Mesh(geometry, material);
  m.name = name;
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

// 两点之间放置圆柱体
export function cylinderBetween(parent, name, pA, pB, rTop, rBot, material, radialSegments = 18) {
  const a = new T.Vector3(...pA);
  const b = new T.Vector3(...pB);
  const diff = new T.Vector3().subVectors(b, a);
  const len = diff.length();
  const geo = new T.CylinderGeometry(rTop, rBot, len, radialSegments);
  const m = addMesh(parent, name, geo, material);
  m.position.addVectors(a, b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, diff.normalize());
  return m;
}

// 将点列平滑构造为圆管（支持强制限制最低高度，避免电缆穿地）
export function buildCableTube(points, radius, { tubularSegments = 96, radialSegments = 14, minY = null } = {}) {
  const vecs = points.map(([x, y, z]) => new T.Vector3(x, minY !== null ? Math.max(y, minY) : y, z));
  const curve = new T.CatmullRomCurve3(vecs, false, 'centripetal', 0.5);
  let finalCurve = curve;
  if (minY !== null) {
    // 采样并夹紧 CatmullRom 过冲，确保管心严格 >= minY
    const sampled = curve.getPoints(tubularSegments).map(v => {
      if (v.y < minY) v.y = minY;
      return v;
    });
    finalCurve = new T.CatmullRomCurve3(sampled, false, 'centripetal', 0.25);
  }
  const geo = new T.TubeGeometry(finalCurve, tubularSegments, radius, radialSegments, false);
  geo.userData.cableMeta = { radius, tubularSegments, radialSegments, minY };
  return geo;
}

const _tubeP = new T.Vector3();
const _tubeN = new T.Vector3();

// 原地更新预分配圆管几何体顶点与法线（零 GC 分配，确保柔性线缆动画 60fps 顺滑且不穿地）
export function updateCableTube(geometry, points, minYOverride = undefined) {
  const meta = geometry.userData.cableMeta;
  if (!meta) return;
  const { radius, tubularSegments, radialSegments } = meta;
  const minY = minYOverride !== undefined ? minYOverride : meta.minY;

  const vecs = points.map(([x, y, z]) => new T.Vector3(x, minY !== null ? Math.max(y, minY) : y, z));
  let curve = new T.CatmullRomCurve3(vecs, false, 'centripetal', 0.5);
  if (minY !== null) {
    const sampled = curve.getPoints(tubularSegments);
    for (let i = 0; i < sampled.length; i++) {
      if (sampled[i].y < minY) sampled[i].y = minY;
    }
    curve = new T.CatmullRomCurve3(sampled, false, 'centripetal', 0.25);
  }

  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const posAttr = geometry.getAttribute('position');
  const normAttr = geometry.getAttribute('normal');
  let vertIdx = 0;

  for (let i = 0; i <= tubularSegments; i++) {
    curve.getPointAt(i / tubularSegments, _tubeP);
    if (minY !== null && _tubeP.y < minY) _tubeP.y = minY;
    const N = frames.normals[i];
    const B = frames.binormals[i];
    for (let j = 0; j <= radialSegments; j++) {
      const v = (j / radialSegments) * Math.PI * 2;
      const sin = Math.sin(v);
      const cos = -Math.cos(v);
      _tubeN.x = cos * N.x + sin * B.x;
      _tubeN.y = cos * N.y + sin * B.y;
      _tubeN.z = cos * N.z + sin * B.z;
      _tubeN.normalize();
      normAttr.setXYZ(vertIdx, _tubeN.x, _tubeN.y, _tubeN.z);
      posAttr.setXYZ(
        vertIdx,
        _tubeP.x + radius * _tubeN.x,
        _tubeP.y + radius * _tubeN.y,
        _tubeP.z + radius * _tubeN.z,
      );
      vertIdx++;
    }
  }
  posAttr.needsUpdate = true;
  normAttr.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

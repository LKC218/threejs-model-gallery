import * as T from 'three';
import { ENVELOPE_MM, MM } from './specs.js';

// 构建真实带套口扩张与空心断面的变径扫掠软管（消除普通 TubeGeometry 封口平板感，并自然包覆泵底倒刺）
function buildVariableTubeGeometry(curve, tubularSegs, radialSegs, radiusFn, capStartHollow = false, capEndHollow = true) {
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  const p = new T.Vector3();
  const n = new T.Vector3();
  const v = new T.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const u = i / tubularSegs;
    curve.getPointAt(u, p);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const r = radiusFn(u);

    for (let j = 0; j <= radialSegs; j++) {
      const ang = (j / radialSegs) * Math.PI * 2;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      n.set(
        cos * N.x + sin * B.x,
        cos * N.y + sin * B.y,
        cos * N.z + sin * B.z,
      ).normalize();
      v.copy(p).addScaledVector(n, r);
      positions.push(v.x, v.y, v.z);
      normals.push(n.x, n.y, n.z);
      uvs.push(u * 12, j / radialSegs);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = i * stride + (j + 1);
      const d = (i + 1) * stride + (j + 1);
      // 验证绕行：T 沿 i 递增，环绕角由 N 向 B（B = T × N），(d-a) 确保朝外！
      // 检查：dP/du = T，dP/dθ = -sin*N + cos*B；在 θ=0: T × B = -N (朝内!)，所以需要反转顺序 (a, c, d, a, d, b)!
      indices.push(a, c, d, a, d, b);
    }
  }

  // 端面空心环形收口（内孔壁深度 3mm，避免端面穿透露空）
  const addHollowCap = (isEnd) => {
    const idxFrame = isEnd ? tubularSegs : 0;
    const u = isEnd ? 1 : 0;
    curve.getPointAt(u, p);
    const Tvec = frames.tangents[idxFrame].clone().multiplyScalar(isEnd ? 1 : -1);
    const N = frames.normals[idxFrame];
    const B = frames.binormals[idxFrame];
    const rOut = radiusFn(u);
    const rIn = rOut * 0.56;
    const innerCenter = p.clone().addScaledVector(Tvec, -2.5 * MM);

    const ringOutBase = positions.length / 3;
    const ringInBase = ringOutBase + stride;
    const innerDeepBase = ringInBase + stride;

    for (let j = 0; j <= radialSegs; j++) {
      const ang = (j / radialSegs) * Math.PI * 2;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      n.set(cos * N.x + sin * B.x, cos * N.y + sin * B.y, cos * N.z + sin * B.z).normalize();
      v.copy(p).addScaledVector(n, rOut);
      positions.push(v.x, v.y, v.z);
      normals.push(Tvec.x, Tvec.y, Tvec.z);
      uvs.push(0.5 + cos * 0.5, 0.5 + sin * 0.5);
    }
    for (let j = 0; j <= radialSegs; j++) {
      const ang = (j / radialSegs) * Math.PI * 2;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      n.set(cos * N.x + sin * B.x, cos * N.y + sin * B.y, cos * N.z + sin * B.z).normalize();
      v.copy(p).addScaledVector(n, rIn);
      positions.push(v.x, v.y, v.z);
      normals.push(Tvec.x, Tvec.y, Tvec.z);
      uvs.push(0.5 + cos * 0.25, 0.5 + sin * 0.25);
    }
    for (let j = 0; j <= radialSegs; j++) {
      const ang = (j / radialSegs) * Math.PI * 2;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      n.set(cos * N.x + sin * B.x, cos * N.y + sin * B.y, cos * N.z + sin * B.z).normalize();
      v.copy(innerCenter).addScaledVector(n, rIn);
      positions.push(v.x, v.y, v.z);
      normals.push(-n.x, -n.y, -n.z);
      uvs.push(0.5, 0.5);
    }
    const plugCenterIdx = positions.length / 3;
    positions.push(innerCenter.x, innerCenter.y, innerCenter.z);
    normals.push(Tvec.x, Tvec.y, Tvec.z);
    uvs.push(0.5, 0.5);

    for (let j = 0; j < radialSegs; j++) {
      const o0 = ringOutBase + j;
      const o1 = ringOutBase + j + 1;
      const i0 = ringInBase + j;
      const i1 = ringInBase + j + 1;
      const d0 = innerDeepBase + j;
      const d1 = innerDeepBase + j + 1;
      if (isEnd) {
        // 环面朝 +T
        indices.push(o0, o1, i1, o0, i1, i0);
        // 内壁朝内
        indices.push(i0, i1, d1, i0, d1, d0);
        indices.push(d0, d1, plugCenterIdx);
      } else {
        indices.push(o0, i1, o1, o0, i0, i1);
        indices.push(i0, d1, i1, i0, d0, d1);
        indices.push(d0, plugCenterIdx, d1);
      }
    }
  };

  if (capStartHollow) addHollowCap(false);
  if (capEndHollow) addHollowCap(true);

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

export function buildWasherHoseTankSection(mats) {
  const group = new T.Group();
  group.name = 'WasherHose_TankSection';

  const pts = ENVELOPE_MM.hose.tankSection.map(([x, y, z]) => new T.Vector3(x * MM, y * MM, z * MM));
  const curve = new T.CatmullRomCurve3(pts, false, 'centripetal', 0.45);
  const rNom = ENVELOPE_MM.hose.radius * MM; // 3.8 mm

  // 在起始套入泵底倒刺处（u ∈ [0, 0.032]），橡胶软管自然微胀包覆 Ø8.8mm 倒刺（零穿模且高度写实！）
  const radiusFn = (u) => {
    if (u < 0.004) return rNom * 1.15;
    if (u < 0.026) {
      const t = (u - 0.004) / 0.022;
      const bulge = Math.sin(Math.PI * t);
      return rNom + (0.85 * MM) * (0.45 + 0.55 * bulge);
    }
    if (u < 0.042) {
      const t = (u - 0.026) / 0.016;
      const ease = t * t * (3 - 2 * t);
      return rNom + (0.38 * MM) * (1 - ease);
    }
    return rNom;
  };

  const tubeGeo = buildVariableTubeGeometry(curve, 56, 12, radiusFn, true, true);
  const mesh = new T.Mesh(tubeGeo, mats.hoseRubber);
  mesh.name = 'Hose_TankSection_Tube';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.manualRole = 'hose';
  group.add(mesh);

  return group;
}

export function buildWasherHoseEngineBaySection(mats) {
  const group = new T.Group();
  group.name = 'WasherHose_EngineBaySection';

  const pts = ENVELOPE_MM.hose.engineBaySection.map(([x, y, z]) => new T.Vector3(x * MM, y * MM, z * MM));
  const curve = new T.CatmullRomCurve3(pts, false, 'centripetal', 0.45);
  const rNom = ENVELOPE_MM.hose.radius * MM;

  const tubeGeo = buildVariableTubeGeometry(curve, 44, 10, () => rNom, false, true);
  const tubeMesh = new T.Mesh(tubeGeo, mats.hoseRubber);
  tubeMesh.name = 'Hose_EngineBay_Tube';
  tubeMesh.castShadow = true;
  tubeMesh.receiveShadow = true;
  tubeMesh.userData.manualRole = 'hose';
  group.add(tubeMesh);

  // 末端前舱快速接头袖套（对应 A06 标注 B 接头位置）
  const endPos = curve.getPointAt(1.0);
  const endTan = curve.getTangentAt(1.0).normalize();
  const couplerPts = [
    [2.6, -12],
    [4.6, -12],
    [4.8, -4],
    [5.8, -3],
    [5.8, 3],
    [4.8, 4],
    [4.6, 10],
    [2.6, 10],
    [2.6, -12],
  ].map(([r, y]) => new T.Vector2(r * MM, y * MM));
  const couplerGeo = new T.LatheGeometry(couplerPts, 20);
  const couplerMesh = new T.Mesh(couplerGeo, mats.pumpPa66);
  couplerMesh.name = 'Hose_QuickCoupler_End';
  couplerMesh.position.copy(endPos);
  couplerMesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), endTan);
  couplerMesh.castShadow = true;
  couplerMesh.receiveShadow = true;
  couplerMesh.userData.manualRole = 'hose';
  group.add(couplerMesh);

  return group;
}

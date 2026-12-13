import * as T from 'three';
import { PAN } from './specs.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function wrapAngle(a) {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
}

// 在导流嘴区（theta = PI）和右侧平直提手区（theta = 0）平滑淡出加强筋
function ribMask(theta) {
  const dSpout = Math.abs(wrapAngle(theta - Math.PI));
  const dRight = Math.abs(wrapAngle(theta));
  const mSpout = smoothstep(0.24, 0.44, dSpout);
  const mRight = smoothstep(0.32, 0.52, dRight);
  return mSpout * mRight;
}

// 内壁竖向圆弧加强肋（参考图1：每隔 30° 一道向内凸起的平滑圆肋）
function innerRibPulse(theta) {
  const c = Math.cos(PAN.ribCount * theta);
  return Math.pow(Math.max(0, c), 3.6) * ribMask(theta);
}

// 外壁宽凸块（参考图1前景外壁：宽平凸块与凹槽交替，且凸块下探更低形成明显阶梯）
function outerButtressPulse(theta) {
  const wave = Math.cos(PAN.ribCount * theta + Math.PI / PAN.ribCount);
  const block = smoothstep(-0.14, 0.20, wave);
  return block * ribMask(theta);
}

// 右侧（+X）一体化平齐提手区的内壁直边收束
function rightChordFactor(theta) {
  const dRight = Math.abs(wrapAngle(theta));
  if (dRight > 0.50) return 0;
  return Math.pow(Math.cos((dRight / 0.50) * (Math.PI / 2)), 2);
}

// 左侧（-X）导流嘴处的顶部卷边微降豁口
function spoutNotchFactor(theta) {
  const dSpout = Math.abs(wrapAngle(theta - Math.PI));
  if (dSpout > 0.28) return 0;
  return Math.pow(Math.cos((dSpout / 0.28) * (Math.PI / 2)), 2.2);
}

// 单一连续封闭参数化网格构建接液盆主体（严格右手外法线缠绕）
function createBasinShellGeometry() {
  const N_THETA = 216;
  const N_RING = 54;

  const positions = [];
  const uvs = [];
  const indices = [];

  const R_bot = PAN.bottomRadius;
  const R_mid = PAN.lowerWallTopR;
  const R_top = PAN.outerRadiusTop;
  const H = PAN.height;
  const wallT = PAN.wallThickness;
  const floorT = PAN.floorThickness;

  function sampleProfile(theta, sIdx) {
    const outBlock = outerButtressPulse(theta);
    const inRib = innerRibPulse(theta);
    const rChord = rightChordFactor(theta);
    const spNotch = spoutNotchFactor(theta);

    const topY = H - spNotch * 0.014;
    const chordPull = rChord * 0.015;
    const rTopOuter = R_top - chordPull;
    const rTopInner = rTopOuter - wallT - 0.006;

    const outerStepY = PAN.outerValleyDropY * (1 - outBlock) + PAN.outerButtressDropY * outBlock;
    const outerUpperR = rTopOuter - 0.007 + outBlock * PAN.outerButtressOut;
    const innerMidY = 0.058;
    const innerLowerR = R_bot - 0.007;

    // 盆底内表面 6 道放射状加强筋（图1盆底可见清晰放射筋）
    const floorSpoke = Math.pow(Math.max(0, Math.cos(6 * theta)), 9);

    const pts = [];

    // 0..4 外底面
    const botStops = [0.001, 0.055, 0.115, R_bot - 0.012, R_bot - 0.003];
    const botYs = [0, 0, 0, 0.0005, 0.004];
    for (let k = 0; k < 5; k++) pts.push([botStops[k], botYs[k]]);

    // 5..11 下段斜壁
    for (let k = 1; k <= 7; k++) {
      const f = k / 7;
      const y = 0.004 + (outerStepY - 0.008 - 0.004) * f;
      const r = R_bot + (R_mid - R_bot) * f;
      pts.push([r, y]);
    }

    // 12..15 外壁阶梯外扩折角
    const stepR0 = R_mid + 0.001;
    const stepR1 = outerUpperR - 0.004;
    pts.push([stepR0 + (stepR1 - stepR0) * 0.25, outerStepY - 0.004]);
    pts.push([stepR0 + (stepR1 - stepR0) * 0.68, outerStepY]);
    pts.push([stepR1, outerStepY + 0.004]);
    pts.push([outerUpperR - 0.0015, outerStepY + 0.010]);

    // 16..23 上段外壁（带凹凸加强凸块，接近顶部卷边平滑汇入）
    const upperStartY = outerStepY + 0.010;
    const upperEndY = topY - 0.012;
    for (let k = 1; k <= 8; k++) {
      const f = k / 8;
      const y = upperStartY + (upperEndY - upperStartY) * f;
      const ribFadeTop = 1 - smoothstep(0.78, 1.0, f);
      const r = (rTopOuter - 0.007) + outBlock * PAN.outerButtressOut * ribFadeTop + f * 0.008;
      pts.push([r, y]);
    }

    // 24..31 顶部圆润厚卷边唇沿
    const rimOuterR = rTopOuter + 0.006;
    const rimCenterR = (rimOuterR + rTopInner) * 0.5;
    const rimHalfW = (rimOuterR - rTopInner) * 0.5;
    const rimBaseY = topY - 0.009;
    const rimTopY = topY;
    const rimAngles = [-0.22, 0.16, 0.56, 1.02, 1.56, 2.14, 2.64, 3.04];
    for (const a of rimAngles) {
      const r = rimCenterR + Math.cos(a) * rimHalfW;
      const y = rimBaseY + Math.sin(a) * (rimTopY - rimBaseY);
      pts.push([r, y]);
    }

    // 32..39 上段内壁（含圆润竖向内肋）
    const inStartY = topY - 0.012;
    const inEndY = innerMidY + 0.008;
    for (let k = 1; k <= 8; k++) {
      const f = k / 8;
      const y = inStartY + (inEndY - inStartY) * f;
      const ribFade = smoothstep(0.0, 0.16, f) * (1 - smoothstep(0.86, 1.0, f));
      const baseR = rTopInner - f * 0.010;
      const r = baseR - inRib * PAN.innerRibDepth * ribFade;
      pts.push([r, y]);
    }

    // 40..43 内壁中段平滑台阶
    pts.push([rTopInner - 0.012, innerMidY + 0.002]);
    pts.push([rTopInner - 0.020, innerMidY - 0.002]);
    pts.push([rTopInner - 0.026, innerMidY - 0.008]);
    pts.push([R_mid - wallT - 0.005, innerMidY - 0.014]);

    // 44..48 下段内壁到内底圆角
    const lowInStartR = R_mid - wallT - 0.006;
    const lowInEndR = innerLowerR;
    pts.push([lowInStartR - 0.006, 0.033]);
    pts.push([lowInStartR - 0.013, 0.021]);
    pts.push([lowInEndR + 0.007, 0.013]);
    pts.push([lowInEndR - 0.003, floorT + 0.002]);
    pts.push([lowInEndR - 0.014, floorT]);

    // 49..53 内底面（6道放射状浅凸筋）
    const floorStops = [0.128, 0.095, 0.062, 0.032, 0.001];
    for (const r of floorStops) {
      const radialBand = smoothstep(0.036, 0.052, r) * (1 - smoothstep(0.118, 0.135, r));
      const y = floorT + floorSpoke * radialBand * 0.0036;
      pts.push([r, y]);
    }

    return pts[sIdx];
  }

  for (let it = 0; it <= N_THETA; it++) {
    const u = it / N_THETA;
    const theta = u * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    for (let is = 0; is < N_RING; is++) {
      const [r, y] = sampleProfile(theta, is);
      positions.push(r * cosT, y, r * sinT);
      uvs.push(u * 4, is / (N_RING - 1));
    }
  }

  // 右手外法线缠绕顺序：dProfile × dTheta 朝向实体外侧
  for (let it = 0; it < N_THETA; it++) {
    const rowA = it * N_RING;
    const rowB = (it + 1) * N_RING;
    for (let is = 0; is < N_RING - 1; is++) {
      const a = rowA + is;
      const b = rowB + is;
      const c = rowB + is + 1;
      const d = rowA + is + 1;
      indices.push(a, c, b, a, d, c);
    }
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// 左侧（-X）向下弯嘴导流口：从盆沿导流豁口顺畅探出，前段轻斜，末端折弯约 82° 向下
function createSpoutGroup(material) {
  const group = new T.Group();
  group.name = '弯嘴导流口';

  const spine = new T.CatmullRomCurve3([
    new T.Vector3(-0.204, 0.123, 0),
    new T.Vector3(-0.228, 0.119, 0),
    new T.Vector3(-0.268, 0.113, 0),
    new T.Vector3(-0.304, 0.107, 0),
    new T.Vector3(-0.320, 0.097, 0),
    new T.Vector3(-0.325, 0.082, 0),
    new T.Vector3(-0.326, PAN.spoutDropY, 0),
  ], false, 'centripetal', 0.45);

  const N_LEN = 42;
  const N_PROF = 26;
  const positions = [];
  const uvs = [];
  const indices = [];
  const side = new T.Vector3(0, 0, 1);

  for (let i = 0; i <= N_LEN; i++) {
    const t = i / N_LEN;
    const p = spine.getPoint(t);
    const tangent = spine.getTangent(t).normalize();
    const normal = new T.Vector3().crossVectors(side, tangent).normalize();
    if (normal.y < -0.2 && t < 0.6) normal.negate();

    const wHalf = (PAN.spoutWidth * 0.5) * (1.10 - 0.28 * t);
    const hHalf = (PAN.spoutHeight * 0.5) * (1.06 - 0.24 * t);

    for (let j = 0; j <= N_PROF; j++) {
      const a = (j / N_PROF) * Math.PI * 2;
      const cz = Math.cos(a);
      const sy = Math.sin(a);
      const flatTop = sy > 0 ? Math.pow(sy, 0.80) : -Math.pow(-sy, 0.92);
      const localZ = cz * wHalf;
      const localN = flatTop * hHalf;
      positions.push(p.x + normal.x * localN, p.y + normal.y * localN, p.z + localZ);
      uvs.push(t * 2, j / N_PROF);
    }
  }

  const stride = N_PROF + 1;
  for (let i = 0; i < N_LEN; i++) {
    for (let j = 0; j < N_PROF; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + j + 1;
      const d = i * stride + j + 1;
      indices.push(a, c, b, a, d, c);
    }
  }

  // 末端空心管口内凹壁
  const tipPos = spine.getPoint(1);
  const tipTan = spine.getTangent(1).normalize();
  const tipNorm = new T.Vector3().crossVectors(side, tipTan).normalize();
  const tipStartIdx = positions.length / 3;
  const wEnd = (PAN.spoutWidth * 0.5) * 0.82;
  const hEnd = (PAN.spoutHeight * 0.5) * 0.82;
  const innerScale = 0.64;

  const rings = [
    { scale: 1.0, inset: 0.0 },
    { scale: innerScale, inset: -0.002 },
    { scale: innerScale * 0.92, inset: -0.032 },
  ];
  for (const ring of rings) {
    for (let j = 0; j <= N_PROF; j++) {
      const a = (j / N_PROF) * Math.PI * 2;
      const cz = Math.cos(a);
      const sy = Math.sin(a);
      const flatTop = sy > 0 ? Math.pow(sy, 0.80) : -Math.pow(-sy, 0.92);
      const localZ = cz * wEnd * ring.scale;
      const localN = flatTop * hEnd * ring.scale;
      positions.push(
        tipPos.x + tipNorm.x * localN + tipTan.x * ring.inset,
        tipPos.y + tipNorm.y * localN + tipTan.y * ring.inset,
        tipPos.z + localZ + tipTan.z * ring.inset,
      );
      uvs.push(1, j / N_PROF);
    }
  }
  for (let r = 0; r < rings.length - 1; r++) {
    const baseA = tipStartIdx + r * stride;
    const baseB = tipStartIdx + (r + 1) * stride;
    for (let j = 0; j < N_PROF; j++) {
      const a = baseA + j;
      const b = baseB + j;
      const c = baseB + j + 1;
      const d = baseA + j + 1;
      indices.push(a, c, b, a, d, c);
    }
  }
  const centerIdx = positions.length / 3;
  positions.push(
    tipPos.x - tipTan.x * 0.032,
    tipPos.y - tipTan.y * 0.032,
    tipPos.z - tipTan.z * 0.032,
  );
  uvs.push(0.5, 0.5);
  const deepRing = tipStartIdx + 2 * stride;
  for (let j = 0; j < N_PROF; j++) {
    indices.push(deepRing + j, centerIdx, deepRing + j + 1);
  }

  const spoutGeo = new T.BufferGeometry();
  spoutGeo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  spoutGeo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  spoutGeo.setIndex(indices);
  spoutGeo.computeVertexNormals();

  const spoutMesh = new T.Mesh(spoutGeo, material);
  spoutMesh.name = '弯嘴导流管';
  spoutMesh.castShadow = true;
  spoutMesh.receiveShadow = true;
  group.add(spoutMesh);

  // 导流嘴下方紧凑过渡加强肋（隐藏在嘴下与盆壁衔接处，不露出突兀顶块）
  const gussetShape = new T.Shape();
  gussetShape.moveTo(-0.210, 0.118);
  gussetShape.lineTo(-0.278, 0.114);
  gussetShape.lineTo(-0.270, 0.102);
  gussetShape.quadraticCurveTo(-0.232, 0.095, -0.210, 0.088);
  gussetShape.closePath();

  const gussetGeo = new T.ExtrudeGeometry(gussetShape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.0035,
    bevelSegments: 4,
    curveSegments: 16,
  });
  gussetGeo.translate(0, 0, -0.008);
  const gusset = new T.Mesh(gussetGeo, material);
  gusset.name = '导流嘴底加强筋';
  gusset.castShadow = true;
  gusset.receiveShadow = true;
  group.add(gusset);

  return group;
}

// 左侧双耳环抱提手（参考图1：修长圆润的环状双耳紧贴导流嘴两侧，流畅融入上沿）
function createEarHandlesGroup(material) {
  const group = new T.Group();
  group.name = '导流口双耳提手';

  const outerW = PAN.earSpanWidth * 0.5;
  const reach = PAN.earProtrusion;
  const shape = new T.Shape();
  shape.moveTo(-0.014, -outerW);
  shape.quadraticCurveTo(reach * 0.55, -outerW * 0.94, reach * 0.92, -outerW * 0.52);
  shape.quadraticCurveTo(reach * 1.04, 0, reach * 0.92, outerW * 0.52);
  shape.quadraticCurveTo(reach * 0.55, outerW * 0.94, -0.014, outerW);
  shape.closePath();

  // 修长流畅的圆弧形指孔（与图1比例一致）
  const hole = new T.Path();
  const hx0 = 0.005;
  const hx1 = reach - 0.012;
  const hz = outerW * 0.56;
  const r = 0.009;
  hole.moveTo(hx0 + r, -hz);
  hole.lineTo(hx1 - r, -hz * 0.82);
  hole.quadraticCurveTo(hx1, -hz * 0.72, hx1, -hz * 0.32);
  hole.lineTo(hx1, hz * 0.32);
  hole.quadraticCurveTo(hx1, hz * 0.72, hx1 - r, hz * 0.82);
  hole.lineTo(hx0 + r, hz);
  hole.quadraticCurveTo(hx0, hz, hx0, hz - r);
  hole.lineTo(hx0, -hz + r);
  hole.quadraticCurveTo(hx0, -hz, hx0 + r, -hz);
  shape.holes.push(hole);

  const handleGeo = new T.ExtrudeGeometry(shape, {
    depth: 0.0095,
    bevelEnabled: true,
    bevelThickness: 0.0042,
    bevelSize: 0.004,
    bevelSegments: 5,
    curveSegments: 24,
  });
  handleGeo.rotateX(-Math.PI / 2);
  handleGeo.translate(0, -0.00475, 0);

  for (const sign of [-1, 1]) {
    const theta = Math.PI + sign * PAN.earAngleOffset;
    const pivot = new T.Group();
    pivot.name = sign > 0 ? '前左耳提手' : '后左耳提手';
    const rAttach = PAN.outerRadiusTop - 0.005;
    pivot.position.set(Math.cos(theta) * rAttach, PAN.height - 0.014, Math.sin(theta) * rAttach);
    pivot.rotation.y = -theta;
    pivot.rotation.z = -PAN.earTiltDown;

    const mesh = new T.Mesh(handleGeo, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    pivot.add(mesh);
    group.add(pivot);
  }

  return group;
}

// 右侧（+X）一体化平齐宽翼缘提手：顶面与盆沿平齐（y = PAN.height），无突兀台阶
function createRightFlangeHandle(material) {
  const group = new T.Group();
  group.name = '右侧宽翼提手';

  const halfZ = PAN.rightFlangeSpanZ * 0.5;
  const xInner = PAN.outerRadiusTop - 0.036;
  const xOuter = PAN.outerRadiusTop + PAN.rightFlangeOut;

  const shape = new T.Shape();
  shape.moveTo(xInner, -halfZ);
  shape.quadraticCurveTo(xOuter - 0.010, -halfZ * 0.94, xOuter, -halfZ * 0.62);
  shape.lineTo(xOuter, halfZ * 0.62);
  shape.quadraticCurveTo(xOuter - 0.010, halfZ * 0.94, xInner, halfZ);
  shape.quadraticCurveTo(xInner + 0.010, 0, xInner, -halfZ);
  shape.closePath();

  const sx = xOuter - 0.021;
  const sw = PAN.rightSlotWidthX * 0.5;
  const sh = PAN.rightSlotLengthZ * 0.5;
  const sr = sw * 0.92;
  const hole = new T.Path();
  hole.moveTo(sx - sw, -sh + sr);
  hole.quadraticCurveTo(sx - sw, -sh, sx, -sh);
  hole.quadraticCurveTo(sx + sw, -sh, sx + sw, -sh + sr);
  hole.lineTo(sx + sw, sh - sr);
  hole.quadraticCurveTo(sx + sw, sh, sx, sh);
  hole.quadraticCurveTo(sx - sw, sh, sx - sw, sh - sr);
  hole.closePath();
  shape.holes.push(hole);

  const depth = 0.011;
  const bevelT = 0.0042;
  const flangeGeo = new T.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevelT,
    bevelSize: 0.004,
    bevelSegments: 5,
    curveSegments: 24,
  });
  // ExtrudeGeometry 沿 +Z，rotateX(-PI/2) 后范围是 y ∈ [-bevelT, depth + bevelT]
  // 平移使顶面严格平齐于 y = PAN.height - 0.001（无缝衔接卷边唇沿）
  flangeGeo.rotateX(-Math.PI / 2);
  flangeGeo.translate(0, PAN.height - 0.001 - (depth + bevelT), 0);

  const flange = new T.Mesh(flangeGeo, material);
  flange.name = '右侧提手翼板';
  flange.castShadow = true;
  flange.receiveShadow = true;
  group.add(flange);

  return group;
}

export function buildDrainPan(materials) {
  const pan = new T.Group();
  pan.name = '塑料接液盆';

  const shell = new T.Mesh(createBasinShellGeometry(), materials.panHdpe);
  shell.name = '接液盆加强筋主体';
  shell.castShadow = true;
  shell.receiveShadow = true;
  pan.add(shell);

  pan.add(createSpoutGroup(materials.panHdpe));
  pan.add(createEarHandlesGroup(materials.panHdpe));
  pan.add(createRightFlangeHandle(materials.panHdpe));

  return pan;
}

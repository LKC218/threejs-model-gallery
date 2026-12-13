import * as T from 'three';
import { HOSE } from './specs.js';

// 构建自然盘绕、无自交且平稳贴地的新能源冷却液透明编织排放管中心线
export function createHoseCurve() {
  const r = HOSE.outerRadius; // 0.0095m
  const groundY = r;

  const pts = [
    // 排液尾端（位于右后侧地面，顺切向自然伸出）
    new T.Vector3(0.105, groundY, -0.098),
    new T.Vector3(0.132, groundY, -0.040),
    new T.Vector3(0.126, groundY, 0.038),
    new T.Vector3(0.082, groundY, 0.102),
    new T.Vector3(0.008, groundY, 0.124),
    new T.Vector3(-0.070, groundY, 0.102),
    new T.Vector3(-0.118, groundY, 0.044),
    new T.Vector3(-0.120, groundY, -0.034),
    new T.Vector3(-0.080, groundY, -0.098),
    new T.Vector3(-0.010, groundY, -0.116),
    // 第二圈向内收缩（径向间距约 30mm > 19mm 管径，绝无穿插）
    new T.Vector3(0.056, groundY, -0.092),
    new T.Vector3(0.094, groundY, -0.036),
    new T.Vector3(0.090, groundY, 0.032),
    new T.Vector3(0.052, groundY, 0.080),
    // 平缓抬升，从第一圈外侧管段上方自然跨过（中心高度 0.032m，净距 > 3mm）
    new T.Vector3(-0.012, 0.022, 0.098),
    new T.Vector3(-0.068, 0.0315, 0.108),
    new T.Vector3(-0.116, 0.022, 0.118),
    // 接头接入段（水平稳定向前左引出，中心高 0.0165m 贴合 31mm 外径 VDA 接头自然着地）
    new T.Vector3(-0.148, 0.0165, 0.126),
  ];

  return new T.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
}

// 不锈钢蜗杆喉箍（沿局部 +Y 轴分布，蜗杆座在局部 +X 朝上方）
function makeWormClamp(radius, materials, name = '不锈钢喉箍') {
  const g = new T.Group();
  g.name = name;

  const bandWidth = 0.0095;
  const band = new T.Mesh(
    new T.CylinderGeometry(radius + 0.0012, radius + 0.0012, bandWidth, 28, 1, true),
    materials.stainless,
  );
  band.castShadow = true;
  band.receiveShadow = true;
  g.add(band);

  const bandSolid = new T.Mesh(
    new T.TorusGeometry(radius + 0.0007, 0.0011, 8, 28),
    materials.stainless,
  );
  bandSolid.rotation.x = Math.PI / 2;
  const bandTop = bandSolid.clone();
  bandTop.position.y = bandWidth * 0.44;
  const bandBot = bandSolid.clone();
  bandBot.position.y = -bandWidth * 0.44;
  g.add(bandTop, bandBot);

  const housing = new T.Mesh(
    new T.BoxGeometry(0.0075, 0.0085, 0.014),
    materials.stainless,
  );
  housing.position.set(radius + 0.0038, 0, 0);
  housing.castShadow = true;
  g.add(housing);

  const screw = new T.Mesh(
    new T.CylinderGeometry(0.0032, 0.0032, 0.0065, 6),
    materials.couplerMetal,
  );
  screw.rotation.x = Math.PI / 2;
  screw.position.set(radius + 0.0044, 0, 0.0095);
  screw.castShadow = true;
  g.add(screw);

  return g;
}

// 黄铜六角螺母 + 滚花镀镍快插母头 + 不锈钢球阀 + 蓝色硅胶过渡套管 + 原厂 VDA 快插头
function makeEvLeadAssembly(materials) {
  const g = new T.Group();
  g.name = '新能源快插排放接头总成';

  const rTube = HOSE.outerRadius;
  const addCyl = (rt, rb, h, seg, mat, y, name) => {
    const m = new T.Mesh(new T.CylinderGeometry(rt, rb, h, seg), mat);
    m.position.y = y;
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };

  // 1. 管内黄铜宝塔接头 + 外部不锈钢喉箍
  addCyl(0.0066, 0.0062, 0.022, 20, materials.brass, -0.011, '黄铜宝塔嘴');
  for (const by of [-0.006, -0.012, -0.018]) {
    const barb = new T.Mesh(new T.TorusGeometry(0.0067, 0.0008, 8, 20), materials.brass);
    barb.rotation.x = Math.PI / 2;
    barb.position.y = by;
    g.add(barb);
  }
  const clamp1 = makeWormClamp(rTube, materials, '软管端不锈钢喉箍');
  clamp1.position.y = -0.011;
  g.add(clamp1);

  // 2. 黄铜六角锁紧螺母
  addCyl(0.0115, 0.0115, 0.011, 6, materials.brass, 0.0055, '黄铜六角螺母');

  // 3. 滚花镀镍快速接头母头（参考 排放管_编织软管快接头.jpg）
  addCyl(0.0128, 0.0118, 0.012, 24, materials.couplerMetal, 0.017, '快接头主体后段');
  addCyl(0.0144, 0.0144, 0.013, 32, materials.couplerKnurl, 0.0295, '快接头滚花锁套');
  addCyl(0.0148, 0.0148, 0.003, 32, materials.couplerMetal, 0.0375, '快接头限位凸环');
  addCyl(0.0132, 0.0138, 0.010, 28, materials.couplerMetal, 0.044, '快接头前导套');

  // 4. 快插对接公头 + 迷你不锈钢球阀（参考 排放管_新能源快插球阀套装.jpg）
  addCyl(0.0086, 0.0092, 0.008, 24, materials.stainless, 0.052, '快插对接颈');
  addCyl(0.0112, 0.0112, 0.008, 6, materials.brass, 0.060, '球阀连接六角');

  const valveBody = new T.Mesh(new T.BoxGeometry(0.019, 0.026, 0.019), materials.stainless);
  valveBody.position.y = 0.077;
  valveBody.name = '不锈钢截止球阀体';
  valveBody.castShadow = true;
  valveBody.receiveShadow = true;
  g.add(valveBody);

  // 阀杆与正上方（+X）T 型黑色包胶开关手柄
  const stem = new T.Mesh(new T.CylinderGeometry(0.0042, 0.0042, 0.009, 16), materials.brass);
  stem.rotation.z = Math.PI / 2;
  stem.position.set(0.013, 0.077, 0);
  g.add(stem);

  const lever = new T.Group();
  lever.name = '球阀手控开关';
  lever.position.set(0.018, 0.077, 0);
  const leverHub = new T.Mesh(new T.CylinderGeometry(0.0052, 0.0052, 0.005, 16), materials.darkPolymer);
  leverHub.rotation.z = Math.PI / 2;
  lever.add(leverHub);
  const leverArm = new T.Mesh(new T.BoxGeometry(0.0048, 0.028, 0.0085), materials.darkPolymer);
  leverArm.position.set(0.001, 0.011, 0);
  leverArm.castShadow = true;
  lever.add(leverArm);
  g.add(lever);

  // 5. 黄铜过渡六角 + 蓝色耐压硅胶过渡套管（带 EV 标识） + 双不锈钢喉箍
  addCyl(0.0112, 0.0112, 0.009, 6, materials.brass, 0.0945, '硅胶管端黄铜六角');
  const sleeve = addCyl(0.0124, 0.0124, 0.056, 28, materials.blueSilicone, 0.127, '蓝色硅胶过渡套管');
  sleeve.rotation.y = Math.PI * 0.5;

  const clamp2 = makeWormClamp(0.0124, materials, '硅胶管后喉箍');
  clamp2.position.y = 0.106;
  const clamp3 = makeWormClamp(0.0124, materials, '硅胶管前喉箍');
  clamp3.position.y = 0.148;
  g.add(clamp2, clamp3);

  // 6. 末端原厂黑色 PA66-GF30 VDA 快速插拔接头 + 绿色安全锁止卡扣
  addCyl(0.0136, 0.0124, 0.010, 24, materials.darkPolymer, 0.160, 'VDA快插接头尾座');
  addCyl(0.0155, 0.0155, 0.020, 28, materials.darkPolymer, 0.175, 'VDA快插锁止壳体');
  const clip = new T.Mesh(new T.TorusGeometry(0.0152, 0.0022, 10, 24, Math.PI * 1.45), materials.lockClip);
  clip.rotation.x = Math.PI / 2;
  clip.rotation.z = -0.35;
  clip.position.y = 0.175;
  clip.name = 'VDA绿色安全锁扣';
  clip.castShadow = true;
  g.add(clip);

  addCyl(0.0144, 0.0152, 0.006, 28, materials.darkPolymer, 0.188, 'VDA接头前唇');
  const bore = new T.Mesh(new T.CylinderGeometry(0.0102, 0.0102, 0.004, 24), materials.rubberSeal);
  bore.position.y = 0.1895;
  bore.name = 'VDA快插内密封孔';
  g.add(bore);

  return g;
}

// 排液尾端：不锈钢喉箍 + 黄铜六角接头 + 配重排液嘴
function makeDischargeEnd(materials) {
  const g = new T.Group();
  g.name = '排液尾端配重嘴';

  const clamp = makeWormClamp(HOSE.outerRadius, materials, '尾端不锈钢喉箍');
  clamp.position.y = -0.010;
  g.add(clamp);

  const hex = new T.Mesh(new T.CylinderGeometry(0.0112, 0.0112, 0.010, 6), materials.brass);
  hex.position.y = 0.005;
  hex.castShadow = true;
  g.add(hex);

  const nozzle = new T.Mesh(new T.CylinderGeometry(0.0086, 0.0102, 0.020, 24), materials.couplerMetal);
  nozzle.position.y = 0.020;
  nozzle.castShadow = true;
  nozzle.receiveShadow = true;
  g.add(nozzle);

  const tipRing = new T.Mesh(new T.TorusGeometry(0.0082, 0.0012, 8, 24), materials.couplerMetal);
  tipRing.rotation.x = Math.PI / 2;
  tipRing.position.y = 0.030;
  g.add(tipRing);

  const bore = new T.Mesh(new T.CylinderGeometry(0.0064, 0.0064, 0.004, 20), materials.rubberSeal);
  bore.position.y = 0.0295;
  g.add(bore);

  return g;
}

// 严格右手正交基对齐：局部 +Y 沿切向 tangent，局部 +X 朝世界正上方（det = +1）
function attachAtCurveEnd(part, curve, t, flipTangent) {
  const pos = curve.getPoint(t);
  const tangent = curve.getTangent(t).normalize();
  if (flipTangent) tangent.negate();

  // 水平投射使接头主体平稳贴地展开（避免向下倾斜刺入地面）
  const axisY = new T.Vector3(tangent.x, Math.max(0, tangent.y * 0.15), tangent.z).normalize();
  const worldUp = new T.Vector3(0, 1, 0);
  // localZ = worldUp × axisY；localX = axisY × localZ（验证：localX × axisY = localZ，严格右手系 det=+1，且 localX.y > 0）
  const localZ = new T.Vector3().crossVectors(worldUp, axisY);
  if (localZ.lengthSq() < 1e-5) localZ.set(0, 0, 1);
  else localZ.normalize();
  const localX = new T.Vector3().crossVectors(axisY, localZ).normalize();

  const basis = new T.Matrix4().makeBasis(localX, axisY, localZ);
  part.position.copy(pos);
  part.quaternion.setFromRotationMatrix(basis);
}

export function buildDrainHose(materials) {
  const group = new T.Group();
  group.name = '冷却液排放管';

  const curve = createHoseCurve();

  const outerGeo = new T.TubeGeometry(curve, 160, HOSE.outerRadius, 24, false);
  const outerTube = new T.Mesh(outerGeo, materials.hoseOuter);
  outerTube.name = '透明编织PVC软管外壁';
  outerTube.castShadow = true;
  outerTube.receiveShadow = true;
  outerTube.renderOrder = 2;

  const innerGeo = new T.TubeGeometry(curve, 160, HOSE.innerRadius, 18, false);
  const innerTube = new T.Mesh(innerGeo, materials.hoseInner);
  innerTube.name = '软管内腔壁';
  innerTube.renderOrder = 1;

  group.add(innerTube, outerTube);

  const leadAssembly = makeEvLeadAssembly(materials);
  attachAtCurveEnd(leadAssembly, curve, 1, false);
  group.add(leadAssembly);

  const dischargeEnd = makeDischargeEnd(materials);
  attachAtCurveEnd(dischargeEnd, curve, 0, true);
  group.add(dischargeEnd);

  // 精确测量并修正整体落地偏移，确保整个排放管组平稳贴合 y = 0
  group.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(group);
  if (Number.isFinite(box.min.y)) {
    group.position.y -= box.min.y;
  }

  return group;
}

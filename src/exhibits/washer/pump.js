import * as T from 'three';
import { ENVELOPE_MM, MM } from './specs.js';

function scaleExtrudeUvs(geo, factor = 22) {
  const uv = geo.getAttribute('uv');
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * factor, uv.getY(i) * factor);
  }
  uv.needsUpdate = true;
  return geo;
}

function roundedRectShape(x, y, w, h, r) {
  const s = new T.Shape();
  const rr = Math.min(r, w * 0.48, h * 0.48);
  s.moveTo(x + rr, y);
  s.lineTo(x + w - rr, y);
  s.quadraticCurveTo(x + w, y, x + w, y + rr);
  s.lineTo(x + w, y + h - rr);
  s.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  s.lineTo(x + rr, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - rr);
  s.lineTo(x, y + rr);
  s.quadraticCurveTo(x, y, x + rr, y);
  return s;
}

function roundedRectPath(x, y, w, h, r) {
  const p = new T.Path();
  const rr = Math.min(r, w * 0.48, h * 0.48);
  p.moveTo(x + rr, y);
  p.lineTo(x + w - rr, y);
  p.quadraticCurveTo(x + w, y, x + w, y + rr);
  p.lineTo(x + w, y + h - rr);
  p.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  p.lineTo(x + rr, y + h);
  p.quadraticCurveTo(x, y + h, x, y + h - rr);
  p.lineTo(x, y + rr);
  p.quadraticCurveTo(x, y, x + rr, y);
  return p;
}

// 1. 洗涤泵主体车削轮廓（一次 LatheGeometry 成形：涡壳超声焊阶 -> 过渡颈 -> 三道防滑环筋 -> 微锥电机筒 -> 顶肩）
function buildPumpLatheBody(mats) {
  // 局部 y 对应世界 y（mm）：底面 y = -102.0 mm，顶肩 y = -28.0 mm
  const profileMm = [
    [0.0, -102.0],
    [15.8, -102.0],
    [17.6, -101.2],
    [18.4, -100.2], // 超声焊底凸阶（对应 B02）
    [18.4, -98.8],
    [17.8, -98.2],
    [17.8, -86.2],  // 涡壳主体 Ø35.6mm
    [17.1, -84.6],
    [15.6, -83.6],  // 涡壳收肩
    [15.3, -81.0],
    [14.9, -78.5],  // 下段过渡颈
    // 第 1 道防滑加强环筋（对应 B02）
    [15.1, -76.4],
    [16.6, -75.0],
    [16.8, -74.0],
    [16.4, -73.0],
    [15.0, -71.8],
    // 第 2 道防滑加强环筋
    [15.0, -69.5],
    [16.6, -68.1],
    [16.8, -67.1],
    [16.4, -66.1],
    [15.0, -64.9],
    // 第 3 道防滑加强环筋
    [15.0, -62.6],
    [16.6, -61.2],
    [16.8, -60.2],
    [16.4, -59.2],
    [15.1, -57.9],
    // 模具分型细沟槽（对应 B02 环筋上方清晰合模线）
    [14.4, -56.2],
    [14.4, -55.4],
    [15.35, -54.5], // 上部微锥光滑电机筒（Ø30.7mm -> Ø29.6mm）
    [15.15, -42.0],
    [14.85, -31.0],
    [14.1, -29.2],  // 顶肩倒角
    [12.8, -28.0],
    [0.0, -28.0],
  ];

  const pts = profileMm.map(([r, y]) => new T.Vector2(r * MM, y * MM));
  const geo = new T.LatheGeometry(pts, 32);
  const mesh = new T.Mesh(geo, mats.pumpPa66);
  mesh.name = 'Pump_MotorBarrel';
  mesh.userData.manualRole = 'pump';
  return mesh;
}

// 2. 电机筒外侧浅灰激光打标（面向 -X，对应 B01 工艺细节）
function buildPumpLaserDecal(mats) {
  // CylinderGeometry 默认 theta=0 朝向 +Z，-X 位于 theta = -PI/2 (或 3*PI/2)
  const arcLen = Math.PI * 0.44;
  const thetaStart = Math.PI * 1.5 - arcLen * 0.5;
  const geo = new T.CylinderGeometry(14.98 * MM, 15.26 * MM, 15.5 * MM, 18, 1, true, thetaStart, arcLen);
  const mesh = new T.Mesh(geo, mats.pumpLaserMark);
  mesh.name = 'Pump_LaserMarking';
  mesh.position.y = -42.5 * MM;
  mesh.userData.isDecal = true;
  mesh.userData.manualRole = 'pump';
  return mesh;
}

// 3. 顶部一体成型 2 针矩形防呆插座围框（17 × 22 × 18 mm，无紫色线束插头，内含 2 片金属公插片）
function buildConnectorSocket(mats) {
  const g = new T.Group();
  g.name = 'Pump_ConnectorSocket';
  const { socketW, socketL, socketH, yBarrelTop } = ENVELOPE_MM.pump; // 17, 22, 18, -28
  const wall = 2.15;

  // 在 XZ 平面（Shape (x, -z) -> rotateX(-PI/2) 向上挤出 +Y）：
  // X 宽 17mm，Z 长 22mm（让 22mm 宽面面向 -X 观察者，与 A01 / B01 / B03 完全一致）
  const outer = roundedRectShape(-socketW * 0.5 * MM, -socketL * 0.5 * MM, socketW * MM, socketL * MM, 2.6 * MM);
  const inner = roundedRectPath(
    -(socketW * 0.5 - wall) * MM,
    -(socketL * 0.5 - wall) * MM,
    (socketW - wall * 2) * MM,
    (socketL - wall * 2) * MM,
    1.5 * MM,
  );
  outer.holes.push(inner);

  const shroudGeo = scaleExtrudeUvs(new T.ExtrudeGeometry(outer, {
    depth: (socketH - 0.5) * MM,
    bevelEnabled: true,
    bevelThickness: 0.4 * MM,
    bevelSize: 0.32 * MM,
    bevelSegments: 1,
    curveSegments: 10,
  }), 26);
  shroudGeo.rotateX(-Math.PI / 2);
  shroudGeo.translate(0, (yBarrelTop - 0.4) * MM, 0);

  const shroud = new T.Mesh(shroudGeo, mats.pumpPa66);
  shroud.name = 'Connector_Shroud';
  shroud.userData.manualRole = 'pump';
  g.add(shroud);

  // 插座内腔深底面
  const floor = new T.Mesh(
    new T.BoxGeometry((socketW - wall * 1.9) * MM, 2.0 * MM, (socketL - wall * 1.9) * MM),
    mats.darkCavity,
  );
  floor.name = 'Connector_InnerFloor';
  floor.position.y = (yBarrelTop + 1.4) * MM;
  floor.userData.manualRole = 'seal';
  g.add(floor);

  // 外侧 (-X) 2 条防呆导向立筋 + 中央锁扣凸台（A01 / B02 / B03 顶部特征清晰可见）
  for (const zOff of [-5.2, 5.2]) {
    const rail = new T.Mesh(new T.BoxGeometry(1.5 * MM, (socketH - 1.5) * MM, 1.8 * MM), mats.pumpPa66);
    rail.position.set(-(socketW * 0.5 + 0.55) * MM, (yBarrelTop + socketH * 0.5 - 0.3) * MM, zOff * MM);
    rail.userData.manualRole = 'pump';
    g.add(rail);
  }
  const latch = new T.Mesh(new T.BoxGeometry(1.8 * MM, 3.6 * MM, 5.2 * MM), mats.pumpPa66);
  latch.name = 'Connector_LockLug';
  latch.position.set(-(socketW * 0.5 + 0.75) * MM, (yBarrelTop + socketH - 5.2) * MM, 0);
  latch.userData.manualRole = 'pump';
  g.add(latch);

  // 内侧 (+X) 居中防呆纵肋
  const backKey = new T.Mesh(new T.BoxGeometry(1.4 * MM, (socketH - 1.8) * MM, 3.4 * MM), mats.pumpPa66);
  backKey.position.set((socketW * 0.5 + 0.45) * MM, (yBarrelTop + socketH * 0.5 - 0.3) * MM, 0);
  backKey.userData.manualRole = 'pump';
  g.add(backKey);

  // 插座腔内 2 片微细节金属公插片（仅露空框插片，绝不插紫色母端插头）
  const pinGeo = new T.BoxGeometry(0.85 * MM, 11.2 * MM, 2.8 * MM);
  for (const [idx, zOff] of [[1, -3.4], [2, 3.4]]) {
    const pin = new T.Mesh(pinGeo, mats.terminalMetal);
    pin.name = `Connector_TerminalPin_${idx}`;
    pin.position.set(0, (yBarrelTop + 7.4) * MM, zOff * MM);
    pin.userData.manualRole = 'seal';
    g.add(pin);
  }

  return g;
}

// 4. 内侧 (+X) EPDM 橡胶进水密封圈（紧密衔接泵体涡壳与壶腔内壁 x = -2mm）
function buildInletGrommet(mats) {
  const g = new T.Group();
  g.name = 'Pump_InletGrommet';

  // 从泵中心 x = -28 到壶腔背壁 x = -2，总水平距离 26mm；涡壳外壁在 +17.8mm，胶圈跨越 x_local = +14 -> +27.5mm
  const pts = [
    [6.5, 14.0],
    [8.2, 14.0],
    [8.2, 22.8],
    [10.8, 23.6], // 橡胶密封大翻边（贴紧壶壁）
    [11.0, 26.2],
    [9.8, 27.0],
    [7.2, 27.0],
    [7.2, 29.0],
    [5.8, 29.0],
    [5.8, 14.0],
  ].map(([r, len]) => new T.Vector2(r * MM, len * MM));

  const geo = new T.LatheGeometry(pts, 20);
  geo.rotateZ(-Math.PI / 2); // Lathe +Y 映射到 +X（朝向壶腔内侧壁）
  const mesh = new T.Mesh(geo, mats.epdmRubber);
  mesh.position.y = -93.0 * MM;
  mesh.userData.manualRole = 'seal';
  g.add(mesh);

  return g;
}

// 5. 底部侧向带加强筋的斜锥倒刺单出水嘴（起点 (-28,-95,+25) -> 末端 (-38,-95,+8)）
function buildOutletNozzle(mats) {
  const g = new T.Group();
  g.name = 'Pump_OutletNozzle';

  const p = ENVELOPE_MM.pump;
  // 相对于泵中心 (-28, 0, +35) 的局部坐标
  const startLocal = new T.Vector3(
    (p.nozzleStart[0] - p.x) * MM,
    p.nozzleStart[1] * MM,
    (p.nozzleStart[2] - p.z) * MM,
  );
  const tipLocal = new T.Vector3(
    (p.nozzleTip[0] - p.x) * MM,
    p.nozzleTip[1] * MM,
    (p.nozzleTip[2] - p.z) * MM,
  );
  const dir = tipLocal.clone().sub(startLocal);
  const lenMm = dir.length() / MM; // ~19.72 mm
  dir.normalize();

  // 出水嘴车削轮廓：根部嵌入涡壳 -> 圆柱颈 -> 斜锥防脱倒刺（外径 8.8mm）-> 空心管口
  const nozzlePts = [
    [2.1, -8.0],
    [5.6, -8.0],
    [5.4, 2.5],
    [4.4, 4.2],
    [3.8, 4.8],
    [3.8, lenMm - 6.8],
    [4.4, lenMm - 6.0],  // 防脱倒刺后阶（外径 8.8mm，严格落在 8.5~9.5mm 规范内）
    [4.25, lenMm - 4.2],
    [3.25, lenMm],       // 锥尖末端
    [2.1, lenMm],
    [2.1, -8.0],
  ].map(([r, y]) => new T.Vector2(r * MM, y * MM));

  const nozzleGeo = new T.LatheGeometry(nozzlePts, 20);
  const nozzleMesh = new T.Mesh(nozzleGeo, mats.pumpPa66);
  nozzleMesh.name = 'OutletNozzle_Barb';
  nozzleMesh.userData.manualRole = 'pump';

  // 根部上方加强三角筋（对应 B02 出水嘴上方明显注塑加强肋）
  const gussetShape = new T.Shape();
  // 在 local XY 平面：+Y 沿出水嘴方向，+X 对应世界 +Y（旋转后调整）
  gussetShape.moveTo(2.5 * MM, -4.0 * MM);
  gussetShape.lineTo(10.5 * MM, -4.0 * MM);
  gussetShape.lineTo(3.6 * MM, (lenMm - 7.0) * MM);
  gussetShape.lineTo(2.5 * MM, (lenMm - 7.0) * MM);
  gussetShape.closePath();

  const gussetGeo = scaleExtrudeUvs(new T.ExtrudeGeometry(gussetShape, {
    depth: 2.6 * MM,
    bevelEnabled: true,
    bevelThickness: 0.3 * MM,
    bevelSize: 0.25 * MM,
    bevelSegments: 1,
  }), 26);
  gussetGeo.translate(0, 0, -1.3 * MM);

  // 构造正交基：localY = dir（沿出嘴方向），localX = world +Y（加强筋向上贴合涡壳）
  const localY = dir.clone();
  const localX = new T.Vector3(0, 1, 0);
  const localZ = new T.Vector3().crossVectors(localX, localY).normalize();
  const rotMat = new T.Matrix4().makeBasis(localX, localY, localZ);

  const sub = new T.Group();
  sub.position.copy(startLocal);
  sub.quaternion.setFromRotationMatrix(rotMat);
  sub.add(nozzleMesh);

  const gussetMesh = new T.Mesh(gussetGeo, mats.pumpPa66);
  gussetMesh.name = 'OutletNozzle_GussetRib';
  gussetMesh.userData.manualRole = 'pump';
  sub.add(gussetMesh);

  g.add(sub);
  return g;
}

export function buildWasherPumpMotor(mats) {
  const pumpGroup = new T.Group();
  pumpGroup.name = 'WasherPump_Motor';
  const p = ENVELOPE_MM.pump;

  // 将泵体整体平移至精确安装中心 (-28, 0, +35) mm
  pumpGroup.position.set(p.x * MM, 0, p.z * MM);

  pumpGroup.add(buildPumpLatheBody(mats));
  pumpGroup.add(buildPumpLaserDecal(mats));
  pumpGroup.add(buildConnectorSocket(mats));
  pumpGroup.add(buildInletGrommet(mats));
  pumpGroup.add(buildOutletNozzle(mats));

  pumpGroup.traverse(obj => {
    if (obj.isMesh) {
      obj.castShadow = !obj.userData.isDecal;
      obj.receiveShadow = true;
    }
  });

  return pumpGroup;
}

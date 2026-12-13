import * as T from 'three';
import { batchSubtree, batchSurfaces, block, cylinder, extrudeProfileZ, loftShieldY, loftSectionsY, mesh } from './geometry.js';
import { addDecal } from './surfaces.js';

const LEG_KEEP = new Set(['薄荷绿辅助拉板', '辅助拉板三角凹槽', '护盾主装甲壳', '护盾内机械座', '足爪底垫']);

function noCast(part) {
  part.castShadow = false;
  return part;
}

function buildFrontShield(parent, materials) {
  // 从正面描出肩角与嵌口。折线以上共面，折线以下只向内收一次。
  // 截面坐标依次为水平、竖直、正面深度、背面深度。
  const profile = [
    [-0.215, 0.440, 0.175, 0.095], [-0.135, 0.440, 0.175, 0.095],
    [-0.099, 0.332, 0.1858, 0.055], [0.099, 0.332, 0.1858, 0.055],
    [0.135, 0.440, 0.175, 0.095], [0.205, 0.440, 0.175, 0.095],
    [0.2252, -0.020, 0.221, -0.025], [0.234, -0.220, 0.241, 0.102],
    [0.175, -0.388, 0.215, 0.151], [-0.148, -0.388, 0.215, 0.151],
    [-0.211, -0.220, 0.241, 0.102], [-0.2122, -0.020, 0.221, -0.025],
  ];
  const positions = [];
  function vertex(i, back) {
    const [across, y, frontX, backX] = profile[i];
    return [back ? backX : frontX, y, -across];
  }
  const sockets = [-0.155, 0.166].map(across => Array.from({ length: 14 }, (_, i) => {
    const angle = 2 * Math.PI * i / 14;
    return new T.Vector2(across + 0.012 * Math.cos(angle), -0.170 + 0.012 * Math.sin(angle));
  }));
  function face(indices, back, holes = []) {
    const outline = indices.map(i => new T.Vector2(profile[i][0], profile[i][1]));
    const points = indices.map(i => vertex(i, back));
    for (const ring of holes) {
      for (const v of ring) points.push([0.219 - 0.1 * v.y, v.y, -v.x]);
    }
    for (const tri of T.ShapeUtils.triangulateShape(outline, holes)) {
      for (const index of back ? tri.reverse() : tri) positions.push(...points[index]);
    }
  }
  for (const back of [false, true]) {
    face([0, 1, 2, 3, 4, 5, 6, 11], back);
    face([11, 6, 7, 10], back, back ? [] : sockets);
    face([10, 7, 8, 9], back);
  }
  for (let i = 0; i < profile.length; i++) {
    const j = (i + 1) % profile.length;
    const a = vertex(i, false), b = vertex(j, false), c = vertex(j, true), d = vertex(i, true);
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  const uvs = [];
  for (let i = 0; i < positions.length; i += 3) uvs.push(-positions[i + 2], positions[i + 1]);
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  mesh(parent, '护盾主装甲壳', geometry, materials.armorMid);
  for (const ring of sockets) {
    const across = ring[0].x - 0.012;
    cylinder(parent, '前甲沉孔暗底', [0.223, -0.17, -across], [0.229, -0.17, -across],
      0.014, 0.014, materials.cavityDark, 16);
  }

  const badge = new T.Shape();
  badge.moveTo(-0.129, 0.438);
  badge.lineTo(0.129, 0.438);
  badge.lineTo(0.096, 0.336);
  badge.lineTo(-0.096, 0.336);
  badge.closePath();
  const slot = new T.Path();
  slot.absarc(0.043, 0.391, 0.012, -Math.PI / 2, Math.PI / 2, false);
  slot.absarc(-0.043, 0.391, 0.012, Math.PI / 2, 3 * Math.PI / 2, false);
  slot.closePath();
  badge.holes.push(slot);
  // 让插片正面与前甲梯形槽平行，顶边同高，两侧留出细分缝。
  const insertGeometry = new T.ExtrudeGeometry(badge, { depth: 0.044, bevelEnabled: false, curveSegments: 8 });
  insertGeometry.rotateY(Math.PI / 2);
  insertGeometry.applyMatrix4(new T.Matrix4().makeShear(0, 0, -0.1, 0, 0, 0));
  insertGeometry.translate(0.172, 0, 0);
  mesh(parent, '护盾横槽嵌片', insertGeometry, materials.frontInsert ?? materials.mintLight);
  block(parent, '嵌片内侧安装舌', [0.140, 0.360, 0], [0.028, 0.148, 0.177], materials.chassisDark, 0.006, 1);
}

function buildStandardShield(shieldGroup, materials, markings) {
  // 共边无缝双折面一体楔形护盾：主侧面甲板 (armorDark) 与外正面斜拼甲板 (armorFront) 共享接缝棱线 (uSeam, y, ±hw)，彻底消除台阶错台棱
  const shieldProfile = [
    { y: +0.47, u0: -0.07, uSeam: +0.13, uFront: +0.175, hw: 0.122, hwFront: 0.094, cBack: 0.012, cFront: 0.008 },
    { y: +0.21, u0: -0.09, uSeam: +0.215, uFront: +0.285, hw: 0.168, hwFront: 0.124, cBack: 0.014, cFront: 0.008 },
    { y: -0.27, u0: -0.08, uSeam: +0.215, uFront: +0.280, hw: 0.168, hwFront: 0.122, cBack: 0.014, cFront: 0.008 },
    { y: -0.52, u0: -0.03, uSeam: +0.12, uFront: +0.168, hw: 0.118, hwFront: 0.088, cBack: 0.012, cFront: 0.008 },
  ];

  loftSectionsY(
    shieldGroup,
    '护盾主装甲壳',
    shieldProfile.map(s => [
      [s.uSeam, s.y, -s.hw],
      [s.u0 + s.cBack, s.y, -s.hw],
      [s.u0, s.y, -s.hw + s.cBack],
      [s.u0, s.y, +s.hw - s.cBack],
      [s.u0 + s.cBack, s.y, +s.hw],
      [s.uSeam, s.y, +s.hw],
    ]),
    materials.armorDark,
  );

  loftSectionsY(
    shieldGroup,
    '护盾外正面斜拼甲板',
    shieldProfile.map(s => [
      [s.uFront, s.y, -s.hwFront + s.cFront],
      [s.uFront - s.cFront, s.y, -s.hwFront],
      [s.uSeam, s.y, -s.hw],
      [s.uSeam, s.y, +s.hw],
      [s.uFront - s.cFront, s.y, +s.hwFront],
      [s.uFront, s.y, +s.hwFront - s.cFront],
    ]),
    materials.armorFront,
  );

  // 护盾上部斜切面【浅薄荷绿窄槽口盖板】（贴合顶前斜沿且清晰可见暗槽）
  const capGroup = new T.Group();
  capGroup.name = '护盾顶薄荷绿嵌件';
  capGroup.position.set(0.088, 0.425, 0);
  capGroup.rotation.z = 0.52;
  shieldGroup.add(capGroup);
  block(capGroup, '顶嵌件基体', [0, 0.012, 0], [0.140, 0.032, 0.195], materials.frontInsert ?? materials.mintLight, 0.006, 2);
  noCast(block(capGroup, '顶嵌件横槽', [0.006, 0.026, 0], [0.030, 0.012, 0.105], materials.cavityDark, 0.003, 1));
  batchSurfaces(capGroup);

  // 护盾内侧靠上【亮橙色指示限位块】与收窄内移后的内机械座（双向 X(u)/Z(w) 严格包络于主壳内部，保留 >= 10 mm 余量）
  block(shieldGroup, '膝顶橙色块', [-0.075, 0.36, 0], [0.062, 0.064, 0.092], materials.orangeAccent, 0.005, 1);

  // 护盾两侧下缘【三道散热槽】+ 铆钉（收缩贴合新侧面）
  for (const s of [-1, 1]) {
    addDecal(
      shieldGroup,
      markings.legVents,
      [0.06, -0.31, s * 0.170],
      0.110,
      0.110,
      [0, s > 0 ? 0 : Math.PI, 0],
    );
    noCast(cylinder(shieldGroup, '护盾侧栓', [-0.01, -0.41, s * 0.135], [-0.01, -0.41, s * 0.155], 0.012, 0.012, materials.jointMetal, 10));
  }
  // 护盾正面下缘双铆钉（贴合新外正面窄甲板表面）
  for (const s of [-1, 1]) {
    noCast(cylinder(shieldGroup, '护盾前下铆钉', [0.255, -0.33, s * 0.080], [0.273, -0.33, s * 0.080], 0.010, 0.010, materials.cavityDark, 10));
  }
}

// 重型四足机械腿模块（六轮精修：双节动态伸缩上臂液压缸 + 刚体定长二连杆 IK 锚点导出）
export function createLeg(materials, markings, config, makeCylinder) {
  const { name, side, fore, hip, foot } = config;
  const root = new T.Group();
  root.name = name;
  root.position.set(...hip);

  const dx = foot[0] - hip[0];
  const dz = foot[2] - hip[2];
  const horizDist = Math.hypot(dx, dz);
  const yaw = Math.atan2(-dz, dx);

  const yawPivot = new T.Group();
  yawPivot.name = name + '_外展基座';
  yawPivot.rotation.y = yaw;
  root.add(yawPivot);

  const footU = horizDist;
  const footY = -hip[1]; // 严格落在世界 y = 0

  // 严格左右对称的腿部与姿态参数（仅区分前腿 fore > 0 与后腿 fore < 0，保持正面/俯视工程对称）
  const isFront = fore > 0;
  const kneeU = horizDist * (isFront ? 0.62 : 0.69);
  const kneeY = isFront ? -0.01 : -0.10;
  const ankleU = horizDist * (isFront ? 0.67 : 0.72);
  const ankleY = footY + (isFront ? 0.52 : 0.44);
  const shieldTiltZ = isFront ? -0.22 : -0.20;
  const shinHeight = isFront ? 0.62 : 0.56;

  // === 1. 髋关节与上摆机械臂 ===
  const hipGroup = new T.Group();
  hipGroup.name = name + '_髋关节与上臂';
  yawPivot.add(hipGroup);

  cylinder(hipGroup, '髋部主轴鼓', [0, 0, -0.17], [0, 0, 0.17], 0.155, 0.155, materials.jointMetal, 22);
  cylinder(hipGroup, '髋部端盖', [0, 0, -0.19], [0, 0, 0.19], 0.10, 0.10, materials.chassisDark, 16);

  cylinder(hipGroup, '上臂主梁左', [0.04, 0.02, 0.105], [kneeU - 0.02, kneeY + 0.14, 0.105], 0.070, 0.062, materials.chassisDark, 14);
  cylinder(hipGroup, '上臂主梁右', [0.04, 0.02, -0.105], [kneeU - 0.02, kneeY + 0.14, -0.105], 0.070, 0.062, materials.chassisDark, 14);

  const kneeEndAnchor = new T.Group();
  kneeEndAnchor.name = '大腿末端锚点';
  kneeEndAnchor.position.set(kneeU, kneeY, 0);
  hipGroup.add(kneeEndAnchor);

  const hipCylAnchorA = new T.Group();
  hipCylAnchorA.name = '上臂缸下锚点';
  hipCylAnchorA.position.set(0.04, -0.15, 0);
  yawPivot.add(hipCylAnchorA);

  // 髋膝内侧【浅薄荷绿灰三角形镂空辅助支撑臂】（四足均置于朝向机头/相机的 side 侧；前腿内端适度下移避让 stance 下压围裙）
  const strutSide = side;
  const strutOutline = isFront
    ? [
        [0.18, -0.265],
        [kneeU - 0.06, kneeY + 0.20],
        [kneeU - 0.06, kneeY - 0.14],
        [0.23, -0.355],
      ]
    : [
        [0.10, -0.18],
        [kneeU - 0.06, kneeY + 0.20],
        [kneeU - 0.06, kneeY - 0.14],
        [0.20, -0.34],
      ];
  const strut = extrudeProfileZ(hipGroup, '薄荷绿辅助拉板', strutOutline, 0.058, materials.legStrut ?? materials.mintTrim, 0.008, 1);
  strut.position.z = strutSide * 0.145;
  const triHoleOutline = isFront
    ? [[0.27, -0.24], [kneeU - 0.15, kneeY + 0.07], [kneeU - 0.15, kneeY - 0.09]]
    : [[0.22, -0.19], [kneeU - 0.15, kneeY + 0.07], [kneeU - 0.15, kneeY - 0.09]];
  const triHole = extrudeProfileZ(
    hipGroup,
    '辅助拉板三角凹槽',
    triHoleOutline,
    0.066,
    materials.cavityDark,
    0.002,
    1,
  );
  triHole.position.z = strutSide * 0.145;

  // 髋下方圆形深灰双环关节鼓（参考图远前腿下方与近后腿内侧清晰可见！）
  cylinder(hipGroup, '内侧关节圆鼓', [kneeU * 0.50, -0.33, -0.15], [kneeU * 0.50, -0.33, 0.15], 0.20, 0.20, materials.chassisDark, 24);
  noCast(cylinder(hipGroup, '内侧关节深环', [kneeU * 0.50, -0.33, -0.165], [kneeU * 0.50, -0.33, 0.165], 0.135, 0.135, materials.cavityDark, 20));
  noCast(cylinder(hipGroup, '内侧关节圆芯', [kneeU * 0.50, -0.33, -0.172], [kneeU * 0.50, -0.33, 0.172], 0.082, 0.082, materials.armorMid, 16));
  batchSurfaces(hipGroup, { keepNames: LEG_KEEP });

  // === 2. 膝部总成与【两片斜拼扁平硬朗楔形大护盾】===
  const kneePivot = new T.Group();
  kneePivot.name = name + '_膝部大护盾';
  kneePivot.position.set(kneeU, kneeY, 0);
  yawPivot.add(kneePivot);

  cylinder(kneePivot, '膝主转轴', [0, 0, -0.125], [0, 0, 0.125], 0.120, 0.120, materials.jointMetal, 20);

  const shieldGroup = new T.Group();
  shieldGroup.name = '大护盾立体壳体';
  shieldGroup.rotation.z = shieldTiltZ;
  kneePivot.add(shieldGroup);

  let armorSeat = shieldGroup;
  if (isFront) {
    armorSeat = new T.Group();
    armorSeat.name = '前腿装甲座';
    armorSeat.position.x = 0.085;
    armorSeat.rotation.set(-0.08 * side, -0.20 * side, 0, 'YXZ');
    armorSeat.scale.z = side;
    shieldGroup.add(armorSeat);
    buildFrontShield(armorSeat, materials);
  } else {
    buildStandardShield(shieldGroup, materials, markings);
  }
  block(armorSeat, '护盾内机械座', [isFront ? 0.154 : -0.016, -0.02, 0], [0.065, 0.44, 0.14], materials.chassisDark, 0.010, 1);
  // 镜像留在装甲座上，使左右侧的三角形绕序随父变换正确渲染。
  batchSubtree(armorSeat, { keepNames: LEG_KEEP });

  // === 3. 下膝连杆、圆形踝关节鼓与【修长浅薄荷绿阶梯胫甲】===
  const lowerPivot = new T.Group();
  lowerPivot.name = name + '_下腿与足爪';
  lowerPivot.position.set(ankleU - kneeU, ankleY - kneeY, 0);
  kneePivot.add(lowerPivot);

  const toKneeU = kneeU - ankleU;
  const toKneeY = kneeY - ankleY;
  cylinder(lowerPivot, '下臂主杆左', [0, 0.04, 0.115], [toKneeU + 0.02, toKneeY - 0.22, 0.115], 0.060, 0.064, materials.chassisDark, 12);
  cylinder(lowerPivot, '下臂主杆右', [0, 0.04, -0.115], [toKneeU + 0.02, toKneeY - 0.22, -0.115], 0.060, 0.064, materials.chassisDark, 12);
  cylinder(lowerPivot, '后拉连杆', [-0.11, -0.05, 0], [toKneeU - 0.10, toKneeY - 0.36, 0], 0.028, 0.028, materials.jointMetal, 10);

  // 圆形踝关节机械鼓
  cylinder(lowerPivot, '踝关节外鼓', [0, 0, -0.165], [0, 0, 0.165], 0.155, 0.155, materials.chassisDark, 24);
  noCast(cylinder(lowerPivot, '踝关节凹环', [0, 0, -0.175], [0, 0, 0.175], 0.102, 0.102, materials.cavityDark, 20));
  noCast(cylinder(lowerPivot, '踝关节中心栓', [0, 0, -0.184], [0, 0, 0.184], 0.056, 0.056, materials.armorMid, 16));

  const dfU = footU - ankleU;
  const dfY = footY - ankleY;
  const shinAngle = Math.atan2(dfU, -dfY);

  const shinGroup = new T.Group();
  shinGroup.name = '小腿胫甲与足爪';
  lowerPivot.add(shinGroup);

  cylinder(shinGroup, '胫骨主承重柱', [0, -0.02, 0], [dfU * 0.90, dfY + 0.08, 0], 0.068, 0.056, materials.chassisDark, 14);
  cylinder(shinGroup, '胫后液压细杆', [-0.10, -0.04, 0], [dfU - 0.11, dfY + 0.09, 0], 0.034, 0.028, materials.jointMetal, 12);

  // 修长干练的浅薄荷绿灰阶梯小腿护板（前腿左右对称）
  const shinGuard = new T.Group();
  shinGuard.name = '薄荷绿小腿护板';
  shinGuard.position.set(dfU * 0.50 + 0.110, dfY * 0.44 + (isFront ? 0.072 : 0.088), 0);
  shinGuard.rotation.z = shinAngle;
  shinGroup.add(shinGuard);

  const shinPrim = materials.shinPrimary ?? materials.mintLight;
  const shinStp = materials.shinStep ?? materials.mintBody;
  if (isFront) {
    loftShieldY(shinGuard, '连续折面胫甲', [
      { y: 0.32, uMin: -0.040, uMax: 0.046, hw: 0.090, cFront: 0.016, cBack: 0.010 },
      { y: 0.26, uMin: -0.052, uMax: 0.074, hw: 0.129, cFront: 0.024, cBack: 0.012 },
      { y: 0.09, uMin: -0.052, uMax: 0.074, hw: 0.119, cFront: 0.024, cBack: 0.012 },
      { y: 0.04, uMin: -0.042, uMax: 0.056, hw: 0.111, cFront: 0.021, cBack: 0.010 },
      { y: -0.29, uMin: -0.026, uMax: 0.022, hw: 0.056, cFront: 0.010, cBack: 0.008 },
    ], shinPrim);
  } else {
    block(shinGuard, '胫甲主板', [0, 0.03, 0], [0.112, shinHeight, 0.24], shinPrim, 0.016, 2);
    block(shinGuard, '胫甲上阶梯', [0.024, shinHeight * 0.36, 0], [0.102, 0.18, 0.205], shinStp, 0.014, 2);
    noCast(block(shinGuard, '胫甲横凹筋', [0.056, shinHeight * 0.18, 0], [0.02, 0.024, 0.215], materials.seamLine, 0.004, 1));
    const lowerTip = block(shinGuard, '胫甲下斜尖', [-0.01, -shinHeight * 0.38, 0], [0.086, 0.18, 0.18], shinPrim, 0.014, 2);
    lowerTip.rotation.z = -0.08;
  }
  batchSurfaces(shinGuard);

  // === 4. 黑色重型防滑足爪（严格接地 y = 0.000！）===
  const footGroup = new T.Group();
  footGroup.name = '防滑足爪';
  footGroup.position.set(dfU, dfY, 0);
  shinGroup.add(footGroup);

  block(footGroup, '足爪底垫', [0.01, 0.046, 0], [0.27, 0.092, 0.21], materials.rubberFoot, 0.018, 2);
  block(footGroup, '足踵护块', [-0.10, 0.082, 0], [0.13, 0.12, 0.18], materials.chassisDark, 0.016, 2);
  const toe = block(footGroup, '足趾前爪', [0.12, 0.078, 0], [0.11, 0.092, 0.16], materials.rubberFoot, 0.016, 2);
  toe.rotation.z = -0.22;
  batchSurfaces(footGroup, { keepNames: LEG_KEEP });
  // 下臂双杆随膝轴转动，踝以下的胫甲与足垫共同调平。
  batchSurfaces(shinGroup);
  batchSubtree(lowerPivot, { stopGroups: new Set([shinGroup]), keepNames: LEG_KEEP });

  const ankleEndAnchor = new T.Group();
  ankleEndAnchor.name = '小腿末端锚点';
  ankleEndAnchor.position.set(ankleU - kneeU, ankleY - kneeY, 0);
  kneePivot.add(ankleEndAnchor);

  const hipCylAnchorB = new T.Group();
  hipCylAnchorB.name = '上臂缸上锚点';
  hipCylAnchorB.position.set(-0.04, -0.16, 0);
  kneePivot.add(hipCylAnchorB);

  const hipCyl = makeCylinder
    ? makeCylinder(yawPivot, `${name}_上臂液压缸`, materials, {
        anchorA: hipCylAnchorA,
        anchorB: hipCylAnchorB,
        barrelLen: 0.38,
        rodLen: 0.36,
        minLen: 0.41,
        maxLen: 0.71,
        barrelRadius: 0.044,
        rodRadius: 0.024,
      })
    : null;

  const L1 = Math.hypot(kneeU, kneeY);
  const phi10 = Math.atan2(kneeY, kneeU);
  const L2 = Math.hypot(ankleU - kneeU, ankleY - kneeY);
  const phi20 = Math.atan2(ankleY - kneeY, ankleU - kneeU);
  const ankleWorldBase = [
    hip[0] + ankleU * Math.cos(yaw),
    hip[1] + ankleY,
    hip[2] - ankleU * Math.sin(yaw),
  ];

  return {
    root,
    yawPivot,
    hipGroup,
    kneePivot,
    lowerPivot,
    ankleGroup: lowerPivot,
    shinGroup,
    footGroup,
    shieldGroup,
    hipCyl,
    kneeEndAnchor,
    ankleEndAnchor,
    ik: {
      hipLocal: [...hip],
      ankleWorldBase,
      footWorldBase: [...foot],
      dfU,
      dfY,
      L1,
      phi10,
      L2,
      phi20,
    },
    basePose: {
      rootPos: [...hip],
      rootY: hip[1],
      yaw,
      kneeX: kneePivot.position.x,
      kneeY: kneePivot.position.y,
      lowerX: lowerPivot.position.x,
      lowerY: lowerPivot.position.y,
      hipZ: hipGroup.rotation.z,
      kneeZ: kneePivot.rotation.z,
      lowerZ: lowerPivot.rotation.z,
    },
  };
}

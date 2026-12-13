import * as T from 'three';
import { batchSubtree, batchSurfaces, block, cylinder, loftChassisZ, loftShieldY, mesh } from './geometry.js';
import { addDecal, createMarkings, createPalette } from './surfaces.js';
import { applyThemeToPalette, createThemeMarkings, DEFAULT_THEME_ID, resolveThemeId } from './themes.js';
import { createLeg } from './legs.js';

// 统一核心装配尺寸（单位：米，地面 y = 0，+Z 朝机头，+X 朝机身左侧/参考图近侧）
export const WALKER_SPECS = {
  bodyHalfWidth: 0.45,
  podCenterX: 0.85,
  podHalfWidth: 0.26,
  hipCoords: [
    { name: '近前腿', side: +1, fore: +1, hip: [+0.45, 1.15, +0.60], foot: [+1.30, 0, +1.34] },
    { name: '远前腿', side: -1, fore: +1, hip: [-0.45, 1.15, +0.60], foot: [-1.30, 0, +1.34] },
    { name: '近后腿', side: +1, fore: -1, hip: [+0.45, 1.15, -0.64], foot: [+1.28, 0, -1.26] },
    { name: '远后腿', side: -1, fore: -1, hip: [-0.45, 1.15, -0.64], foot: [-1.28, 0, -1.26] },
  ],
};

const TORSO_KEEP = new Set(['橙色下围裙']);
const POD_KEEP = new Set(['翼舱装甲主壳']);

function noCast(part) {
  part.castShadow = false;
  return part;
}

const Z_AXIS = new T.Vector3(0, 0, 1);
const _pA = new T.Vector3();
const _pB = new T.Vector3();
const _dir = new T.Vector3();
const _invParent = new T.Matrix4();

// 将双节液压缸两节实时对准各自锚点（在 parentObj 局部坐标系下用最短弧旋转消除极点退化）
export function alignHydraulicCylinder(cyl, parentObj) {
  if (!cyl || !parentObj) return;
  cyl.anchorA.updateWorldMatrix(true, false);
  cyl.anchorB.updateWorldMatrix(true, false);
  parentObj.updateWorldMatrix(true, false);

  _invParent.copy(parentObj.matrixWorld).invert();
  _pA.setFromMatrixPosition(cyl.anchorA.matrixWorld).applyMatrix4(_invParent);
  _pB.setFromMatrixPosition(cyl.anchorB.matrixWorld).applyMatrix4(_invParent);

  _dir.subVectors(_pB, _pA);
  const len = _dir.length();
  if (len < 1e-6) return;
  _dir.divideScalar(len);

  cyl.barrelGroup.position.copy(_pA);
  cyl.barrelGroup.quaternion.setFromUnitVectors(Z_AXIS, _dir);

  cyl.rodGroup.position.copy(_pB);
  cyl.rodGroup.quaternion.setFromUnitVectors(Z_AXIS, _dir.negate());
}

// 构造通用双节伸缩液压缸（缸筒组与活塞杆组各自沿 +Z 延伸，由 alignHydraulicCylinder 驱动对齐）
export function createHydraulicCylinder(parent, name, materials, cfg) {
  const {
    anchorA,
    anchorB,
    barrelLen,
    rodLen,
    minLen,
    maxLen,
    barrelRadius = 0.034,
    rodRadius = 0.018,
  } = cfg;

  const barrelGroup = new T.Group();
  barrelGroup.name = `${name}_缸筒`;
  parent.add(barrelGroup);

  noCast(cylinder(barrelGroup, `${name}_A端耳座`, [0, 0, -0.016], [0, 0, 0.026], barrelRadius * 0.72, barrelRadius * 0.72, materials.chassisDark, 12));
  noCast(cylinder(barrelGroup, `${name}_主缸筒`, [0, 0, 0.020], [0, 0, barrelLen], barrelRadius, barrelRadius, materials.chassisDark, 14));
  noCast(cylinder(barrelGroup, `${name}_缸口密封环`, [0, 0, barrelLen - 0.024], [0, 0, barrelLen + 0.004], barrelRadius * 1.10, barrelRadius * 1.05, materials.chassisDark, 14));
  batchSurfaces(barrelGroup);

  const rodGroup = new T.Group();
  rodGroup.name = `${name}_活塞杆`;
  parent.add(rodGroup);

  noCast(cylinder(rodGroup, `${name}_B端耳座`, [0, 0, -0.016], [0, 0, 0.026], rodRadius * 1.28, rodRadius * 1.28, materials.pistonMetal, 12));
  noCast(cylinder(rodGroup, `${name}_金属杆`, [0, 0, 0.020], [0, 0, rodLen], rodRadius, rodRadius, materials.pistonMetal, 12));
  batchSurfaces(rodGroup);

  return {
    name,
    anchorA,
    anchorB,
    barrelGroup,
    rodGroup,
    barrelLen,
    rodLen,
    minLen,
    maxLen,
  };
}

// 构造可展开尾翼与双层火焰尾焰的重型制导导弹（局部坐标系：+Z 朝弹头前方，长度 0.56 m）
function buildMissile(materials, slotIndex) {
  const group = new T.Group();
  group.name = `制导导弹_${slotIndex}`;
  group.visible = false;

  // 圆柱主弹身 + 导引头锥 + 橙色警示环 + 深灰尾喷口（沿 +Z 指向弹头）
  const body = cylinder(group, '弹身', [0, 0, -0.24], [0, 0, +0.16], 0.044, 0.044, materials.missileBody, 14);
  const ring = cylinder(group, '弹体警示环', [0, 0, +0.06], [0, 0, +0.10], 0.0455, 0.0455, materials.missileNose, 14);
  const nose = cylinder(group, '橙色导引头', [0, 0, +0.16], [0, 0, +0.29], 0.044, 0.011, materials.missileNose, 14);
  const nozzle = cylinder(group, '尾喷口', [0, 0, -0.28], [0, 0, -0.24], 0.030, 0.038, materials.missileFin, 12);
  noCast(body);
  noCast(ring);
  noCast(nose);
  noCast(nozzle);

  // 4 片呈 X 形分布的可展开折翼
  const fins = [];
  for (let i = 0; i < 4; i++) {
    const finRoll = new T.Group();
    finRoll.rotation.z = Math.PI * 0.25 + (i * Math.PI) / 2;
    group.add(finRoll);

    const finPivot = new T.Group();
    finPivot.position.set(0, 0.042, -0.20);
    finRoll.add(finPivot);

    const blade = noCast(block(finPivot, '导弹折翼片', [0, 0.026, 0], [0.008, 0.052, 0.085], materials.missileFin, 0.002, 1));
    blade.castShadow = false;
    finPivot.scale.y = 0.05; // 静置管内折叠状态
    fins.push(finPivot);
  }

  // 双层自发光火箭尾焰（内白炽核心 + 外层炽橙柔光壳，位于 Layer 1 不受阴影和 SSAO 影响）
  const flame = new T.Group();
  flame.name = '导弹尾焰';
  flame.position.set(0, 0, -0.29);
  flame.visible = false;
  group.add(flame);

  const coreMat = new T.MeshBasicMaterial({
    color: 0xfff8dc,
    transparent: true,
    opacity: 0.96,
    blending: T.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const outerMat = new T.MeshBasicMaterial({
    color: 0xff6218,
    transparent: true,
    opacity: 0.72,
    blending: T.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });

  const coreMesh = new T.Mesh(new T.ConeGeometry(0.030, 0.36, 10), coreMat);
  coreMesh.rotation.x = -Math.PI / 2;
  coreMesh.position.z = -0.18;
  coreMesh.layers.set(1);

  const outerMesh = new T.Mesh(new T.ConeGeometry(0.058, 0.64, 12), outerMat);
  outerMesh.rotation.x = -Math.PI / 2;
  outerMesh.position.z = -0.32;
  outerMesh.layers.set(1);

  flame.add(outerMesh, coreMesh);

  return { group, fins, flame, coreMat, outerMat };
}

function buildTorso(parent, materials, markings, themeId) {
  const torso = new T.Group();
  torso.name = '中央主舱';
  parent.add(torso);

  const hw = WALKER_SPECS.bodyHalfWidth;

  // 1. 浅薄荷绿灰主舱外壳
  loftChassisZ(
    torso,
    '主舱上装甲',
    [
      { z: -1.04, xMin: -hw + 0.06, xMax: hw - 0.06, yMin: 1.38, yMax: 2.02, ct: 0.065, cb: 0.04 },
      { z: -0.84, xMin: -hw, xMax: hw, yMin: 1.35, yMax: 2.21, ct: 0.082, cb: 0.03 },
      { z: +0.18, xMin: -hw, xMax: hw, yMin: 1.35, yMax: 2.22, ct: 0.082, cb: 0.03 },
      { z: +0.92, xMin: -hw + 0.03, xMax: hw - 0.03, yMin: 1.35, yMax: 1.56, ct: 0.052, cb: 0.02 },
    ],
    materials.mintBody,
  );

  // 2. 前额溜背斜坡柔和精细刻线贴花
  const dzSlope = 0.92 - 0.18;
  const dySlope = 2.22 - 1.56;
  const slopeLen = Math.hypot(dzSlope, dySlope);
  const slopeAngle = Math.atan2(dySlope, dzSlope);
  const nY = dzSlope / slopeLen;
  const nZ = dySlope / slopeLen;
  addDecal(
    torso,
    markings.foreheadSeams,
    [0, (2.22 + 1.56) * 0.5 + nY * 0.005, (0.18 + 0.92) * 0.5 + nZ * 0.005],
    hw * 1.88,
    slopeLen * 0.96,
    [-(Math.PI / 2 - slopeAngle), 0, 0],
  );

  // 3. 顶盖中央可动散热翻盖舱门（铰链在 +Z，静态微翘约 15°）
  block(torso, '顶舱散热暗腔', [0, 2.195, -0.28], [0.40, 0.055, 0.44], materials.cavityDark, 0.006, 1);
  const hatchPivot = new T.Group();
  hatchPivot.name = '顶盖翻盖铰链';
  hatchPivot.position.set(0, 2.22, -0.05);
  hatchPivot.rotation.x = 0.26;
  torso.add(hatchPivot);

  block(hatchPivot, '顶盖翻盖门板', [0, 0.022, -0.22], [0.39, 0.044, 0.45], materials.hatchPlate, 0.012, 2);
  for (const s of [-1, 1]) {
    block(hatchPivot, '翻盖侧壁', [s * 0.172, -0.028, -0.25], [0.022, 0.08, 0.34], materials.hatchSide, 0.004, 1);
  }
  addDecal(hatchPivot, markings.hatchBadge, [0, 0.048, -0.39], 0.135, 0.066, [-Math.PI / 2, 0, 0]);
  batchSurfaces(hatchPivot);

  // 4. 顶盖尾部紧凑黑饰槽与细橙色尾标
  noCast(block(torso, '主舱尾黑饰带', [0, 2.195, -0.78], [0.76, 0.048, 0.11], materials.cavityDark, 0.006, 1));
  noCast(block(torso, '主舱尾橙色条', [0.24, 2.206, -0.785], [0.065, 0.014, 0.026], materials.orangeTail, 0.003, 1));
  noCast(block(torso, '主舱尾橙色条右', [-0.24, 2.206, -0.785], [0.065, 0.014, 0.026], materials.orangeTail, 0.003, 1));

  // 5. 工业橙色下围裙（腰线）+ 左右双小黑圆孔
  loftChassisZ(
    torso,
    '橙色下围裙',
    [
      { z: -0.94, xMin: -hw + 0.04, xMax: hw - 0.04, yMin: 1.12, yMax: 1.36, ct: 0.01, cb: 0.042 },
      { z: +0.88, xMin: -hw, xMax: hw, yMin: 1.10, yMax: 1.36, ct: 0.01, cb: 0.042 },
      { z: +1.00, xMin: -hw + 0.05, xMax: hw - 0.05, yMin: 1.12, yMax: 1.36, ct: 0.02, cb: 0.042 },
    ],
    materials.orange,
  );
  for (const s of [-1, 1]) {
    for (const zHole of [+0.62, +0.76]) {
      noCast(cylinder(torso, '围裙侧孔', [s * (hw - 0.01), 1.21, zHole], [s * (hw + 0.014), 1.21, zHole], 0.026, 0.026, materials.cavityDark, 14));
    }
  }

  // 6. 工业橙色 2×2 大开口田字格栅鼻头
  const nose = new T.Group();
  nose.name = '橙色鼻头格栅';
  torso.add(nose);

  const nX = 0.405;
  const nY0 = 1.09;
  const nZ0 = 0.84;
  const nZ1 = 1.11;
  loftChassisZ(
    nose,
    '鼻头外框壳体',
    [
      { z: nZ0, xMin: -nX - 0.030, xMax: nX + 0.030, yMin: nY0, yMax: 1.625, ct: 0.055, cb: 0.050 },
      { z: 0.94, xMin: -nX - 0.020, xMax: nX + 0.020, yMin: nY0, yMax: 1.545, ct: 0.052, cb: 0.048 },
      { z: nZ1, xMin: -nX + 0.030, xMax: nX - 0.030, yMin: nY0 + 0.01, yMax: 1.415, ct: 0.042, cb: 0.042 },
    ],
    materials.orange,
    {
      closeStart: true,
      closeEnd: true,
      openingEnd: {
        xMin: -nX + 0.088,
        xMax: nX - 0.088,
        yMin: nY0 + 0.055,
        yMax: 1.365,
        ct: 0.014,
        cb: 0.014,
      },
    },
  );
  const wInner = (nX - 0.088) * 2;
  const hInner = 1.365 - (nY0 + 0.055);
  const yMid = (nY0 + 0.055 + 1.365) * 0.5;
  noCast(block(nose, '格栅深底壁', [0, yMid, nZ1 - 0.150], [wInner + 0.04, hInner + 0.04, 0.04], materials.orangeDeep, 0.005, 1));
  noCast(block(nose, '格栅内顶壁', [0, 1.365, nZ1 - 0.075], [wInner + 0.03, 0.022, 0.15], materials.orangeDeep, 0.003, 1));
  noCast(block(nose, '格栅内底壁', [0, nY0 + 0.052, nZ1 - 0.075], [wInner + 0.03, 0.022, 0.15], materials.orangeDeep, 0.003, 1));
  for (const s of [-1, 1]) {
    noCast(block(nose, '格栅内侧壁', [s * (nX - 0.084), yMid, nZ1 - 0.075], [0.022, hInner + 0.03, 0.15], materials.orangeDeep, 0.003, 1));
  }
  block(nose, '格栅竖中筋', [0, yMid, nZ1 - 0.058], [0.060, hInner + 0.055, 0.158], materials.orange, 0.014, 2);
  block(nose, '格栅横中筋', [0, yMid + 0.004, nZ1 - 0.058], [wInner + 0.055, 0.050, 0.158], materials.orange, 0.014, 2);

  // 生化配色版：在石墨绿黑前鼻两侧增加运输车家族化的冷白 LED 主灯 + 琥珀示宽灯 + 顶沿 D350 细线型号字
  if (themeId !== 'original') {
    for (const s of [-1, 1]) {
      noCast(block(nose, '前鼻主灯框', [s * (nX - 0.064), 1.330, nZ1 + 0.004], [0.068, 0.036, 0.022], materials.cavityDark, 0.004, 1));
      noCast(block(nose, '前鼻冷白主灯', [s * (nX - 0.064), 1.330, nZ1 + 0.013], [0.056, 0.024, 0.010], materials.lampLed, 0.003, 1));
      noCast(cylinder(nose, '前鼻琥珀示宽灯', [s * (nX - 0.064), 1.198, nZ1 - 0.002], [s * (nX - 0.064), 1.198, nZ1 + 0.016], 0.018, 0.018, materials.amberLed, 14));
    }
    if (markings.noseD350) {
      addDecal(nose, markings.noseD350, [0, 1.448, nZ1 - 0.044], 0.25, 0.052, [-0.54, 0, 0]);
    }
  }

  batchSurfaces(nose);
  batchSurfaces(torso, { keepNames: TORSO_KEEP });

  return { torso, hatchPivot };
}

function anchorAt(parent, name, pos) {
  const g = new T.Group();
  g.name = name;
  g.position.set(...pos);
  parent.add(g);
  return g;
}

function buildSidePod(parent, flightGroup, materials, markings, side, themeId) {
  const cx = side * WALKER_SPECS.podCenterX;
  const sideLabel = side > 0 ? '近侧' : '远侧';

  // 五级刚体机械总成根节点（挂于 bodyGroup 下、不放进 torso 以保持主舱静态包围盒整洁）
  const podAssembly = new T.Group();
  podAssembly.name = `${sideLabel}翼舱机械总成`;
  parent.add(podAssembly);

  // === 层级 1：主舱固定承重耳座（随中央主舱刚性固定，不随翼舱起落） ===
  const mountGroup = new T.Group();
  mountGroup.name = `${sideLabel}主舱承重座`;
  podAssembly.add(mountGroup);

  const zBridges = [-0.04, -0.78];
  const armPinYs = [2.11, 1.97];
  const armMountAnchors = [];

  for (const zBase of zBridges) {
    block(mountGroup, '主舱固定承重匣', [side * 0.476, 1.99, zBase], [0.136, 0.48, 0.58], materials.chassisDark, 0.045, 2);
    noCast(block(mountGroup, '承重匣内凹槽', [side * 0.486, 1.99, zBase], [0.125, 0.38, 0.46], materials.cavityDark, 0.032, 1));
    for (const dzEar of [-0.10, +0.10]) {
      noCast(block(mountGroup, '摇臂主舱耳片', [side * 0.496, 2.04, zBase + dzEar], [0.056, 0.22, 0.030], materials.chassisDark, 0.008, 1));
    }
    for (const yPin of armPinYs) {
      noCast(cylinder(mountGroup, '主舱销轴栓', [side * 0.496, yPin, zBase - 0.125], [side * 0.496, yPin, zBase + 0.125], 0.015, 0.015, materials.pistonMetal, 12));
      armMountAnchors.push(anchorAt(mountGroup, '主舱摇臂销点', [side * 0.496, yPin, zBase]));
    }
  }

  // 主举升液压缸下固定球铰座（下移以匹配长行程单级油缸，位于动力鼓上方 8.8 cm 处保持净空）
  noCast(block(mountGroup, '举升缸下固定座', [side * 0.455, 1.36, -0.41], [0.095, 0.12, 0.16], materials.chassisDark, 0.016, 1));
  for (const dzEar of [-0.035, +0.035]) {
    noCast(block(mountGroup, '举升缸下叉耳', [side * 0.455, 1.36, -0.41 + dzEar], [0.068, 0.075, 0.024], materials.chassisDark, 0.006, 1));
  }
  noCast(cylinder(mountGroup, '举升缸下销轴', [side * 0.455, 1.36, -0.465], [side * 0.455, 1.36, -0.355], 0.013, 0.013, materials.pistonMetal, 12));
  const liftCylAnchorA = anchorAt(mountGroup, '举升缸下锚点', [side * 0.455, 1.36, -0.41]);
  batchSurfaces(mountGroup);

  // === 层级 2：双平行锻钢举升摇臂（同侧上下共轴合批，每侧仅 2 个活动 Pivot 共 2 个 Mesh） ===
  const ARM_LEN = 0.20;
  const ARM_ALPHA_0 = (-64 * Math.PI) / 180;
  const ARM_ALPHA_1 = (56 * Math.PI) / 180;
  const dx0 = ARM_LEN * Math.cos(ARM_ALPHA_0);
  const dy0 = ARM_LEN * Math.sin(ARM_ALPHA_0);

  const armPivots = armPinYs.map((yPin, yIdx) => {
    const pivot = new T.Group();
    pivot.name = yIdx === 0 ? '上平行举升摇臂组' : '下平行举升摇臂组';
    pivot.position.set(side * 0.496, yPin, 0);
    pivot.rotation.z = side * ARM_ALPHA_0;
    podAssembly.add(pivot);

    for (const zBase of zBridges) {
      noCast(block(pivot, '摇臂锻钢主杆', [side * ARM_LEN * 0.5, 0, zBase], [ARM_LEN, 0.044, 0.140], materials.jointMetal, 0.010, 2));
      noCast(cylinder(pivot, '摇臂内圆耳', [0, 0, zBase - 0.075], [0, 0, zBase + 0.075], 0.027, 0.027, materials.jointMetal, 14));
      noCast(cylinder(pivot, '摇臂外圆耳', [side * ARM_LEN, 0, zBase - 0.075], [side * ARM_LEN, 0, zBase + 0.075], 0.027, 0.027, materials.jointMetal, 14));
    }
    batchSurfaces(pivot);
    return pivot;
  });

  const arms = [];
  for (const zBase of zBridges) {
    for (const [yIdx] of armPinYs.entries()) {
      const pivot = armPivots[yIdx];
      arms.push({
        pivot,
        innerAnchor: anchorAt(pivot, '摇臂内锚点', [0, 0, zBase]),
        outerAnchor: anchorAt(pivot, '摇臂外锚点', [side * ARM_LEN, 0, zBase]),
      });
    }
  }

  // === 层级 3：升降基座大梁（受平行四连杆约束全程保持水平，整组合批为 chassisDark + pistonMetal 共 2 个 Mesh） ===
  const liftFrame = new T.Group();
  liftFrame.name = `${sideLabel}升降基座大梁`;
  podAssembly.add(liftFrame);

  noCast(block(liftFrame, '升降基座纵梁', [side * 0.576, 1.825, -0.49], [0.056, 0.135, 1.30], materials.chassisDark, 0.012, 1));

  const armLiftAnchors = [];
  for (const zBase of zBridges) {
    for (const dzEar of [-0.088, +0.088]) {
      noCast(block(liftFrame, '升降梁外叉耳', [side * (0.496 + dx0), 2.04 + dy0, zBase + dzEar], [0.056, 0.20, 0.024], materials.chassisDark, 0.006, 1));
    }
    for (const yPin of armPinYs) {
      noCast(cylinder(liftFrame, '摇臂外销轴栓', [side * (0.496 + dx0), yPin + dy0, zBase - 0.094], [side * (0.496 + dx0), yPin + dy0, zBase + 0.094], 0.013, 0.013, materials.pistonMetal, 12));
      armLiftAnchors.push(anchorAt(liftFrame, '升降梁摇臂销点', [side * (0.496 + dx0), yPin + dy0, zBase]));
    }
  }

  // 主举升液压缸上铰耳（与主舱下座同处 z = -0.41）
  noCast(block(liftFrame, '举升缸上耳座', [side * 0.578, 1.84, -0.41], [0.060, 0.072, 0.11], materials.chassisDark, 0.008, 1));
  noCast(cylinder(liftFrame, '举升缸上销轴', [side * 0.580, 1.84, -0.470], [side * 0.580, 1.84, -0.350], 0.013, 0.013, materials.pistonMetal, 12));
  const liftCylAnchorB = anchorAt(liftFrame, '举升缸上锚点', [side * 0.580, 1.84, -0.41]);

  // 后端重型横向主耳轴座（后移至 z = -1.12，消除上仰时翼舱尾段下压）
  const pitchPivotPos = [side * 0.60, 1.84, -1.12];
  noCast(block(liftFrame, '后端主耳轴轴承座', [pitchPivotPos[0], pitchPivotPos[1], pitchPivotPos[2]], [0.084, 0.115, 0.125], materials.chassisDark, 0.010, 1));
  noCast(cylinder(liftFrame, '后端主耳轴销', [side * 0.542, pitchPivotPos[1], pitchPivotPos[2]], [side * 0.650, pitchPivotPos[1], pitchPivotPos[2]], 0.032, 0.032, materials.pistonMetal, 16));

  // 前端俯仰液压缸下支座
  noCast(block(liftFrame, '俯仰缸下支座', [side * 0.588, 1.665, +0.06], [0.068, 0.068, 0.088], materials.chassisDark, 0.008, 1));
  noCast(cylinder(liftFrame, '俯仰缸下销轴', [side * 0.550, 1.66, +0.06], [side * 0.635, 1.66, +0.06], 0.013, 0.013, materials.pistonMetal, 12));
  const pitchCylAnchorA = anchorAt(liftFrame, '俯仰缸下锚点', [side * 0.595, 1.66, +0.06]);
  batchSurfaces(liftFrame);

  // === 层级 4：俯仰武器托架（铰接于后端主耳轴，绕 X 轴上仰并承载燕尾滑轨） ===
  const pitchCradle = new T.Group();
  pitchCradle.name = `${sideLabel}俯仰武器托架`;
  pitchCradle.position.set(...pitchPivotPos);
  liftFrame.add(pitchCradle);

  const toCradle = ([wx, wy, wz]) => [wx - pitchPivotPos[0], wy - pitchPivotPos[1], wz - pitchPivotPos[2]];

  for (const zBase of zBridges) {
    block(pitchCradle, '缓冲桥外护罩', toCradle([side * 0.584, 2.00, zBase]), [0.088, 0.50, 0.58], materials.chassisDark, 0.044, 2);
    block(pitchCradle, '缓冲桥外胶框', toCradle([side * 0.582, 2.00, zBase]), [0.074, 0.38, 0.46], materials.cavityDark, 0.034, 2);
  }
  noCast(block(pitchCradle, '托架连接纵梁', toCradle([side * 0.594, 1.93, -0.45]), [0.046, 0.14, 1.38], materials.chassisDark, 0.008, 1));
  for (const yRail of [1.82, 2.04]) {
    noCast(block(pitchCradle, '托架燕尾滑轨', toCradle([side * 0.606, yRail, -0.45]), [0.024, 0.032, 1.38], materials.pistonMetal, 0.004, 1));
  }
  // 后端驻退液压缓冲阻尼筒（固定在托架上）
  noCast(cylinder(pitchCradle, '驻退缓冲阻尼筒', toCradle([side * 0.582, 2.12, -1.16]), toCradle([side * 0.582, 2.12, -0.88]), 0.024, 0.024, materials.chassisDark, 14));
  noCast(cylinder(pitchCradle, '驻退阻尼密封环', toCradle([side * 0.582, 2.12, -0.89]), toCradle([side * 0.582, 2.12, -0.87]), 0.027, 0.027, materials.chassisDark, 14));
  // 前端俯仰油缸上叉耳座
  noCast(block(pitchCradle, '俯仰缸上叉耳座', toCradle([side * 0.595, 1.98, +0.06]), [0.064, 0.064, 0.084], materials.chassisDark, 0.008, 1));
  noCast(cylinder(pitchCradle, '俯仰缸上销轴', toCradle([side * 0.555, 1.98, +0.06]), toCradle([side * 0.635, 1.98, +0.06]), 0.013, 0.013, materials.pistonMetal, 12));
  const pitchCylAnchorB = anchorAt(pitchCradle, '俯仰缸上锚点', toCradle([side * 0.595, 1.98, +0.06]));
  batchSurfaces(pitchCradle);

  // === 层级 5：翼舱滑动发射箱（单材质合批为 1 个 Mesh，发射瞬间沿燕尾滑轨后坐） ===
  const podSlideGroup = new T.Group();
  podSlideGroup.name = `${sideLabel}翼舱滑座`;
  pitchCradle.add(podSlideGroup);

  for (const yRail of [1.82, 2.04]) {
    noCast(block(podSlideGroup, '燕尾滑轨滑块', toCradle([side * 0.614, yRail, -0.42]), [0.028, 0.044, 0.88], materials.pistonMetal, 0.005, 1));
  }
  noCast(cylinder(podSlideGroup, '驻退缓冲金属芯杆', toCradle([side * 0.582, 2.12, -0.94]), toCradle([side * 0.582, 2.12, -0.66]), 0.015, 0.015, materials.pistonMetal, 12));
  batchSurfaces(podSlideGroup);

  const pod = new T.Group();
  pod.name = `${sideLabel}翼舱`;
  pod.position.set(cx - pitchPivotPos[0], -pitchPivotPos[1], -pitchPivotPos[2]);
  podSlideGroup.add(pod);

  const hw = WALKER_SPECS.podHalfWidth; // 0.26
  const y0 = 1.54;
  const y1 = 2.30;

  const frontOutInset = 0.095;
  const frontInInset = 0.036;
  const xMinFront = side > 0 ? -hw + frontInInset : -hw + frontOutInset;
  const xMaxFront = side > 0 ? hw - frontOutInset : hw - frontInInset;
  const opening = {
    xMin: xMinFront + 0.056, xMax: xMaxFront - 0.056,
    yMin: y0 + 0.115, yMax: y1 - 0.145, ct: 0.018, cb: 0.018,
  };
  const inside = {
    xMin: opening.xMin + 0.004, xMax: opening.xMax - 0.004,
    yMin: opening.yMin + 0.004, yMax: opening.yMax - 0.004, ct: 0.014, cb: 0.014,
  };

  // 1. 翼舱装甲主壳
  const podShellMesh = loftChassisZ(
    pod,
    '翼舱装甲主壳',
    [
      { z: +0.76, xMin: xMinFront, xMax: xMaxFront, yMin: y0 + 0.055, yMax: y1 - 0.085, ct: 0.042, cb: 0.040 },
      { z: +0.26, xMin: -hw, xMax: hw, yMin: y0, yMax: y1, ct: 0.072, cb: 0.058 },
      { z: -1.16, xMin: -hw, xMax: hw, yMin: y0, yMax: y1, ct: 0.072, cb: 0.058 },
      { z: -1.50, xMin: -hw + 0.05, xMax: hw - 0.05, yMin: y0 + 0.14, yMax: y1 - 0.15, ct: 0.046, cb: 0.046 },
    ],
    materials.podShell,
    {
      bevelSteps: 3,
      closeStart: true,
      closeEnd: true,
      openingStart: opening,
      lining: [{ ...inside, z: 0.752 }, { ...inside, z: -0.04 }],
    },
  );
  // 若使用斜切拼色贴图，将壳体 UV 规范映射到 (z: -1.50..+0.76, y: 1.54..2.30) 区间，零拉伸对齐斜边
  if (materials.podShell.map) {
    const posAttr = podShellMesh.geometry.getAttribute('position');
    const uvAttr = podShellMesh.geometry.getAttribute('uv');
    for (let i = 0; i < posAttr.count; i++) {
      const py = posAttr.getY(i);
      const pz = posAttr.getZ(i);
      uvAttr.setXY(i, T.MathUtils.clamp((pz + 1.50) / 2.26, 0, 1), T.MathUtils.clamp((py - 1.54) / 0.76, 0, 1));
    }
    uvAttr.needsUpdate = true;
  }

  // 2. 前端加深导弹发射巢腔壁、双联发射管、锁定灯与活动双瓣挡板
  const xMidF = (xMinFront + xMaxFront) * 0.5;
  const wF = (xMaxFront - xMinFront) - 0.112;
  const hF = (y1 - 0.145) - (y0 + 0.115);
  const yMidF = (y0 + 0.115 + y1 - 0.145) * 0.5;

  // 深色弹巢后端底壁（深度延展至 z = -0.06，完整容纳 0.56m 导弹）
  noCast(block(pod, '前口凹腔底', [xMidF, yMidF, -0.06], [wF + 0.02, hF + 0.02, 0.04], materials.cavityDark, 0.004, 1));
  // 弹巢中部隔板与上下双联圆形发射管口
  noCast(block(pod, '发射管横隔板', [xMidF, yMidF, 0.30], [wF - 0.01, 0.026, 0.54], materials.chassisDark, 0.005, 1));
  const slotYs = [yMidF + hF * 0.235, yMidF - hF * 0.235];
  for (const sy of slotYs) {
    noCast(cylinder(pod, '导弹发射套筒', [xMidF, sy, 0.32], [xMidF, sy, 0.56], 0.082, 0.082, materials.chassisDark, 18));
    noCast(cylinder(pod, '发射管内膛', [xMidF, sy, 0.34], [xMidF, sy, 0.564], 0.056, 0.056, materials.cavityDark, 16));
  }
  // 内腔侧边火控锁定灯条（闭合时隐藏，开舱进入锁定态点亮）
  const lockLed = noCast(block(pod, '火控锁定灯', [xMidF + side * (wF * 0.42), yMidF, 0.55], [0.014, 0.095, 0.022], materials.lockLed, 0.003, 1));

  // 双瓣外翻活动挡板（静态 rotation.x = 0 时世界坐标与改造前逐毫米完全一致！）
  const upperDoorPivot = new T.Group();
  upperDoorPivot.name = '上挡板铰链';
  upperDoorPivot.position.set(xMidF, yMidF + hF * 0.465, 0.645);
  pod.add(upperDoorPivot);
  block(upperDoorPivot, '前口上挡板', [0, -hF * 0.22, -0.03], [wF - 0.02, hF * 0.44, 0.06], materials.armorDark, 0.012, 2);

  const lowerDoorPivot = new T.Group();
  lowerDoorPivot.name = '下挡板铰链';
  lowerDoorPivot.position.set(xMidF, yMidF - hF * 0.465, 0.645);
  pod.add(lowerDoorPivot);
  block(lowerDoorPivot, '前口下挡板', [0, +hF * 0.22, -0.03], [wF - 0.02, hF * 0.44, 0.06], materials.armorDark, 0.012, 2);

  // 内置 2 枚重型制导导弹（挂在各自弹槽静止基准节点下，飞行时切入独立世界坐标）
  const missileSlotGroup = new T.Group();
  missileSlotGroup.name = '翼舱内置导弹组';
  pod.add(missileSlotGroup);

  const missiles = slotYs.map((sy, idx) => {
    const slotAnchor = new T.Group();
    slotAnchor.name = `发射槽锚点_${idx}`;
    slotAnchor.position.set(xMidF, sy, 0.24);
    missileSlotGroup.add(slotAnchor);

    const msl = buildMissile(materials, idx);
    flightGroup.add(msl.group);
    return {
      ...msl,
      slotAnchor,
      muzzleLocal: new T.Vector3(xMidF, sy, 0.62),
      side,
      slot: idx,
    };
  });

  // 3. 侧面检修凸块（中舱连接桥已升级为外部五级承重机构与托架护罩）
  noCast(block(pod, '翼舱侧面检修凸块', [side * (hw - 0.008), y0 + 0.40, -0.04], [0.038, 0.124, 0.102], materials.podBump, 0.014, 3));

  // 4. 顶面 "D350" 丝印 + 外侧面标识（生化配色使用左右定制宽幅生化+编号丝印）
  addDecal(
    pod,
    markings.podTopD350,
    [0, y1 + 0.003, -0.45],
    0.78,
    0.21,
    [-Math.PI / 2, 0, side > 0 ? Math.PI / 2 : -Math.PI / 2],
  );
  const sideDecalMat = themeId !== 'original'
    ? (side > 0 ? markings.podSideLeft : markings.podSideRight)
    : markings.podSideIcons;
  const sideDecalPos = themeId !== 'original'
    ? [side * (hw + 0.003), y0 + 0.39, -0.62]
    : [side * (hw + 0.003), y0 + 0.42, -0.56];
  const sideDecalSize = themeId !== 'original' ? [1.00, 0.38] : [0.72, 0.24];
  addDecal(
    pod,
    sideDecalMat,
    sideDecalPos,
    sideDecalSize[0],
    sideDecalSize[1],
    [0, side > 0 ? Math.PI / 2 : -Math.PI / 2, 0],
  );

  // 5. 顶面两根后掠鞭状天线
  const antennaTilt = -0.27;

  const frontAntBox = new T.Group();
  frontAntBox.name = '前天线通讯盒';
  frontAntBox.position.set(0, y1, +0.14);
  pod.add(frontAntBox);

  block(frontAntBox, '通讯盒底垫', [0, 0.007, 0], [0.23, 0.014, 0.17], materials.cavityDark, 0.004, 1);
  loftShieldY(
    frontAntBox,
    '通讯盒主体',
    [
      { y: 0.012, uMin: -0.105, uMax: +0.105, hw: 0.076, cFront: 0.012, cBack: 0.012 },
      { y: 0.084, uMin: -0.074, uMax: +0.074, hw: 0.054, cFront: 0.010, cBack: 0.010 },
    ],
    materials.armorDark,
  );
  noCast(block(frontAntBox, '通讯盒前窗框', [0, 0.048, +0.064], [0.108, 0.032, 0.012], materials.cavityDark, 0.004, 1));
  for (const xDot of [-0.028, +0.028]) {
    noCast(cylinder(frontAntBox, '通讯盒镜头点', [xDot, 0.048, +0.066], [xDot, 0.048, +0.074], 0.010, 0.010, materials.jointMetal, 10));
  }

  const frontWhipPivot = new T.Group();
  frontWhipPivot.name = '前天线杆枢轴';
  frontWhipPivot.position.set(0, 0.082, 0);
  frontWhipPivot.rotation.x = antennaTilt;
  frontAntBox.add(frontWhipPivot);

  noCast(cylinder(frontWhipPivot, '前天线护套', [0, 0, 0], [0, 0.042, 0], 0.013, 0.008, materials.chassisDark, 12));
  noCast(cylinder(frontWhipPivot, '前天线杆', [0, 0.036, 0], [0, 0.56, 0], 0.0075, 0.0040, materials.antennaRod, 12));
  const tipBall = noCast(mesh(frontWhipPivot, '前天线球头', new T.SphereGeometry(0.012, 12, 10), materials.antennaTip));
  tipBall.position.set(0, 0.568, 0);
  batchSurfaces(frontWhipPivot);
  batchSurfaces(frontAntBox);

  const rearAntBase = new T.Group();
  rearAntBase.name = '后天线基座';
  rearAntBase.position.set(0, y1, -1.00);
  pod.add(rearAntBase);

  cylinder(rearAntBase, '后天线底盘环', [0, 0, 0], [0, 0.022, 0], 0.052, 0.044, materials.chassisDark, 16);
  cylinder(rearAntBase, '后天线橡胶锥', [0, 0.020, 0], [0, 0.054, 0], 0.034, 0.020, materials.armorDark, 14);

  const rearWhipPivot = new T.Group();
  rearWhipPivot.name = '后天线杆枢轴';
  rearWhipPivot.position.set(0, 0.048, 0);
  rearWhipPivot.rotation.x = antennaTilt;
  rearAntBase.add(rearWhipPivot);

  noCast(cylinder(rearWhipPivot, '后天线长杆', [0, 0, 0], [0, 1.24, 0], 0.0095, 0.0042, materials.antennaRod, 14));
  const rearTip = noCast(mesh(rearWhipPivot, '后天线微球顶', new T.SphereGeometry(0.008, 10, 8), materials.jointMetal));
  rearTip.position.set(0, 1.245, 0);
  batchSurfaces(rearWhipPivot);
  batchSurfaces(rearAntBase);

  // 合批翼舱自身静止壳体与内部发射套筒，保留活动枢轴与测试依赖名称
  batchSubtree(pod, {
    keepNames: POD_KEEP,
    stopGroups: new Set([frontWhipPivot, rearWhipPivot, upperDoorPivot, lowerDoorPivot, missileSlotGroup]),
  });

  // 挂接双节伸缩液压缸（主举升缸位于 podAssembly 系，前俯仰缸位于 liftFrame 系）并完成静态初始对准
  const liftCyl = createHydraulicCylinder(podAssembly, `${sideLabel}主举升液压缸`, materials, {
    anchorA: liftCylAnchorA,
    anchorB: liftCylAnchorB,
    barrelLen: 0.450,
    rodLen: 0.440,
    minLen: 0.465,
    maxLen: 0.865,
    barrelRadius: 0.034,
    rodRadius: 0.018,
  });
  const pitchCyl = createHydraulicCylinder(liftFrame, `${sideLabel}前俯仰液压缸`, materials, {
    anchorA: pitchCylAnchorA,
    anchorB: pitchCylAnchorB,
    barrelLen: 0.290,
    rodLen: 0.325,
    minLen: 0.300,
    maxLen: 0.605,
    barrelRadius: 0.028,
    rodRadius: 0.015,
  });

  alignHydraulicCylinder(liftCyl, podAssembly);
  alignHydraulicCylinder(pitchCyl, liftFrame);

  return {
    podAssembly,
    mountGroup,
    liftFrame,
    pitchCradle,
    podSlideGroup,
    podPivot: pitchCradle,
    pod,
    frontWhipPivot,
    rearWhipPivot,
    upperDoorPivot,
    lowerDoorPivot,
    lockLed,
    missiles,
    side,
    armLen: ARM_LEN,
    armAlpha0: ARM_ALPHA_0,
    armAlpha1: ARM_ALPHA_1,
    arms,
    armMountAnchors,
    armLiftAnchors,
    liftCyl,
    pitchCyl,
    basePivotPos: pitchPivotPos,
  };
}

function buildUnderbelly(parent, materials) {
  const belly = new T.Group();
  belly.name = '底盘与下腹动力鼓';
  parent.add(belly);

  // 1. 中央炭黑底盘核心箱体
  block(belly, '底盘核心箱', [0, 0.99, -0.08], [0.76, 0.34, 1.56], materials.chassisDark, 0.03, 2);
  for (const s of [-1, 1]) {
    block(belly, '底盘侧结构块', [s * 0.41, 0.99, +0.34], [0.11, 0.28, 0.42], materials.chassisDark, 0.018, 1);
    noCast(block(belly, '底盘侧凹槽', [s * 0.468, 1.02, +0.34], [0.014, 0.12, 0.18], materials.cavityDark, 0.004, 1));
  }

  // 2. 前下部双横向铰接圆鼓
  const frontSpine = block(belly, '前腹倾斜支架', [0, 0.98, +0.74], [0.48, 0.22, 0.38], materials.armorMid, 0.024, 2);
  frontSpine.rotation.x = 0.34;
  cylinder(belly, '前关节鼓左', [0.035, 0.88, +0.84], [0.29, 0.88, +0.84], 0.155, 0.155, materials.armorMid, 24);
  cylinder(belly, '前关节鼓右', [-0.29, 0.88, +0.84], [-0.035, 0.88, +0.84], 0.155, 0.155, materials.armorMid, 24);
  cylinder(belly, '前关节中心轴', [-0.36, 0.88, +0.84], [+0.36, 0.88, +0.84], 0.125, 0.125, materials.cavityDark, 20);

  // 3. 中后部【大型横向圆柱动力核心鼓】（独立旋转枢轴，部署与发射蓄能时转动）
  const drumY = 0.96;
  const drumZ = -0.22;
  const drumPivot = new T.Group();
  drumPivot.name = '动力鼓旋转枢轴';
  drumPivot.position.set(0, drumY, drumZ);
  belly.add(drumPivot);

  cylinder(drumPivot, '动力鼓贯穿轴', [-0.56, 0, 0], [+0.56, 0, 0], 0.30, 0.30, materials.chassisDark, 26);
  for (const s of [-1, 1]) {
    cylinder(drumPivot, '动力鼓红铜根环', [s * 0.34, 0, 0], [s * 0.54, 0, 0], 0.355, 0.355, materials.drumCopper, 32);
    cylinder(drumPivot, '动力鼓过渡黑环', [s * 0.535, 0, 0], [s * 0.57, 0, 0], 0.33, 0.33, materials.drumCavity, 28);
    cylinder(drumPivot, '动力鼓主筒', [s * 0.56, 0, 0], [s * 1.04, 0, 0], 0.345, 0.332, materials.drumBody, 34);
    cylinder(drumPivot, '动力鼓外环缘', [s * 1.03, 0, 0], [s * 1.10, 0, 0], 0.312, 0.278, materials.drumRim, 32);
    noCast(cylinder(drumPivot, '动力鼓内凹面', [s * 1.085, 0, 0], [s * 1.106, 0, 0], 0.215, 0.215, materials.drumCavity, 28));
    noCast(cylinder(drumPivot, '动力鼓端心圆盘', [s * 1.08, 0, 0], [s * 1.109, 0, 0], 0.172, 0.172, materials.drumBody, 24));
    noCast(block(drumPivot, '动力鼓端面卡槽', [s * 1.111, 0, 0], [0.014, 0.22, 0.044], materials.drumCavity, 0.003, 1));
  }
  batchSurfaces(drumPivot);
  batchSurfaces(belly);

  return { belly, drumPivot };
}

export function createWalker(options = {}) {
  const { clay = false, theme = DEFAULT_THEME_ID } = options;
  const themeId = resolveThemeId(theme);
  const materials = createPalette();
  applyThemeToPalette(materials, themeId);
  const markings = createThemeMarkings(createMarkings(), themeId);

  if (clay) {
    const clayMat = new T.MeshStandardMaterial({ name: '白模灰漆', color: 0xb6beb9, roughness: 0.72, metalness: 0.04 });
    for (const key of Object.keys(materials)) materials[key] = clayMat;
  }

  const root = new T.Group();
  root.name = 'D350四足机甲';

  const bodyGroup = new T.Group();
  bodyGroup.name = '上半身总成';
  root.add(bodyGroup);

  const flightGroup = new T.Group();
  flightGroup.name = '空中导弹组';
  root.add(flightGroup);

  const { torso, hatchPivot } = buildTorso(bodyGroup, materials, markings, themeId);
  const leftPod = buildSidePod(bodyGroup, flightGroup, materials, markings, +1, themeId);
  const rightPod = buildSidePod(bodyGroup, flightGroup, materials, markings, -1, themeId);
  const { belly, drumPivot } = buildUnderbelly(bodyGroup, materials);

  // 合批非活动底盘零件，保持左右翼舱机械总成、独立旋转鼓与躯干完全独立
  const bodyKeep = new Set([...TORSO_KEEP, ...POD_KEEP]);
  const bodyStop = new Set([torso, leftPod.podAssembly, rightPod.podAssembly, drumPivot]);
  batchSubtree(bodyGroup, { keepNames: bodyKeep, stopGroups: bodyStop });

  const legsGroup = new T.Group();
  legsGroup.name = '四足机械腿组';
  root.add(legsGroup);

  const legs = WALKER_SPECS.hipCoords.map(cfg => {
    const leg = createLeg(materials, markings, cfg, createHydraulicCylinder);
    legsGroup.add(leg.root);
    alignHydraulicCylinder(leg.hipCyl, leg.yawPivot);
    return leg;
  });

  alignHydraulicCylinder(leftPod.liftCyl, leftPod.podAssembly);
  alignHydraulicCylinder(leftPod.pitchCyl, leftPod.liftFrame);
  alignHydraulicCylinder(rightPod.liftCyl, rightPod.podAssembly);
  alignHydraulicCylinder(rightPod.pitchCyl, rightPod.liftFrame);

  if (clay) {
    root.traverse(o => {
      if (o.isMesh && o.material?.transparent) o.visible = false;
    });
  }

  return {
    root,
    bodyGroup,
    torso,
    hatchPivot,
    pods: [leftPod, rightPod],
    belly,
    drumPivot,
    legs,
    materials,
    markings,
  };
}

export function createBlockout() {
  return createWalker({ clay: true }).root;
}

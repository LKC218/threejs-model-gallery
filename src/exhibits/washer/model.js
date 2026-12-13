import * as T from 'three';
import { createWasherMaterials } from './materials.js';
import { buildWasherTankBody } from './tank.js';
import { buildWasherPumpMotor } from './pump.js';
import { buildWasherHoseTankSection, buildWasherHoseEngineBaySection } from './hose.js';
import { ENVELOPE_MM, MM, PART_BOUNDS_HINT, threeToBlender } from './specs.js';

// 全场景网格与尺寸包络自检（验证三角面数、无 NaN、无负缩放、安全边界与对接点精度）
export function auditWasherAssembly(root, includeEngineBay = false) {
  root.updateWorldMatrix(true, true);

  let totalTris = 0;
  let visibleTris = 0;
  let nanVertices = 0;
  let negativeScaleMeshes = 0;
  let meshCount = 0;
  const partTris = {};

  const fullBox = new T.Box3();
  const tankOnlyBox = new T.Box3();
  const localBox = new T.Box3();
  const v = new T.Vector3();

  const inspectSubtree = (node, partKey) => {
    let tris = 0;
    node.traverse(obj => {
      if (!obj.isMesh) return;
      meshCount += 1;
      const geo = obj.geometry;
      const pos = geo.getAttribute('position');
      if (pos) {
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
            nanVertices += 1;
          }
        }
      }
      const triCount = geo.index ? geo.index.count / 3 : (pos ? pos.count / 3 : 0);
      tris += triCount;
      totalTris += triCount;
      if (node.visible && obj.visible) visibleTris += triCount;

      if (obj.matrixWorld.determinant() < 0) negativeScaleMeshes += 1;

      if (!geo.boundingBox) geo.computeBoundingBox();
      localBox.copy(geo.boundingBox).applyMatrix4(obj.matrixWorld);
      if (node.visible && obj.visible) {
        fullBox.union(localBox);
      }
      if (partKey === 'WasherTank_Body') {
        tankOnlyBox.union(localBox);
      }
    });
    partTris[partKey] = Math.round(tris);
  };

  for (const child of root.children) {
    inspectSubtree(child, child.name);
  }

  // 检查加液口顶部中心点坐标（对齐 Blender (-0.710, -1.944, 0.470)）
  const fillerTopThree = {
    x: ENVELOPE_MM.filler.x * MM,
    y: ENVELOPE_MM.filler.yTop * MM,
    z: ENVELOPE_MM.filler.z * MM,
  };
  const fillerTopBlender = threeToBlender(fillerTopThree.x, fillerTopThree.y, fillerTopThree.z);

  // 检查壶体本体 +X 与 -Y 安全边界（+X <= 54mm, -Y >= -110mm）
  const tankMaxXmm = Number((tankOnlyBox.max.x / MM).toFixed(2));
  const tankMinYmm = Number((tankOnlyBox.min.y / MM).toFixed(2));
  const safetyPass = tankMaxXmm <= ENVELOPE_MM.safety.xMax && tankMinYmm >= ENVELOPE_MM.safety.yMin;

  // 检查主壳体/总成包围盒（mm）
  const bboxMm = {
    min: [
      Number((fullBox.min.x / MM).toFixed(1)),
      Number((fullBox.min.y / MM).toFixed(1)),
      Number((fullBox.min.z / MM).toFixed(1)),
    ],
    max: [
      Number((fullBox.max.x / MM).toFixed(1)),
      Number((fullBox.max.y / MM).toFixed(1)),
      Number((fullBox.max.z / MM).toFixed(1)),
    ],
  };

  const targetTris = includeEngineBay ? totalTris : visibleTris;
  const trisInBudget = targetTris >= 8000 && targetTris <= 18000;

  return {
    meshCount,
    totalTris: Math.round(totalTris),
    visibleTris: Math.round(visibleTris),
    partTris,
    nanVertices,
    negativeScaleMeshes,
    tankMaxXmm,
    tankMinYmm,
    safetyPass,
    trisInBudget,
    bboxMm,
    fillerTopThree,
    fillerTopBlender: {
      x: Number(fillerTopBlender.x.toFixed(4)),
      y: Number(fillerTopBlender.y.toFixed(4)),
      z: Number(fillerTopBlender.z.toFixed(4)),
    },
    allPass: nanVertices === 0 && negativeScaleMeshes === 0 && safetyPass && trisInBudget,
  };
}

export function buildWasherAssembly() {
  const materials = createWasherMaterials();

  // 严格遵循交接规范 4.4 的导出节点命名层级
  const root = new T.Group();
  root.name = 'WasherAssembly_Root';

  const tank = buildWasherTankBody(materials);
  const pump = buildWasherPumpMotor(materials);
  const hoseTank = buildWasherHoseTankSection(materials);
  const hoseEngineBay = buildWasherHoseEngineBaySection(materials);

  // 默认关闭前舱延伸段（聚焦 A01-A04 壶体与泵总成，UI 中可一键开关）
  hoseEngineBay.visible = false;

  root.add(tank, pump, hoseTank, hoseEngineBay);

  let partMode = 'assembly';
  let engineBayEnabled = false;

  function syncVisibility() {
    tank.visible = partMode === 'assembly' || partMode === 'tank';
    pump.visible = partMode === 'assembly' || partMode === 'pump';
    hoseTank.visible = partMode === 'assembly';
    hoseEngineBay.visible = partMode === 'assembly' && engineBayEnabled;
  }

  function setPartMode(mode) {
    partMode = mode;
    syncVisibility();
  }

  function setEngineBayVisible(enabled) {
    engineBayEnabled = Boolean(enabled);
    syncVisibility();
  }

  // 构建四视图独立克隆部件
  function buildFourViewParts() {
    const m = createWasherMaterials();
    const asmRoot = new T.Group();
    asmRoot.name = 'WasherAssembly_FourView';
    asmRoot.add(
      buildWasherTankBody(m),
      buildWasherPumpMotor(m),
      buildWasherHoseTankSection(m),
    );

    const tankOnly = buildWasherTankBody(m);
    const pumpOnly = buildWasherPumpMotor(m);

    return [
      {
        id: 'assembly',
        label: '洗涤壶与泵总成（壶身必做段）',
        object: asmRoot,
        center: PART_BOUNDS_HINT.assembly.center,
        span: PART_BOUNDS_HINT.assembly.span,
        side: 'left', // -X 为正外侧（A01 方向）
      },
      {
        id: 'tank',
        label: '洗涤壶主体（含护框与安装耳）',
        object: tankOnly,
        center: PART_BOUNDS_HINT.tank.center,
        span: PART_BOUNDS_HINT.tank.span,
        side: 'left',
      },
      {
        id: 'pump',
        label: '洗涤泵本体（单出口立式电机）',
        object: pumpOnly,
        center: PART_BOUNDS_HINT.pump.center,
        span: PART_BOUNDS_HINT.pump.span,
        side: 'left',
      },
    ];
  }

  syncVisibility();

  return {
    root,
    materials,
    parts: { tank, pump, hoseTank, hoseEngineBay },
    setPartMode,
    setEngineBayVisible,
    getEngineBayVisible: () => engineBayEnabled,
    audit: () => auditWasherAssembly(root, engineBayEnabled),
    buildFourViewParts,
  };
}

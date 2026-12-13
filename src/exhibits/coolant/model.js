import * as T from 'three';
import { HOSE } from './specs.js';
import { createCoolantMaterials } from './materials.js';
import { buildDrainPan } from './pan.js';
import { buildDrainHose } from './hose.js';

export function buildCoolantAssembly() {
  const materials = createCoolantMaterials();
  const root = new T.Group();
  root.name = '新能源汽车冷却液排放工具组合';

  const pan = buildDrainPan(materials);
  pan.position.set(0, 0, 0);

  const hose = buildDrainHose(materials);
  // 组合姿态下排放管置于接液盆右侧地面，逆时针微旋使快插球阀组件朝向前下方完美展露且与盆体保持安全净距
  const hoseAssemblyPos = new T.Vector3(HOSE.coilCenter[0], hose.position.y, HOSE.coilCenter[2]);
  const hoseAssemblyRotY = 0.52;
  hose.position.copy(hoseAssemblyPos);
  hose.rotation.y = hoseAssemblyRotY;

  root.add(pan, hose);

  function setPartMode(mode) {
    if (mode === 'pan') {
      pan.visible = true;
      hose.visible = false;
      pan.position.set(0, 0, 0);
    } else if (mode === 'hose') {
      pan.visible = false;
      hose.visible = true;
      hose.position.set(0, hoseAssemblyPos.y, 0);
      hose.rotation.y = 0.35;
    } else {
      pan.visible = true;
      hose.visible = true;
      pan.position.set(0, 0, 0);
      hose.position.copy(hoseAssemblyPos);
      hose.rotation.y = hoseAssemblyRotY;
    }
    root.updateMatrixWorld(true);
  }

  function buildFourViewParts() {
    const fvMaterials = createCoolantMaterials();
    const fvPan = buildDrainPan(fvMaterials);
    const fvHose = buildDrainHose(fvMaterials);
    fvHose.rotation.y = 0.35;
    const fvCombo = new T.Group();
    const comboPan = buildDrainPan(fvMaterials);
    const comboHose = buildDrainHose(fvMaterials);
    comboHose.position.set(HOSE.coilCenter[0], comboHose.position.y, HOSE.coilCenter[2]);
    comboHose.rotation.y = hoseAssemblyRotY;
    fvCombo.add(comboPan, comboHose);

    return [
      { id: 'pan', label: '塑料接液盆（17L）', object: fvPan, side: 'right' },
      { id: 'hose', label: '冷却液排放管', object: fvHose, side: 'right' },
      { id: 'assembly', label: '完整排放工具组合', object: fvCombo, side: 'right' },
    ];
  }

  return { root, pan, hose, materials, setPartMode, buildFourViewParts };
}

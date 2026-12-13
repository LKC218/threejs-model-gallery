import * as T from 'three';
import { createTankMaterials } from './surfaces.js';
import { buildVessel } from './vessel.js';
import { buildSaddle } from './saddle.js';
import { buildFittings } from './fittings.js';
import { buildPlatform } from './platform.js';

// 完整场景 = 平台 + 鞍座支腿 + 罐体（含护栏、手轮阀、插座）；
// 罐体单体 = 罐体 + 护栏、手轮阀、插座，不含鞍座与平台
export function buildTankAssembly() {
  const materials = createTankMaterials();
  const root = new T.Group();
  root.name = '75,000 升工业储罐';

  const platform = buildPlatform(materials);
  const saddle = buildSaddle(materials);
  const vessel = buildVessel(materials);
  const fittings = buildFittings(materials);
  root.add(platform, saddle, vessel, fittings.root);

  function setPartMode(mode) {
    const scene = mode !== 'vessel';
    platform.visible = scene;
    saddle.visible = scene;
    fittings.panel.visible = scene;
    root.updateMatrixWorld(true);
  }

  function buildFourViewParts() {
    const fvMaterials = createTankMaterials();
    const fvVessel = buildVessel(fvMaterials);
    const fvFittings = buildFittings(fvMaterials);
    fvFittings.panel.visible = false;
    fvVessel.add(fvFittings.root);
    const fvScene = new T.Group();
    fvScene.add(buildPlatform(fvMaterials), buildSaddle(fvMaterials), buildVessel(fvMaterials), buildFittings(fvMaterials).root);
    return [
      { id: 'vessel', label: '罐体单体（Ø3.40 × 9.19m）', object: fvVessel, side: 'right' },
      { id: 'scene', label: '完整储罐场景', object: fvScene, side: 'right' },
    ];
  }

  return { root, vessel, saddle, fittings: fittings.root, materials, setPartMode, buildFourViewParts };
}

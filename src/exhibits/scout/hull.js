import * as T from 'three';
import { SCOUT_MANIFEST } from './assets/scout-manifest.js';
import { addSemanticMesh } from './mesh-factory.js';

const HULL_SUBPARTS = [
  'Hull_MainChassis',
  'Hull_FrontCanopy',
  'Hull_OpticBezel',
  'Hull_RearDetails',
  'Hull_DeckAndSensors',
  'Hull_HipMounts',
];

export function buildScoutHull(materials) {
  const hullGroup = new T.Group();
  hullGroup.name = 'Carapace_Hull';

  for (const partName of HULL_SUBPARTS) {
    addSemanticMesh(hullGroup, partName, materials.bodyPbr);
  }

  // 独立悬枢轴挂载的原模型琥珀独眼组件，支持扫描注视微动与高透清漆自发光脉动
  const eyePivot = new T.Group();
  eyePivot.name = 'Optic_EyePivot';
  eyePivot.position.set(...SCOUT_MANIFEST.pivots.eye);
  hullGroup.add(eyePivot);

  addSemanticMesh(eyePivot, 'Optic_AmberEye', materials.eyePbr);

  return {
    group: hullGroup,
    eyePivot,
  };
}

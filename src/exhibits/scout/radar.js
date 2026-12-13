import * as T from 'three';
import { SCOUT_MANIFEST } from './assets/scout-manifest.js';
import { addSemanticMesh } from './mesh-factory.js';

export function buildScoutRadar(materials) {
  const radarGroup = new T.Group();
  radarGroup.name = 'Radar_Assembly';

  // 1. 底座平台（含两侧圆柱枕与螺栓）
  addSemanticMesh(radarGroup, 'Radar_Pedestal', materials.bodyPbr);

  // 2. 水平偏航转塔枢轴
  const yp = SCOUT_MANIFEST.pivots.radarYaw;
  const yawPivot = new T.Group();
  yawPivot.name = 'Radar_YawPivot';
  yawPivot.position.set(...yp);
  radarGroup.add(yawPivot);

  addSemanticMesh(yawPivot, 'Radar_ClevisNeck', materials.bodyPbr);

  // 3. 俯仰铰链枢轴（原 FBX 几何本身已含 -14.8° 后倾角，故静姿 deltaPitch = 0）
  const pp = SCOUT_MANIFEST.pivots.radarPitch;
  const pitchPivot = new T.Group();
  pitchPivot.name = 'Radar_PitchPivot';
  pitchPivot.position.set(pp[0] - yp[0], pp[1] - yp[1], pp[2] - yp[2]);
  yawPivot.add(pitchPivot);

  addSemanticMesh(pitchPivot, 'Radar_Stanchion', materials.bodyPbr);
  addSemanticMesh(pitchPivot, 'Radar_Panel', materials.bodyPbr);

  return {
    group: radarGroup,
    yawPivot,
    pitchPivot,
    restPitch: 0,
  };
}

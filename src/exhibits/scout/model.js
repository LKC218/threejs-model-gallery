import * as T from 'three';
import { PART_BOUNDS_HINT, SCOUT } from './specs.js';
import { SCOUT_MANIFEST } from './assets/scout-manifest.js';
import { createScoutMaterials } from './materials.js';
import { buildScoutHull } from './hull.js';
import { buildScoutRadar } from './radar.js';
import { buildScoutLegs } from './legs.js';
import { auditScene, checkMirrorSymmetry, measureGroundOffset } from './geometry-audit.mjs';

export function buildScoutAssembly(externalMaterials = null) {
  const materials = externalMaterials || createScoutMaterials();

  const root = new T.Group();
  root.name = 'ReconBot_Root';

  const bodyGroup = new T.Group();
  bodyGroup.name = 'Body_Group';
  root.add(bodyGroup);

  const hullBuilt = buildScoutHull(materials);
  const radarBuilt = buildScoutRadar(materials);
  const legsBuilt = buildScoutLegs(materials);

  bodyGroup.add(hullBuilt.group, radarBuilt.group, legsBuilt.group);

  let partMode = 'scene';

  function syncVisibility() {
    hullBuilt.group.visible = partMode === 'scene' || partMode === 'hull';
    radarBuilt.group.visible = partMode === 'scene' || partMode === 'radar';
    legsBuilt.group.visible = partMode === 'scene' || partMode === 'legs';
  }

  function setPartMode(mode) {
    partMode = mode;
    syncVisibility();
  }

  const _euler = new T.Euler();

  function applyMotionPose({
    bodyPos = [0, 0, 0],
    bodyRot = [0, 0, 0],
    feet = null,
    radarYaw = 0,
    radarPitch = 0,
    eyeYaw = 0,
    eyePitch = 0,
  } = {}) {
    bodyGroup.position.set(...bodyPos);
    bodyGroup.rotation.set(...bodyRot);
    radarBuilt.yawPivot.rotation.y = radarYaw;
    radarBuilt.pitchPivot.rotation.x = radarPitch;
    hullBuilt.eyePivot.rotation.set(eyePitch, eyeYaw, 0);

    const targets = feet || Object.fromEntries(SCOUT.legs.map(l => [l.id, l.restFoot]));
    _euler.set(...bodyRot);
    legsBuilt.applyFootTargets(bodyPos, _euler, targets);
    root.updateMatrixWorld(true);
  }

  function resetStaticPose() {
    applyMotionPose();
    if (typeof materials.setVisualState === 'function') {
      materials.setVisualState({ eyeIntensity: 1.65, ledIntensity: 1.15 });
    }
  }

  function buildFourViewParts() {
    const m = createScoutMaterials();
    const makeSub = mode => {
      const sub = buildScoutAssembly(m);
      sub.setPartMode(mode);
      return sub.root;
    };
    return [
      { id: 'scene', label: '完整机器人总成', object: makeSub('scene'), ...PART_BOUNDS_HINT.scene, side: 'right', ready: m.ready },
      { id: 'hull', label: '装甲壳体与光学头', object: makeSub('hull'), ...PART_BOUNDS_HINT.hull, side: 'right', ready: m.ready },
      { id: 'radar', label: '俯仰雷达阵列', object: makeSub('radar'), ...PART_BOUNDS_HINT.radar, side: 'right', ready: m.ready },
      { id: 'legs', label: '四足铰接支腿', object: makeSub('legs'), ...PART_BOUNDS_HINT.legs, side: 'right', ready: m.ready },
    ];
  }

  function audit() {
    const prevMode = partMode;
    setPartMode('scene');
    root.updateWorldMatrix(true, true);

    const sceneReport = auditScene(root, {
      budget: [18000, 22000],
      requiredNames: [
        'ReconBot_Root',
        'Body_Group',
        'Carapace_Hull',
        'Optic_EyePivot',
        'Radar_Assembly',
        'Radar_YawPivot',
        'Radar_PitchPivot',
        'Legs_Group',
        'Leg_FL',
        'Leg_FR',
        'Leg_RL',
        'Leg_RR',
      ],
    });
    const ground = measureGroundOffset(root, 0);
    const frontSym = checkMirrorSymmetry(
      legsBuilt.group.getObjectByName('Leg_FL'),
      legsBuilt.group.getObjectByName('Leg_FR'),
      { axis: 'x', tolerance: 0.002 },
    );
    const rearSym = checkMirrorSymmetry(
      legsBuilt.group.getObjectByName('Leg_RL'),
      legsBuilt.group.getObjectByName('Leg_RR'),
      { axis: 'x', tolerance: 0.002 },
    );

    const exactBox = new T.Box3().setFromObject(root, true);
    const exactSize = exactBox.getSize(new T.Vector3());

    setPartMode(prevMode);
    return {
      ...sceneReport,
      exactBbox: {
        min: exactBox.min.toArray().map(n => Number(n.toFixed(4))),
        max: exactBox.max.toArray().map(n => Number(n.toFixed(4))),
        size: exactSize.toArray().map(n => Number(n.toFixed(4))),
      },
      sourceCornerVerts: SCOUT_MANIFEST.sourceCornerVerts,
      weldedVerts: SCOUT_MANIFEST.weldedVerts,
      vertexReductionPct: Number(
        (
          ((SCOUT_MANIFEST.sourceCornerVerts - SCOUT_MANIFEST.weldedVerts) /
            SCOUT_MANIFEST.sourceCornerVerts) *
          100
        ).toFixed(1),
      ),
      totalSharedEdges: SCOUT_MANIFEST.totalSharedEdges,
      hardEdges: SCOUT_MANIFEST.hardEdges,
      hardEdgeRatioPct: SCOUT_MANIFEST.hardEdgeRatioPct,
      avgNormalDevDegBefore: SCOUT_MANIFEST.avgNormalDevDegBefore,
      avgNormalDevDegAfter: SCOUT_MANIFEST.avgNormalDevDegAfter,
      maxSmoothDispMm: SCOUT_MANIFEST.maxSmoothDispMm,
      groundMinY: Number(ground.minY.toFixed(5)),
      groundOffset: Number(ground.offset.toFixed(5)),
      frontSymmetryPass: frontSym.pass,
      rearSymmetryPass: rearSym.pass,
      allPass: sceneReport.allPass && Math.abs(ground.offset) <= 0.001 && frontSym.pass && rearSym.pass,
    };
  }

  resetStaticPose();
  syncVisibility();

  return {
    root,
    materials,
    parts: {
      bodyGroup,
      hull: hullBuilt.group,
      radar: radarBuilt.group,
      legs: legsBuilt.group,
    },
    setPartMode,
    applyMotionPose,
    resetStaticPose,
    audit,
    buildFourViewParts,
  };
}

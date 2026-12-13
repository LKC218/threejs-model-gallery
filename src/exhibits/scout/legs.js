import * as T from 'three';
import { SCOUT_MANIFEST } from './assets/scout-manifest.js';
import { addSemanticMesh } from './mesh-factory.js';

// 基于原始关节参数进行“零偏差静姿保真”解析二连杆 IK：
// 在静姿 (delta = 0) 时 100% 复现原始 FBX 顶点；运动时在 (r, dy) 平面精确求解肘上两段倾角并保持足底世界水平。
export function solveLegDeltaIK(legSpec, ankleLocal) {
  const dx = ankleLocal[0] - legSpec.H[0];
  const dz = ankleLocal[2] - legSpec.H[2];
  const yaw = Math.atan2(-dz, dx);

  const horizR = Math.hypot(dx, dz);
  const dy = ankleLocal[1] - legSpec.H[1];

  const L1 = legSpec.L1;
  const L2 = legSpec.L2;
  const minReach = Math.abs(L2 - L1) + 0.004;
  const maxReach = L1 + L2 - 0.004;
  const rawDist = Math.hypot(horizR, dy);
  const dist = T.MathUtils.clamp(rawDist, minReach, maxReach);

  const scale = rawDist > 1e-6 ? dist / rawDist : 1;
  const r = horizR * scale;
  const y = dy * scale;

  const phi = Math.atan2(y, r);
  const cosAlpha = T.MathUtils.clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1);
  const a1 = phi + Math.acos(cosAlpha);

  const cosBeta = T.MathUtils.clamp((L1 * L1 + L2 * L2 - dist * dist) / (2 * L1 * L2), -1, 1);
  const a2 = -(Math.PI - Math.acos(cosBeta));

  return {
    yaw,
    deltaA1: a1 - legSpec.restA1,
    deltaA2: a2 - legSpec.restA2,
  };
}

export function buildScoutLegs(materials) {
  const legsGroup = new T.Group();
  legsGroup.name = 'Legs_Group';
  const legRigs = new Map();

  for (const cfg of Object.values(SCOUT_MANIFEST.legs)) {
    const legRoot = new T.Group();
    legRoot.name = `Leg_${cfg.id}`;
    legRoot.position.set(...cfg.H);
    legsGroup.add(legRoot);

    const hipYaw = new T.Group();
    hipYaw.name = `${cfg.id}_HipYaw`;
    hipYaw.rotation.y = cfg.restYaw;
    legRoot.add(hipYaw);

    const femurPivot = new T.Group();
    femurPivot.name = `${cfg.id}_FemurPivot`;
    hipYaw.add(femurPivot);
    addSemanticMesh(femurPivot, `${cfg.id}_Femur`, materials.bodyPbr);

    const kneePivot = new T.Group();
    kneePivot.name = `${cfg.id}_KneePivot`;
    kneePivot.position.set(...cfg.kLocal);
    femurPivot.add(kneePivot);
    addSemanticMesh(kneePivot, `${cfg.id}_Shin`, materials.bodyPbr);

    const anklePivot = new T.Group();
    anklePivot.name = `${cfg.id}_AnklePivot`;
    anklePivot.position.set(...cfg.aLocal);
    kneePivot.add(anklePivot);
    addSemanticMesh(anklePivot, `${cfg.id}_Foot`, materials.bodyPbr);

    legRigs.set(cfg.id, {
      cfg,
      legRoot,
      hipYaw,
      femurPivot,
      kneePivot,
      anklePivot,
    });
  }

  const _qBody = new T.Quaternion();
  const _qInvBody = new T.Quaternion();
  const _qYaw = new T.Quaternion();
  const _qFemur = new T.Quaternion();
  const _qKnee = new T.Quaternion();
  const _qKneeWorld = new T.Quaternion();
  const _qAnkleWorld = new T.Quaternion();
  const _mAnkle = new T.Matrix4();
  const _axX = new T.Vector3();
  const _axY = new T.Vector3(0, 1, 0);
  const _axZ = new T.Vector3();
  const _mountWorld = new T.Vector3();
  const _bodyPosVec = new T.Vector3();
  const _localAnkle = new T.Vector3();
  const _zAxis = new T.Vector3(0, 0, 1);

  function applyFootTargets(bodyOffset, bodyEuler, footTargets) {
    _qBody.setFromEuler(bodyEuler);
    _qInvBody.copy(_qBody).invert();
    _bodyPosVec.set(...bodyOffset);

    for (const [id, rig] of legRigs) {
      const cfg = rig.cfg;
      const worldTarget = footTargets[id] || cfg.restFoot;

      // 精确目标踝心高度 = 足底目标 Y + cfg.footHeight
      _localAnkle
        .set(
          worldTarget[0] - bodyOffset[0],
          worldTarget[1] + cfg.footHeight - bodyOffset[1],
          worldTarget[2] - bodyOffset[2],
        )
        .applyQuaternion(_qInvBody);

      const ik = solveLegDeltaIK(cfg, [_localAnkle.x, _localAnkle.y, _localAnkle.z]);
      rig.hipYaw.rotation.set(0, ik.yaw, 0);
      rig.femurPivot.rotation.set(0, 0, ik.deltaA1);
      rig.kneePivot.rotation.set(0, 0, ik.deltaA2);

      // 保持足底绝对水平对齐世界地面（当机身微俯仰/侧倾时自动消除足底微倾）
      _qYaw.setFromAxisAngle(_axY, ik.yaw);
      _qFemur.setFromAxisAngle(_zAxis, ik.deltaA1);
      _qKnee.setFromAxisAngle(_zAxis, ik.deltaA2);
      _qKneeWorld.copy(_qBody).multiply(_qYaw).multiply(_qFemur).multiply(_qKnee);

      _mountWorld.set(...cfg.H).applyQuaternion(_qBody).add(_bodyPosVec);
      _axX.set(worldTarget[0] - _mountWorld.x, 0, worldTarget[2] - _mountWorld.z);
      if (_axX.lengthSq() < 1e-8) _axX.set(cfg.side, 0, 0);
      _axX.normalize();
      _axZ.crossVectors(_axX, _axY).normalize();
      _mAnkle.makeBasis(_axX, _axY, _axZ);
      _qAnkleWorld.setFromRotationMatrix(_mAnkle);

      rig.anklePivot.quaternion.copy(_qKneeWorld).invert().multiply(_qAnkleWorld);
    }
  }

  return {
    group: legsGroup,
    rigs: legRigs,
    applyFootTargets,
  };
}

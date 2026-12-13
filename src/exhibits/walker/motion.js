import * as T from 'three';
import { alignHydraulicCylinder } from './model.js';
import { LAUNCH_SCHEDULES } from './fx.js';
import { sampleWalk, sequenceTime, WALK_DURATION } from './walk.js';

export const CLIPS = {
  sequence: { label: '完整流程', duration: WALK_DURATION + 25, loop: true, hasCamera: true },
  walk: { label: '四足行进', duration: WALK_DURATION, loop: true, hasCamera: true },
  salvo: { label: '全程火力演练', duration: 25.0, loop: true, hasCamera: true },
  deploy: { label: '发射部署开舱', duration: 8.0, loop: true, hasCamera: false },
  fire: { label: '导弹齐射特写', duration: 8.0, loop: true, hasCamera: false },
  idle: { label: '待机散热巡检', duration: 6.0, loop: true, hasCamera: false },
  stance: { label: '四足重心压低', duration: 4.0, loop: true, hasCamera: false },
  static: { label: '静态参考姿态', duration: 0, loop: false, hasCamera: false },
};

const BASE_HATCH_X = 0.26;
const BASE_ANT_X = -0.27;

const _hipLocal = new T.Vector3();
const _hipWorld = new T.Vector3();

const stancePodLift = s => (s <= 0 ? 0 : (0.58 * (1 - Math.exp(-2.2 * s))) / (1 - Math.exp(-2.2)));

const smoothstep = (edge0, edge1, x) => {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

// 严格静态复位函数：保证返回 100% 原始参考姿态、折叠收拢全部机械连杆并清空火药特效残留
export function restoreStaticPose(rig, fx, skipCylinderAlign = false) {
  if (!rig) return;
  rig.bodyGroup.position.set(0, 0, 0);
  rig.bodyGroup.rotation.set(0, 0, 0);
  rig.hatchPivot.rotation.x = BASE_HATCH_X;
  if (rig.drumPivot) rig.drumPivot.rotation.x = 0;

  for (const pod of rig.pods) {
    if (pod.arms) {
      for (const arm of pod.arms) arm.pivot.rotation.set(0, 0, pod.side * pod.armAlpha0);
    }
    if (pod.liftFrame) pod.liftFrame.position.set(0, 0, 0);
    if (pod.pitchCradle) pod.pitchCradle.rotation.set(0, 0, 0);
    if (pod.podSlideGroup) pod.podSlideGroup.position.set(0, 0, 0);
    if (pod.upperDoorPivot) pod.upperDoorPivot.rotation.x = 0;
    if (pod.lowerDoorPivot) pod.lowerDoorPivot.rotation.x = 0;
    pod.frontWhipPivot.rotation.set(BASE_ANT_X, 0, 0);
    pod.rearWhipPivot.rotation.set(BASE_ANT_X, 0, 0);
    if (pod.missiles) {
      for (const msl of pod.missiles) {
        msl.group.visible = false;
        msl.flame.visible = false;
        for (const fin of msl.fins) fin.scale.y = 0.05;
      }
    }
  }
  if (rig.materials?.lockLed) rig.materials.lockLed.emissiveIntensity = 0;

  for (const leg of rig.legs) {
    if (leg.basePose.rootPos) leg.root.position.set(...leg.basePose.rootPos);
    else leg.root.position.y = leg.basePose.rootY;
    if (leg.basePose.yaw !== undefined) leg.yawPivot.rotation.y = leg.basePose.yaw;
    leg.hipGroup.rotation.z = leg.basePose.hipZ;
    leg.kneePivot.position.set(leg.basePose.kneeX ?? leg.kneePivot.position.x, leg.basePose.kneeY, 0);
    leg.kneePivot.rotation.z = leg.basePose.kneeZ;
    leg.lowerPivot.position.set(leg.basePose.lowerX, leg.basePose.lowerY, 0);
    leg.lowerPivot.rotation.z = leg.basePose.lowerZ;
    leg.shinGroup.rotation.z = 0;
    leg.footGroup.rotation.y = 0;
  }

  if (!skipCylinderAlign) {
    rig.root.updateMatrixWorld(true);
    for (const pod of rig.pods) {
      alignHydraulicCylinder(pod.liftCyl, pod.podAssembly);
      alignHydraulicCylinder(pod.pitchCyl, pod.liftFrame);
    }
    for (const leg of rig.legs) {
      alignHydraulicCylinder(leg.hipCyl, leg.yawPivot);
    }
  }

  fx?.reset();
}

// 严格定长平面二连杆逆运动学：髋部随底盘刚性同步移动，足爪驻锄绝对钉死在地面，保证四足零脱臼、零滑步且底垫恒水平
function applyLegsIK(rig, walkingFeet) {
  rig.bodyGroup.updateMatrixWorld(true);
  for (const [index, leg] of rig.legs.entries()) {
    const { hipLocal, footWorldBase, dfU, dfY, L1, phi10, L2, phi20 } = leg.ik;
    _hipLocal.set(hipLocal[0], hipLocal[1], hipLocal[2]);
    _hipWorld.copy(_hipLocal).applyMatrix4(rig.bodyGroup.matrixWorld);
    leg.root.position.copy(_hipWorld);

    // 锁定足爪驻锄世界地面不动点：由髋->足方位确定外展偏航 yaw，再反推踝关节在展开平面中的精确目标 (tx, ty)
    const dx = footWorldBase[0] - _hipWorld.x;
    const foot = walkingFeet?.[index];
    const dz = footWorldBase[2] + (foot?.z ?? 0) - _hipWorld.z;
    const totalHoriz = Math.hypot(dx, dz);
    const tx = totalHoriz - dfU;
    const ty = footWorldBase[1] + (foot?.y ?? 0) - dfY - _hipWorld.y;
    leg.yawPivot.rotation.y = Math.atan2(-dz, dx);
    if (foot) leg.footGroup.rotation.y = leg.basePose.yaw - leg.yawPivot.rotation.y;

    const dist = Math.max(1e-5, Math.min(L1 + L2 - 1e-5, Math.hypot(tx, ty)));
    const cosGamma = Math.max(-1, Math.min(1, (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist)));
    const gamma = Math.acos(cosGamma);
    const beta = Math.atan2(ty, tx);
    const phi1 = beta + gamma; // 取膝部外拱唯一机械构型

    const kx = L1 * Math.cos(phi1);
    const ky = L1 * Math.sin(phi1);
    const phi2 = Math.atan2(ty - ky, tx - kx);

    leg.hipGroup.rotation.z = phi1 - phi10;
    leg.kneePivot.position.set(kx, ky, 0);
    leg.kneePivot.rotation.z = phi2 - phi20;
    leg.lowerPivot.position.set(leg.basePose.lowerX, leg.basePose.lowerY, 0);
    leg.shinGroup.rotation.z = -(phi2 - phi20);

    leg.root.updateMatrixWorld(true);
    alignHydraulicCylinder(leg.hipCyl, leg.yawPivot);
  }
}

// 计算单发或连发带来的翼舱后坐滑移与全机震颤响应
function computeRecoilImpulse(age) {
  if (age < 0 || age > 0.45) return 0;
  return Math.sin(Math.min(1, age / 0.05) * Math.PI * 0.5) * Math.exp(-age * 9.0);
}

// 驱动双侧翼舱五级刚体连杆：平行摇臂举升 -> 升降基座 -> 俯仰托架 -> 滑轨后坐 -> 4 根双节液压缸实时对齐
function applyPodMechanism(rig, p) {
  const {
    podLiftRatio,
    podPitchRatio,
    doorOpen,
    recoilPods,
    antVib,
  } = p;

  for (const [idx, pod] of rig.pods.entries()) {
    const recoil = recoilPods[idx] || 0;
    const alpha = pod.armAlpha0 + (pod.armAlpha1 - pod.armAlpha0) * podLiftRatio;
    const dx = pod.armLen * (Math.cos(alpha) - Math.cos(pod.armAlpha0));
    const dy = pod.armLen * (Math.sin(alpha) - Math.sin(pod.armAlpha0));

    for (const arm of pod.arms) {
      arm.pivot.rotation.z = pod.side * alpha;
    }
    pod.liftFrame.position.set(pod.side * dx, dy, 0);
    pod.pitchCradle.rotation.x = -0.22 * podPitchRatio - recoil * 0.010;
    pod.podSlideGroup.position.set(0, 0, recoil ? -recoil * 0.085 : 0);

    // 上下双瓣外翻挡板打开
    pod.upperDoorPivot.rotation.x = -1.56 * doorOpen;
    pod.lowerDoorPivot.rotation.x = +1.46 * doorOpen;

    // 天线后掠随呼吸与发射后坐产生弹性震颤
    const ph = idx * 0.7;
    const whipKick = recoil * 0.16;
    pod.frontWhipPivot.rotation.x = BASE_ANT_X + antVib * Math.sin(ph + 1.0) - whipKick;
    pod.rearWhipPivot.rotation.x = BASE_ANT_X + antVib * 1.45 * Math.cos(ph) - whipKick * 1.3;

    pod.podAssembly.updateMatrixWorld(true);
    alignHydraulicCylinder(pod.liftCyl, pod.podAssembly);
    alignHydraulicCylinder(pod.pitchCyl, pod.liftFrame);
  }
}

function applyCombatRig(rig, p) {
  const {
    stanceDrop,
    bodyPitchX,
    bodyBobY,
    hatchAngle,
    podLiftRatio,
    podPitchRatio,
    doorOpen,
    lockGlow,
    drumAngle,
    recoilPods,
    antVib,
    bodyRecoilZ,
  } = p;

  rig.bodyGroup.position.set(0, -stanceDrop * 0.12 + bodyBobY, bodyRecoilZ);
  rig.bodyGroup.rotation.x = bodyPitchX;
  rig.hatchPivot.rotation.x = hatchAngle;
  if (rig.drumPivot) rig.drumPivot.rotation.x = drumAngle;
  if (rig.materials?.lockLed) rig.materials.lockLed.emissiveIntensity = lockGlow;

  applyLegsIK(rig);
  applyPodMechanism(rig, { podLiftRatio, podPitchRatio, doorOpen, recoilPods, antVib });
}

export function applyWalkerPose(rig, clip, seconds, fx = null, camera = null) {
  ({ clip, seconds } = sequenceTime(clip, seconds));
  restoreStaticPose(rig, null, true);
  if (!rig || clip === 'static') {
    restoreStaticPose(rig, fx, false);
    return '静态参考';
  }

  if (clip === 'walk') {
    const gait = sampleWalk(seconds);
    rig.bodyGroup.position.set(gait.x, gait.y, gait.z);
    rig.bodyGroup.rotation.x = gait.pitch;
    applyLegsIK(rig, gait.feet);
    for (const pod of rig.pods) {
      alignHydraulicCylinder(pod.liftCyl, pod.podAssembly);
      alignHydraulicCylinder(pod.pitchCyl, pod.liftFrame);
    }
    fx?.reset();
    return gait.phase;
  }
  if (clip === 'idle') {
    fx?.reset();
    const t = (seconds % CLIPS.idle.duration) / CLIPS.idle.duration;
    const wave = Math.sin(t * Math.PI * 2);
    const wave2 = Math.sin(t * Math.PI * 4 + 0.6);
    rig.bodyGroup.position.y = wave * 0.018;
    rig.bodyGroup.rotation.x = Math.sin(t * Math.PI * 2 - 0.4) * 0.014;
    rig.hatchPivot.rotation.x = BASE_HATCH_X + (0.5 - 0.5 * Math.cos(t * Math.PI * 2)) * 0.28;
    if (rig.drumPivot) rig.drumPivot.rotation.x = t * Math.PI * 2;
    applyLegsIK(rig);
    applyPodMechanism(rig, {
      podLiftRatio: 0,
      podPitchRatio: 0,
      doorOpen: 0,
      recoilPods: [0, 0],
      antVib: 0,
    });
    for (const [i, pod] of rig.pods.entries()) {
      const ph = i * 0.7;
      pod.frontWhipPivot.rotation.x = BASE_ANT_X + Math.sin(t * Math.PI * 2 + ph) * 0.035;
      pod.frontWhipPivot.rotation.z = Math.cos(t * Math.PI * 4 + ph) * 0.016;
      pod.rearWhipPivot.rotation.x = BASE_ANT_X + Math.sin(t * Math.PI * 2 + ph - 0.5) * 0.055;
      pod.rearWhipPivot.rotation.z = wave2 * 0.022;
    }
    return '待机散热';
  }

  if (clip === 'stance') {
    fx?.reset();
    const t = (seconds % CLIPS.stance.duration) / CLIPS.stance.duration;
    const drop = 0.5 - 0.5 * Math.cos(t * Math.PI * 2);
    rig.bodyGroup.position.y = -drop * 0.12;
    rig.bodyGroup.rotation.x = drop * 0.05;
    rig.hatchPivot.rotation.x = BASE_HATCH_X - drop * 0.14;
    applyLegsIK(rig);
    applyPodMechanism(rig, {
      podLiftRatio: stancePodLift(drop),
      podPitchRatio: 0,
      doorOpen: 0,
      recoilPods: [0, 0],
      antVib: -drop * 0.06,
    });
    for (const pod of rig.pods) {
      pod.frontWhipPivot.rotation.x = BASE_ANT_X - drop * 0.06;
      pod.rearWhipPivot.rotation.x = BASE_ANT_X - drop * 0.09;
    }
    return '重心压低';
  }

  if (clip === 'deploy') {
    fx?.reset();
    const t = seconds % CLIPS.deploy.duration;
    // 0->2.5沉腰与摇臂抬升，2.5->5.5俯仰顶升与开舱炫耀，5.5->8.0收回
    const stanceDrop = smoothstep(0.3, 1.8, t) * (1 - smoothstep(6.2, 7.7, t));
    const podDeploy = smoothstep(1.2, 2.8, t) * (1 - smoothstep(5.4, 7.0, t));
    const baseLift = stancePodLift(stanceDrop);
    const podLiftRatio = baseLift + (1 - baseLift) * podDeploy;
    const doorOpen = smoothstep(2.4, 3.3, t) * (1 - smoothstep(4.9, 5.7, t));
    const lockGlow = doorOpen > 0.5 ? 2.4 * (0.75 + 0.25 * Math.sin(t * 14)) : 0;

    applyCombatRig(rig, {
      stanceDrop,
      bodyPitchX: -0.015 * stanceDrop,
      bodyBobY: 0,
      hatchAngle: BASE_HATCH_X + 0.34 * stanceDrop,
      podLiftRatio,
      podPitchRatio: podDeploy,
      doorOpen,
      lockGlow,
      drumAngle: t * 1.1,
      recoilPods: [0, 0],
      antVib: Math.sin(t * 5) * 0.025,
      bodyRecoilZ: 0,
    });
    for (const pod of rig.pods) {
      for (const msl of pod.missiles) {
        msl.group.visible = doorOpen > 0.25;
        if (msl.group.visible) {
          pod.pod.updateMatrixWorld(true);
          msl.slotAnchor.getWorldPosition(msl.group.position);
          msl.slotAnchor.getWorldQuaternion(msl.group.quaternion);
          msl.flame.visible = false;
        }
      }
    }
    return doorOpen > 0.5 ? '开舱待发' : '部署展开';
  }

  if (clip === 'fire') {
    const t = seconds % CLIPS.fire.duration;
    const recoilPods = [0, 0];
    let totalRecoil = 0;
    for (const ev of LAUNCH_SCHEDULES.fire) {
      const rCold = computeRecoilImpulse(t - ev.t) * 0.45;
      const rIgnite = computeRecoilImpulse(t - (ev.t + 0.18)) * 0.95;
      const r = Math.max(rCold, rIgnite);
      recoilPods[ev.pod] = Math.max(recoilPods[ev.pod], r);
      totalRecoil = Math.max(totalRecoil, r);
    }
    const doorOpen = smoothstep(0.0, 0.4, t) * (1 - smoothstep(7.0, 7.8, t));
    applyCombatRig(rig, {
      stanceDrop: 1.0,
      bodyPitchX: -0.015 + totalRecoil * 0.016,
      bodyBobY: -totalRecoil * 0.012,
      hatchAngle: BASE_HATCH_X + 0.36,
      podLiftRatio: 1.0,
      podPitchRatio: 1.0,
      doorOpen,
      lockGlow: doorOpen > 0.3 ? 2.6 : 0,
      drumAngle: t * 2.2,
      recoilPods,
      antVib: Math.sin(t * 7) * 0.022,
      bodyRecoilZ: -totalRecoil * 0.028,
    });
    rig.root.updateMatrixWorld(true);
    fx?.update(rig, 'fire', t, camera);
    return t < 0.9 ? '锁定瞄准' : t < 4.8 ? '交替齐射' : '散热排烟';
  }

  // 默认核心主片段：'salvo' (25.0 秒一镜到底)
  const t = seconds % CLIPS.salvo.duration;

  // 1. 唤醒呼吸 (1.4s -> 3.6s)
  const wakeBreath = Math.sin(smoothstep(1.4, 3.6, t) * Math.PI) * -0.020;
  const wakeHatch = Math.sin(smoothstep(1.6, 3.5, t) * Math.PI) * 0.12;

  // 2. 沉腰驻锄部署 (3.6s -> 6.6s 进入；19.8s -> 23.4s 复位)
  const stanceDrop = smoothstep(3.6, 6.6, t) * (1 - smoothstep(19.8, 23.4, t));

  // 3. 翼舱摇臂举升（沉腰全程保持指数补偿避让后腿护盾，7.6s->9.8s 全力抬高，最后阶段收回）
  const podLiftMain = smoothstep(7.6, 9.8, t) * (1 - smoothstep(19.8, 22.2, t));
  const baseLift = stancePodLift(stanceDrop);
  const podLiftRatio = baseLift + (1 - baseLift) * podLiftMain;

  // 4. 俯仰油缸顶升（摇臂举升到位后从 8.2s->10.2s 顶起 12.6° 上仰角）
  const podPitchRatio = smoothstep(8.2, 10.2, t) * (1 - smoothstep(19.6, 21.6, t));

  // 5. 双瓣外翻开舱 (9.6s -> 10.8s；19.6s -> 20.6s 闭合)
  const doorOpen = smoothstep(9.6, 10.8, t) * (1 - smoothstep(19.6, 20.6, t));

  // 6. 锁定提示灯（10.4s -> 16.0s 脉动亮起）
  const lockWindow = smoothstep(10.4, 10.9, t) * (1 - smoothstep(15.6, 16.3, t));
  const lockGlow = lockWindow * (1.8 + 0.9 * Math.sin(t * 18));

  // 7. 顶盖大角度散热
  const postVent = smoothstep(15.0, 15.8, t) * (1 - smoothstep(18.8, 20.4, t));
  const hatchAngle = BASE_HATCH_X + wakeHatch + 0.32 * stanceDrop + 0.12 * postVent;

  // 8. 4 枚导弹沿滑轨后坐冲击
  const recoilPods = [0, 0];
  let totalRecoil = 0;
  for (const ev of LAUNCH_SCHEDULES.salvo) {
    const rCold = computeRecoilImpulse(t - ev.t) * 0.45;
    const rIgnite = computeRecoilImpulse(t - (ev.t + 0.18)) * 0.95;
    const r = Math.max(rCold, rIgnite);
    recoilPods[ev.pod] = Math.max(recoilPods[ev.pod], r);
    totalRecoil = Math.max(totalRecoil, r);
  }

  applyCombatRig(rig, {
    stanceDrop,
    bodyPitchX: -0.015 * stanceDrop + totalRecoil * 0.016,
    bodyBobY: wakeBreath - totalRecoil * 0.012,
    hatchAngle,
    podLiftRatio,
    podPitchRatio,
    doorOpen,
    lockGlow,
    drumAngle: smoothstep(3.8, 19.0, t) * Math.PI * 3.0,
    recoilPods,
    antVib: Math.sin(t * 6.5) * 0.020 * (0.3 + 0.7 * stanceDrop),
    bodyRecoilZ: -totalRecoil * 0.028,
  });

  rig.root.updateMatrixWorld(true);
  fx?.update(rig, 'salvo', t, camera);

  if (t < 3.6) return '定场唤醒';
  if (t < 7.8) return '沉腰部署';
  if (t < 12.0) return '发射舱展开';
  if (t < 16.5) return '导弹交替齐射';
  if (t < 20.6) return '散热排烟';
  return '合舱归位';
}

import * as T from 'three';
import { createMaterials } from './surfaces.js';
import { buildHull } from './hull.js';
import { buildChassis } from './chassis.js';
import { buildLegs } from './legs.js';
import { buildCables } from './cables.js';

const BODY_PIVOT = new T.Vector3(0, 0.85, -0.10);

export function buildStriderAssembly(existingMaterials = null) {
  const materials = existingMaterials || createMaterials();
  const root = new T.Group();
  root.name = 'TRA自律行者总成';

  // 可随机身平移/俯仰/滚转的核心上体组（静态时为单位矩阵，与原静态坐标完全一致！）
  const bodyGroup = new T.Group();
  bodyGroup.name = '机身运动总成';
  const hull = buildHull(materials);
  const chassis = buildChassis(materials);
  bodyGroup.add(hull, chassis);

  const legs = buildLegs(materials);
  const cables = buildCables(materials);

  root.add(bodyGroup, legs, cables);

  const _euler = new T.Euler(0, 0, 0, 'YXZ');
  const _quat = new T.Quaternion();
  const _pivotOffset = new T.Vector3();
  const _bodyMat = new T.Matrix4();

  // 以车身质心 BODY_PIVOT 为中心施加位置偏移与姿态旋转，并同步更新四足 IK 与动态线缆
  function applyMotionPose({
    x = 0,
    y = 0,
    z = 0,
    pitch = 0,
    yaw = 0,
    roll = 0,
    footTargets = null,
    hipPitches = null,
    detach = 0,
    hideDock = false,
    time = 0,
    velZ = 0,
    crouch = 0,
  } = {}) {
    _euler.set(pitch, yaw, roll, 'YXZ');
    _quat.setFromEuler(_euler);

    // 绕质心 BODY_PIVOT 旋转：pos = (x,y,z) + pivot - R * pivot
    _pivotOffset.copy(BODY_PIVOT).applyQuaternion(_quat);
    bodyGroup.position.set(
      x + BODY_PIVOT.x - _pivotOffset.x,
      y + BODY_PIVOT.y - _pivotOffset.y,
      z + BODY_PIVOT.z - _pivotOffset.z,
    );
    bodyGroup.quaternion.copy(_quat);
    bodyGroup.updateMatrix();
    _bodyMat.copy(bodyGroup.matrix);

    if (footTargets && legs.userData.solveAll) {
      legs.userData.solveAll(_bodyMat, _quat, footTargets, hipPitches);
    }
    if (cables.userData.updateCables) {
      cables.userData.updateCables({
        bodyMatrix: _bodyMat,
        detach,
        hideDock,
        time,
        velZ,
        crouch,
      });
    }
    root.updateMatrixWorld(true);
  }

  function resetStaticPose() {
    bodyGroup.position.set(0, 0, 0);
    bodyGroup.quaternion.identity();
    bodyGroup.updateMatrix();
    legs.userData.resetStatic?.();
    cables.userData.resetStatic?.();
    if (typeof materials.resetStaticVisuals === 'function') {
      materials.resetStaticVisuals();
    }
    root.updateMatrixWorld(true);
  }

  function setPartMode(mode) {
    if (mode === 'hull') {
      hull.visible = true;
      chassis.visible = false;
      legs.visible = false;
      cables.visible = false;
    } else if (mode === 'chassis') {
      hull.visible = false;
      chassis.visible = true;
      legs.visible = true;
      cables.visible = false;
    } else {
      hull.visible = true;
      chassis.visible = true;
      legs.visible = true;
      cables.visible = true;
    }
  }

  function buildFourViewParts() {
    const fullCopy = new T.Group();
    fullCopy.name = '四视图_完整总成';
    fullCopy.add(buildHull(materials), buildChassis(materials), buildLegs(materials), buildCables(materials));

    const hullCopy = buildHull(materials);
    const chassisCopy = new T.Group();
    chassisCopy.name = '四视图_底盘与四足';
    chassisCopy.add(buildChassis(materials), buildLegs(materials));

    return [
      { id: 'scene', label: '完整总成', object: fullCopy, center: [0, 0.86, -0.38], span: 4.55, side: 'right' },
      { id: 'hull', label: '上部装甲壳体', object: hullCopy, center: [0, 1.24, -0.08], span: 3.15, side: 'right' },
      { id: 'chassis', label: '底盘与四足', object: chassisCopy, center: [0, 0.42, -0.45], span: 4.45, side: 'right' },
    ];
  }

  return {
    root,
    bodyGroup,
    parts: { hull, chassis, legs, cables },
    materials,
    applyMotionPose,
    resetStaticPose,
    setPartMode,
    buildFourViewParts,
  };
}

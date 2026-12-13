import * as T from 'three';
import { STRIDER } from './specs.js';
import { addMesh, bevelBox, extrudePolygon, loftClosedRings } from './geometry.js';

const UP = new T.Vector3(0, 1, 0);
const X_AXIS = new T.Vector3(1, 0, 0);

// 构造紧贴小腿内梁并沿膝至踝平滑下倾包裹的 3D 雕塑感浅薄荷白外护甲
function buildSculptedLegShieldGeometry(strutLen, lp) {
  const hwPeak = 0.024;
  const hwTop = lp.shieldTopWidth * 0.5;
  const hwBot = lp.shieldBotWidth * 0.5;

  const makeSection = (x, hw, yBot, yOuterEdge, yCrest, grooveDepth) => {
    const ch = Math.min(0.012, hw * 0.28);
    const botHw = hw * 0.80;
    const grooveW = Math.min(0.006, hw * 0.12);
    const yMidFlank = yBot + (yOuterEdge - yBot) * 0.42;
    return [
      [x, yCrest - grooveDepth, 0],
      [x, yCrest, -grooveW],
      [x, yOuterEdge + (yCrest - yOuterEdge) * 0.15, -(hw - ch)],
      [x, yOuterEdge - 0.008, -hw],
      [x, yMidFlank, -hw * 0.96],
      [x, yBot + 0.006, -botHw],
      [x, yBot, -(botHw - ch * 0.7)],
      [x, yBot, botHw - ch * 0.7],
      [x, yBot + 0.006, botHw],
      [x, yMidFlank, hw * 0.96],
      [x, yOuterEdge - 0.008, hw],
      [x, yOuterEdge + (yCrest - yOuterEdge) * 0.15, hw - ch],
      [x, yCrest, grooveW],
      [x, yCrest - grooveDepth, 0],
    ];
  };

  const lerp = (a, b, t) => a + (b - a) * t;
  const xKnee = 0.012;
  const xAnkle = strutLen + 0.006;
  const t1 = (strutLen * 0.28 - xKnee) / (xAnkle - xKnee);
  const t2 = (strutLen * 0.68 - xKnee) / (xAnkle - xKnee);

  const stations = [
    makeSection(-0.158, hwPeak * 0.65, 0.064, 0.094, 0.098, 0.0008),
    makeSection(-0.142, hwPeak, 0.056, 0.104, 0.110, 0.0012),
    makeSection(xKnee, hwTop, 0.042, 0.124, 0.136, 0.0016),
    makeSection(strutLen * 0.28, hwTop * 0.80, lerp(0.042, -0.010, t1), lerp(0.124, 0.044, t1), lerp(0.136, 0.050, t1), lerp(0.0016, 0.0012, t1)),
    makeSection(strutLen * 0.68, hwBot * 1.24, lerp(0.042, -0.010, t2), lerp(0.124, 0.044, t2), lerp(0.136, 0.050, t2), lerp(0.0016, 0.0012, t2)),
    makeSection(xAnkle, hwBot, -0.010, 0.044, 0.050, 0.0012),
    makeSection(strutLen + 0.022, hwBot * 0.66, -0.006, 0.036, 0.040, 0.0008),
  ];

  const cleanRings = stations.map(ring => ring.slice(0, -1));
  return loftClosedRings(cleanRings, { capStart: true, capEnd: true, smoothAngle: 26 });
}

// 构造单条模块化自律行者支腿 + 精确解析 IK 驱动句柄
function buildSingleLeg(cfg, materials) {
  const lp = STRIDER.legProfile;
  const restKnee = new T.Vector3(...cfg.knee);
  const restFoot = new T.Vector3(...cfg.foot);
  const restMount = new T.Vector3(...cfg.mount);
  const restMountToFootXZ = new T.Vector3(restFoot.x - restMount.x, 0, restFoot.z - restMount.z);

  const toFoot = new T.Vector3().subVectors(restFoot, restKnee);
  const horiz = new T.Vector3(toFoot.x, 0, toFoot.z);
  const restReachH = horiz.length();
  const outH = horiz.clone().normalize();
  const axisZ = new T.Vector3().crossVectors(outH, UP).normalize();

  const legGroup = new T.Group();
  legGroup.name = `支腿_${cfg.id}`;
  legGroup.position.copy(restKnee);
  legGroup.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(outH, UP, axisZ));

  // === 1. 刚性定长髋部连接臂（随 IK 始终无缝贴合底盘挂载点与膝心） ===
  const invQuat = legGroup.quaternion.clone().invert();
  const localMountRest = restMount.clone().sub(restKnee).applyQuaternion(invQuat);
  const armLen = localMountRest.length();
  let hipArm = null;
  if (armLen > 0.01) {
    const armDir = localMountRest.clone().normalize();
    hipArm = addMesh(
      legGroup,
      `${cfg.id}_髋部连接臂`,
      bevelBox(armLen + 0.08, 0.132, 0.132, 0.008, 0.012),
      materials.chassisDark,
    );
    hipArm.position.copy(localMountRest).multiplyScalar(0.5);
    hipArm.quaternion.setFromUnitVectors(X_AXIS, armDir);
  }

  // === 2. 精密 CNC 层次感膝关节回转圆鼓总成（随小腿俯仰真实转动！） ===
  const drumGroup = new T.Group();
  drumGroup.name = `${cfg.id}_膝关节圆鼓`;
  legGroup.add(drumGroup);

  const outerDrumGeo = new T.CylinderGeometry(lp.drumRadius, lp.drumRadius, lp.drumWidth, 32);
  outerDrumGeo.rotateX(Math.PI / 2);
  addMesh(drumGroup, `${cfg.id}_关节黑鼓壳`, outerDrumGeo, materials.chassisDark);

  for (const sz of [-1, 1]) {
    const zRim = sz * (lp.drumWidth * 0.5);
    const bezelGeo = new T.TorusGeometry(lp.drumRadius * 0.89, 0.011, 10, 28);
    const bezelRing = addMesh(drumGroup, `${cfg.id}_关节外倒角圈`, bezelGeo, materials.chassisDark, { cast: false });
    bezelRing.position.z = zRim + sz * 0.002;

    const cavityGeo = new T.CylinderGeometry(lp.drumRadius * 0.82, lp.drumRadius * 0.82, 0.006, 26);
    cavityGeo.rotateX(Math.PI / 2);
    const cavity = addMesh(drumGroup, `${cfg.id}_关节暗底槽`, cavityGeo, materials.hullSeam, { cast: false });
    cavity.position.z = zRim - sz * 0.001;

    const limeDiscGeo = new T.CylinderGeometry(lp.drumRadius * 0.74, lp.drumRadius * 0.77, 0.014, 28);
    limeDiscGeo.rotateX(Math.PI / 2);
    const limeDisc = addMesh(drumGroup, `${cfg.id}_关节青柠环`, limeDiscGeo, materials.limeBright);
    limeDisc.position.z = zRim + sz * 0.002;

    const innerCapGeo = new T.CylinderGeometry(lp.drumRadius * 0.45, lp.drumRadius * 0.48, 0.018, 24);
    innerCapGeo.rotateX(Math.PI / 2);
    const innerCap = addMesh(drumGroup, `${cfg.id}_关节黑中盖`, innerCapGeo, materials.chassisDark);
    innerCap.position.z = zRim + sz * 0.005;

    const slit = addMesh(
      drumGroup,
      `${cfg.id}_关节竖缝`,
      bevelBox(0.012, lp.drumRadius * 0.74, 0.008, 0.001, 0.002),
      materials.limeBright,
      { cast: false },
    );
    slit.position.z = zRim + sz * 0.011;
  }

  // === 3. 斜向小腿总成 ===
  const ankleLocal = new T.Vector3(restReachH, -restKnee.y + lp.footHeight * 0.85, 0);
  const restStrutLen = ankleLocal.length();
  const restStrutAngle = Math.atan2(ankleLocal.y, ankleLocal.x);

  const shinGroup = new T.Group();
  shinGroup.name = `${cfg.id}_小腿斜撑组`;
  shinGroup.rotation.z = restStrutAngle;
  legGroup.add(shinGroup);

  const limeLen = restStrutLen * 0.72;
  const limeBeamPts = [
    [-0.02, -0.056],
    [limeLen, -0.032],
    [limeLen + 0.04, 0.012],
    [0.02, 0.046],
    [-0.02, 0.040],
  ];
  const limeBeam = addMesh(
    shinGroup,
    `${cfg.id}_青柠内主梁`,
    extrudePolygon(limeBeamPts, 0.084, 0.006),
    materials.limeInner,
  );
  limeBeam.position.set(0, 0.002, 0);

  const gusset = addMesh(
    shinGroup,
    `${cfg.id}_膝下黑加强块`,
    bevelBox(restStrutLen * 0.28, 0.044, 0.070, 0.005, 0.007),
    materials.chassisDark,
  );
  gusset.position.set(restStrutLen * 0.23, -0.054, 0);

  // 下段警示橙伸缩踝节（可沿小腿轴向伸缩以精准吸收蹲姿/步态/反冲阻尼行程！）
  const orangeStart = restStrutLen * 0.62;
  const orangeLen = restStrutLen * 0.34;
  const orangePts = [
    [orangeStart, -0.035],
    [orangeStart + orangeLen, -0.028],
    [orangeStart + orangeLen, -0.002],
    [orangeStart, 0.006],
  ];
  const orangeAnkle = addMesh(
    shinGroup,
    `${cfg.id}_下踝警示橙节`,
    extrudePolygon(orangePts, 0.054, 0.004),
    materials.orangeRecess,
  );

  // 雕塑感贴合式浅薄荷白小腿外护甲（装入滑轨护罩组，收缩吃重时顺小腿微退让，既不拉伸刚体又杜绝尖端触地）
  const shieldGroup = new T.Group();
  shieldGroup.name = `${cfg.id}_外护甲滑轨组`;
  shinGroup.add(shieldGroup);

  const shieldGeo = buildSculptedLegShieldGeometry(restStrutLen, lp);
  addMesh(shieldGroup, `${cfg.id}_浅薄荷白小腿外护甲`, shieldGeo, materials.hullMintPanel);

  const seamStart = new T.Vector3(-0.136, 0.1108, 0);
  const seamMid = new T.Vector3(0.012, 0.1362, 0);
  const seamEnd = new T.Vector3(restStrutLen + 0.002, 0.0506, 0);
  const addInsetSeam = (pA, pB, idx) => {
    const diff = new T.Vector3().subVectors(pB, pA);
    const len = diff.length();
    const seg = addMesh(
      shieldGroup,
      `${cfg.id}_护甲中缝线_${idx}`,
      new T.BoxGeometry(len, 0.0022, 0.0026),
      materials.hullSeam,
      { cast: false },
    );
    seg.position.addVectors(pA, pB).multiplyScalar(0.5);
    seg.quaternion.setFromUnitVectors(X_AXIS, diff.normalize());
  };
  addInsetSeam(seamStart, seamMid, 0);
  addInsetSeam(seamMid, seamEnd, 1);

  const boltGeo = new T.CylinderGeometry(0.0068, 0.0068, 0.006, 14);
  for (const bz of [-lp.shieldTopWidth * 0.27, lp.shieldTopWidth * 0.27]) {
    const bolt = addMesh(shieldGroup, `${cfg.id}_护甲顶螺孔`, boltGeo, materials.hullSeam, { cast: false });
    bolt.position.set(0.045, 0.122, bz);
    bolt.rotation.z = -0.11;
  }

  // === 4. 水平贴地深灰防滑橡胶足垫 + 踝端连接座（底面数学锁死 y = footWorld.y！） ===
  const padH = lp.footHeight;
  const padPts = [
    [-lp.footLength * 0.44, 0.0],
    [lp.footLength * 0.56, 0.0],
    [lp.footLength * 0.44, padH],
    [-lp.footLength * 0.52, padH],
  ];
  const padGeo = extrudePolygon(padPts, lp.footWidth, 0.004, 2);
  padGeo.computeBoundingBox();
  const minPadY = padGeo.boundingBox.min.y;
  padGeo.translate(0, -minPadY, 0);

  const footPad = addMesh(legGroup, `${cfg.id}_橡胶防滑足垫`, padGeo, materials.footRubber);
  footPad.position.set(restReachH, -restKnee.y, 0);

  const ankleCollar = addMesh(
    legGroup,
    `${cfg.id}_踝端连接座`,
    bevelBox(lp.footLength * 0.68, 0.022, lp.footWidth * 0.84, 0.003, 0.005),
    materials.chassisDark,
  );
  ankleCollar.position.set(restReachH - 0.010, -restKnee.y + padH + 0.006, 0);

  // 预分配临时向量与矩阵，IK 求解全程零堆分配
  const _mountW = new T.Vector3();
  const _restKneeW = new T.Vector3();
  const _armBaseW = new T.Vector3();
  const _armPitched = new T.Vector3();
  const _restM2FW = new T.Vector3();
  const _kneeW = new T.Vector3();
  const _horiz = new T.Vector3();
  const _outH = new T.Vector3();
  const _axisZ = new T.Vector3();
  const _invLegQ = new T.Quaternion();
  const _localMount = new T.Vector3();
  const _basisMat = new T.Matrix4();

  function solveIK(bodyMatrix, bodyQuat, footWorld, hipPitch = 0) {
    _mountW.copy(restMount).applyMatrix4(bodyMatrix);
    _restKneeW.copy(restKnee).applyMatrix4(bodyMatrix);
    _armBaseW.subVectors(_restKneeW, _mountW);

    _restM2FW.copy(restMountToFootXZ).applyQuaternion(bodyQuat);
    const aRest = Math.atan2(_restM2FW.z, _restM2FW.x);
    const aCur = Math.atan2(footWorld.z - _mountW.z, footWorld.x - _mountW.x);
    const deltaYaw = Math.atan2(Math.sin(aCur - aRest), Math.cos(aCur - aRest));

    // 双自由度髋关节：先绕 +Y 水平偏转 -deltaYaw 对齐足向，再在腿垂面内按 hipPitch 上提/下压，髋臂严格刚性定长！
    _armPitched.copy(_armBaseW).applyAxisAngle(UP, -deltaYaw);
    if (Math.abs(hipPitch) > 1e-5) {
      const lenArm = _armPitched.length();
      const cosP = Math.cos(hipPitch);
      const sinP = Math.sin(hipPitch);
      _armPitched.multiplyScalar(cosP);
      _armPitched.y += sinP * lenArm;
    }
    _kneeW.copy(_mountW).add(_armPitched);

    _horiz.set(footWorld.x - _kneeW.x, 0, footWorld.z - _kneeW.z);
    const reachH = Math.max(0.18, _horiz.length());
    _outH.copy(_horiz).divideScalar(reachH);
    _axisZ.crossVectors(_outH, UP).normalize();

    legGroup.position.copy(_kneeW);
    legGroup.quaternion.setFromRotationMatrix(_basisMat.makeBasis(_outH, UP, _axisZ));

    if (hipArm) {
      _invLegQ.copy(legGroup.quaternion).invert();
      _localMount.subVectors(_mountW, _kneeW).applyQuaternion(_invLegQ);
      hipArm.position.copy(_localMount).multiplyScalar(0.5);
      if (_localMount.lengthSq() > 1e-8) {
        hipArm.quaternion.setFromUnitVectors(X_AXIS, _localMount.clone().normalize());
      }
    }

    const ankleY = footWorld.y + padH * 0.85;
    const dy = ankleY - _kneeW.y;
    const curStrutLen = Math.hypot(reachH, dy);
    const strutAngle = Math.atan2(dy, reachH);

    shinGroup.rotation.z = strutAngle;
    drumGroup.rotation.z = (strutAngle - restStrutAngle) * 1.18;

    const deltaLen = T.MathUtils.clamp(curStrutLen - restStrutLen, -0.22, 0.16);
    orangeAnkle.position.x = deltaLen;
    // 小腿压缩吃重时外护甲沿导轨随踝座同步退让，确保护甲下端始终精准贴于足垫上方且绝不穿地
    shieldGroup.position.x = Math.min(0, deltaLen);

    const footLocalY = footWorld.y - _kneeW.y;
    footPad.position.set(reachH, footLocalY, 0);
    ankleCollar.position.set(reachH - 0.010, footLocalY + padH + 0.006, 0);
  }

  const _idMat = new T.Matrix4();
  const _idQuat = new T.Quaternion();
  function resetStatic() {
    solveIK(_idMat, _idQuat, restFoot, 0);
  }

  return {
    id: cfg.id,
    group: legGroup,
    restFoot: restFoot.clone(),
    restKnee: restKnee.clone(),
    solveIK,
    resetStatic,
  };
}

export function buildLegs(materials) {
  const root = new T.Group();
  root.name = '四足模块化支腿总成';

  const rigs = new Map();
  for (const cfg of STRIDER.legs) {
    const rig = buildSingleLeg(cfg, materials);
    rigs.set(cfg.id, rig);
    root.add(rig.group);
  }

  root.userData.rigs = rigs;
  root.userData.solveAll = (bodyMatrix, bodyQuat, footTargets, hipPitches = null) => {
    for (const [id, rig] of rigs) {
      const pitch = hipPitches ? (hipPitches[id] || 0) : 0;
      rig.solveIK(bodyMatrix, bodyQuat, footTargets[id] || rig.restFoot, pitch);
    }
  };
  root.userData.resetStatic = () => {
    for (const rig of rigs.values()) rig.resetStatic();
  };

  return root;
}

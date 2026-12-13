import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { createWalker, WALKER_SPECS } from '../../src/exhibits/walker/model.js';
import { applyWalkerPose, restoreStaticPose } from '../../src/exhibits/walker/motion.js';
import { evaluateMissileFlight } from '../../src/exhibits/walker/fx.js';

test('D350 四足机甲实际网格顶点有效、无 NaN 且四只足爪精确接地', () => {
  const rig = createWalker();
  rig.root.updateMatrixWorld(true);

  // 1. 全量网格有效性检查（顶点非空、无 NaN、含法线）
  let meshCount = 0;
  let triCount = 0;
  rig.root.traverse(obj => {
    if (!obj.isMesh) return;
    meshCount++;
    const pos = obj.geometry.getAttribute('position');
    const norm = obj.geometry.getAttribute('normal');
    const idx = obj.geometry.index;
    assert.ok(pos && pos.count > 0, `${obj.name} 缺少顶点数据`);
    assert.ok(norm && norm.count === pos.count, `${obj.name} 缺少法线数据`);
    triCount += idx ? idx.count / 3 : pos.count / 3;
    for (let i = 0; i < pos.count; i++) {
      assert.ok(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)), `${obj.name} 存在非有限顶点`);
    }
  });
  assert.ok(meshCount >= 35, `合批后网格数量异常偏少: ${meshCount}`);
  assert.ok(triCount > 20000, `有效三角面总数偏少: ${triCount}`);

  // 2. 四条机械腿实际最低顶点严格贴合地面 y = 0（误差 < 0.002 m），且足爪独立接地、护盾与胫甲高于地面
  assert.equal(rig.legs.length, 4);
  const v = new T.Vector3();
  const minWorldY = rootObj => {
    let minY = Infinity;
    rootObj.traverse(obj => {
      if (!obj.isMesh || obj.material?.transparent) return;
      const pos = obj.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const y = v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld).y;
        if (y < minY) minY = y;
      }
    });
    return minY;
  };
  for (const [idx, leg] of rig.legs.entries()) {
    const minY = minWorldY(leg.root);
    assert.ok(Math.abs(minY) < 0.002, `${leg.root.name} 足底实际最低点偏离地面: ${minY.toFixed(5)} m`);

    const footGroup = leg.root.getObjectByName('防滑足爪');
    assert.ok(footGroup, `${leg.root.name} 缺少 防滑足爪`);
    const footMinY = minWorldY(footGroup);
    assert.ok(Math.abs(footMinY) < 0.002, `${leg.root.name} 防滑足爪未独立接地: ${footMinY.toFixed(5)} m`);

    const footWorld = new T.Vector3();
    footGroup.getWorldPosition(footWorld);
    const expectedFoot = WALKER_SPECS.hipCoords[idx].foot;
    assert.ok(
      Math.hypot(footWorld.x - expectedFoot[0], footWorld.z - expectedFoot[2]) < 0.03,
      `${leg.root.name} 足爪世界坐标偏离预设落点`,
    );

    const shieldGroup = leg.root.getObjectByName('大护盾立体壳体');
    const shinGuard = leg.root.getObjectByName('薄荷绿小腿护板');
    assert.ok(shieldGroup && shinGuard, `${leg.root.name} 缺少护盾或小腿护板`);
    const shieldMinY = minWorldY(shieldGroup);
    const shinMinY = minWorldY(shinGuard);
    assert.ok(shieldMinY > 0.04, `${leg.root.name} 护盾过低/穿地: ${shieldMinY.toFixed(4)} m`);
    assert.ok(shinMinY > 0.04, `${leg.root.name} 胫甲过低/穿地: ${shinMinY.toFixed(4)} m`);
  }

  // 3. 左右翼舱与中舱对称分布且存在正净距（主壳无穿插）
  const bodyBox = new T.Box3().setFromObject(rig.torso);
  const leftPodBox = new T.Box3().setFromObject(rig.pods[0].pod.getObjectByName('翼舱装甲主壳'));
  const rightPodBox = new T.Box3().setFromObject(rig.pods[1].pod.getObjectByName('翼舱装甲主壳'));
  assert.ok(Math.abs(leftPodBox.min.x + rightPodBox.max.x) < 0.002, '左右翼舱关于 X=0 不对称');
  const podGap = leftPodBox.min.x - WALKER_SPECS.bodyHalfWidth;
  assert.ok(podGap > 0.10, `翼舱与中舱净距过小: ${podGap.toFixed(4)} m`);
  assert.ok(bodyBox.min.y > 1.0, `中央主舱离地高度异常: ${bodyBox.min.y.toFixed(3)} m`);

  // 4. 关键模块净距校验：四足护盾与鼻头格栅/双侧翼舱主壳无穿插，内部机械座未穿出薄护盾侧面
  const noseGroup = rig.torso.getObjectByName('橙色鼻头格栅');
  assert.ok(noseGroup, '缺少 橙色鼻头格栅');
  const noseBox = new T.Box3().setFromObject(noseGroup);
  for (const leg of rig.legs) {
    const shieldGroup = leg.root.getObjectByName('大护盾立体壳体');
    const shieldBox = new T.Box3().setFromObject(shieldGroup);
    assert.ok(!shieldBox.intersectsBox(noseBox), `${leg.root.name} 护盾与橙色鼻头发生穿插`);
    assert.ok(!shieldBox.intersectsBox(leftPodBox), `${leg.root.name} 护盾与近侧翼舱发生穿插`);
    assert.ok(!shieldBox.intersectsBox(rightPodBox), `${leg.root.name} 护盾与远侧翼舱发生穿插`);

    const shieldMain = shieldGroup.getObjectByName('护盾主装甲壳');
    const innerMount = shieldGroup.getObjectByName('护盾内机械座');
    assert.ok(shieldMain && innerMount, `${leg.root.name} 缺少护盾主壳或内机械座`);

    // 双向 X(u) 与双向 Z(w) 全顶点真实三维包络校验（射线-三角面求交，禁止单向极值绕过）
    const mainPos = shieldMain.geometry.getAttribute('position');
    const mountPos = innerMount.geometry.getAttribute('position');
    const triA = new T.Vector3();
    const triB = new T.Vector3();
    const triC = new T.Vector3();
    const ray = new T.Ray();
    const hit = new T.Vector3();
    const dirs = [
      new T.Vector3(1, 0, 0),
      new T.Vector3(-1, 0, 0),
      new T.Vector3(0, 0, 1),
      new T.Vector3(0, 0, -1),
    ];
    for (let vi = 0; vi < mountPos.count; vi++) {
      const pt = new T.Vector3(
        innerMount.position.x + mountPos.getX(vi),
        innerMount.position.y + mountPos.getY(vi),
        innerMount.position.z + mountPos.getZ(vi),
      );
      for (const dir of dirs) {
        ray.set(pt, dir);
        let hits = 0;
        let minDist = Infinity;
        for (let ti = 0; ti < mainPos.count; ti += 3) {
          triA.fromBufferAttribute(mainPos, ti);
          triB.fromBufferAttribute(mainPos, ti + 1);
          triC.fromBufferAttribute(mainPos, ti + 2);
          if (ray.intersectTriangle(triA, triB, triC, false, hit)) {
            hits++;
            const d = pt.distanceTo(hit);
            if (d < minDist) minDist = d;
          }
        }
        assert.ok(hits % 2 === 1, `${leg.root.name} 护盾内机械座顶点 #${vi} 穿出护盾主壳 (${dir.toArray()})`);
        assert.ok(minDist >= 0.01, `${leg.root.name} 护盾内机械座距主壳安全余量不足 10mm: ${(minDist * 1000).toFixed(2)}mm`);
      }
    }
  }

  // 5. 左右前腿与左右后腿工程对称性校验
  const frontNear = rig.legs[0];
  const frontFar = rig.legs[1];
  assert.ok(Math.abs(frontNear.kneePivot.position.y - frontFar.kneePivot.position.y) < 1e-6, '左右前腿膝部高度不对称');
  assert.ok(Math.abs(frontNear.lowerPivot.position.y - frontFar.lowerPivot.position.y) < 1e-6, '左右前腿踝部高度不对称');
  assert.ok(Math.abs(frontNear.shieldGroup.rotation.y - frontFar.shieldGroup.rotation.y) < 1e-6, '左右前腿护盾偏航角不对称');
  assert.ok(Math.abs(frontNear.shieldGroup.rotation.z - frontFar.shieldGroup.rotation.z) < 1e-6, '左右前腿护盾倾角不对称');
});

test('两侧舱口的外沿、内沿和倒角在四个转角处连续共边，内壁正面朝向空腔', () => {
  const rig = createWalker();
  for (const { pod, side } of rig.pods) {
    const pos = pod.getObjectByName('翼舱装甲主壳').geometry.getAttribute('position');
    const seamEdges = new Map();
    let liningFaces = 0;
    for (let i = 0; i < pos.count; i += 3) {
      const triangle = [0, 1, 2].map(k => new T.Vector3().fromBufferAttribute(pos, i + k));
      for (let k = 0; k < 3; k++) {
        const a = triangle[k], b = triangle[(k + 1) % 3];
        if (a.z < 0.751 || Math.abs(a.z - b.z) > 1e-6) continue;
        const ends = [a, b].map(v => v.toArray().map(n => Math.round(n * 1e6)).join(','));
        const sign = ends[0] < ends[1] ? 1 : -1;
        const key = ends.sort().join('/');
        const uses = seamEdges.get(key) ?? [];
        uses.push(sign);
        seamEdges.set(key, uses);
      }
      if (!triangle.some(v => Math.abs(v.z + 0.04) < 1e-6)) continue;
      const [a, b, c] = triangle;
      const normal = new T.Triangle(a, b, c).getNormal(new T.Vector3());
      const center = new T.Vector3().add(a).add(b).add(c).divideScalar(3);
      const inward = new T.Vector3(-side * 0.0295 - center.x, 1.905 - center.y, 0);
      assert.ok(normal.dot(inward) > 0, '舱内壁背面朝向开口');
      liningFaces++;
    }
    assert.equal(liningFaces, 32, '缺少圆角或平直内壁');
    assert.ok(seamEdges.size >= 48, '未覆盖端口三圈接缝');
    for (const [edge, uses] of seamEdges) {
      assert.deepEqual(uses.sort(), [-1, 1], '端口存在裂边、重复面或翻面：' + edge);
    }
  }
});

test('stance 动作多时刻四足防滑足爪精确接地且底垫保持严格水平', () => {
  const rig = createWalker();
  const v = new T.Vector3();
  const sampleTimes = [0, 0.5, 1.2, 2.0, 2.3];

  for (const seconds of sampleTimes) {
    applyWalkerPose(rig, 'stance', seconds);
    rig.root.updateMatrixWorld(true);

    for (const leg of rig.legs) {
      const footGroup = leg.footGroup ?? leg.root.getObjectByName('防滑足爪');
      const sole = footGroup.getObjectByName('足爪底垫');
      assert.ok(footGroup && sole, `${leg.root.name} 缺少防滑足爪或足爪底垫`);

      // 全足爪最低点精确接地
      let footMinY = Infinity;
      footGroup.traverse(obj => {
        if (!obj.isMesh || obj.material?.transparent) return;
        const pos = obj.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          const y = v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld).y;
          if (y < footMinY) footMinY = y;
        }
      });
      assert.ok(
        Math.abs(footMinY) < 0.002,
        `stance @ ${seconds}s ${leg.root.name} 足爪穿地或浮空: minY=${footMinY.toFixed(5)} m`,
      );

      // 底垫底面四角/底面顶点高度差（水平度校验）
      const solePos = sole.geometry.getAttribute('position');
      let soleBottomMin = Infinity;
      let soleBottomMax = -Infinity;
      for (let i = 0; i < solePos.count; i++) {
        if (solePos.getY(i) < -0.045) {
          const wy = v.fromBufferAttribute(solePos, i).applyMatrix4(sole.matrixWorld).y;
          if (wy < soleBottomMin) soleBottomMin = wy;
          if (wy > soleBottomMax) soleBottomMax = wy;
        }
      }
      const cornerDelta = soleBottomMax - soleBottomMin;
      assert.ok(
        cornerDelta < 0.002,
        `stance @ ${seconds}s ${leg.root.name} 足爪底垫倾斜: delta=${cornerDelta.toFixed(5)} m`,
      );
    }
  }
});

test('姿态演示在播放任意时刻后执行静态复位能精确回到原始姿态', () => {
  const rig = createWalker();
  const snapshot = () => ({
    bodyPos: rig.bodyGroup.position.toArray(),
    bodyRot: [rig.bodyGroup.rotation.x, rig.bodyGroup.rotation.y, rig.bodyGroup.rotation.z],
    hatchX: rig.hatchPivot.rotation.x,
    antRot: rig.pods.map(p => [p.frontWhipPivot.rotation.x, p.rearWhipPivot.rotation.x]),
    legs: rig.legs.map(l => [
      l.root.position.y,
      l.hipGroup.rotation.z,
      l.kneePivot.position.y,
      l.kneePivot.rotation.z,
      l.lowerPivot.position.y,
      l.lowerPivot.rotation.z,
    ]),
  });

  const baseline = snapshot();
  applyWalkerPose(rig, 'idle', 2.3);
  assert.notEqual(rig.hatchPivot.rotation.x, baseline.hatchX, '待机散热演示未驱动顶盖翻盖');
  applyWalkerPose(rig, 'stance', 2.0);
  assert.ok(rig.bodyGroup.position.y < -0.05, '重心压低演示未下移上半身');

  restoreStaticPose(rig);
  // 校验所有活动件精确复位（注意 stance 会修改 kneePivot.position.y，检查是否需要复位！）
  const after = snapshot();
  assert.deepEqual(after.bodyPos, baseline.bodyPos);
  assert.deepEqual(after.bodyRot, baseline.bodyRot);
  assert.equal(after.hatchX, baseline.hatchX);
  assert.deepEqual(after.antRot, baseline.antRot);
  assert.deepEqual(after.legs, baseline.legs);
});

// 真三维网格穿插校验：基于射线奇数穿刺 + 边与三角面相交（排除斜向物体 AABB 虚交干扰）
function assertPartClearOfSolid(part, target, contextLabel) {
  const getWorldTris = obj => {
    const geom = obj.geometry;
    const pos = geom.getAttribute('position');
    const idx = geom.getIndex();
    const tris = [];
    const gv = i => new T.Vector3().fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
    if (idx) {
      for (let i = 0; i < idx.count; i += 3) {
        tris.push([gv(idx.getX(i)), gv(idx.getX(i + 1)), gv(idx.getX(i + 2))]);
      }
    } else {
      for (let i = 0; i < pos.count; i += 3) {
        tris.push([gv(i), gv(i + 1), gv(i + 2)]);
      }
    }
    return tris;
  };
  const segIntersectsTri = (p, q, a, b, c, ray, hit) => {
    const dir = new T.Vector3().subVectors(q, p);
    const len = dir.length();
    if (len < 1e-12) return false;
    dir.divideScalar(len);
    ray.set(p, dir);
    return ray.intersectTriangle(a, b, c, false, hit) !== null && p.distanceTo(hit) <= len + 1e-9;
  };

  const targetBox = new T.Box3().setFromObject(target);
  const partBox = new T.Box3().setFromObject(part);
  if (!partBox.intersectsBox(targetBox)) return;

  const targetTris = getWorldTris(target);
  const ray = new T.Ray();
  const hit = new T.Vector3();
  const upDir = new T.Vector3(0, 1, 0);
  const v = new T.Vector3();

  const pos = part.geometry.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(part.matrixWorld);
    if (!targetBox.containsPoint(v)) continue;
    ray.set(v, upDir);
    let hits = 0;
    for (const tri of targetTris) {
      if (ray.intersectTriangle(tri[0], tri[1], tri[2], false, hit)) hits++;
    }
    assert.equal(hits % 2, 0, `${contextLabel} ${part.name} 顶点 #${i} 穿入 ${target.name} 内部`);
  }

  const partTris = getWorldTris(part);
  for (const t1 of partTris) {
    for (const t2 of targetTris) {
      for (let e = 0; e < 3; e++) {
        assert.ok(
          !segIntersectsTri(t1[e], t1[(e + 1) % 3], t2[0], t2[1], t2[2], ray, hit) &&
            !segIntersectsTri(t2[e], t2[(e + 1) % 3], t1[0], t1[1], t1[2], ray, hit),
          `${contextLabel} ${part.name} 与 ${target.name} 发生三角面交叉`,
        );
      }
    }
  }
}

test('stance 全周期四足薄荷绿辅助拉板及凹槽不得穿入橙色下围裙实体内部', () => {
  const rig = createWalker();
  const skirt = rig.torso.getObjectByName('橙色下围裙');
  assert.ok(skirt, '缺少 橙色下围裙');

  for (const seconds of [0, 1.0, 2.0, 3.0]) {
    applyWalkerPose(rig, 'stance', seconds);
    rig.root.updateMatrixWorld(true);
    for (const leg of rig.legs) {
      for (const partName of ['薄荷绿辅助拉板', '辅助拉板三角凹槽']) {
        const part = leg.hipGroup.getObjectByName(partName);
        assert.ok(part, `${leg.root.name} 缺少 ${partName}`);
        assertPartClearOfSolid(part, skirt, `stance @ ${seconds}s ${leg.root.name}`);
      }
    }
  }
});

test('salvo 连续分镜全关键帧四足精确接地、翼舱不穿插、导弹弹道正常且能严格静态复位', () => {
  const rig = createWalker();
  const scene = new T.Scene();
  scene.add(rig.root);

  const sampleTimes = [0.8, 3.0, 6.5, 10.8, 12.3, 14.3, 18.0, 22.0];
  const v = new T.Vector3();
  const minWorldY = rootObj => {
    let minY = Infinity;
    rootObj.traverse(obj => {
      if (!obj.isMesh || obj.material?.transparent) return;
      const pos = obj.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const y = v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld).y;
        if (y < minY) minY = y;
      }
    });
    return minY;
  };

  for (const seconds of sampleTimes) {
    applyWalkerPose(rig, 'salvo', seconds);
    rig.root.updateMatrixWorld(true);

    // 1. 四足底垫严格接地水平
    for (const leg of rig.legs) {
      const footGroup = leg.footGroup;
      const footMinY = minWorldY(footGroup);
      assert.ok(Math.abs(footMinY) < 0.002, `salvo @ ${seconds}s ${leg.root.name} 足爪偏离地面: ${footMinY.toFixed(5)} m`);
    }

    // 2. 上仰展开后的左右翼舱主壳不得与中央主舱及后腿大护盾发生穿插
    const leftShellBox = new T.Box3().setFromObject(rig.pods[0].pod.getObjectByName('翼舱装甲主壳'));
    const rightShellBox = new T.Box3().setFromObject(rig.pods[1].pod.getObjectByName('翼舱装甲主壳'));
    const torsoBox = new T.Box3().setFromObject(rig.torso);
    assert.ok(!leftShellBox.intersectsBox(torsoBox), `salvo @ ${seconds}s 近侧翼舱与中央主舱穿插`);
    assert.ok(!rightShellBox.intersectsBox(torsoBox), `salvo @ ${seconds}s 远侧翼舱与中央主舱穿插`);

    const rearNearShieldBox = new T.Box3().setFromObject(rig.legs[2].shieldGroup);
    const rearFarShieldBox = new T.Box3().setFromObject(rig.legs[3].shieldGroup);
    assert.ok(!leftShellBox.intersectsBox(rearNearShieldBox), `salvo @ ${seconds}s 近侧翼舱与近后腿护盾穿插`);
    assert.ok(!rightShellBox.intersectsBox(rearFarShieldBox), `salvo @ ${seconds}s 远侧翼舱与远后腿护盾穿插`);
  }

  // 3. 验证导弹两段弹道：冷弹无焰前推 -> 0.18s 后二次点火高速爬升
  const origin = new T.Vector3(0.85, 2.0, 0.7);
  const fwd = new T.Vector3(0, 0.25, 1).normalize();
  const cold = evaluateMissileFlight(12.2, 12.3, origin, fwd, 1);
  const hot = evaluateMissileFlight(12.2, 12.6, origin, fwd, 1);
  assert.ok(cold && cold.flame === 0 && cold.pos.distanceTo(origin) > 0.2, '冷弹阶段行为异常');
  assert.ok(hot && hot.flame > 0.8 && hot.pos.distanceTo(origin) > 1.5, '二级点火爬升阶段行为异常');

  // 4. 严格静态复位：所有舱门、翼舱俯仰、滑轨、锁定灯与导弹均 100% 归零
  restoreStaticPose(rig);
  for (const pod of rig.pods) {
    assert.equal(pod.podPivot.rotation.x, 0);
    assert.equal(pod.liftFrame.position.y, 0);
    assert.equal(pod.podSlideGroup.position.z, 0);
    assert.equal(pod.upperDoorPivot.rotation.x, 0);
    assert.equal(pod.lowerDoorPivot.rotation.x, 0);
    for (const arm of pod.arms) {
      assert.equal(arm.pivot.rotation.z, pod.side * pod.armAlpha0);
    }
    for (const msl of pod.missiles) {
      assert.equal(msl.group.visible, false);
    }
  }
  assert.equal(rig.materials.lockLed.emissiveIntensity, 0);
  assert.equal(rig.drumPivot.rotation.x, 0);
});

test('全动作机械运动副连续性、液压缸行程共线与四足刚体定长 IK 防浮空校验', () => {
  const rig = createWalker();
  const scene = new T.Scene();
  scene.add(rig.root);

  const cases = [
    ...([0, 3.0, 6.8, 9.0, 11.0, 12.42, 14.2, 18.0, 22.0].map(t => ['salvo', t])),
    ...([1.5, 4.0].map(t => ['deploy', t])),
    ...([1.1, 2.8].map(t => ['fire', t])),
    ...([1.0, 2.0].map(t => ['stance', t])),
  ];

  const pA = new T.Vector3();
  const pB = new T.Vector3();
  const dir = new T.Vector3();
  const axisBarrel = new T.Vector3();
  const axisRod = new T.Vector3();
  const hipTarget = new T.Vector3();
  const hipActual = new T.Vector3();
  const kneeEnd = new T.Vector3();
  const kneeOrig = new T.Vector3();
  const ankleEnd = new T.Vector3();
  const ankleOrig = new T.Vector3();
  const v = new T.Vector3();
  const footZero = new T.Vector3();

  // 记录静置各足底世界中心用于验证无横向滑步
  rig.root.updateMatrixWorld(true);
  const baseFootXZ = rig.legs.map(leg => {
    const pos = new T.Vector3();
    leg.footGroup.getWorldPosition(pos);
    return [pos.x, pos.z];
  });

  const assertCylinderAligned = (cyl, label) => {
    cyl.anchorA.getWorldPosition(pA);
    cyl.anchorB.getWorldPosition(pB);
    const dist = pA.distanceTo(pB);
    assert.ok(
      dist >= cyl.minLen && dist <= cyl.maxLen,
      `${label} ${cyl.name} 行程超限: dist=${dist.toFixed(4)}m，允许 [${cyl.minLen}, ${cyl.maxLen}]`,
    );
    dir.subVectors(pB, pA).normalize();
    axisBarrel.set(0, 0, 1).transformDirection(cyl.barrelGroup.matrixWorld).normalize();
    axisRod.set(0, 0, 1).transformDirection(cyl.rodGroup.matrixWorld).normalize();
    const dotB = axisBarrel.dot(dir);
    const dotR = axisRod.dot(dir.clone().negate());
    assert.ok(dotB > 0.99996, `${label} ${cyl.name} 缸筒未共线: dot=${dotB.toFixed(6)}`);
    assert.ok(dotR > 0.99996, `${label} ${cyl.name} 活塞杆未共线: dot=${dotR.toFixed(6)}`);
  };

  const skirt = rig.torso.getObjectByName('橙色下围裙');

  for (const [clip, seconds] of cases) {
    applyWalkerPose(rig, clip, seconds);
    rig.root.updateMatrixWorld(true);
    const label = `${clip} @ ${seconds}s`;

    // 1. 翼舱 8 根平行摇臂零脱节 + 4 根翼舱液压缸共线且合法行程
    const torsoBox = new T.Box3().setFromObject(rig.torso);
    for (const [pIdx, pod] of rig.pods.entries()) {
      for (const [aIdx, arm] of pod.arms.entries()) {
        arm.innerAnchor.getWorldPosition(pA);
        pod.armMountAnchors[aIdx].getWorldPosition(pB);
        assert.ok(pA.distanceTo(pB) < 0.001, `${label} 翼舱${pIdx}摇臂${aIdx}内销脱节: ${pA.distanceTo(pB).toFixed(5)}m`);

        arm.outerAnchor.getWorldPosition(pA);
        pod.armLiftAnchors[aIdx].getWorldPosition(pB);
        assert.ok(pA.distanceTo(pB) < 0.001, `${label} 翼舱${pIdx}摇臂${aIdx}外销脱节: ${pA.distanceTo(pB).toFixed(5)}m`);
      }

      assertCylinderAligned(pod.liftCyl, label);
      assertCylinderAligned(pod.pitchCyl, label);

      const podShellBox = new T.Box3().setFromObject(pod.pod.getObjectByName('翼舱装甲主壳'));
      assert.ok(!podShellBox.intersectsBox(torsoBox), `${label} 翼舱${pIdx}主壳与中央主舱穿插`);
      const rearShieldBox = new T.Box3().setFromObject(rig.legs[2 + pIdx].shieldGroup);
      assert.ok(!podShellBox.intersectsBox(rearShieldBox), `${label} 翼舱${pIdx}主壳与后腿护盾穿插`);
    }

    // 2. 四足髋座刚性绑定、定长二连杆 IK 零脱臼、上臂液压缸共线与精确水平接地
    for (const [lIdx, leg] of rig.legs.entries()) {
      hipTarget.set(...leg.ik.hipLocal).applyMatrix4(rig.bodyGroup.matrixWorld);
      leg.root.getWorldPosition(hipActual);
      assert.ok(
        hipActual.distanceTo(hipTarget) < 0.001,
        `${label} ${leg.root.name} 髋座未随底盘刚性联动: err=${hipActual.distanceTo(hipTarget).toFixed(5)}m`,
      );

      leg.kneeEndAnchor.getWorldPosition(kneeEnd);
      leg.kneePivot.getWorldPosition(kneeOrig);
      assert.ok(kneeEnd.distanceTo(kneeOrig) < 0.001, `${label} ${leg.root.name} 膝关节定长脱臼`);

      leg.ankleEndAnchor.getWorldPosition(ankleEnd);
      leg.lowerPivot.getWorldPosition(ankleOrig);
      assert.ok(ankleEnd.distanceTo(ankleOrig) < 0.001, `${label} ${leg.root.name} 踝关节定长脱臼`);

      assertCylinderAligned(leg.hipCyl, label);

      // 接地最低点与水平定位（不滑步）
      leg.footGroup.getWorldPosition(footZero);
      assert.ok(
        Math.hypot(footZero.x - baseFootXZ[lIdx][0], footZero.z - baseFootXZ[lIdx][1]) < 0.002,
        `${label} ${leg.root.name} 足爪发生地面滑步`,
      );

      const sole = leg.footGroup.getObjectByName('足爪底垫');
      const solePos = sole.geometry.getAttribute('position');
      let minY = Infinity;
      let bottomMin = Infinity;
      let bottomMax = -Infinity;
      for (let i = 0; i < solePos.count; i++) {
        const wy = v.fromBufferAttribute(solePos, i).applyMatrix4(sole.matrixWorld).y;
        if (wy < minY) minY = wy;
        if (solePos.getY(i) < -0.045) {
          if (wy < bottomMin) bottomMin = wy;
          if (wy > bottomMax) bottomMax = wy;
        }
      }
      assert.ok(Math.abs(minY) < 0.002, `${label} ${leg.root.name} 足爪底垫未贴地: ${minY.toFixed(5)}m`);
      assert.ok(bottomMax - bottomMin < 0.002, `${label} ${leg.root.name} 足爪底垫未保持水平`);

      assertPartClearOfSolid(leg.hipGroup.getObjectByName('薄荷绿辅助拉板'), skirt, `${label} ${leg.root.name}`);
    }
  }

  // 3. 验证发射后坐仅作用在滑动箱体上，升降基座纹丝不动
  applyWalkerPose(rig, 'fire', 0.5);
  rig.root.updateMatrixWorld(true);
  const calmLiftPos = rig.pods[0].liftFrame.position.clone();
  const calmSlideZ = rig.pods[0].podSlideGroup.position.z;

  applyWalkerPose(rig, 'fire', 1.13);
  rig.root.updateMatrixWorld(true);
  const recoilLiftPos = rig.pods[0].liftFrame.position.clone();
  const recoilSlideZ = rig.pods[0].podSlideGroup.position.z;

  assert.equal(Math.abs(calmSlideZ), 0);
  assert.ok(recoilSlideZ < -0.03, `齐射后坐滑轨位移不足: ${recoilSlideZ.toFixed(4)}m`);
  assert.ok(calmLiftPos.distanceTo(recoilLiftPos) < 1e-6, '发射后坐时升降基座发生异常浮动');
});

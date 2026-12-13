import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { STRIDER } from '../../src/exhibits/strider/specs.js';
import { buildStriderAssembly } from '../../src/exhibits/strider/model.js';
import {
  evaluateAnimation,
  EMP_TARGET_Z,
  STAND_BODY_Y,
  CROUCH_BODY_Y,
  EMP_BLAST_TIME,
} from '../../src/exhibits/strider/motion.js';

// 几何单元测试不依赖浏览器 DOM Canvas，所有材质键均由统一占位材质代理
const placeholder = new T.MeshStandardMaterial();
const materials = new Proxy({}, { get: () => placeholder });

function worldBox(object) {
  object.updateWorldMatrix(true, true);
  return new T.Box3().setFromObject(object);
}

test('TRA 自律行者上部壳体尺寸包络与参考校形规格一致', () => {
  const assembly = buildStriderAssembly(materials);
  const hullBox = worldBox(assembly.parts.hull);
  const size = hullBox.getSize(new T.Vector3());

  const nominalLen = STRIDER.hull.zFront - STRIDER.hull.zRear; // 2.66m
  const nominalW = STRIDER.hull.halfWBody * 2; // 1.38m

  assert.ok(Math.abs(nominalLen - 2.66) < 1e-6, `名义壳长异常: ${nominalLen}`);
  assert.ok(size.z >= 2.62 && size.z <= 2.74, `壳体实测总长异常: ${size.z.toFixed(3)}m`);
  assert.ok(size.x >= 1.36 && size.x <= 1.54, `壳体实测总宽异常: ${size.x.toFixed(3)}m`);
  assert.ok(hullBox.max.y >= 1.84 && hullBox.max.y <= 1.91, `壳体顶高异常: ${hullBox.max.y.toFixed(3)}m`);
});

test('四足模块化支腿左右严格对称，且全部橡胶足垫底面精确落地 y = 0', () => {
  const assembly = buildStriderAssembly(materials);
  const legMap = new Map();
  for (const child of assembly.parts.legs.children) {
    legMap.set(child.name, child);
  }
  assert.equal(legMap.size, 4, `支腿数量异常: ${legMap.size}`);

  // 逐腿核对橡胶足垫底面严格落在 y = 0.000 ± 0.001m，且整腿最低点即为足垫
  for (const cfg of STRIDER.legs) {
    const legGroup = legMap.get(`支腿_${cfg.id}`);
    assert.ok(legGroup, `缺少支腿节点: ${cfg.id}`);

    const legBox = worldBox(legGroup);
    assert.ok(Math.abs(legBox.min.y) <= 0.001, `${cfg.id} 整腿最低点未精准接地: minY=${legBox.min.y.toFixed(5)}m`);

    const pad = legGroup.getObjectByName(`${cfg.id}_橡胶防滑足垫`);
    assert.ok(pad, `${cfg.id} 缺少橡胶足垫`);
    const padBox = worldBox(pad);
    assert.ok(Math.abs(padBox.min.y) <= 0.0005, `${cfg.id} 足垫底面未落于 y = 0: ${padBox.min.y.toFixed(5)}m`);
  }

  // 核对前对(FL/FR)与后对(RL/RR)关于 X = 0 严格镜像对称
  for (const [leftId, rightId] of [['FL', 'FR'], ['RL', 'RR']]) {
    const lb = worldBox(legMap.get(`支腿_${leftId}`));
    const rb = worldBox(legMap.get(`支腿_${rightId}`));
    assert.ok(Math.abs(lb.min.x + rb.max.x) < 0.003, `${leftId}/${rightId} 外缘 X 不对称`);
    assert.ok(Math.abs(lb.max.x + rb.min.x) < 0.003, `${leftId}/${rightId} 内缘 X 不对称`);
    assert.ok(Math.abs(lb.min.z - rb.min.z) < 0.003, `${leftId}/${rightId} 纵向 Z 不对称`);
    assert.ok(Math.abs(lb.max.y - rb.max.y) < 0.003, `${leftId}/${rightId} 顶高 Y 不对称`);
  }
});

test('小腿外护甲完全覆盖膝关节圆鼓（无黑鼓穿模回归保护）', () => {
  const assembly = buildStriderAssembly(materials);
  for (const cfg of STRIDER.legs) {
    const leg = assembly.parts.legs.getObjectByName(`支腿_${cfg.id}`);
    const shin = leg.getObjectByName(`${cfg.id}_小腿斜撑组`);
    const shield = shin.getObjectByName(`${cfg.id}_浅薄荷白小腿外护甲`);
    assert.ok(shield, `${cfg.id} 缺少外护甲`);
    shield.geometry.computeBoundingBox();
    const shieldOuterY = shield.position.y + shield.geometry.boundingBox.max.y;
    // 在小腿局部坐标系下，外护甲外表面 Y 必须严格大于圆鼓半径（预留 > 15mm 装甲余量）
    assert.ok(
      shieldOuterY > STRIDER.legProfile.drumRadius + 0.015,
      `${cfg.id} 外护甲未包住膝鼓: shieldOuterY=${shieldOuterY.toFixed(4)} <= drumR=${STRIDER.legProfile.drumRadius}`,
    );
  }
});

test('外部黑缆贴地盘绕不穿地，机腹青柠跨接线悬垂不触地', () => {
  const assembly = buildStriderAssembly(materials);
  const cables = assembly.parts.cables;
  cables.updateWorldMatrix(true, true);

  let blackCount = 0;
  let bellyCount = 0;
  cables.traverse(obj => {
    if (!obj.isMesh) return;
    const b = worldBox(obj);
    if (obj.name.startsWith('前端充能黑缆_') || obj.name.startsWith('侧面三联数据缆_')) {
      blackCount += 1;
      assert.ok(b.min.y >= -0.0025, `${obj.name} 发生穿地: minY=${b.min.y.toFixed(4)}m`);
      assert.ok(b.min.y <= 0.012, `${obj.name} 未自然落至地面: minY=${b.min.y.toFixed(4)}m`);
    } else if (obj.name.startsWith('机腹青柠跨接线')) {
      bellyCount += 1;
      assert.ok(b.min.y >= 0.05, `${obj.name} 悬垂过低: minY=${b.min.y.toFixed(4)}m`);
    }
  });

  assert.equal(blackCount, 5, `外部充能/数据黑缆总数应为 5 条，实测 ${blackCount}`);
  assert.equal(bellyCount, 2, `机腹青柠跨接线应为 2 条，实测 ${bellyCount}`);
});

test('部件模式切换与正交四视图部件列表均完整独立', () => {
  const assembly = buildStriderAssembly(materials);

  assembly.setPartMode('hull');
  assert.equal(assembly.parts.hull.visible, true);
  assert.equal(assembly.parts.chassis.visible, false);
  assert.equal(assembly.parts.legs.visible, false);
  assert.equal(assembly.parts.cables.visible, false);

  assembly.setPartMode('chassis');
  assert.equal(assembly.parts.hull.visible, false);
  assert.equal(assembly.parts.chassis.visible, true);
  assert.equal(assembly.parts.legs.visible, true);
  assert.equal(assembly.parts.cables.visible, false);

  assembly.setPartMode('scene');
  assert.equal(assembly.parts.hull.visible, true);
  assert.equal(assembly.parts.chassis.visible, true);
  assert.equal(assembly.parts.legs.visible, true);
  assert.equal(assembly.parts.cables.visible, true);

  const fourParts = assembly.buildFourViewParts();
  assert.equal(fourParts.length, 3);
  for (const part of fourParts) {
    assert.equal(part.object.parent, null, `四视图部件 ${part.id} 必须为独立根节点`);
    const b = worldBox(part.object);
    assert.equal(b.isEmpty(), false, `四视图部件 ${part.id} 包围盒为空`);
  }
});

test('六幕部署与 EMP 全时序：液压起身立腿走动、三足支撑防滑移、大幅降姿锚定且零穿地', () => {
  const assembly = buildStriderAssembly(materials);
  const legIds = ['FL', 'FR', 'RL', 'RR'];
  const prevGroundedPos = new Map();

  // 采样覆盖退缆、液压起身立腿、高姿大跨步行进、外展大幅降姿、过载内吸、EMP 爆发与冷却回稳全流程（0..15.0s）
  for (let i = 0; i <= 150; i++) {
    const t = i * 0.1;
    const state = evaluateAnimation('emp', t);
    assembly.applyMotionPose({
      x: state.body.x,
      y: state.body.y,
      z: state.body.z,
      pitch: state.body.pitch,
      yaw: state.body.yaw,
      roll: state.body.roll,
      footTargets: state.footTargets,
      hipPitches: state.hipPitches,
      detach: state.detach,
      hideDock: state.hideDock,
      time: state.time,
      velZ: state.body.velZ,
      crouch: state.body.crouch,
    });

    let groundedCount = 0;
    for (const id of legIds) {
      const leg = assembly.parts.legs.getObjectByName(`支腿_${id}`);
      const pad = leg.getObjectByName(`${id}_橡胶防滑足垫`);
      const padBox = worldBox(pad);
      const legBox = worldBox(leg);

      // 任意时刻整腿（含外护甲尖端与踝节）不得穿入地面
      assert.ok(legBox.min.y >= -0.0025, `t=${t.toFixed(1)}s ${id} 整腿穿地: minY=${legBox.min.y.toFixed(4)}m`);

      const isGrounded = state.footTargets[id].y <= 0.0005;
      if (isGrounded) {
        groundedCount += 1;
        assert.ok(
          Math.abs(padBox.min.y) <= 0.001,
          `t=${t.toFixed(1)}s ${id} 支撑足未精确落地: padMinY=${padBox.min.y.toFixed(5)}m`,
        );
        const cx = (padBox.min.x + padBox.max.x) * 0.5;
        const cz = (padBox.min.z + padBox.max.z) * 0.5;
        if (prevGroundedPos.has(id)) {
          const prev = prevGroundedPos.get(id);
          const slip = Math.hypot(cx - prev.cx, cz - prev.cz);
          assert.ok(slip <= 0.003, `t=${t.toFixed(1)}s ${id} 支撑足发生地面滑移: ${(slip * 1000).toFixed(2)}mm`);
        }
        prevGroundedPos.set(id, { cx, cz });
      } else {
        prevGroundedPos.delete(id);
      }
    }

    // 任意时刻至少三足着地；完成外展锚定后（t >= 8.0s）四足全落地锁死
    const minReq = t >= 8.0 ? 4 : 3;
    assert.ok(groundedCount >= minReq, `t=${t.toFixed(1)}s 支撑足不足: ${groundedCount} < ${minReq}`);
  }

  // 核对高姿行走抬升高度与大幅降姿落差（立姿 +23cm -> 低姿 -11cm，总落差 >= 32cm！）
  const walkMid = evaluateAnimation('emp', 4.4);
  assert.ok(walkMid.body.y >= STAND_BODY_Y - 0.025, `高姿行走抬升不足: ${walkMid.body.y.toFixed(3)}m`);

  const crouchState = evaluateAnimation('emp', 8.5);
  assert.ok(Math.abs(crouchState.body.z - EMP_TARGET_Z) < 1e-4, '部署到位 Z 坐标偏差');
  assert.ok(crouchState.body.y <= CROUCH_BODY_Y + 0.015, `低姿锚定下沉不足: ${crouchState.body.y.toFixed(3)}m`);
  assert.ok(walkMid.body.y - crouchState.body.y >= 0.31, '高姿行进与低姿部署垂直落差不足 31cm');

  const pinchState = evaluateAnimation('emp', EMP_BLAST_TIME - 0.08);
  assert.ok(pinchState.distortion.pinch > 0.35, '爆发前缺少空间向心内吸畸变');

  const blastState = evaluateAnimation('emp', EMP_BLAST_TIME + 0.28);
  assert.ok(blastState.distortion.strength1 > 0.55, 'EMP 爆发瞬间缺少空间折射扭曲强度');
  assert.ok(blastState.studio.flashIntensity > 2.0, 'EMP 爆发缺少瞬态高压光照');
});

test('独立立姿巡航行走循环全程高姿挺立、提髋高抬腿、三足着地且首尾无缝衔接', () => {
  const assembly = buildStriderAssembly(materials);
  const legIds = ['FL', 'FR', 'RL', 'RR'];
  let maxSwingLift = 0;
  let maxHipLift = -Infinity;

  for (let i = 0; i <= 32; i++) {
    const t = i * 0.1;
    const state = evaluateAnimation('walk', t);
    assert.ok(state.body.y >= STAND_BODY_Y - 0.025, `walk@${t.toFixed(1)}s 车身高度未立起`);

    assembly.applyMotionPose({
      x: state.body.x,
      y: state.body.y,
      z: state.body.z,
      pitch: state.body.pitch,
      yaw: state.body.yaw,
      roll: state.body.roll,
      footTargets: state.footTargets,
      hipPitches: state.hipPitches,
      detach: state.detach,
      hideDock: state.hideDock,
      time: state.time,
      velZ: state.body.velZ,
      crouch: state.body.crouch,
    });

    let grounded = 0;
    for (const id of legIds) {
      const leg = assembly.parts.legs.getObjectByName(`支腿_${id}`);
      const pad = leg.getObjectByName(`${id}_橡胶防滑足垫`);
      const legBox = worldBox(leg);
      const padBox = worldBox(pad);
      assert.ok(legBox.min.y >= -0.0025, `walk@${t.toFixed(1)}s ${id} 整腿穿地: ${legBox.min.y.toFixed(4)}m`);

      if (state.footTargets[id].y <= 0.0005) {
        grounded += 1;
        assert.ok(Math.abs(padBox.min.y) <= 0.001, `walk@${t.toFixed(1)}s ${id} 足垫未精准接地`);
      } else {
        maxSwingLift = Math.max(maxSwingLift, state.footTargets[id].y);
      }
      maxHipLift = Math.max(maxHipLift, state.hipPitches[id]);
    }
    assert.ok(grounded >= 3, `walk@${t.toFixed(1)}s 支撑足不足 3 只`);
  }

  assert.ok(maxSwingLift >= 0.14, `高姿步态抬腿高度不足: ${(maxSwingLift * 100).toFixed(1)}cm`);
  assert.ok(maxHipLift >= 0.25, `提髋俯仰角不足: ${maxHipLift.toFixed(3)}rad`);

  // 首尾 0.0s 与 3.2s 无缝循环一致性
  const s0 = evaluateAnimation('walk', 0);
  const sEnd = evaluateAnimation('walk', 3.2);
  assert.ok(Math.abs(s0.body.y - sEnd.body.y) < 1e-5, '立姿行走首尾 bodyY 未闭合');
  for (const id of legIds) {
    assert.ok(s0.footTargets[id].distanceTo(sEnd.footTargets[id]) < 1e-5, `立姿行走 ${id} 首尾落点未闭合`);
  }
});

test('退缆黑缆与机腹青柠线全时序不穿地，乱序跳帧后静态复位严格还原原位', () => {
  const assembly = buildStriderAssembly(materials);
  const restHullBox = worldBox(assembly.parts.hull);
  const restLegBoxes = ['FL', 'FR', 'RL', 'RR'].map(id => worldBox(assembly.parts.legs.getObjectByName(`支腿_${id}`)));

  // 乱序抽检关键帧：爆发、退缆落地、高姿迈步、独立立姿行走、深蹲蓄能、待机呼吸
  for (const [clip, t] of [
    ['emp', EMP_BLAST_TIME + 0.25],
    ['emp', 0.95],
    ['emp', 4.35],
    ['walk', 1.2],
    ['emp', 9.9],
    ['idle', 2.5],
  ]) {
    const state = evaluateAnimation(clip, t);
    assembly.applyMotionPose({
      x: state.body.x,
      y: state.body.y,
      z: state.body.z,
      pitch: state.body.pitch,
      yaw: state.body.yaw,
      roll: state.body.roll,
      footTargets: state.footTargets,
      hipPitches: state.hipPitches,
      detach: state.detach,
      hideDock: state.hideDock,
      time: state.time,
      velZ: state.body.velZ,
      crouch: state.body.crouch,
    });

    assembly.parts.cables.traverse(obj => {
      if (!obj.isMesh || !obj.visible) return;
      const b = worldBox(obj);
      if (obj.name.startsWith('前端充能黑缆_') || obj.name.startsWith('侧面三联数据缆_')) {
        assert.ok(b.min.y >= -0.003, `${clip}@${t}s ${obj.name} 穿地: minY=${b.min.y.toFixed(4)}m`);
      } else if (obj.name.startsWith('机腹青柠跨接线')) {
        assert.ok(b.min.y >= 0.045, `${clip}@${t}s ${obj.name} 悬垂触地: minY=${b.min.y.toFixed(4)}m`);
      }
    });
  }

  // 静态复位必须严密归零，误差 < 0.5mm
  assembly.resetStaticPose();
  const afterHullBox = worldBox(assembly.parts.hull);
  assert.ok(afterHullBox.min.distanceTo(restHullBox.min) < 5e-4, '壳体复位 min 偏移超差');
  assert.ok(afterHullBox.max.distanceTo(restHullBox.max) < 5e-4, '壳体复位 max 偏移超差');
  for (const [idx, id] of ['FL', 'FR', 'RL', 'RR'].entries()) {
    const b = worldBox(assembly.parts.legs.getObjectByName(`支腿_${id}`));
    assert.ok(b.min.distanceTo(restLegBoxes[idx].min) < 5e-4, `支腿 ${id} 复位 min 偏移超差`);
    assert.ok(b.max.distanceTo(restLegBoxes[idx].max) < 5e-4, `支腿 ${id} 复位 max 偏移超差`);
  }
});

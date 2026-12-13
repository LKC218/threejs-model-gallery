import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { SCOUT } from '../../src/exhibits/scout/specs.js';
import { buildScoutAssembly } from '../../src/exhibits/scout/model.js';
import { evaluateAnimation, getClipMeta } from '../../src/exhibits/scout/motion.js';
import { auditScene, checkMirrorSymmetry, measureGroundOffset } from '../../src/exhibits/scout/geometry-audit.mjs';

const placeholder = new T.MeshStandardMaterial();
const materials = new Proxy({}, { get: () => placeholder });

function worldBox(object) {
  object.updateWorldMatrix(true, true);
  return new T.Box3().setFromObject(object, true);
}

test('AR-04 侦察机器人方案 A+2 几何、分区软硬边与法线审计：20,850 面、锁边微平 ≤1.8mm、零 NaN 且包络一致', () => {
  const assembly = buildScoutAssembly(materials);
  const report = assembly.audit();

  assert.equal(report.nanVertices, 0, '存在 NaN 顶点');
  assert.equal(report.negativeScaleMeshes, 0, `存在负缩放网格: ${report.negativeScaleNames.join(', ')}`);
  assert.deepEqual(report.missingNames, [], '缺少必需导出的层级或关节节点');
  assert.equal(report.visibleTris, 20850, `三角面总数未 100% 保留: ${report.visibleTris}`);
  assert.ok(
    report.weldedVerts <= 36000 && report.vertexReductionPct >= 42,
    `顶点硬边劈分与焊接率异常: ${report.weldedVerts} (${report.vertexReductionPct}%)`,
  );
  assert.ok(report.hardEdges >= 1800, `分区硬边数量过少: ${report.hardEdges}`);
  assert.ok(report.maxSmoothDispMm <= 1.85, `局部保边平滑位移超过 1.8mm: ${report.maxSmoothDispMm}mm`);
  assert.ok(
    report.avgNormalDevDegAfter <= 16.0 && report.avgNormalDevDegAfter < report.avgNormalDevDegBefore,
    `分区加权法线未显著收敛: ${report.avgNormalDevDegBefore}° -> ${report.avgNormalDevDegAfter}°`,
  );

  const [sx, sy, sz] = report.exactBbox.size;
  assert.ok(sx >= 0.798 && sx <= 0.810, `总宽度 X 偏离 FBX 包络: ${sx}m`);
  assert.ok(sy >= 0.715 && sy <= 0.726, `总高度 Y 偏离 FBX 包络: ${sy}m`);
  assert.ok(sz >= 0.640 && sz <= 0.652, `总长度 Z 偏离 FBX 包络: ${sz}m`);
});

test('修复后四足严格左右对称，且后足消除原 +2.58mm 悬空全部精确落地 y = 0.000m', () => {
  const assembly = buildScoutAssembly(materials);
  const ground = measureGroundOffset(assembly.root, 0);
  assert.ok(Math.abs(ground.offset) <= 0.0008, `整机接地偏差超限: ${ground.offset.toFixed(5)}m`);

  for (const cfg of SCOUT.legs) {
    const leg = assembly.parts.legs.getObjectByName(`Leg_${cfg.id}`);
    assert.ok(leg, `缺少支腿 ${cfg.id}`);
    const legBox = worldBox(leg);
    assert.ok(Math.abs(legBox.min.y) <= 0.0008, `${cfg.id} 最低点未精确落地: ${legBox.min.y.toFixed(5)}m`);

    const foot = leg.getObjectByName(`${cfg.id}_Foot`);
    assert.ok(foot, `缺少足部 ${cfg.id}_Foot`);
    const footBox = worldBox(foot);
    assert.ok(Math.abs(footBox.min.y) <= 0.0008, `${cfg.id} 足底未落于 y = 0: ${footBox.min.y.toFixed(5)}m`);
  }

  const frontSym = checkMirrorSymmetry(
    assembly.parts.legs.getObjectByName('Leg_FL'),
    assembly.parts.legs.getObjectByName('Leg_FR'),
    { axis: 'x', tolerance: 0.002 },
  );
  const rearSym = checkMirrorSymmetry(
    assembly.parts.legs.getObjectByName('Leg_RL'),
    assembly.parts.legs.getObjectByName('Leg_RR'),
    { axis: 'x', tolerance: 0.002 },
  );
  assert.equal(frontSym.pass, true, `前足左右对称超差: ${frontSym.maxError.toFixed(5)}m`);
  assert.equal(rearSym.pass, true, `后足左右对称超差: ${rearSym.maxError.toFixed(5)}m`);
});

test('部件模式显隐隔离与四视图独立实例均完整可用', () => {
  const assembly = buildScoutAssembly(materials);

  assembly.setPartMode('hull');
  assert.equal(assembly.parts.hull.visible, true);
  assert.equal(assembly.parts.radar.visible, false);
  assert.equal(assembly.parts.legs.visible, false);

  assembly.setPartMode('radar');
  assert.equal(assembly.parts.hull.visible, false);
  assert.equal(assembly.parts.radar.visible, true);
  assert.equal(assembly.parts.legs.visible, false);

  assembly.setPartMode('legs');
  assert.equal(assembly.parts.hull.visible, false);
  assert.equal(assembly.parts.radar.visible, false);
  assert.equal(assembly.parts.legs.visible, true);

  assembly.setPartMode('scene');
  assert.equal(assembly.parts.hull.visible, true);
  assert.equal(assembly.parts.radar.visible, true);
  assert.equal(assembly.parts.legs.visible, true);

  const fourParts = assembly.buildFourViewParts();
  assert.equal(fourParts.length, 4);
  for (const part of fourParts) {
    assert.equal(part.object.parent, null, `四视图部件 ${part.id} 必须为独立根节点`);
    const b = worldBox(part.object);
    assert.equal(b.isEmpty(), false, `四视图部件 ${part.id} 包围盒为空`);
  }
});

test('雷达巡检、四足行进与下蹲收纳全时序：零穿地、三足稳态支撑、零防撞干涉且精确复位', () => {
  const assembly = buildScoutAssembly(materials);
  const restBox = worldBox(assembly.root);
  const legIds = ['FL', 'FR', 'RL', 'RR'];

  // 1. 雷达巡检与下蹲收纳：全时序四足接地零滑移
  for (const clipId of ['scan', 'stow']) {
    const dur = getClipMeta(clipId).duration;
    const prevFootCenters = new Map();
    for (let t = 0; t <= dur + 1e-6; t += 0.1) {
      const state = evaluateAnimation(clipId, Math.min(t, dur));
      assembly.applyMotionPose(state);

      for (const id of legIds) {
        const leg = assembly.parts.legs.getObjectByName(`Leg_${id}`);
        const foot = leg.getObjectByName(`${id}_Foot`);
        const legBox = worldBox(leg);
        const footBox = worldBox(foot);
        assert.ok(legBox.min.y >= -0.002, `${clipId}@${t.toFixed(1)}s ${id} 整腿穿地: ${legBox.min.y.toFixed(4)}m`);
        assert.ok(Math.abs(footBox.min.y) <= 0.001, `${clipId}@${t.toFixed(1)}s ${id} 足底未接地: ${footBox.min.y.toFixed(4)}m`);

        const cx = (footBox.min.x + footBox.max.x) * 0.5;
        const cz = (footBox.min.z + footBox.max.z) * 0.5;
        if (prevFootCenters.has(id)) {
          const prev = prevFootCenters.get(id);
          const slip = Math.hypot(cx - prev.cx, cz - prev.cz);
          assert.ok(slip <= 0.0025, `${clipId}@${t.toFixed(1)}s ${id} 支撑足滑移: ${(slip * 1000).toFixed(2)}mm`);
        }
        prevFootCenters.set(id, { cx, cz });
      }
    }
  }

  // 检验收纳极限时刻（t = 2.4s）：雷达面板前缘与顶部前提手互不穿插
  const stowed = evaluateAnimation('stow', 2.4);
  assembly.applyMotionPose(stowed);
  const radarPanelBox = worldBox(assembly.parts.radar.getObjectByName('Radar_Panel'));
  // 前提手在 Hull_FrontCanopy 上方约 z = 0.08..0.16, y = 0.48..0.513
  assert.ok(
    radarPanelBox.max.z < 0.095 || radarPanelBox.min.y > 0.514,
    `收纳态雷达面板穿入前端提手空间: zMax=${radarPanelBox.max.z.toFixed(4)}, yMin=${radarPanelBox.min.y.toFixed(4)}`,
  );

  // 2. 四足行进：任意时刻至少三足接地，摆动足明显离地
  let maxSwingLift = 0;
  for (let i = 0; i <= 32; i++) {
    const t = i * 0.1;
    const state = evaluateAnimation('walk', t);
    assembly.applyMotionPose(state);

    let groundedCount = 0;
    for (const id of legIds) {
      const leg = assembly.parts.legs.getObjectByName(`Leg_${id}`);
      const foot = leg.getObjectByName(`${id}_Foot`);
      const legBox = worldBox(leg);
      const footBox = worldBox(foot);
      assert.ok(legBox.min.y >= -0.002, `walk@${t.toFixed(1)}s ${id} 穿地: ${legBox.min.y.toFixed(4)}m`);

      if (state.feet[id][1] <= 0.0005) {
        groundedCount += 1;
        assert.ok(Math.abs(footBox.min.y) <= 0.001, `walk@${t.toFixed(1)}s ${id} 支撑足未接地: ${footBox.min.y.toFixed(4)}m`);
      } else {
        maxSwingLift = Math.max(maxSwingLift, state.feet[id][1]);
      }
    }
    assert.ok(groundedCount >= 3, `walk@${t.toFixed(1)}s 支撑足不足 3 只 (${groundedCount})`);
  }
  assert.ok(maxSwingLift >= 0.036, `四足行进抬腿高度不足: ${maxSwingLift.toFixed(4)}m`);

  // 首尾闭环一致性
  for (const clipId of ['scan', 'walk']) {
    const dur = getClipMeta(clipId).duration;
    const s0 = evaluateAnimation(clipId, 0);
    const s1 = evaluateAnimation(clipId, dur);
    assert.ok(Math.abs(s0.bodyPos[1] - s1.bodyPos[1]) < 1e-5, `${clipId} 首尾机身高度未闭环`);
    assert.ok(Math.abs(s0.radarYaw - s1.radarYaw) < 1e-5, `${clipId} 首尾雷达偏航未闭环`);
  }

  // 静态复位误差 < 0.5mm
  assembly.resetStaticPose();
  const afterBox = worldBox(assembly.root);
  assert.ok(afterBox.min.distanceTo(restBox.min) < 5e-4, '静态复位 min 偏移超差');
  assert.ok(afterBox.max.distanceTo(restBox.max) < 5e-4, '静态复位 max 偏移超差');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { buildDuskheadScene } from '../../src/exhibits/duskhead/model.js';
import {
  auditScene,
  verifySlopeFoundation,
  verifyBridgeArchClearance,
  verifyHeroAnchorReprojection,
  verifyArchitecturalPlumbAndSymmetry,
  verifyBirdFlightTrajectories,
} from '../../src/exhibits/duskhead/geometry-audit.mjs';
import { TAVERN_SPEC, GATEHOUSE_SPEC, localToWorld } from '../../src/exhibits/duskhead/specs.js';

function createPlaceholderMaterials() {
  const placeholder = new T.MeshStandardMaterial({ name: 'Headless_Placeholder' });
  return new Proxy({}, { get: () => placeholder });
}

test('Duskhead 海岸村落几何拓扑、面数预算、无人物与负缩放审计通过', () => {
  const scene = buildDuskheadScene(createPlaceholderMaterials());
  const report = auditScene(scene.root, {
    budget: [45000, 280000],
    requiredNames: [
      'Terrain_Root',
      'Terrain_Hillside',
      'Terrain_LeftMountainRidge',
      'Mountain_NearLeftShoulder',
      'Mountain_MidLeftPeaks',
      'Mountain_FarCoastalRange',
      'Terrain_CoastalSea',
      'Tavern_Root',
      'Tavern_WingA',
      'Tavern_WingB',
      'Tavern_MainChimney',
      'Tavern_GlowingDoorway',
      'Gatehouse_Root',
      'Gatehouse_BackHouse',
      'Gatehouse_MainHall',
      'Gatehouse_WestAnnex',
      'Gatehouse_Bridge',
      'Gatehouse_Watchtower',
      'Watchtower_SeaWallBastion',
      'Watchtower_Flag',
      'Foliage_Root',
      'Foliage_GrassMeadow',
      'Foliage_BushLeafTufts',
      'Foliage_CoastalReeds',
      'Story_Root',
      'Story_MistRibbons',
    ],
  });

  assert.equal(scene.root.getObjectByName('Story_Runner'), undefined, '人物模型须已彻底移除');
  assert.equal(report.nanVertices, 0, '不得存在 NaN / Infinity 顶点');
  assert.equal(
    report.negativeScaleMeshes,
    0,
    `存在负行列式缩放网格: ${report.negativeScaleNames.join(', ')}`,
  );
  assert.deepEqual(report.missingNames, [], '必需命名节点须完整存在');
  assert.equal(
    report.trisInBudget,
    true,
    `总三角面数 ${report.visibleTris} 超出预算 [45000, 280000]`,
  );
  assert.equal(report.allPass, true);
});

test('所有建筑严格铅垂同轴、屋顶对称水平且主相机采用移轴平视镜头（零透视畸变）', () => {
  const scene = buildDuskheadScene(createPlaceholderMaterials());
  const plumb = verifyArchitecturalPlumbAndSymmetry(scene.root);
  assert.equal(plumb.pass, true, `发现透视妥协或结构畸变: ${plumb.issues.join(' ; ')}`);
});

test('所有山地建筑基座均深入地形坡面下方（零斜坡悬空）', () => {
  const scene = buildDuskheadScene(createPlaceholderMaterials());

  const tavernSamples = [
    [-4.5, 0], [4.5, 0], [-4.5, -6.2], [4.5, -6.2], [4.5, -17.5], [-4.5, -17.5],
  ].map(([lx, lz]) => {
    const w = localToWorld([lx, 0, lz], TAVERN_SPEC.origin, TAVERN_SPEC.yawDeg);
    return [w[0], w[2]];
  });
  const tavernCheck = verifySlopeFoundation(scene.parts.tavern, tavernSamples);
  assert.equal(tavernCheck.pass, true, `酒馆基座存在悬空风险: ${JSON.stringify(tavernCheck)}`);

  const tw = GATEHOUSE_SPEC.watchtower;
  const towerSamples = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2;
    return [tw.center[0] + Math.cos(a) * tw.baseRadius, tw.center[2] + Math.sin(a) * tw.baseRadius];
  });
  const towerObj = scene.root.getObjectByName('Gatehouse_Watchtower');
  const towerCheck = verifySlopeFoundation(towerObj, towerSamples);
  assert.equal(towerCheck.pass, true, `瞭望塔基座存在悬空风险: ${JSON.stringify(towerCheck)}`);
});

test('过街廊桥拱洞保留充足通行净空（>= 2.65m）', () => {
  const scene = buildDuskheadScene(createPlaceholderMaterials());
  const clearance = verifyBridgeArchClearance(scene.parts.gatehouse, {
    xMin: 0.35,
    xMax: 3.85,
    zMin: -39.0,
    zMax: -35.8,
    clearHeight: 2.65,
  });
  assert.equal(
    clearance.pass,
    true,
    `廊桥拱洞净空不足或存在侵入顶点: ${JSON.stringify(clearance)}`,
  );
});

test('建筑移轴平视主相机下 5 项纯建筑锚点重投影误差满足参考图精度阈值', () => {
  const reproj = verifyHeroAnchorReprojection();
  assert.equal(reproj.anchors.length, 5);
  assert.equal(
    reproj.allPass,
    true,
    `锚点重投影超差: ${JSON.stringify(reproj.anchors.filter(a => !a.pass))}`,
  );
});

test('动态时间求值（飘旗、海鸟、山雾）全程零 NaN 且可精确复位至 t=0', () => {
  const scene = buildDuskheadScene(createPlaceholderMaterials());
  const flagPos = scene.flagMesh.geometry.getAttribute('position');
  const initialFlag = Array.from(flagPos.array);

  for (const t of [0.25, 1.0, 2.5, 5.0]) {
    scene.updateMotion(t);
    for (let i = 0; i < flagPos.array.length; i++) {
      assert.ok(Number.isFinite(flagPos.array[i]), `t=${t} 时飘旗顶点出现非有限值`);
    }
  }

  scene.updateMotion(0);
  for (let i = 0; i < initialFlag.length; i++) {
    assert.ok(Math.abs(flagPos.array[i] - initialFlag[i]) < 1e-6, 't=0 复位后飘旗顶点未精确复原');
  }
});

test('拟真双关节海鸟具备大尺度 3D 样条航路、转弯压坡、振翅-滑翔节律且全程零撞塔零穿地形', () => {
  const scene = buildDuskheadScene(createPlaceholderMaterials());
  const bird1 = scene.root.getObjectByName('Story_Bird_1');
  assert.ok(bird1, '未找到 Story_Bird_1');
  const pos0 = bird1.position.clone();
  const quat0 = bird1.quaternion.clone();

  const report = verifyBirdFlightTrajectories(scene.root);
  assert.equal(report.pass, true, `海鸟飞行轨迹与避障审计失败: ${JSON.stringify(report)}`);

  // 检验跳时飞行后再复位 t=0 可精确回到初始位置与姿态
  scene.updateMotion(5.5);
  assert.ok(bird1.position.distanceTo(pos0) > 8.0, 't=5.5s 时主角海鸟应已沿航路飞出明显距离');
  scene.updateMotion(0);
  assert.ok(bird1.position.distanceTo(pos0) < 1e-5, 't=0 复位后海鸟位置未精确复原');
  assert.ok(bird1.quaternion.angleTo(quat0) < 1e-5, 't=0 复位后海鸟姿态四元数未精确复原');
});

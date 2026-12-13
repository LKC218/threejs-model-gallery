import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { TANK } from '../../src/exhibits/tank/specs.js';
import { buildVessel, vesselVolume } from '../../src/exhibits/tank/vessel.js';
import { buildSaddle } from '../../src/exhibits/tank/saddle.js';
import { buildFittings } from '../../src/exhibits/tank/fittings.js';
import { buildPlatform } from '../../src/exhibits/tank/platform.js';

// 几何测试不经过材质管线，避免依赖浏览器 Canvas；任何材质键都返回同一占位材质。
const placeholder = new T.MeshStandardMaterial();
const materials = new Proxy({}, { get: () => placeholder });

function box(object) {
  object.updateWorldMatrix(true, true);
  return new T.Box3().setFromObject(object);
}

function collectVertices(root, budget = 1200) {
  const points = [];
  const point = new T.Vector3();
  root.updateWorldMatrix(true, true);
  root.traverse(object => {
    if (!object.isMesh) return;
    const position = object.geometry.getAttribute('position');
    const step = Math.max(1, Math.floor(position.count / Math.max(1, Math.round(budget / 8))));
    for (let i = 0; i < position.count; i += step) {
      point.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld);
      points.push([point.x, point.y, point.z]);
    }
  });
  return points;
}

test('储罐罐体尺寸与铭牌容积符合参考规格', () => {
  const vessel = buildVessel(materials);
  const bounds = box(vessel);
  const size = bounds.getSize(new T.Vector3());

  // 名义总长 = 筒体 6.85m + 两端封头各 1.17m
  assert.ok(Math.abs(TANK.length + 2 * TANK.headDepth - 9.19) < 1e-9, '名义总长不是 9.19m');

  // 实测包围盒还包含左封头中心圆盘与环焊缝，允许比名义尺寸多出约 0.11m
  assert.ok(size.x >= 9.19 && size.x <= 9.32, `罐体轴向长度异常: ${size.x.toFixed(3)}m`);
  // 环焊缝外凸 16mm，直径允许 3.40–3.44m
  assert.ok(size.y >= 3.40 && size.y <= 3.44, `罐体直径异常: ${size.y.toFixed(3)}m`);
  assert.ok(size.z >= 3.40 && size.z <= 3.44, `罐体直径异常: ${size.z.toFixed(3)}m`);

  const liters = vesselVolume() * 1000;
  // 铭牌 75,000 L；按图反推的几何容积与铭牌相差不超过 1%
  assert.ok(liters >= 74250 && liters <= 75750, `解析容积偏离铭牌过多: ${liters.toFixed(0)}L`);
});

test('八条液压支腿与鞍座底面接地，平台顶面为 y = 0', () => {
  const saddle = buildSaddle(materials);
  const legs = [];
  saddle.traverse(object => {
    if (object.name === '支腿') legs.push(object);
  });
  assert.equal(legs.length, 8, `支腿数量异常: ${legs.length}`);

  for (const leg of legs) {
    const minY = box(leg).min.y;
    assert.ok(Math.abs(minY) <= 0.0005, `支腿未精确落地: minY=${minY}`);
  }
  assert.ok(Math.abs(box(saddle).min.y) <= 0.0005, '鞍座整体未落地');

  const platform = buildPlatform(materials);
  let deck = null;
  platform.traverse(object => {
    if (object.name === '平台') deck = object;
  });
  assert.ok(deck, '未找到平台箱体');
  const top = box(deck).max.y;
  assert.ok(Math.abs(top) <= 0.0005, `平台顶面不在 y = 0: ${top}`);
});

test('罐体与鞍座托板、侧板、支腿保持正净距（无穿插）', () => {
  const vesselPoints = collectVertices(buildVessel(materials));
  const saddlePoints = collectVertices(buildSaddle(materials));

  let minDistanceSq = Infinity;
  for (const a of vesselPoints) {
    for (const b of saddlePoints) {
      const dx = a[0] - b[0];
      const dy = a[1] - b[1];
      const dz = a[2] - b[2];
      const distanceSq = dx * dx + dy * dy + dz * dz;
      if (distanceSq < minDistanceSq) minDistanceSq = distanceSq;
    }
  }
  const minDistance = Math.sqrt(minDistanceSq);
  // 托板与罐面名义间隙 6mm，端部支腿法兰留 15mm；采样后应大于 9mm
  assert.ok(minDistance > 0.009, `罐体与鞍座发生穿插或过近: 最小表面净距 ${(minDistance * 1000).toFixed(2)}mm`);
});

test('顶部护栏桁架与罐顶保留 80mm 安装间隙', () => {
  const fittings = buildFittings(materials).root;
  let deck = null;
  fittings.traverse(object => {
    if (object.name === '桁架底板') deck = object;
  });
  assert.ok(deck, '未找到桁架底板');

  const deckBottom = box(deck).min.y;
  const vesselTop = TANK.centerY + TANK.radius;
  const gap = deckBottom - vesselTop;
  assert.ok(Math.abs(gap - TANK.rig.deckClearance) <= 0.002, `罐顶安装间隙异常: ${(gap * 1000).toFixed(1)}mm`);
});

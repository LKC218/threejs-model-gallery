import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { PAN, HOSE } from '../../src/exhibits/coolant/specs.js';
import { buildCoolantAssembly } from '../../src/exhibits/coolant/model.js';
import { createHoseCurve } from '../../src/exhibits/coolant/hose.js';

function meshBox(object) {
  object.updateWorldMatrix(true, true);
  return new T.Box3().setFromObject(object);
}

test('塑料接液盆尺寸、接地与导流嘴/提手外扩符合参考规格', () => {
  const { pan, setPartMode } = buildCoolantAssembly();
  setPartMode('pan');
  const box = meshBox(pan);

  // 接地误差不超过 0.5mm
  assert.ok(Math.abs(box.min.y) <= 0.0005, `接液盆底部未精确接地: minY=${box.min.y}`);
  // 总高度约 144mm (±3mm)
  assert.ok(Math.abs(box.max.y - PAN.height) <= 0.003, `接液盆高度偏差过大: maxY=${box.max.y}`);
  // 导流嘴向 -X 伸出至约 -0.32m
  assert.ok(box.min.x <= -0.31 && box.min.x >= -0.35, `导流嘴伸出量异常: minX=${box.min.x}`);
  // 右侧提手翼缘向 +X 伸出至约 +0.27m
  assert.ok(box.max.x >= 0.255 && box.max.x <= 0.285, `右侧提手外扩量异常: maxX=${box.max.x}`);
  // Z 方向跨度接近外径 444mm + 卷边
  const spanZ = box.max.z - box.min.z;
  assert.ok(spanZ >= 0.44 && spanZ <= 0.49, `接液盆 Z 跨度异常: ${spanZ}`);
});

test('冷却液排放管接地平稳且盘绕曲线无自交', () => {
  const { hose, setPartMode } = buildCoolantAssembly();
  setPartMode('hose');
  const box = meshBox(hose);

  assert.ok(Math.abs(box.min.y) <= 0.0005, `排放管未精确接地: minY=${box.min.y}`);

  // 沿曲线密采样检查任意非邻近段中心距严格大于 2 * outerRadius
  const curve = createHoseCurve();
  const samples = 240;
  const pts = [];
  const cumLen = [0];
  for (let i = 0; i <= samples; i++) {
    const p = curve.getPoint(i / samples);
    pts.push(p);
    if (i > 0) cumLen.push(cumLen[i - 1] + p.distanceTo(pts[i - 1]));
  }
  const minCenterDistAllowed = HOSE.outerRadius * 2.0; // 0.019m
  let minNonAdjacent = Infinity;
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      // 跳过沿管线弧长小于 55mm 的邻近点
      if (cumLen[j] - cumLen[i] < 0.055) continue;
      const d = pts[i].distanceTo(pts[j]);
      if (d < minNonAdjacent) minNonAdjacent = d;
    }
  }
  assert.ok(
    minNonAdjacent >= minCenterDistAllowed,
    `排放管盘绕发生自交: 最小非邻近中心距 ${(minNonAdjacent * 1000).toFixed(2)}mm < ${(minCenterDistAllowed * 1000).toFixed(2)}mm`,
  );
});

test('组合姿态下塑料接液盆与冷却液排放管之间存在正净距（无穿插）', () => {
  const { pan, hose, setPartMode } = buildCoolantAssembly();
  setPartMode('assembly');
  pan.updateWorldMatrix(true, true);
  hose.updateWorldMatrix(true, true);

  // 采样接液盆全部顶点和排放管全部顶点，验证三维真实表面最近距离 > 10mm
  const collectVerts = root => {
    const out = [];
    const v = new T.Vector3();
    root.traverse(obj => {
      if (!obj.isMesh) return;
      const pos = obj.geometry.getAttribute('position');
      const step = Math.max(1, Math.floor(pos.count / 600));
      for (let i = 0; i < pos.count; i += step) {
        v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
        out.push([v.x, v.y, v.z]);
      }
    });
    return out;
  };

  const panVerts = collectVerts(pan);
  const hoseVerts = collectVerts(hose);
  let minDistSq = Infinity;
  for (const a of panVerts) {
    for (const b of hoseVerts) {
      const dx = a[0] - b[0];
      const dy = a[1] - b[1];
      const dz = a[2] - b[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < minDistSq) minDistSq = d2;
    }
  }
  const minDist = Math.sqrt(minDistSq);
  assert.ok(minDist > 0.010, `组合场景中接液盆与排放管发生穿插或过近: 最小表面净距 ${(minDist * 1000).toFixed(2)}mm`);
});

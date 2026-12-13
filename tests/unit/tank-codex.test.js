import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3 } from 'three';
import { buildVessel } from '../../src/exhibits/tank-codex/model.js';

test('八只支脚接地，线缆与罐体附件均位于平台顶面以上或与之接触', () => {
  const { tank } = buildVessel();
  tank.updateMatrixWorld(true);
  const tolerance = 1e-6;
  const feet = tank.getObjectsByProperty('name', '支脚底座');
  assert.equal(feet.length, 8);
  for (const foot of feet) {
    const bounds = new Box3().setFromObject(foot, true);
    assert.ok(Math.abs(bounds.min.y) < tolerance, '支脚底面偏离平台');
  }
  const bounds = new Box3().setFromObject(tank, true);
  assert.ok(bounds.min.y >= -tolerance, '总成有顶点穿入平台');
});

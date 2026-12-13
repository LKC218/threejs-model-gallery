import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { createWalker } from '../../src/exhibits/walker/model.js';
import { applyWalkerPose, CLIPS } from '../../src/exhibits/walker/motion.js';
import { sampleTourCamera } from '../../src/exhibits/walker/camera-motion.js';

test('十六步快走保持每拍 0.40 秒、三足支撑，足垫水平且无滑移', () => {
  const rig = createWalker();
  const feet = rig.legs.map(leg => leg.footGroup.getObjectByName('足爪底垫'));
  const last = feet.map(() => ({ planted: true, center: new T.Vector3() }));
  const lifts = [];
  const liftTimes = [];
  const p = new T.Vector3(), axis = new T.Vector3(), a = new T.Vector3(), b = new T.Vector3();
  const startZ = [];
  let maxLift = 0;
  for (let tick = 0; tick <= 8 * 60; tick++) {
    const t = tick / 60;
    applyWalkerPose(rig, 'walk', t);
    rig.root.updateMatrixWorld(true);
    let supports = 0;
    for (const [i, pad] of feet.entries()) {
      const leg = rig.legs[i];
      const verts = pad.geometry.attributes.position;
      let minY = Infinity;
      for (let j = 0; j < verts.count; j++) {
        minY = Math.min(minY, p.fromBufferAttribute(verts, j).applyMatrix4(pad.matrixWorld).y);
      }
      maxLift = Math.max(maxLift, minY);
      assert.ok(minY > -1e-6, leg.root.name + ' 穿入地面');
      const planted = minY < 1e-6;
      if (planted) supports++;
      else if (last[i].planted) {
        lifts.push(i);
        liftTimes.push(t);
      }
      // 检查偏离足心的接触点，同时捕捉平移滑动和脚掌原地打转。
      p.set(0.10, -0.046, 0.07).applyMatrix4(pad.matrixWorld);
      if (tick && planted && last[i].planted) assert.ok(p.distanceTo(last[i].center) < 1e-7, '支撑脚滑移');
      if (!tick) startZ[i] = p.z;
      if (tick === 480) assert.ok(Math.abs(p.z - startZ[i] - 1.44) < 1e-7, '落点前移量不符');
      last[i].planted = planted;
      last[i].center.copy(p);
      assert.ok(axis.set(0, 1, 0).transformDirection(pad.matrixWorld).y > 0.999999, '足垫倾斜');
      const cyl = leg.hipCyl;
      const length = cyl.anchorA.getWorldPosition(a).distanceTo(cyl.anchorB.getWorldPosition(b));
      assert.ok(length >= cyl.minLen && length <= cyl.maxLen, '髋部连杆超出行程');
    }
    assert.ok(supports >= 3);
  }
  assert.deepEqual(lifts, Array.from({ length: 16 }, (_, i) => [2, 0, 3, 1][i % 4]));
  liftTimes.forEach((t, i) => assert.ok(Math.abs(t - (0.60 + 0.40 * i)) < 0.018, '起脚时刻偏移'));
  assert.ok(Math.abs(maxLift - 0.14) < 0.001);
});

test('独立片段、完整流程和乱序拖动使用相同姿态及镜头，第八秒平滑接镜', () => {
  const rig = createWalker();
  function pose(clip, time) {
    const phase = applyWalkerPose(rig, clip, time);
    rig.root.updateMatrixWorld(true);
    const nodes = [];
    rig.root.traverse(o => { if (o.visible && o.isMesh) nodes.push(...o.matrixWorld.elements); });
    const { eye, target } = sampleTourCamera(clip, time);
    return { phase, values: [...nodes, ...eye, ...target] };
  }
  function compare(a, b, tolerance = 1e-8) {
    assert.equal(a.values.length, b.values.length);
    assert.ok(a.values.every((v, i) => Math.abs(v - b.values[i]) < tolerance));
  }
  assert.deepEqual([CLIPS.walk.duration, CLIPS.salvo.duration, CLIPS.sequence.duration], [8, 25, 33]);
  for (const t of [19.9, 2.125, 8, 32.9, 0, 7.9, 20.42, 2.125]) {
    const main = pose('sequence', t);
    const local = t < 8 ? pose('walk', t) : pose('salvo', t - 8);
    compare(main, local);
    assert.equal(main.phase, local.phase);
  }
  compare(pose('walk', 8), pose('sequence', 8));
  compare(pose('sequence', 7.9999), pose('sequence', 8), 1e-6);
});

test('行进跟拍阶段四个足垫各有接触点落在画内且可见', () => {
  const rig = createWalker();
  const camera = new T.PerspectiveCamera(T.MathUtils.radToDeg(2 * Math.atan(651 / 3150)), 1024 / 651, 0.1, 100);
  const ray = new T.Raycaster(), point = new T.Vector3(), dir = new T.Vector3();
  const samples = [[0.12, 0], [-0.08, 0.07], [-0.08, -0.07]];
  for (let tick = 0; tick <= 7 * 24; tick++) {
    const t = tick / 24;
    applyWalkerPose(rig, 'walk', t);
    rig.root.updateMatrixWorld(true);
    const { eye, target } = sampleTourCamera('walk', t);
    camera.position.fromArray(eye);
    camera.lookAt(...target);
    camera.updateMatrixWorld();
    for (const leg of rig.legs) {
      const visible = samples.some(([x, z]) => {
        leg.footGroup.localToWorld(point.set(x, 0.05, z));
        ray.set(camera.position, dir.copy(point).sub(camera.position).normalize());
        point.project(camera);
        if (Math.abs(point.x) >= 1 || Math.abs(point.y) >= 1) return false;
        let hit = ray.intersectObject(rig.root, true)[0]?.object;
        while (hit && hit !== leg.footGroup) hit = hit.parent;
        return Boolean(hit);
      });
      assert.ok(visible, leg.root.name + ' 在 ' + t + ' 秒被遮挡或裁切');
    }
  }
});

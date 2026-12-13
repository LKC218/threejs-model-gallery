import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { createWalker } from '../../src/exhibits/walker/model.js';
import { applyWalkerPose, CLIPS } from '../../src/exhibits/walker/motion.js';

// 在护盾局部系中检查所有壳面与下腿骨架，包含侧壁、下端盖与背面折边。
function shieldFaces(shell) {
  const p = shell.geometry.attributes.position;
  const indices = shell.geometry.index?.array;
  const faces = [];
  for (let i = 0; i < (indices?.length ?? p.count); i += 3) {
    const tri = new T.Triangle(...[0, 1, 2].map(k => new T.Vector3().fromBufferAttribute(p, indices?.[i + k] ?? i + k)));
    faces.push({ tri, bounds: new T.Box3().setFromPoints([tri.a, tri.b, tri.c]) });
  }
  return faces;
}

const ray = new T.Ray(), hit = new T.Vector3();
function edgeCrosses(a, b, tri) {
  ray.origin.copy(a);
  const length = ray.direction.subVectors(b, a).length();
  if (length < 1e-8) return false;
  ray.direction.divideScalar(length);
  return ray.intersectTriangle(tri.a, tri.b, tri.c, false, hit) !== null && hit.distanceTo(a) <= length + 1e-7;
}

function edgesCross(a, b) {
  return edgeCrosses(a.a, a.b, b) || edgeCrosses(a.b, a.c, b) || edgeCrosses(a.c, a.a, b);
}

function assertClear({ shell, frame, faces, name }, time) {
  const tri = new T.Triangle(), bounds = new T.Box3(), relative = new T.Matrix4();
  relative.copy(shell.matrixWorld).invert().multiply(frame.matrixWorld);
  const p = frame.geometry.attributes.position;
  const verts = Array.from({length: p.count}, (_, i) => new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(relative));
  const idx = frame.geometry.index?.array;
  for (let i = 0; i < (idx?.length ?? verts.length); i += 3) {
    tri.set(verts[idx?.[i] ?? i], verts[idx?.[i+1] ?? i+1], verts[idx?.[i+2] ?? i+2]);
    bounds.makeEmpty().expandByPoint(tri.a).expandByPoint(tri.b).expandByPoint(tri.c);
    for (const face of faces) {
      if (!bounds.intersectsBox(face.bounds)) continue;
      assert.ok(!edgesCross(tri, face.tri) && !edgesCross(face.tri, tri),
        name + ' · ' + time + '，' + frame.name + ' 与 ' + shell.name + ' 相交');
    }
  }
}

test('两条前腿下臂骨架在静态与动作采样中均未与护盾壳面相交', () => {
  const rig = createWalker();
  const probes = rig.legs.slice(0, 2).flatMap(leg => {
    const shell = leg.shieldGroup.getObjectByName('护盾主装甲壳');
    const faces = shieldFaces(shell);
    return [leg.lowerPivot, leg.shinGroup].map(group => {
      const frame = group.children.find(m => m.isMesh && m.material === rig.materials.chassisDark);
      assert.ok(frame, '缺少下腿骨架网格');
      return { shell, frame, faces, name: leg.root.name };
    });
  });
  for (const [clip, { duration }] of Object.entries(CLIPS)) {
    for (let tick = 0; tick <= duration * 10; tick++) {
      applyWalkerPose(rig, clip, tick / 10);
      rig.root.updateMatrixWorld(true);
      for (const probe of probes) assertClear(probe, clip + ' ' + tick / 10 + ' 秒');
    }
  }
});

test('行走两侧后膝护甲与侧舱主壳保留活动间隙', () => {
  const rig = createWalker();
  const probes = rig.legs.slice(2).flatMap((leg, i) => {
    const shell = rig.pods[i].pod.getObjectByName('翼舱装甲主壳');
    const faces = shieldFaces(shell);
    const parts = [];
    leg.shieldGroup.traverse(frame => {
      if (frame.isMesh && !frame.material.transparent) parts.push({ shell, frame, faces, name: leg.root.name });
    });
    return parts;
  });
  for (let tick = 0; tick <= CLIPS.walk.duration * 60; tick++) {
    const seconds = tick / 60;
    applyWalkerPose(rig, 'walk', seconds);
    rig.root.updateMatrixWorld(true);
    for (const probe of probes) assertClear(probe, seconds + ' 秒');
  }
});

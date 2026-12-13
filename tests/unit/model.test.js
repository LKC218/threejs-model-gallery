import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { buildExterior } from '../../src/exhibits/vc25b/scene/model.js';
import { buildCabin } from '../../src/exhibits/vc25b/scene/cabin.js';
import { referenceLines } from '../../src/exhibits/vc25b/content/reference.js';
import { parts } from '../../src/exhibits/vc25b/content/parts.js';

const model = buildExterior();
function near(a, b, tolerance = 0.00001) {
  assert.ok(Math.abs(a - b) <= tolerance, `${a} 与 ${b} 的差值超过 ${tolerance}`);
}
test('按世界坐标实测长、展和标准机身截面', (t) => {
  const bounds = new T.Box3().setFromObject(model.root, true),
    size = bounds.getSize(new T.Vector3());
  const zs = [];
  for (const half of model.halves) {
    const p = half.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i) - 42) < 0.0001) zs.push(p.getZ(i));
  }
  assert.ok(zs.length > 20);
  const width = Math.max(...zs) - Math.min(...zs);
  near(size.x, 76.25, 0.1);
  near(size.z, 68.4, 0.1);
  near(width, 6.5, 0.1);
  t.diagnostic(
    `网格实测：机长 ${size.x.toFixed(3)} 米，翼展 ${size.z.toFixed(3)} 米，标准截面宽 ${width.toFixed(3)} 米。`,
  );
});
test('外形网格的坐标、三角索引、三角面积与法线有效', (t) => {
  let triangles = 0,
    vertices = 0;
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3();
  model.root.traverse((o) => {
    if (!o.isMesh) return;
    const { position: p, normal: n } = o.geometry.attributes,
      idx = o.geometry.index;
    assert.ok(idx && idx.count > 0 && idx.count % 3 === 0);
    assert.equal(n.count, p.count);
    for (let i = 0; i < p.count; i++)
      assert.ok(a.fromBufferAttribute(p, i).toArray().every(Number.isFinite));
    const used = new Set(idx.array);
    for (const i of used) {
      assert.ok(Number.isInteger(i) && i >= 0 && i < p.count, o.name);
      near(a.fromBufferAttribute(n, i).length(), 1, 0.005);
    }
    for (let j = 0; j < idx.count; j += 3) {
      a.fromBufferAttribute(p, idx.getX(j));
      b.fromBufferAttribute(p, idx.getX(j + 1));
      c.fromBufferAttribute(p, idx.getX(j + 2));
      assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 1e-16, o.name);
    }
    triangles += idx.count / 3;
    vertices += p.count;
  });
  t.diagnostic(`外形共 ${vertices} 个顶点、${triangles} 个有效三角形。`);
});
test('两侧主翼、平尾逐顶点镜像，四台发动机独立且成对', () => {
  for (const name of ['主翼', '水平尾翼']) {
    const [a, b] = model.appendages.map((g) => g.getObjectByName(name).geometry.attributes.position);
    assert.equal(a.count, b.count);
    for (let i = 0; i < a.count; i++) {
      near(a.getX(i), b.getX(i));
      near(a.getY(i), b.getY(i));
      near(a.getZ(i), -b.getZ(i));
    }
  }
  const groups = model.appendages.map((g) => g.children.filter((o) => o.userData.engine));
  assert.deepEqual(
    groups.map((g) => g.length),
    [2, 2],
  );
  for (let i = 0; i < 2; i++) {
    const [a, b] = groups.map((g) => g[i]);
    near(a.position.x, b.position.x);
    near(a.position.z, -b.position.z);
    assert.ok(a.getObjectByName('风扇叶片') && b.getObjectByName('短舱'));
  }
});
test('左右外壳和两层展项能独立显示；内饰材料、坐标和法线有效', () => {
  assert.notEqual(model.halves[0], model.halves[1]);
  const { rooms } = buildCabin();
  assert.deepEqual(
    [...rooms.values()].map((o) => o.userData.deck),
    ['main', 'main', 'main', 'main', 'upper'],
  );
  assert.ok(rooms.get('upper').position.y > rooms.get('lounge').position.y + 2);
  for (const room of rooms.values()) {
    assert.ok(room.children.length > 3);
    room.traverse((o) => {
      if (!o.isMesh) return;
      for (const k of ['position', 'normal'])
        assert.ok(o.geometry.attributes[k].array.every(Number.isFinite));
    });
  }
});
test('三个正投影均有独立闭合或分段轮廓', () => {
  for (const v of ['top', 'side', 'front'])
    for (const p of referenceLines(v)) {
      assert.ok(p.length >= 3 && p.flat().every(Number.isFinite));
    }
});

test('十个部件覆盖全部外形网格，引线与部件同步且可精确合拢', () => {
  const { assembly, root } = model;
  const ids = parts.map(p => p.id);
  assert.deepEqual([...assembly.parts.keys()].sort(), [...ids].sort());
  const baseline = new Map();
  for (const id of ids) baseline.set(id, assembly.worldAnchor(id, new T.Vector3()));
  const origins = new Map();
  root.traverse(o => {
    if (o.isMesh) assert.ok(assembly.meshParts.has(o), o.name);
    o.updateWorldMatrix(true, false);
    origins.set(o, o.matrixWorld.clone());
  });
  for (const amount of [100, 13, 86, 0, 73, 0, 100, 0]) {
    assembly.setAmount(amount);
    for (const id of ids) {
      const { offset, node, origin } = assembly.parts.get(id);
      const expected = baseline.get(id).clone().addScaledVector(offset, amount / 100);
      near(assembly.worldAnchor(id, new T.Vector3()).distanceTo(expected), 0);
      if (amount === 0) assert.ok(node.position.equals(origin));
    }
  }
  root.updateMatrixWorld(true);
  for (const [node, matrix] of origins) assert.ok(matrix.equals(node.matrixWorld), node.name);
  for (const [i, zSign] of [1, 1, -1, -1].entries())
    assert.equal(Math.sign(assembly.parts.get('engine-' + (i + 1)).origin.z), zSign);
});

test('共享漆面的选中高亮只作用于对应部件，切换后恢复原材质', () => {
  const { assembly } = model;
  const left = assembly.parts.get('wing-left').node.getObjectByName('主翼');
  const right = assembly.parts.get('wing-right').node.getObjectByName('主翼');
  const finish = left.material;
  assert.equal(right.material, finish);
  assembly.select('wing-left');
  assert.notEqual(left.material, finish);
  assert.equal(right.material, finish);
  assembly.select('wing-right');
  assert.equal(left.material, finish);
  assert.notEqual(right.material, finish);
  assembly.select(null);
  assert.equal(right.material, finish);
});

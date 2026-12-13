import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { buildExterior } from '../../src/exhibits/vc25b/scene/model.js';
import { buildGearBays } from '../../src/exhibits/vc25b/scene/gear-bays.js';
import { buildLandingGear } from '../../src/exhibits/vc25b/scene/landing-gear.js';
import { sampleFlight } from '../../src/exhibits/vc25b/scene/flight-motion.js';

const airframe = buildExterior();
const gear = buildLandingGear();
const bays = buildGearBays(airframe);
const skins = [];
airframe.root.traverse((o) => {
  if (['主翼', '机身外壳', '翼身整流罩'].includes(o.name)) skins.push(o);
});
const objects = (root, name) => root.getObjectsByProperty('name', name);
const point = new T.Vector3();

// 在机体坐标的 XZ 投影中索引三角形，直接复核实际网格，独立于建模时的裁剪函数。
function verticalIndex(meshes) {
  const cells = new Map();
  const cell = (n) => Math.floor(n * 2);
  const key = (i, j) => i * 512 + j;
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false);
    const pos = mesh.geometry.attributes.position,
      indices = mesh.geometry.index;
    const vertices = Array.from({ length: pos.count }, (_, i) =>
      new T.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
    );
    for (let i = 0; i < (indices?.count ?? pos.count); i += 3) {
      const [a, b, c] = [0, 1, 2].map((j) => vertices[indices ? indices.getX(i + j) : i + j]);
      const bx = b.x - a.x,
        bz = b.z - a.z,
        cx = c.x - a.x,
        cz = c.z - a.z;
      const area = bx * cz - bz * cx;
      if (Math.abs(area) < 1e-10) continue;
      const tri = { a, bx, bz, cx, cz, area, by: b.y - a.y, cy: c.y - a.y };
      for (let u = cell(Math.min(a.x, b.x, c.x)); u <= cell(Math.max(a.x, b.x, c.x)); u++)
        for (let v = cell(Math.min(a.z, b.z, c.z)); v <= cell(Math.max(a.z, b.z, c.z)); v++) {
          const k = key(u, v);
          if (!cells.has(k)) cells.set(k, []);
          cells.get(k).push(tri);
        }
    }
  }
  return (x, z) => {
    let top = -Infinity,
      bottom = Infinity;
    for (const { a, bx, bz, cx, cz, area, by, cy } of cells.get(key(cell(x), cell(z))) ?? []) {
      const u = ((x - a.x) * cz - (z - a.z) * cx) / area,
        v = (bx * (z - a.z) - bz * (x - a.x)) / area;
      if (u < -1e-7 || v < -1e-7 || u + v > 1 + 1e-7) continue;
      const y = a.y + u * by + v * cy;
      top = Math.max(top, y);
      bottom = Math.min(bottom, y);
    }
    return { top, bottom };
  };
}

const shellRange = verticalIndex(skins);
bays.enable(true);
const openSkinRange = verticalIndex(skins);
bays.enable(false);
const ceilingRange = verticalIndex(objects(bays.root, '轮舱内衬'));
function vertices(mesh, step, visit) {
  const p = mesh.geometry.attributes.position;
  for (let i = 0; i < p.count; i += step)
    visit(point.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld));
}
function pose(t, mode = 'gear') {
  const s = sampleFlight(t, mode);
  gear.apply(s);
  bays.apply(s);
  gear.root.updateMatrixWorld(true);
  bays.root.updateMatrixWorld(true);
}

function checkBayWalls(p) {
  const walls = objects(bays.root, '舱壁');
  const ray = new T.Raycaster();
  ray.far = 0.04;
  for (const [xa, za, xb, zb, nx, nz] of [
    [p.x0, p.z0, p.x1, p.z0, 0, -1],
    [p.x0, p.z1, p.x1, p.z1, 0, 1],
    [p.x0, p.z0, p.x0, p.z1, -1, 0],
    [p.x1, p.z0, p.x1, p.z1, 1, 0],
  ]) {
    for (let i = 0; i < 24; i++) {
      const f = (i + 0.5) / 24,
        x = T.MathUtils.lerp(xa, xb, f),
        z = T.MathUtils.lerp(za, zb, f);
      const ox = x + nx * 0.01,
        oz = z + nz * 0.01;
      if (bays.panels.some((q) => q !== p && ox > q.x0 && ox < q.x1 && oz > q.z0 && oz < q.z1)) continue;
      const ix = x - nx * 0.001,
        iz = z - nz * 0.001;
      for (const h of [0.1, 0.5, 0.9]) {
        const y = T.MathUtils.lerp(shellRange(ix, iz).bottom, ceilingRange(ix, iz).top, h);
        ray.set(new T.Vector3(ox, y, oz), new T.Vector3(-nx, 0, -nz));
        assert.ok(ray.intersectObjects(walls, false).length, p.id + ' 舱口外周缺壁 ' + [x, y, z]);
      }
    }
  }
}

test('关闭的舱门延续原机腹曲面，轮舱顶板低于完整上蒙皮', () => {
  pose(8);
  const doorRange = verticalIndex(objects(bays.root, '舱门外板'));
  for (const p of bays.panels) {
    checkBayWalls(p);
    for (let i = 0; i < 24; i++)
      for (let j = 0; j < 16; j++) {
        const x = T.MathUtils.lerp(p.x0, p.x1, (i + 0.51) / 24),
          z = T.MathUtils.lerp(p.z0, p.z1, (j + 0.53) / 16);
        const shell = shellRange(x, z),
          roof = ceilingRange(x, z).top;
        assert.ok(
          roof < shell.top && roof > shell.bottom,
          p.id + ' 舱顶超出机体 ' + [x, z, roof, shell.top, shell.bottom]
        );
        assert.ok(Math.abs(openSkinRange(x, z).top - shell.top) < 0.001, p.id + ' 上蒙皮缺面 ' + [x, z]);
        assert.ok(Math.abs(doorRange(x, z).bottom - shell.bottom) < 0.001, p.id + ' 舱门轮廓偏差 ' + [x, z]);
      }
  }
});

test('五组实体铰销均保持轴线；收妥后各机构顶点均在原机体内部', () => {
  pose(0);
  const ends = gear.legs.map((l) => {
    const pin = l.unit.getObjectByName('枢轴');
    return [-0.5, 0.5].map((y) => pin.localToWorld(new T.Vector3(0, y, 0)));
  });
  for (let i = 0; i <= 160; i++) {
    pose(i / 10);
    gear.legs.forEach((l, index) => {
      const pin = l.unit.getObjectByName('枢轴');
      [-0.5, 0.5].forEach((y, j) =>
        assert.ok(pin.localToWorld(new T.Vector3(0, y, 0)).distanceTo(ends[index][j]) < 1e-6)
      );
    });
  }
  pose(8);
  const doorInterior = verticalIndex([...objects(bays.root, '舱门内板'), ...objects(bays.root, '门内压筋')]);
  for (const l of gear.legs)
    l.unit.traverse((o) => {
      if (!o.isMesh) return;
      vertices(o, 1, (v) => {
        const { top, bottom } = shellRange(v.x, v.z),
          roof = ceilingRange(v.x, v.z).top;
        const floor = Math.max(bottom, doorInterior(v.x, v.z).top);
        assert.ok(
          v.y <= Math.min(top, roof) + 0.001 && v.y >= floor - 0.001,
          l.station.id +
            ' ' +
            o.name +
            ' 收妥越界 ' +
            [v.x, v.y, v.z, top, roof, bottom].map((n) => n.toFixed(3))
        );
      });
    });
});

function tireEnvelopes() {
  return gear.legs.flatMap((l) =>
    l.wheels.map((w) => ({
      id: l.station.id,
      radius: l.station.radius,
      halfWidth: l.station.kind === 'nose' ? 0.254 : 0.2667,
      center: w.getWorldPosition(new T.Vector3()),
      axis: new T.Vector3(0, 0, 1).transformDirection(w.matrixWorld),
    }))
  );
}
const directions = Array.from({ length: 128 }, (_, i) => {
  const z = (i + 0.5) / 128,
    r = Math.sqrt(1 - z * z),
    theta = i * 2.399963229728653;
  return new T.Vector3(r * Math.cos(theta), r * Math.sin(theta), z);
});
function separated(a, b) {
  const delta = new T.Vector3().subVectors(a.center, b.center);
  const extent = (w, d) => {
    const cos = Math.min(1, Math.abs(d.dot(w.axis)));
    return w.halfWidth * cos + w.radius * Math.sqrt(1 - cos * cos);
  };
  return [delta.clone().normalize(), a.axis, b.axis, ...directions].some(
    (d) => Math.abs(delta.dot(d)) > extent(a, d) + extent(b, d) + 0.002
  );
}
test('收放全程相邻轮胎的实心包络分离，顶板及侧壁留有通道', () => {
  const walls = objects(bays.root, '舱壁');
  const ray = new T.Raycaster(),
    dir = new T.Vector3(),
    end = new T.Vector3(),
    start = new T.Vector3();
  for (let k = 0; k <= 160; k++) {
    const t = k / 10;
    pose(t);
    const wheels = tireEnvelopes();
    for (const [i, a] of wheels.entries())
      for (const b of wheels.slice(i + 1)) {
        if (a.id === b.id) continue;
        assert.ok(separated(a, b), a.id + ' 与 ' + b.id + ' 在 ' + t + ' 秒的轮胎间隙不足');
      }
    for (const l of gear.legs)
      for (const w of l.wheels) {
        const { radius } = l.station;
        for (const z of [-0.21, 0, 0.21])
          for (let j = 0; j < 24; j++) {
            const angle = (j * Math.PI) / 12,
              next = ((j + 1) * Math.PI) / 12;
            start.set(Math.cos(angle) * radius, Math.sin(angle) * radius, z).applyMatrix4(w.matrixWorld);
            end.set(Math.cos(next) * radius, Math.sin(next) * radius, z).applyMatrix4(w.matrixWorld);
            const ceiling = ceilingRange(start.x, start.z).top;
            if (Number.isFinite(ceiling))
              assert.ok(start.y < ceiling + 0.001, l.station.id + ' 与舱顶相交 ' + t);
            dir.subVectors(end, start);
            ray.far = dir.length();
            ray.set(start, dir.normalize());
            const hit = ray.intersectObjects(walls, false)[0];
            assert.ok(!hit, l.station.id + ' 与舱壁相交 ' + t + ' ' + hit?.point.toArray());
          }
      }
  }
});

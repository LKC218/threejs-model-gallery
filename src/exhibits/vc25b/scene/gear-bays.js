import * as T from 'three';
import { gearStations } from '../content/flight.js';
import { mechanismAt } from './flight-motion.js';
import { material, mesh, group } from './model.js';

// 横向站位和顶板标高采用机体局部米制坐标，外翼段沿原上蒙皮下方渐薄。
const crown = [
  [0, 2.1],
  [1.9, 2.1],
  [2.5, 1.48],
  [2.85, 0.89],
  [3.12, 0.12],
  [3.24, -1.55],
  [3.4, -1.49],
  [4.1, -1.55],
  [6.8, -1.14],
];
const epsilon = 1e-8;
const doorThickness = 0.014;

function roofHeight(p, x, z) {
  if (p.kind === 'nose') return 0.43;
  const r = Math.abs(z);
  const i = crown.findIndex(([edge]) => edge >= r);
  const [a, ya] = crown[Math.max(0, i - 1)],
    [b, yb] = crown[i];
  const height = b === a ? ya : T.MathUtils.lerp(ya, yb, (r - a) / (b - a));
  return height - 0.085 * (x - 37.5);
}

function panelsFor({ id, kind, z }) {
  const panels = [];
  function add(x0, x1, a, b, hinge, side, small, crosswise = false) {
    const z0 = Math.min(side * a, side * b),
      z1 = Math.max(side * a, side * b);
    panels.push({
      id,
      kind,
      x0,
      x1,
      z0,
      z1,
      hinge: crosswise ? hinge : hinge * side,
      small,
      crosswise,
      direction: crosswise ? Math.sign(hinge - (x0 + x1) / 2) : Math.sign((a + b) / 2 - hinge) * side,
    });
  }
  if (kind === 'nose') {
    for (const s of [-1, 1]) {
      add(3.12, 6.7, 0, 1.18, 1.18, s, false);
      add(6.7, 8.95, 0, 1.18, 1.18, s, true);
    }
  } else if (kind === 'wing') {
    add(31.55, 37.55, 0.16, 3.35, 0.16, Math.sign(z), false);
    add(32.45, 34.72, 3.35, 6.55, 32.45, Math.sign(z), false, true);
    add(34.72, 37.55, 3.35, 6.55, 37.55, Math.sign(z), true, true);
  } else {
    add(37.55, 41.25, 0.16, 1.92, 0.16, Math.sign(z), true);
    add(37.55, 41.25, 1.92, 3.22, 3.22, Math.sign(z), true);
  }
  return panels;
}

// 裁剪插值同时传递位置、法线、纹理坐标与顶点色。
function split(poly, distance) {
  const inside = [],
    outside = [];
  let prev = poly.at(-1),
    dp = distance(prev);
  for (const next of poly) {
    const dn = distance(next);
    if (dp < 0 !== dn < 0) {
      const t = dp / (dp - dn);
      const cut = prev.map((v, i) => v + t * (next[i] - v));
      inside.push(cut);
      outside.push(cut);
    }
    (dn >= 0 ? inside : outside).push(next);
    prev = next;
    dp = dn;
  }
  return [inside, outside];
}

function subtract(poly, planes, rest) {
  if (planes.some((plane) => poly.every((v) => plane(v) < 0))) {
    rest.push(poly);
    return [];
  }
  let inside = poly;
  for (const plane of planes) {
    if (inside.every((v) => plane(v) >= 0)) continue;
    const [yes, no] = split(inside, plane);
    if (no.length >= 3) rest.push(no);
    if (yes.length < 3) return [];
    inside = yes;
  }
  return inside;
}

function fan(poly, emit) {
  for (let i = 1; i + 1 < poly.length; i++) emit(poly[0], poly[i], poly[i + 1]);
}

function skinGeometry(data) {
  const geo = new T.BufferGeometry();
  for (const [name, offset, size] of [
    ['position', 0, 3],
    ['normal', 3, 3],
    ['uv', 6, 2],
    ['color', 8, 3],
  ]) {
    const values = new Float32Array(data.length * size);
    data.forEach((v, i) => values.set(v.slice(offset, offset + size), i * size));
    geo.setAttribute(name, new T.BufferAttribute(values, size));
  }
  geo.normalizeNormals();
  return geo;
}

const cross = (a, b, x, z) => (b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0]);
function fragment(a, b, c, finish) {
  const area = cross(a, b, c[0], c[2]);
  if (Math.abs(area) < epsilon) return null;
  const dx = ((b[1] - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (b[2] - a[2])) / area;
  const dz = ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / area;
  const points = [a, b, c];
  return {
    points,
    finish,
    x0: Math.min(a[0], b[0], c[0]),
    x1: Math.max(a[0], b[0], c[0]),
    z0: Math.min(a[2], b[2], c[2]),
    z1: Math.max(a[2], b[2], c[2]),
    edges: points.map((v, i) => (p) => Math.sign(area) * cross(v, points[(i + 1) % 3], p[0], p[2])),
    height: (x, z) => a[1] + dx * (x - a[0]) + dz * (z - a[2]),
  };
}

function bands(p) {
  const cuts = crown.flatMap(([r]) => [-r, r]).filter((z) => z > p.z0 && z < p.z1);
  return [...new Set([p.z0, ...cuts, p.z1])].sort((a, b) => a - b);
}

function carve(source, panels) {
  const closed = source.geometry,
    kept = [];
  const { position, normal, uv, color } = closed.attributes;
  const vertices = Array.from({ length: position.count }, (_, i) => [
    position.getX(i),
    position.getY(i),
    position.getZ(i),
    normal.getX(i),
    normal.getY(i),
    normal.getZ(i),
    uv?.getX(i) ?? 0,
    uv?.getY(i) ?? 0,
    color?.getX(i) ?? 1,
    color?.getY(i) ?? 1,
    color?.getZ(i) ?? 1,
  ]);
  const strips = panels.flatMap((p) =>
    p.levels.slice(1).map((z1, i) => {
      const z0 = p.levels[i];
      const start = roofHeight(p, 37.5, z0),
        slope = (roofHeight(p, 37.5, z1) - start) / (z1 - z0);
      return {
        p,
        z0,
        z1,
        planes: [
          (v) => v[0] - p.x0,
          (v) => p.x1 - v[0],
          (v) => v[2] - z0,
          (v) => z1 - v[2],
          (v) => start + slope * (v[2] - z0) - (p.kind === 'nose' ? 0 : 0.085) * (v[0] - 37.5) - v[1],
        ],
      };
    })
  );
  const idx = closed.index.array;
  for (let i = 0; i < idx.length; i += 3) {
    const tri = [vertices[idx[i]], vertices[idx[i + 1]], vertices[idx[i + 2]]];
    const xs = tri.map((v) => v[0]),
      zs = tri.map((v) => v[2]);
    const left = Math.min(...xs),
      right = Math.max(...xs),
      near = Math.min(...zs),
      far = Math.max(...zs);
    let remaining = [tri];
    for (const { p, z0, z1, planes } of strips) {
      if (right <= p.x0 || left >= p.x1 || far <= z0 || near >= z1) continue;
      const next = [];
      for (const poly of remaining) {
        const cut = subtract(poly, planes, next);
        fan(cut, (a, b, c) => {
          const f = fragment(a, b, c, source.userData.finish ?? source.material);
          if (f) p.fragments.push(f);
        });
      }
      remaining = next;
    }
    for (const poly of remaining) fan(poly, (a, b, c) => kept.push(a, b, c));
  }
  return { source, closed, opened: skinGeometry(kept) };
}

// 在重叠的机身、整流罩和主翼之间取实际最外层。门板沿用原三角面的纹理和材质。
function outerSkin(p) {
  const byMaterial = new Map();
  for (const f of p.fragments) {
    let pieces = [f.points];
    for (const g of p.fragments) {
      if (
        f === g ||
        g.x1 <= f.x0 + epsilon ||
        g.x0 >= f.x1 - epsilon ||
        g.z1 <= f.z0 + epsilon ||
        g.z0 >= f.z1 - epsilon
      )
        continue;
      const depth = (v) => f.height(v[0], v[2]) - g.height(v[0], v[2]) - epsilon;
      if (f.points.every((v) => depth(v) <= 0)) continue;
      const kept = [];
      for (const poly of pieces) subtract(poly, [...g.edges, depth], kept);
      pieces = kept;
      if (!pieces.length) break;
    }
    if (!byMaterial.has(f.finish)) byMaterial.set(f.finish, []);
    const array = byMaterial.get(f.finish);
    for (const poly of pieces)
      fan(poly, (a, b, c) => {
        if (Math.abs(cross(a, b, c[0], c[2])) > epsilon) array.push(a, b, c);
      });
  }
  const data = [],
    materials = [],
    groups = [];
  for (const [mat, verts] of byMaterial) {
    if (!verts.length) continue;
    groups.push([data.length, verts.length, materials.length]);
    materials.push(mat);
    for (const v of verts) data.push(v);
  }
  const geo = skinGeometry(data);
  for (const g of groups) geo.addGroup(...g);
  return mesh(p.door, '舱门外板', geo, materials);
}

function underside(p, x, z) {
  // 沿边界向片内移动数微米，避开相邻面共线时的浮点歧义。
  x = T.MathUtils.clamp(x, p.x0 + 0.000005, p.x1 - 0.000005);
  z = T.MathUtils.clamp(z, p.z0 + 0.000005, p.z1 - 0.000005);
  let y = Infinity;
  for (const f of p.fragments) {
    if (x < f.x0 - epsilon || x > f.x1 + epsilon || z < f.z0 - epsilon || z > f.z1 + epsilon) continue;
    if (f.edges.every((e) => e([x, 0, z]) >= -epsilon)) y = Math.min(y, f.height(x, z));
  }
  if (!Number.isFinite(y)) throw Error('轮舱边界超出蒙皮 ' + [p.id, x, z].join(' '));
  return y;
}

function sheet(parent, name, triangles, finish) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(triangles, 3));
  g.computeVertexNormals();
  return mesh(parent, name, g, finish);
}
function quad(out, a, b, c, d) {
  out.push(...a, ...b, ...c, ...a, ...c, ...d);
}

// 内板的浅压筋贴合蒙皮，在门边前收口，随门绕同一铰轴转动。
function doorRibs(p, finish) {
  const ribs = [];
  for (const fraction of [0.29, 0.71]) {
    const x = T.MathUtils.lerp(p.x0, p.x1, fraction);
    let prev;
    for (let i = 0; i <= 24; i++) {
      const z = T.MathUtils.lerp(p.z0 + 0.12, p.z1 - 0.12, i / 24);
      const rise = i === 0 || i === 24 ? 0 : 0.016;
      const row = [-0.065, -0.033, 0.033, 0.065].map((dx, j) => [
        x + dx,
        underside(p, x + dx, z) + doorThickness + (j === 1 || j === 2 ? rise : 0),
        z,
      ]);
      if (prev) for (let j = 1; j < row.length; j++) quad(ribs, prev[j - 1], prev[j], row[j], row[j - 1]);
      prev = row;
    }
  }
  sheet(p.door, '门内压筋', ribs, finish);
}

function fitBay(p, panels, root, finishes) {
  const skin = outerSkin(p);
  const inner = skin.geometry.clone();
  inner.clearGroups();
  inner.translate(0, doorThickness, 0);
  mesh(p.door, '舱门内板', inner, finishes.inside);
  doorRibs(p, finishes.edge);
  const lining = group(root, '轮舱'),
    walls = [],
    roof = [],
    lip = [];
  lining.userData.gearId = p.id;
  for (let i = 1; i < p.levels.length; i++) {
    const corners = [
      [p.x0, p.levels[i - 1]],
      [p.x1, p.levels[i - 1]],
      [p.x1, p.levels[i]],
      [p.x0, p.levels[i]],
    ];
    quad(roof, ...corners.map(([x, z]) => [x, roofHeight(p, x, z), z]));
  }
  sheet(lining, '轮舱内衬', roof, finishes.lining);
  for (const [alongX, fixed, lo, hi, outward] of [
    [true, p.z0, p.x0, p.x1, -1],
    [true, p.z1, p.x0, p.x1, 1],
    [false, p.x0, p.z0, p.z1, -1],
    [false, p.x1, p.z0, p.z1, 1],
  ]) {
    const breaks = new Set([lo, hi]);
    for (let n = 1; n < Math.ceil((hi - lo) / 0.14); n++)
      breaks.add(lo + (n * (hi - lo)) / Math.ceil((hi - lo) / 0.14));
    for (const other of panels)
      for (const v of alongX ? [other.x0, other.x1] : other.levels) if (v > lo && v < hi) breaks.add(v);
    const stops = [...breaks].sort((a, b) => a - b);
    const point = (t) => (alongX ? [t, fixed] : [fixed, t]);
    for (let i = 1; i < stops.length; i++) {
      const [x, z] = point((stops[i - 1] + stops[i]) / 2);
      const outsideX = x + (alongX ? 0 : outward * 0.001),
        outsideZ = z + (alongX ? outward * 0.001 : 0);
      const shared = panels.some(
        (q) => q !== p && outsideX > q.x0 && outsideX < q.x1 && outsideZ > q.z0 && outsideZ < q.z1
      );
      const [x0, z0] = point(stops[i - 1]),
        [x1, z1] = point(stops[i]);
      const a = [x0, underside(p, x0, z0), z0],
        b = [x1, underside(p, x1, z1), z1];
      quad(lip, a, b, [x1, b[1] + doorThickness, z1], [x0, a[1] + doorThickness, z0]);
      if (!shared) quad(walls, a, b, [x1, roofHeight(p, x1, z1), z1], [x0, roofHeight(p, x0, z0), z0]);
    }
  }
  sheet(p.door, '门板包边', lip, finishes.edge);
  sheet(lining, '舱壁', walls, finishes.lining);
  const hingeX = p.crosswise ? p.hinge : (p.x0 + p.x1) / 2;
  const hingeZ = p.crosswise ? (p.z0 + p.z1) / 2 : p.hinge;
  p.door.position.set(p.crosswise ? p.hinge : 0, underside(p, hingeX, hingeZ), p.crosswise ? 0 : p.hinge);
  for (const child of p.door.children) child.position.copy(p.door.position).negate();
  delete p.fragments;
}

export function buildGearBays(aircraft) {
  const root = new T.Group();
  root.name = '轮舱与活动舱门';
  const panels = gearStations.flatMap(panelsFor);
  for (const p of panels) {
    p.levels = bands(p);
    p.fragments = [];
    p.door = group(root, '铰接舱门');
    p.door.userData.gearId = p.id;
  }
  const surfaces = [];
  aircraft.root.traverse((o) => {
    if (['机身外壳', '主翼', '翼身整流罩'].includes(o.name)) surfaces.push(carve(o, panels));
  });
  const finishes = {
    lining: material(0x575e57, 0.76, 0.12),
    inside: material(0x9d9f8f, 0.58, 0.25),
    edge: material(0x797e72, 0.56, 0.28),
  };
  for (const p of panels) fitBay(p, panels, root, finishes);
  return {
    root,
    panels,
    enable(active) {
      root.visible = active;
      for (const s of surfaces) s.source.geometry = active ? s.opened : s.closed;
    },
    apply(sample) {
      for (const p of panels) {
        const m = mechanismAt(sample.progress, sample.lowering, p.kind);
        const swing = p.kind === 'wing' && !p.small ? 1.88 : 1.54;
        p.door.rotation[p.crosswise ? 'z' : 'x'] = p.direction * (p.small ? m.smallDoor : m.door) * swing;
      }
    },
  };
}

import * as T from 'three';
import { createAssembly } from './assembly.js';
import { fuselage, wing, stabilizer, fin, engines } from '../content/data.js';

const TAU = 2 * Math.PI;
export const material = (color, roughness = 0.55, metalness = 0.08) =>
  new T.MeshStandardMaterial({ color, roughness, metalness, side: T.DoubleSide });
export function group(parent, name) {
  const g = new T.Group();
  g.name = name;
  parent.add(g);
  return g;
}
export function mesh(parent, name, geometry, mat) {
  const m = new T.Mesh(geometry, mat);
  m.name = name;
  parent.add(m);
  return m;
}
function geometry(positions, indices, uv) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  // 放样收束到鼻尖和尾尖时，丢弃面积为零的三角形。
  const valid = [],
    a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3();
  const pos = g.attributes.position;
  for (let i = 0; i < indices.length; i += 3) {
    a.fromBufferAttribute(pos, indices[i]);
    b.fromBufferAttribute(pos, indices[i + 1]);
    c.fromBufferAttribute(pos, indices[i + 2]);
    if (b.sub(a).cross(c.sub(a)).lengthSq() > 1e-16)
      valid.push(indices[i], indices[i + 1], indices[i + 2]);
  }
  g.setIndex(valid);
  if (uv) g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
export function section(x) {
  let i = fuselage.findIndex((s) => s[0] >= x);
  if (i <= 0) return i < 0 ? fuselage.at(-1) : fuselage[0];
  const a = fuselage[i - 1],
    b = fuselage[i],
    t = (x - a[0]) / (b[0] - a[0]);
  return a.map((v, j) => T.MathUtils.lerp(v, b[j], t));
}
// 高度参数以截面的最宽处为零，双层机背向上渐收。
export function shellPoint(x, angle, sign) {
  const [, width, low, high, taper] = section(x);
  const waist = T.MathUtils.lerp(0.03, (low + high) * 0.5, T.MathUtils.smoothstep(x, 44, 69));
  const mid = T.MathUtils.clamp(waist, low, high);
  const h = Math.sin(angle);
  return [
    x,
    mid + h * (h > 0 ? high - mid : mid - low),
    sign * width * Math.cos(angle) * (1 - taper * Math.max(h, 0) ** 1.5),
  ];
}
function shell(sign) {
  const vertices = [],
    uv = [],
    idx = [],
    normal = [];
  const rows = [
    ...new Set([...fuselage.map((s) => s[0]), ...Array.from({ length: 150 }, (_, i) => (i + 1) * 0.5)]),
  ].sort((a, b) => a - b);
  const steps = 48;
  rows.forEach((x, i) => {
    for (let j = 0; j <= steps; j++) {
      const a = (j / steps - 0.5) * Math.PI,
        p = shellPoint(x, a, sign);
      vertices.push(...p);
      uv.push(sign > 0 ? x / 76.25 : 1 - x / 76.25, (p[1] + 4) / 9);
      const u = new T.Vector3(...shellPoint(Math.min(75.4, x + 0.02), a, sign)).sub(
        new T.Vector3(...shellPoint(Math.max(0, x - 0.02), a, sign)),
      );
      const sx = T.MathUtils.clamp(x, 0.02, 75.38);
      const v = new T.Vector3(...shellPoint(sx, a + 0.001, sign)).sub(
        new T.Vector3(...shellPoint(sx, a - 0.001, sign)),
      );
      const n = u.cross(v).multiplyScalar(sign).normalize();
      if (j === 0 || j === steps) {
        n.z = 0;
        n.normalize();
      }
      normal.push(...n.toArray());
      if (i && j) {
        const d = i * (steps + 1) + j,
          c = d - 1,
          b = d - steps - 1,
          a0 = b - 1;
        const faces = [a0, c, b, b, c, d];
        idx.push(...(sign > 0 ? faces : faces.reverse()));
      }
    }
  });
  const g = geometry(vertices, idx, uv);
  g.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
  return g;
}
function foilHeight(t, thickness) {
  return (
    thickness *
    0.5 *
    Math.max(
      0.017,
      9.95 * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1015 * t ** 4),
    )
  );
}
function foil(rows, sign, vertical = false) {
  const pos = [],
    colors = [],
    idx = [],
    uv = [];
  const leading = new T.Color(0xb8c5cc), skin = new T.Color(0x929fa9),
    walkway = new T.Color(0x788995), flap = new T.Color(0x9fabb1);
  const n = 32,
    loop = n * 2;
  for (const [station, front, back, level, thickness] of rows) {
    for (let j = 0; j < loop; j++) {
      const a = (j * Math.PI) / n,
        t = (1 - Math.cos(a)) / 2,
        x = front + (back - front) * t;
      const h = foilHeight(t, thickness) * (j <= n ? 1 : -1);
      const p = vertical ? [x, station, h] : [x, level + h, sign * station];
      pos.push(...p);
      if (!vertical) {
        const paint = t < 0.1 ? leading : t > 0.69 ? flap : station < 27 && t > 0.20 ? walkway : skin;
        colors.push(paint.r, paint.g, paint.b);
      }
      uv.push((x - 57) / 20, (station - 2) / 12);
    }
  }
  for (let i = 0; i < rows.length - 1; i++)
    for (let j = 0; j < loop; j++) {
      const a = i * loop + j,
        b = i * loop + ((j + 1) % loop),
        c = a + loop,
        d = b + loop;
      idx.push(a, c, b, b, c, d);
    }
  for (const base of [0, (rows.length - 1) * loop])
    for (let j = 1; j < loop - 1; j++) {
      if (base === 0) idx.push(base, base + j, base + j + 1);
      else idx.push(base, base + j + 1, base + j);
    }
  if (vertical || sign < 0) idx.reverse();
  const surface = geometry(pos, idx, uv);
  if (!vertical) surface.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  return surface;
}
function line(parent, points, mat) {
  const g = new T.BufferGeometry().setFromPoints(points.map((p) => new T.Vector3(...p)));
  parent.add(new T.Line(g, mat));
}
function wingPanels(parent, rows, sign, mat) {
  function point(row, t) {
    const [z, a, b, y, h] = row;
    return [a + (b - a) * t, y + foilHeight(t, h) + 0.012, z * sign];
  }
  for (const t of [0.1, 0.67, 0.82])
    line(
      parent,
      rows.map((row) => point(row, t)),
      mat,
    );
  for (const row of rows.slice(2, -1))
    line(
      parent,
      Array.from({ length: 17 }, (_, i) => point(row, 0.67 + (0.32 * i) / 16)),
      mat,
    );
}
function bodyOfRevolution(profile, segments = 64, serration = 0) {
  const p = [],
    idx = [];
  profile.forEach(([x, r], i) => {
    for (let j = 0; j < segments; j++) {
      const a = (j * TAU) / segments;
      const delta = i === profile.length - 1 ? serration * (0.5 + 0.5 * Math.cos(a * 16)) : 0;
      p.push(x + delta, Math.cos(a) * r, Math.sin(a) * r);
      if (!i) continue;
      const b = i * segments + j,
        c = i * segments + ((j + 1) % segments);
      idx.push(b - segments, c - segments, b, c - segments, c, b);
    }
  });
  return geometry(p, idx);
}
function fairings(parent, sign, palette) {
  // 翼身整流罩与襟翼导轨整流罩的体量参考民用基础机型外形。
  const p = [],
    idx = [],
    steps = 40,
    around = 24;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps,
      x = 20.3 + 30.4 * t,
      bulge = Math.sin(t * Math.PI) ** 0.82;
    for (let j = 0; j < around; j++) {
      const a = (j / around) * TAU;
      p.push(x, -1.72 + 0.9 * bulge * Math.sin(a), sign * (2.51 + 1.63 * bulge * Math.cos(a)));
      if (!i) continue;
      const b = i * around + j,
        c = i * around + ((j + 1) % around);
      idx.push(b - around, b, c, c - around, b - around, c);
    }
  }
  if (sign < 0) idx.reverse();
  mesh(parent, '翼身整流罩', geometry(p, idx), palette.fairing);
  for (const [z, x, y, length] of [
    [7.4, 37.8, -1.5, 3.65],
    [14.4, 41.3, -0.85, 3.6],
    [20, 44.6, -0.3, 3.45],
    [25.4, 47.65, 0.28, 2.8],
  ]) {
    const profile = [
      [0, 0.06],
      [0.15, 0.19],
      [length * 0.4, 0.24],
      [length * 0.78, 0.17],
      [length, 0.015],
    ];
    const m = mesh(parent, '襟翼导轨整流罩', bodyOfRevolution(profile, 16), palette.wing);
    m.position.set(x, y, z * sign);
    m.scale.z = 0.86;
  }
}
function engine(parent, e, sign, palette) {
  const g = group(parent, '发动机');
  g.userData.engine = true;
  g.position.set(e.x, e.y, sign * e.z);
  const r = e.radius;
  function lathe(name, profile, mat, serration = 0) {
    return mesh(g, name, bodyOfRevolution(profile, 64, serration), mat);
  }
  lathe(
    '短舱',
    [
      [0.09, r * 0.94],
      [0.28, r],
      [0.72, r * 1.01],
      [2.8, r],
      [4.8, r * 0.92],
      [5.08, r * 0.87],
    ],
    palette.white,
    0.44,
  );
  lathe(
    '短舱接缝',
    [
      [1.22, r * 1.014],
      [1.27, r * 1.014],
    ],
    palette.exhaust,
  );
  lathe(
    '进气唇口',
    [
      [0.6, r * 0.84],
      [0.12, r * 0.865],
      [0.035, r * 0.882],
      [0, r * 0.91],
      [0.024, r * 0.936],
      [0.095, r * 0.956],
      [0.3, r],
    ],
    palette.metal,
  );
  lathe(
    '进气内壁',
    [
      [1.0, r * 0.82],
      [0.6, r * 0.84],
      [0.15, r * 0.87],
    ],
    palette.dark,
  );
  lathe(
    '风扇底盘',
    [
      [0.96, 0.01],
      [0.96, r * 0.84],
    ],
    palette.dark,
  );
  const blades = [],
    idx = [];
  for (let i = 0; i < 18; i++) {
    const a = (i * TAU) / 18,
      base = blades.length / 3;
    for (let j = 0; j <= 6; j++) {
      const t = j / 6, radius = r * (0.20 + 0.625 * t);
      const angle = a + 0.32 * t * t, depth = 0.68 + 0.12 * t;
      for (const [da, dx] of [[0, 0], [0.07, -0.045], [0.25, 0.12]]) {
        blades.push(depth + dx, radius * Math.cos(angle + da), radius * Math.sin(angle + da));
      }
      if (j) {
        const i0 = base + 3 * j;
        for (const n of [i0, i0 + 1]) idx.push(n - 3, n, n + 1, n - 3, n + 1, n - 2);
      }
    }
  }
  mesh(g, '风扇叶片', geometry(blades, idx), palette.fan);
  lathe(
    '风扇锥',
    [
      [0.28, 0.025],
      [0.43, 0.2],
      [0.76, 0.41],
      [0.94, 0.42],
    ],
    palette.spinner,
  );
  const stripe = [], band = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40, x = 0.32 + 0.41 * t;
    const radius = (x < 0.43 ? 0.025 + (x - 0.28) * 0.175 / 0.15
      : 0.2 + (x - 0.43) * 0.21 / 0.33) + 0.005;
    for (const edge of [-1, 1]) {
      const a = t * TAU * 1.12 + edge * (0.25 - 0.13 * t);
      stripe.push(x, radius * Math.cos(a), radius * Math.sin(a));
    }
    if (i) band.push(2*i-2, 2*i, 2*i-1, 2*i-1, 2*i, 2*i+1);
  }
  mesh(g, '风扇锥明纹', geometry(stripe, band), palette.white);
  lathe(
    '排气段',
    [
      [4.78, r * 0.81],
      [5.48, r * 0.7],
      [6.72, r * 0.56],
      [6.95, r * 0.56],
    ],
    palette.exhaust,
  );
  lathe(
    '尾锥',
    [
      [6.72, r * 0.47],
      [7.1, r * 0.39],
      [e.length, 0.025],
    ],
    palette.metal,
  );
  const front = e.pylonFront - e.x,
    back = e.pylonBack - e.x;
  const rows = [
    [r * 0.57, 0.9, 5.4, 0, 0.73],
    [r * 1.17, 2.65, back - 0.85, 0, 0.68],
    [r * 1.55, front, back, 0, 0.4],
  ];
  mesh(g, '吊挂', foil(rows, 1, true), palette.wing);
  return g;
}
export function buildExterior() {
  const root = new T.Group();
  root.name = 'VC-25B Bridge';
  const palette = {
    white: material(0xf2f1ed, 0.4, 0.12),
    wing: material(0xa4b0bb, 0.54, 0.37),
    fairing: material(0x243348, 0.54, 0.12),
    metal: material(0xa5afba, 0.32, 0.65),
    dark: material(0x18232c),
    spinner: material(0x303c46, 0.42, 0.35),
    fan: material(0x778895, 0.36, 0.57),
    exhaust: material(0x46494e, 0.55, 0.45),
  };
  const wingSkin = material(0xffffff, 0.47, 0.32);
  wingSkin.vertexColors = true;
  const seam = new T.LineBasicMaterial({ color: 0x47555f, transparent: true, opacity: 0.58 });
  const assembly = createAssembly();
  const body = group(root, '机身总成');
  const halves = [],
    appendages = [];
  for (const sign of [-1, 1]) {
    const m = mesh(body, '机身外壳', shell(sign), palette.white);
    m.userData.sign = sign;
    halves.push(m);
    const g = group(root, sign > 0 ? '近侧翼组' : '远侧翼组');
    appendages.push(g);
    const side = sign > 0 ? 'left' : 'right';
    const mainWing = group(g, '主翼总成'), stab = group(g, '平尾总成');
    mesh(mainWing, '主翼', foil(wing, sign), wingSkin);
    mesh(stab, '水平尾翼', foil(stabilizer, sign), wingSkin);
    wingPanels(mainWing, wing, sign, seam);
    wingPanels(stab, stabilizer, sign, seam);
    fairings(mainWing, sign, palette);
    assembly.register('wing-' + side, mainWing, [39, 0.1, sign * 16.3], [2, 2.5, sign * 15]);
    assembly.register('stab-' + side, stab, [71, 2.76, sign * 6.4], [13, 2, sign * 9]);
    engines.forEach((e, i) => {
      const node = engine(g, e, sign, palette);
      const number = sign > 0 ? 2 - i : 3 + i;
      assembly.register('engine-' + number, node, [1.4, e.radius, 0],
        [-15, i ? -5 : -14, sign * (i ? 10 : 4)]);
    });
  }
  const tail = mesh(root, '垂直尾翼', foil(fin, 1, true), palette.white);
  assembly.register('body', body, [19, 4.48, 0], [0, 0, 0]);
  assembly.register('fin', tail, [71, 9.2, 0], [1, 12, 0]);
  return { root, halves, appendages, tail, assembly };
}

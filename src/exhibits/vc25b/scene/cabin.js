import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { group, material, mesh, section } from './model.js';
import { cabinZones } from '../content/data.js';

// 按纹理坐标生成木纹，节点环境与浏览器使用同一个材质。
function woodGrain() {
  const width = 256,
    height = 128,
    bytes = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const bend = 1.7 * Math.sin((x / width) * Math.PI * 2) + 0.6 * Math.cos((x / width) * Math.PI * 6);
      const wave = Math.sin(((y + bend) * Math.PI) / 4) + 0.38 * Math.cos(((y + bend) * Math.PI) / 2);
      const grain = 202 + 24 * wave,
        i = (y * width + x) * 4;
      bytes.set([grain, grain * 0.95, grain * 0.88, 255], i);
    }
  const t = new T.DataTexture(bytes, width, height);
  t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
const mat = {
  carpet: material(0xa0927d, 0.94),
  inlay: material(0xc7bba7),
  walnut: material(0x30211e, 0.55, 0.025),
  wood: material(0x573724, 0.62),
  leather: material(0xe2d5bd, 0.67),
  piping: material(0xc9b598),
  wall: material(0xe4ded1, 0.68),
  trim: material(0xb7955a, 0.38, 0.48),
  screen: material(0x263c4c, 0.26),
  glass: material(0x98bdcd, 0.22, 0.18),
  leg: material(0x77756e, 0.42, 0.36),
  paper: material(0xf6edcf),
};
mat.wood.map = mat.walnut.map = woodGrain();
function windowPane(p, x, y, z, w, h, r, m) {
  const a = -w / 2,
    b = -h / 2,
    shape = new T.Shape();
  shape.moveTo(a + r, b);
  shape.lineTo(-a - r, b);
  shape.quadraticCurveTo(-a, b, -a, b + r);
  shape.lineTo(-a, -b - r);
  shape.quadraticCurveTo(-a, -b, -a - r, -b);
  shape.lineTo(a + r, -b);
  shape.quadraticCurveTo(a, -b, a, -b - r);
  shape.lineTo(a, b + r);
  shape.quadraticCurveTo(a, b, a + r, b);
  const o = mesh(p, '窗饰', new T.ShapeGeometry(shape, 7), m);
  o.position.set(x, y, z);
}
function box(p, x, y, z, w, h, d, m, r = 0) {
  const geom = r
    ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2))
    : new T.BoxGeometry(w, h, d);
  const o = mesh(p, '内饰', geom, m);
  o.position.set(x, y, z);
  return o;
}
function disk(p, x, y, z, rt, rb, h, m) {
  const o = mesh(p, '圆形构件', new T.CylinderGeometry(rt, rb, h, 48), m);
  o.position.set(x, y, z);
  return o;
}
function chair(p, x, z, angle = 0, small = false) {
  const g = group(p, '座椅');
  g.position.set(x, 0, z);
  g.rotation.y = angle;
  if (small) g.scale.setScalar(0.78);
  box(g, 0, 0.23, 0, 0.52, 0.35, 0.59, mat.leg, 0.05);
  box(g, 0, 0.47, -0.04, 0.75, 0.22, 0.78, mat.leather, 0.095);
  const b = box(g, 0, 0.92, 0.36, 0.77, 0.92, 0.2, mat.leather, 0.09);
  b.rotation.x = 0.095;
  box(g, 0, 1.32, 0.34, 0.7, 0.24, 0.21, mat.leather, 0.08);
  for (const side of [-1, 1]) {
    box(g, side * 0.31, 0.96, 0.245, 0.108, 0.57, 0.17, mat.leather, 0.05);
    box(g, side * 0.39, 0.52, 0.05, 0.1, 0.34, 0.64, mat.piping, 0.04);
  }
  for (const s of [-1, 1]) box(g, 0.42 * s, 0.65, 0.01, 0.13, 0.17, 0.69, mat.piping, 0.045);
}
function lounge(g, x) {
  disk(g, x, 0.41, 0, 0.36, 0.52, 0.73, mat.wood);
  disk(g, x, 0.79, 0, 1.18, 1.15, 0.12, mat.walnut);
  disk(g, x, 0.852, 0, 1.172, 1.172, 0.012, mat.trim);
  disk(g, x, 0.864, 0, 1.162, 1.162, 0.015, mat.walnut);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3,
      s = Math.sin(a),
      c = Math.cos(a);
    chair(g, x + 1.7 * s, 1.7 * c, a);
    const sheet = box(g, x + 0.84 * s, 0.878, 0.84 * c, 0.46, 0.012, 0.34, mat.paper, 0.007);
    sheet.rotation.y = a;
    disk(g, x + 0.65 * s, 0.903, 0.65 * c, 0.075, 0.072, 0.063, mat.walnut);
  }
  box(g, x - 3.1, 1.14, -1.97, 1.62, 2.26, 0.48, mat.walnut, 0.055);
  box(g, x - 3.1, 1.34, -1.715, 1.18, 0.69, 0.045, mat.screen, 0.017);
  for (const y of [0.35, 0.68, 1.92]) box(g, x - 3.1, y, -1.7, 1.39, 0.037, 0.1, mat.trim);
  for (const y of [0.38, 1.95])
    for (let i = 0; i < 12; i++) {
      const h = 0.18 + 0.055 * Math.sin(i * 1.7);
      box(
        g,
        x - 3.72 + i * 0.103,
        y + h / 2,
        -1.72,
        0.081,
        h,
        0.12,
        i % 3 ? mat.wood : mat.piping,
        0.009,
      );
    }
  for (const end of [-1, 1]) {
    box(g, x + end * 2.7, 1.94, -1.97, 0.045, 0.86, 0.045, mat.trim);
    const lamp = disk(g, x + end * 2.7, 1.92, -1.94, 0.2, 0.2, 0.09, mat.paper);
    lamp.rotation.x = Math.PI / 2;
  }
}
function furnish(g, id, x) {
  if (id === 'lounge') return lounge(g, x);
  if (id === 'work') {
    box(g, x, 0.79, -0.48, 3.1, 0.13, 1.1, mat.walnut, 0.06);
    for (const s of [-1, 1]) {
      box(g, x + s * 1.22, 0.36, -0.48, 0.12, 0.72, 0.83, mat.wood);
      chair(g, x + s * 0.82, 0.74, 0);
    }
    box(g, x, 1.16, -0.81, 0.81, 0.45, 0.05, mat.screen);
    return;
  }
  if (id === 'service') {
    for (let i = -2; i <= 2; i++) {
      box(g, x + i * 0.84, 0.47, -1.45, 0.82, 0.93, 0.84, mat.wood, 0.025);
      box(g, x + i * 0.84, 0.69, -1.02, 0.28, 0.04, 0.035, mat.trim);
    }
    box(g, x, 0.98, -1.45, 4.27, 0.1, 0.96, mat.paper, 0.04);
    return;
  }
  for (let i = -3; i <= 3; i++)
    for (const s of [-1, 1])
      chair(g, x + i * 1.29, s * (id === 'upper' ? 0.87 : 1.31), Math.PI / 2, true);
}
function batch(room) {
  room.updateWorldMatrix(true, true);
  const local = room.matrixWorld.clone().invert(),
    groups = new Map();
  room.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(local.clone().multiply(o.matrixWorld));
    const list = groups.get(o.material) || [];
    list.push(g);
    groups.set(o.material, list);
    o.geometry.dispose();
  });
  room.clear();
  for (const [m, list] of groups) {
    const g = mergeGeometries(list);
    mesh(room, '客舱构件', g, m);
    list.forEach((o) => o.dispose());
  }
}
export function buildCabin() {
  const root = new T.Group(),
    rooms = new Map();
  const spans = [
    [6.8, 22.5],
    [22.5, 37.4],
    [37.4, 53.6],
    [53.6, 62.4],
    [8, 28.2],
  ];
  cabinZones.forEach(({ id, x, deck }, i) => {
    const r = group(root, id),
      [a, b] = spans[i],
      floor = deck === 'upper' ? 1.99 : -0.74;
    const width = deck === 'upper' ? 1.9 : 2.48,
      ceiling = deck === 'upper' ? 1.91 : 2.39;
    r.position.y = floor;
    r.userData = { deck, center: [x, floor + 1, 0] };
    // 逐段适配机身宽度并沿远侧保留内衬，近侧留给侧剖观察。
    for (let start = a; start < b - 0.01; start += 1.05) {
      const end = Math.min(b, start + 1.05),
        mid = (start + end) / 2,
        w = Math.min(width, section(mid)[1] - 0.22);
      box(r, mid, -0.066, 0, end - start, 0.13, w * 2, mat.carpet);
      box(r, mid, 0.012, w * 0.81, end - start, 0.012, 0.06, mat.inlay);
      box(r, mid, ceiling * 0.5, -w + 0.09, end - start, ceiling, 0.15, mat.wall);
      box(r, mid, 0.36, -w + 0.21, end - start, 0.69, 0.14, mat.wood);
      if (end - start > 0.55) {
        windowPane(r, mid, 1.36, -w + 0.181, 0.5, 0.69, 0.19, mat.piping);
        windowPane(r, mid, 1.36, -w + 0.189, 0.405, 0.59, 0.16, mat.wall);
        windowPane(r, mid, 1.36, -w + 0.195, 0.32, 0.48, 0.145, mat.glass);
      }
      const cove = box(r, mid, ceiling - 0.16, -w + 0.26, end - start, 0.15, 0.54, mat.wall);
      cove.rotation.x = -0.45;
      box(r, mid, ceiling - 0.04, -w + 0.53, end - start, 0.055, 0.15, mat.paper);
    }
    furnish(r, id, x);
    batch(r);
    rooms.set(id, r);
  });
  root.visible = false;
  return { root, rooms };
}

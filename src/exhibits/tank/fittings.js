import * as T from 'three';
import { TANK } from './specs.js';
import { headAxialAt } from './vessel.js';

const UP = new T.Vector3(0, 1, 0);

function tube(a, b, radius, material, segments = 12) {
  const dir = new T.Vector3().subVectors(b, a);
  const mesh = new T.Mesh(new T.CylinderGeometry(radius, radius, dir.length(), segments), material);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

function box(size, position, material, name) {
  const mesh = new T.Mesh(new T.BoxGeometry(...size), material);
  mesh.position.set(...position);
  mesh.name = name;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// 顶部护栏与桁架：底板经短柱架在罐顶，上弦即护栏下横杆，斜腹杆连接底板
function buildRig(materials) {
  const r = TANK.rig;
  const R = TANK.radius;
  const group = new T.Group();
  group.name = '护栏与桁架';
  const deckBottom = TANK.centerY + R + r.deckClearance;
  const deckTop = deckBottom + r.deckThickness;
  const lowerRail = deckTop + r.trussHeight;
  const upperRail = lowerRail + r.railHeight;
  const half = r.halfWidth;
  const { x0, x1 } = r;

  group.add(box([x1 - x0, r.deckThickness, 2 * half], [(x0 + x1) / 2, deckBottom + r.deckThickness / 2, 0], materials.rail, '桁架底板'));

  // 短柱：从罐顶曲面立到底板底面
  const strutZ = 0.40;
  const shellTop = TANK.centerY + Math.sqrt(R * R - strutZ * strutZ);
  for (let i = 0; i < r.struts; i++) {
    const x = x0 + 0.3 + (x1 - x0 - 0.6) * i / (r.struts - 1);
    for (const sign of [1, -1]) {
      group.add(tube(new T.Vector3(x, shellTop - 0.01, sign * strutZ), new T.Vector3(x, deckBottom, sign * strutZ), 0.04, materials.rail));
    }
  }

  // 两端封板
  for (const x of [x0, x1]) {
    group.add(box([0.05, r.trussHeight, 2 * half], [x, deckTop + r.trussHeight / 2, 0], materials.rail, '桁架端板'));
  }

  const postXs = Array.from({ length: r.posts }, (_, i) => x0 + (x1 - x0) * i / (r.posts - 1));
  for (const sign of [1, -1]) {
    const z = sign * half;
    group.add(tube(new T.Vector3(x0, lowerRail, z), new T.Vector3(x1, lowerRail, z), r.tubeRadius, materials.rail));
    group.add(tube(new T.Vector3(x0, upperRail, z), new T.Vector3(x1, upperRail, z), r.tubeRadius, materials.rail));
    for (const x of postXs) {
      group.add(tube(new T.Vector3(x, deckTop, z), new T.Vector3(x, upperRail, z), r.postRadius, materials.rail));
    }
    // 斜腹杆：每跨 X 形交叉
    for (let i = 0; i < postXs.length - 1; i++) {
      const [xa, xb] = [postXs[i], postXs[i + 1]];
      group.add(tube(new T.Vector3(xa, deckTop, z), new T.Vector3(xb, lowerRail, z), 0.016, materials.rail));
      group.add(tube(new T.Vector3(xb, deckTop, z), new T.Vector3(xa, lowerRail, z), 0.016, materials.rail));
    }
  }
  for (const x of [x0, x1]) {
    group.add(tube(new T.Vector3(x, lowerRail, -half), new T.Vector3(x, lowerRail, half), r.tubeRadius, materials.rail));
    group.add(tube(new T.Vector3(x, upperRail, -half), new T.Vector3(x, upperRail, half), r.tubeRadius, materials.rail));
  }
  return group;
}

// 手轮阀：阀体接左封头中心圆盘，手轮面向 -X；连杆沿封头母线贴面弯向边缘
function buildWheel(materials) {
  const w = TANK.wheel;
  const group = new T.Group();
  group.name = '手轮阀';
  const cy = TANK.centerY;
  const offset = TANK.length / 2 + TANK.headDepth;
  const bossFace = -(offset + TANK.headBoss.depth);
  const wheelX = bossFace - w.standoff;

  const axis = (r, from, to, material, name) => {
    const mesh = new T.Mesh(new T.CylinderGeometry(r, r, to - from, 32), material);
    mesh.rotation.z = Math.PI / 2;
    mesh.position.set((from + to) / 2, cy, 0);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  };
  group.add(axis(0.16, wheelX + 0.10, bossFace + 0.005, materials.wheel, '阀体'));
  group.add(axis(0.035, wheelX, wheelX + 0.12, materials.wheel, '阀杆'));

  const rim = new T.Mesh(new T.TorusGeometry(w.radius, w.tube, 12, 48), materials.wheel);
  rim.rotation.y = Math.PI / 2;
  rim.position.set(wheelX, cy, 0);
  rim.name = '手轮轮缘';
  rim.castShadow = true;
  group.add(rim);
  group.add(axis(w.hub, wheelX - 0.03, wheelX + 0.03, materials.wheel, '手轮轮毂'));
  for (let i = 0; i < w.spokes; i++) {
    const a = i / w.spokes * Math.PI * 2;
    const spoke = new T.Mesh(new T.CylinderGeometry(0.016, 0.016, w.radius, 8), materials.wheel);
    spoke.rotation.x = a;
    spoke.position.set(wheelX, cy + w.radius / 2 * Math.cos(a), w.radius / 2 * Math.sin(a));
    spoke.castShadow = true;
    group.add(spoke);
  }

  // 连杆：沿封头母线（圆盘面 → 球面）偏移 clearance，固定环向角 angle
  const lk = TANK.link;
  const sinA = Math.sin(lk.angle), cosA = Math.cos(lk.angle);
  const toPoint = (xLocal, r) => new T.Vector3(-offset + xLocal, cy + r * sinA, r * cosA);
  const outerNormal = r => {
    // 母线在 (x, r) 平面的切线 (dx/dr, 1)，外法向朝 -X 与 +r
    const e = 0.01;
    const dx = headAxialAt(Math.min(r + e, TANK.radius - TANK.headKnuckle)) - headAxialAt(Math.max(r - e, TANK.headBoss.radius));
    const len = Math.hypot(dx, 2 * e);
    return [-2 * e / len, dx / len];
  };
  const bossR = TANK.headBoss.radius;
  const path = [
    toPoint(-TANK.headBoss.depth - lk.clearance, 0.0),
    toPoint(-TANK.headBoss.depth - lk.clearance, bossR * 0.5),
  ];
  for (let i = 0; i <= 12; i++) {
    const r = bossR + (lk.toR - bossR) * i / 12;
    const [nx, nr] = outerNormal(r);
    path.push(toPoint(headAxialAt(r) + nx * lk.clearance, r + nr * lk.clearance));
  }
  const link = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(path), 64, lk.radius, 10, false), materials.rail);
  link.name = '连杆';
  link.castShadow = true;
  group.add(link);

  // 支座：沿封头法向贴面
  const seat = TANK.linkSeat;
  const [nx, nr] = outerNormal(lk.toR);
  const n3 = new T.Vector3(nx, nr * sinA, nr * cosA);
  const center = toPoint(headAxialAt(lk.toR), lk.toR).addScaledVector(n3, lk.clearance + seat.depth / 2);
  const seatMesh = box([seat.depth, seat.height, seat.width], center.toArray(), materials.rail, '连杆支座');
  seatMesh.quaternion.setFromUnitVectors(new T.Vector3(1, 0, 0), n3);
  group.add(seatMesh);
  return group;
}

// 控制面板：贴侧板前面，指示灯与底部光晕
function buildPanel(materials) {
  const p = TANK.panel;
  const group = new T.Group();
  group.name = '控制面板';
  const face = p.z + p.depth / 2;
  group.add(box([p.width, p.height, p.depth], [p.x, p.y, p.z], materials.panel, '面板壳体'));
  group.add(box([0.26, 0.22, 0.03], [p.x, p.y + 0.04, face + 0.015], materials.panel, '面板内框'));
  group.add(box([0.07, 0.07, 0.02], [p.x, p.y + 0.04, face + 0.04], materials.lamp, '指示灯'));
  group.add(box([0.5, 0.02, 0.16], [p.x, p.y - p.height / 2 - 0.01, face + 0.04], materials.lamp, '底部光晕板'));
  const glow = new T.PointLight(0xff8a1e, 1.6, 1.8, 1.6);
  glow.position.set(p.x, p.y - p.height / 2 - 0.05, face + 0.12);
  glow.name = '面板光晕';
  group.add(glow);
  return group;
}

// 插座与电缆：插座贴筒体末端罐面，电缆沿侧板前面垂到平台
function buildSocket(materials) {
  const s = TANK.socket;
  const group = new T.Group();
  group.name = '插座与电缆';
  group.add(box([s.width, s.height, s.depth], [s.x, s.y, s.z], materials.panel, '插座'));
  group.add(box([0.22, 0.07, 0.08], [s.x, s.y + 0.02, s.z + s.depth / 2 + 0.04], materials.plug, '插头'));
  const z = TANK.skirt.z + TANK.skirt.thickness / 2 + 0.025;
  const curve = new T.CatmullRomCurve3([
    new T.Vector3(s.x, s.y - s.height / 2, s.z + 0.01),
    new T.Vector3(s.x - 0.05, s.y - 0.45, s.z + 0.03),
    new T.Vector3(s.x - 0.15, 1.0, z),
    new T.Vector3(s.x - 0.2, 0.5, z),
    new T.Vector3(s.x - 0.23, 0.025, z),
  ]);
  const cable = new T.Mesh(new T.TubeGeometry(curve, 48, 0.02, 10, false), materials.cable);
  cable.name = '电缆';
  cable.castShadow = true;
  group.add(cable);
  return group;
}

export function buildFittings(materials) {
  const root = new T.Group();
  root.name = '罐体附件';
  const panel = buildPanel(materials);
  root.add(buildRig(materials), buildWheel(materials), panel, buildSocket(materials));
  return { root, panel };
}

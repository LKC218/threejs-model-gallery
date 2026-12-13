import * as T from 'three';
import { TANK } from './specs.js';
import { headDomeRadius } from './vessel.js';

// 弧形托板：环形扇段沿轴向挤出，内弧与罐面留 gap，包角 ±halfAngle，位于罐底
function buildCradle(material, x) {
  const c = TANK.cradle;
  const inner = TANK.radius + c.gap;
  const outer = inner + c.thickness;
  const segs = 24;
  const shape = new T.Shape();
  for (let i = 0; i <= segs; i++) {
    const a = -Math.PI / 2 - c.halfAngle + 2 * c.halfAngle * i / segs;
    if (i === 0) shape.moveTo(outer * Math.cos(a), outer * Math.sin(a));
    else shape.lineTo(outer * Math.cos(a), outer * Math.sin(a));
  }
  for (let i = segs; i >= 0; i--) {
    const a = -Math.PI / 2 - c.halfAngle + 2 * c.halfAngle * i / segs;
    shape.lineTo(inner * Math.cos(a), inner * Math.sin(a));
  }
  shape.closePath();
  const geometry = new T.ExtrudeGeometry(shape, { depth: 2 * c.halfWidth, bevelEnabled: false });
  geometry.rotateY(-Math.PI / 2);
  geometry.translate(x + c.halfWidth, TANK.centerY, 0);
  const mesh = new T.Mesh(geometry, material);
  mesh.name = '弧形托板';
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// 液压式支腿：法兰、活塞杆、筒体三段同轴，底面落在 y = 0
function buildLeg(materials, x, z, top) {
  const l = TANK.legs;
  const group = new T.Group();
  group.name = '支腿';
  group.position.set(x, 0, z);

  const flangeBottom = top - l.flangeHeight;
  const rodBottom = flangeBottom - l.rodLength;
  const flange = new T.Mesh(new T.BoxGeometry(l.flange, l.flangeHeight, l.flange), materials.rail);
  flange.name = '支腿法兰';
  flange.position.y = top - l.flangeHeight / 2;
  const rod = new T.Mesh(new T.CylinderGeometry(l.rodRadius, l.rodRadius, l.rodLength, 24), materials.rod);
  rod.name = '活塞杆';
  rod.position.y = flangeBottom - l.rodLength / 2;
  const barrel = new T.Mesh(new T.CylinderGeometry(l.barrelRadius, l.barrelRadius, rodBottom, 32), materials.barrel);
  barrel.name = '支腿筒体';
  barrel.position.y = rodBottom / 2;
  const collar = new T.Mesh(new T.CylinderGeometry(l.barrelRadius + 0.02, l.barrelRadius + 0.02, 0.06, 32), materials.barrel);
  collar.name = '筒体顶端';
  collar.position.y = rodBottom - 0.03;

  for (const part of [flange, rod, barrel, collar]) {
    part.castShadow = part.receiveShadow = true;
    group.add(part);
  }
  return group;
}

// 罐面在某 z 处的高度（用于封头支腿法兰顶贴合）：筒体段取半径 R，封头段取球面回转半径
function shellHeightAt(z, x) {
  const R = TANK.radius;
  const headX = Math.abs(x) - TANK.length / 2;
  let r = R;
  if (headX > 0) {
    const domeR = headDomeRadius();
    const yLathe = TANK.headDepth - headX;   // 距封头中心的母线坐标
    r = Math.sqrt(Math.max(0, domeR * domeR - (domeR - yLathe) ** 2));
  }
  return TANK.centerY - Math.sqrt(Math.max(0, r * r - z * z));
}

export function buildSaddle(materials) {
  const s = TANK.skirt, l = TANK.legs;
  const root = new T.Group();
  root.name = '鞍座与支腿';

  // 两块竖直侧板
  const length = s.x1 - s.x0, height = s.top - s.bottom;
  for (const sign of [1, -1]) {
    const panel = new T.Mesh(new T.BoxGeometry(length, height, s.thickness), materials.skirt);
    panel.name = '鞍座侧板';
    panel.position.set((s.x0 + s.x1) / 2, (s.top + s.bottom) / 2, sign * s.z);
    panel.castShadow = panel.receiveShadow = true;
    root.add(panel);
  }

  // 侧板之间的底板，托板落在底板上
  const cradleOuter = TANK.radius + TANK.cradle.gap + TANK.cradle.thickness;
  const floorThickness = 0.08;
  const floor = new T.Mesh(new T.BoxGeometry(length, floorThickness, 2 * s.z - s.thickness), materials.skirt);
  floor.name = '鞍座底板';
  floor.position.set((s.x0 + s.x1) / 2, TANK.centerY - cradleOuter - floorThickness / 2, 0);
  floor.castShadow = floor.receiveShadow = true;
  root.add(floor);

  for (const x of TANK.cradle.xs) root.add(buildCradle(materials.cradle, x));

  // 四对支腿：两端贴罐体下部，中间贴侧板外面
  l.xs.forEach((x, i) => {
    const end = i === 0 || i === l.xs.length - 1;
    const z = end ? l.headZ : l.z;
    const top = end ? shellHeightAt(z, x) - 0.015 : l.top;
    for (const sign of [1, -1]) root.add(buildLeg(materials, x, sign * z, top));
  });

  return root;
}

import * as T from 'three';
import { TANK } from './specs.js';

// 贴图纵轴为环向：θ = atan2(-y, z)，θ = π 对应背面，贴图接缝落在 -Z。
// 横轴由 along(x, y, z) 给出：筒体取轴向比例，封头取径向比例。
function remapUV(geometry, along) {
  const pos = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    let u = (Math.atan2(-y, z) - Math.PI) / (2 * Math.PI);
    u = ((u % 1) + 1) % 1;
    uv.setXY(i, along(x, y, z), 1 - u);
  }
  uv.needsUpdate = true;
}

// 球顶半径：球顶与折边相切且总深为 headDepth
export function headDomeRadius() {
  const R = TANK.radius, h = TANK.headDepth, rk = TANK.headKnuckle;
  return (R * R - 2 * R * rk + h * h) / (2 * (h - rk));
}

// 封头球面在回转半径 r 处的母线坐标（距封头中心的轴向距离，y 为旋转轴）
export function headAxialAt(r) {
  const domeR = headDomeRadius();
  return domeR - Math.sqrt(Math.max(0, domeR * domeR - r * r));
}

// 封头轮廓在回转半径 r 处的母线坐标，中心段被圆盘替代
export function headProfileX(r) {
  return r <= TANK.headBoss.radius ? -TANK.headBoss.depth : headAxialAt(r);
}

// 碟形封头母线：球顶与折边相切。密集采样后按等弧长取点，保证径向贴图坐标均匀。
// 返回 Lathe 的 (r, y) 点列，y 为旋转轴，从封头中心指向边缘。
function headProfile(withBoss) {
  const R = TANK.radius, h = TANK.headDepth, rk = TANK.headKnuckle;
  const domeR = headDomeRadius();
  const dome = new T.Vector2(0, domeR);
  const knuckle = new T.Vector2(R - rk, h);
  const tangent = dome.clone().addScaledVector(knuckle.clone().sub(dome).normalize(), domeR);
  const alphaT = Math.atan2(tangent.y - dome.y, tangent.x);
  const betaT = Math.atan2(tangent.y - knuckle.y, tangent.x - knuckle.x);
  const boss = TANK.headBoss;
  const alpha0 = withBoss ? -Math.acos(boss.radius / domeR) : -Math.PI / 2;

  const arc = [];
  for (let i = 0; i <= 64; i++) {
    const a = alpha0 + (alphaT - alpha0) * i / 64;
    arc.push(new T.Vector2(dome.x + domeR * Math.cos(a), dome.y + domeR * Math.sin(a)));
  }
  for (let i = 1; i <= 32; i++) {
    const b = betaT * (1 - i / 32);
    arc.push(new T.Vector2(knuckle.x + rk * Math.cos(b), knuckle.y + rk * Math.sin(b)));
  }

  const cumulative = [0];
  for (let i = 1; i < arc.length; i++) cumulative.push(cumulative[i - 1] + arc[i].distanceTo(arc[i - 1]));
  const total = cumulative[cumulative.length - 1];
  const samples = 56;
  const points = [];
  let k = 0;
  for (let i = 0; i <= samples; i++) {
    const s = total * i / samples;
    while (k < cumulative.length - 2 && cumulative[k + 1] < s) k++;
    const t = (s - cumulative[k]) / Math.max(1e-9, cumulative[k + 1] - cumulative[k]);
    points.push(arc[k].clone().lerp(arc[k + 1], t));
  }
  points[points.length - 1].set(R, h);

  if (withBoss) {
    // 左封头中心圆盘：平顶略凸出于球面，侧壁回到球面起点
    points.unshift(new T.Vector2(boss.radius, -boss.depth), new T.Vector2(0, -boss.depth));
  }
  return points;
}

function buildHead(materials, side) {
  const segments = 192;
  const geometry = new T.LatheGeometry(headProfile(side === 'left'), segments, Math.PI, Math.PI * 2);
  const offset = TANK.length / 2 + TANK.headDepth;
  if (side === 'left') {
    geometry.rotateZ(-Math.PI / 2);
    geometry.translate(-offset, 0, 0);
  } else {
    geometry.rotateZ(Math.PI / 2);
    geometry.translate(offset, 0, 0);
  }
  remapUV(geometry, (x, y, z) => Math.hypot(y, z) / TANK.radius);
  const mesh = new T.Mesh(geometry, side === 'left' ? materials.headLeft : materials.headRight);
  mesh.name = side === 'left' ? '左封头' : '右封头';
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// 罐体：两端封头与筒体共用同一轴线，整体沿 X 轴，局部原点在轴线中心，抬到罐心高度
export function buildVessel(materials) {
  const R = TANK.radius, L = TANK.length;
  const root = new T.Group();
  root.name = '储罐罐体';
  root.position.y = TANK.centerY;

  const shellGeometry = new T.CylinderGeometry(R, R, L, 192, 1, true, Math.PI, Math.PI * 2);
  shellGeometry.rotateZ(-Math.PI / 2);
  remapUV(shellGeometry, x => (x + L / 2) / L);
  const shell = new T.Mesh(shellGeometry, materials.shell);
  shell.name = '筒体';
  shell.castShadow = shell.receiveShadow = true;

  root.add(shell, buildHead(materials, 'left'), buildHead(materials, 'right'));

  // 封头与筒体交接处的环焊缝：细环凸出于漆面
  for (const x of [-L / 2, L / 2]) {
    const weld = new T.Mesh(new T.TorusGeometry(R + 0.004, 0.012, 8, 192), materials.weld);
    weld.rotation.y = Math.PI / 2;
    weld.position.x = x;
    weld.name = '环焊缝';
    root.add(weld);
  }

  return root;
}

// 罐体回转体的解析容积（m³）：筒体 + 两个封头（母线旋转体数值积分）
export function vesselVolume() {
  const R = TANK.radius, L = TANK.length;
  const cylinder = Math.PI * R * R * L;
  const points = headProfile(false);
  let head = 0;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    head += Math.PI * (b.y - a.y) * (a.x * a.x + a.x * b.x + b.x * b.x) / 3;
  }
  return cylinder + 2 * head;
}

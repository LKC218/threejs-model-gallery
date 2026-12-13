import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const axisY = 1.71;
export const radius = 1.7;
export const barrel = 2.048;
export const left = -barrel - 1.236;
export const right = barrel + 0.98;
export const bottom = -Math.PI / 2;
export const turn = Math.PI * 2;

export function shellRadius(x) {
  const depth = x < 0 ? 1.236 : 0.98;
  const s = Math.max(0, Math.abs(x) - barrel) / depth;
  return radius * Math.sqrt(Math.max(0, 1 - s * s));
}

export function surface(x, angle, offset = 0) {
  const r = shellRadius(x) + offset;
  return new T.Vector3(x, axisY + r * Math.sin(angle), r * Math.cos(angle));
}

// 封头按椭圆参数采样，极点附近亦有足够的曲率分辨率。
export function shellGeometry(
  x0 = left,
  x1 = right,
  a0 = bottom,
  a1 = bottom + turn,
  offset = 0,
) {
  const rings = [x0, x1];
  for (let i = 0; i <= 48; i++) {
    const f = Math.sin((Math.PI * i) / 96);
    rings.push(-barrel - 1.236 * f, barrel + 0.98 * f);
  }
  const xs = [...new Set(rings.filter((x) => x >= x0 && x <= x1))].sort(
    (a, b) => a - b,
  );
  const steps = Math.ceil((160 * (a1 - a0)) / turn);
  const positions = [],
    normals = [],
    uv = [],
    indices = [];
  for (const [i, x] of xs.entries()) {
    for (let j = 0; j <= steps; j++) {
      const a = a0 + ((a1 - a0) * j) / steps;
      positions.push(...surface(x, a, offset).toArray());
      const end = Math.abs(x) > barrel;
      const depth = x < 0 ? 1.236 : 0.98;
      const nx = end ? (x - Math.sign(x) * barrel) / depth ** 2 : 0;
      const radial = shellRadius(x) / radius ** 2;
      normals.push(
        ...new T.Vector3(nx, radial * Math.sin(a), radial * Math.cos(a))
          .normalize()
          .toArray(),
      );
      uv.push((x - left) / (right - left), (a - bottom) / turn);
      if (i && j) {
        const k = i * (steps + 1) + j;
        indices.push(k - steps - 2, k - 1, k, k - steps - 2, k, k - steps - 1);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  return g;
}

export const metal = (color, roughness = 0.64, metalness = 0.12) =>
  new T.MeshStandardMaterial({ color, roughness, metalness });

export function mesh(group, geometry, material, pos = [0, 0, 0]) {
  const object = new T.Mesh(geometry, material);
  object.position.fromArray(pos);
  object.castShadow = object.receiveShadow = true;
  group.add(object);
  return object;
}

export function box(group, dims, pos, mat, bevel = 0) {
  return mesh(
    group,
    bevel
      ? new RoundedBoxGeometry(...dims, 2, bevel)
      : new T.BoxGeometry(...dims),
    mat,
    pos,
  );
}

export function rod(group, start, end, r, material, segments = 12) {
  const a = new T.Vector3(...start),
    b = new T.Vector3(...end);
  const delta = b.clone().sub(a);
  const object = mesh(
    group,
    new T.CylinderGeometry(r, r, delta.length(), segments),
    material,
  );
  object.position.copy(a).lerp(b, 0.5);
  object.quaternion.setFromUnitVectors(
    new T.Vector3(0, 1, 0),
    delta.normalize(),
  );
  return object;
}

export function tube(group, points, r, material, closed = false) {
  const path = new T.CatmullRomCurve3(points, closed);
  return mesh(
    group,
    new T.TubeGeometry(path, Math.max(24, points.length * 2), r, 8, closed),
    material,
  );
}

// 面板的局部 X 沿罐轴，Y 沿圆周切线，Z 朝罐外。
export function mount(group, x, a, offset = 0) {
  const frame = new T.Group();
  frame.position.copy(surface(x, a, offset));
  frame.rotation.x = -a;
  group.add(frame);
  return frame;
}

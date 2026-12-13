import * as T from 'three';
import {
  axisY,
  left,
  right,
  bottom,
  turn,
  surface,
  shellRadius,
  shellGeometry,
  metal,
  mesh,
  box,
  rod,
  tube,
  mount,
} from './geometry.js';

export function buildVessel() {
  const tank = new T.Group();
  const paint = new T.MeshPhysicalMaterial({color:'#aab7a7',roughness:.57,metalness:.04,clearcoat:.10,clearcoatRoughness:.48});
  const sage = metal('#a6b4a3'),
    trim = metal('#899989',.41,.28);
  const dark = metal('#4a484c',.48,.16),
    rubber = metal('#1d1d20',.78,.015);
  const seam = metal('#5e7066',.57,.10),
    orange = metal('#f76e30');
  mesh(tank, shellGeometry(), paint);
  const skirtEnd = -0.388;
  const skirt = shellGeometry(
    -2.12,
    right - 0.001,
    -Math.PI - skirtEnd,
    skirtEnd,
    0.009,
  );
  const positions = skirt.getAttribute('position');
  const shades = [];
  for (let i = 0; i < positions.count; i++) {
    const lift = T.MathUtils.smoothstep(positions.getY(i), 0.06, 1.04);
    const shade = 0.38 + 0.62 * lift;
    shades.push(shade, shade, shade);
  }
  skirt.setAttribute('color', new T.Float32BufferAttribute(shades, 3));
  const skirtPaint = dark.clone();
  skirtPaint.vertexColors = true;
  mesh(tank, skirt, skirtPaint);
  for (const a of [skirtEnd, -0.84, -Math.PI - skirtEnd, -Math.PI + 0.84]) {
    const points = Array.from({ length: 75 }, (_, i) =>
      surface(-2.12 + ((right + 2.119) * i) / 74, a, 0.014),
    );
    tube(tank, points, 0.0035, rubber);
  }

  for (const x of [-2.425, -2.896, -2.096, 2.048]) {
    const points = Array.from({ length: 96 }, (_, i) =>
      surface(x, bottom + (turn * i) / 96),
    );
    tube(tank, points, 0.0038, x > 0 ? metal('#cc552b') : seam, true);
  }
  // 手轮端封盖、随封头收弧的压臂与铰链。
  const coverX = left - 0.008;
  const coverEdge = -2.048 - 1.236 * Math.sqrt(1 - (0.515 / 1.7) ** 2);
  mesh(tank, shellGeometry(left, coverEdge), metal('#83958d',.47,.055), [-0.014, 0, 0]);
  const bevel = Array.from({ length: 96 }, (_, i) => {
    const p = surface(coverEdge, (turn * i) / 96);
    p.x -= 0.009;
    return p;
  });
  tube(tank, bevel, 0.008, seam, true);
  for (const [start, end, a] of [
    [-2.906, -2.09, 0],
    [-2.07, 2.52, 0.87],
  ]) {
    const points = Array.from({ length: 64 }, (_, i) =>
      surface(start + ((end - start) * i) / 63, a, 0.001),
    );
    tube(tank, points, 0.003, a === 0 ? seam : metal('#ae7950'));
  }
  rod(tank, [left - 0.05, axisY, 0], [coverX, axisY, 0], 0.143, trim, 64);
  rod(tank, [left - 0.18, axisY, 0], [left + 0.02, axisY, 0], 0.045, dark);
  const wheelX = left - 0.181;
  const ring = mesh(tank, new T.TorusGeometry(0.225, 0.023, 16, 80), dark, [
    wheelX,
    axisY,
    0,
  ]);
  ring.rotation.y = Math.PI / 2;
  for (let i = 0; i < 5; i++) {
    const a = (i * turn) / 5 + 0.21;
    rod(
      tank,
      [wheelX - 0.004, axisY, 0],
      [wheelX, axisY + 0.214 * Math.sin(a), 0.214 * Math.cos(a)],
      0.012,
      dark,
    );
  }
  rod(
    tank,
    [wheelX - 0.022, axisY, 0],
    [wheelX + 0.019, axisY, 0],
    0.051,
    dark,
    32,
  );
  const arm = [];
  for (let i = 0; i <= 36; i++) {
    const z = 0.12 + (i / 36) * 1.13;
    arm.push(
      new T.Vector3(
        -2.048 - 1.236 * Math.sqrt(1 - (z / 1.7) ** 2) - 0.042,
        axisY,
        z,
      ),
    );
  }
  for (let i = 1; i < arm.length; i++) {
    const delta = arm[i].clone().sub(arm[i - 1]);
    const beam = box(
      tank,
      [0.046, 0.071, delta.length() + 0.0008],
      arm[i]
        .clone()
        .lerp(arm[i - 1], 0.5)
        .toArray(),
      sage,
    );
    beam.rotation.y = Math.atan2(delta.x, delta.z);
  }
  const hinge = arm.at(-1);
  rod(
    tank,
    [hinge.x, axisY - 0.095, hinge.z],
    [hinge.x, axisY + 0.095, hinge.z],
    0.041,
    sage,
    32,
  );

  // 两条沿罐顶肩部安装的走道；左端封头上方加横梁连接。
  const x0 = -2.772,
    x1 = 2.052,
    hw = 1.315;
  const railY = axisY + 1.646,
    baseY = railY - 0.212;
  for (const sign of [-1, 1]) {
    const z = hw * sign;
    box(tank, [x1 - x0, 0.066, 0.13], [(x0 + x1) / 2, baseY, z], sage, 0.008);
    box(
      tank,
      [x1 - x0, 0.031, 0.35],
      [(x0 + x1) / 2, baseY - 0.006, z - sign * 0.2],
      trim,
    );
    rod(tank, [x0, railY, z], [x1, railY, z], 0.017, sage, 20);
    for (let i = 0; i <= 8; i++) {
      const x = x0 + ((x1 - x0) * i) / 8;
      rod(tank, [x, baseY + 0.02, z], [x, railY, z], 0.017, sage);
      box(tank, [0.062, 0.024, 0.059], [x, baseY + 0.046, z], trim, 0.003);
      if (i % 2 === 0) {
        const contactZ = Math.sqrt(
          Math.max(0, shellRadius(x) ** 2 - (baseY - axisY) ** 2),
        );
        box(
          tank,
          [0.085, 0.044, hw - contactZ + 0.04],
          [x, baseY - 0.018, (sign * (hw + contactZ)) / 2],
          trim,
        );
      }
    }
  }
  for (const x of [x0, x1]) {
    // 横梁沿封头顶部的等高线收口，保持扶手水平。
    const bridgeX = (z) => {
      const h = baseY - axisY - 0.042;
      const cap = Math.sqrt(Math.max(0, 1 - (h * h + z * z) / 1.7 ** 2));
      return x < 0
        ? Math.min(x, -2.048 - 1.236 * cap)
        : Math.max(x, 2.048 + 0.98 * cap);
    };
    let previous;
    for (let i = 0; i <= 36; i++) {
      const z = -hw + (2 * hw * i) / 36;
      const point = new T.Vector3(bridgeX(z), baseY, z);
      if (previous) {
        const delta = point.clone().sub(previous);
        const beam = box(
          tank,
          [0.081, 0.046, delta.length() + 0.001],
          point.clone().lerp(previous, 0.5).toArray(),
          sage,
        );
        beam.rotation.y = Math.atan2(delta.x, delta.z);
        rod(
          tank,
          [previous.x, railY, previous.z],
          [point.x, railY, z],
          0.017,
          sage,
          16,
        );
      }
      previous = point;
    }
    for (const z of [-0.53, 0.42])
      rod(tank, [bridgeX(z), baseY, z], [bridgeX(z), railY, z], 0.016, sage);
  }

  for (const [x, a] of [
    [-2.725, -0.578],
    [-1.025, -0.449],
    [0.755, -0.434],
    [2.475, -0.46],
  ]) {
    for (const sign of [-1, 1]) {
      const top = surface(x, a, 0.025),
        z = top.z * sign,
        footZ = z + sign * 0.12;
      const seat = mount(tank, x, sign === 1 ? a : -Math.PI - a, 0.026);
      box(seat, [0.19, 0.2, 0.115], [0, 0, 0], sage, 0.019);
      const start = new T.Vector3(x, 0, footZ),
        end = new T.Vector3(x, top.y - 0.023, z + sign * 0.045);
      const at = (t) => start.clone().lerp(end, t).toArray();
      for (const [lo, hi, r, m] of [
        [0, 0.13, 0.089, dark],
        [0.09, 0.54, 0.073, dark],
        [0.5, 0.66, 0.076, sage],
        [0.64, 0.95, 0.05, trim],
        [0.9, 1, 0.054, sage],
      ]) {
        const foot = at(lo);
        if (lo === 0) foot[2] = at(hi)[2];
        const section = rod(tank, foot, at(hi), r, m, 32);
        if (lo === 0) section.name = '支脚底座';
      }
    }
  }

  const panel = mount(tank, -1.47, -0.66, 0.022);
  box(panel, [0.415, 0.54, 0.045], [0, 0, 0.008], rubber, 0.027);
  box(panel, [0.345, 0.464, 0.025], [0, 0, 0.036], dark, 0.018);
  box(panel, [0.157, 0.28, 0.02], [0, -0.015, 0.053], rubber, 0.012);
  box(panel, [0.049, 0.062, 0.017], [0, -0.052, 0.072], orange, 0.005);
  box(panel, [0.25, 0.009, 0.009], [0, -0.218, 0.052], metal('#a95732'), 0.003);
  for (const x of [-0.15, 0.15])
    for (const y of [-0.2, 0.2])
      box(panel, [0.012, 0.012, 0.006], [x, y, 0.055], rubber, 0.002);

  const outlet = mount(tank, 1.57, 0.005, 0.03);
  box(outlet, [0.398, 0.294, 0.064], [0, 0, 0], rubber, 0.036);
  box(outlet, [0.321, 0.218, 0.025], [0, 0, 0.04], dark, 0.017);
  box(outlet, [0.255, 0.116, 0.027], [0, 0, 0.055], rubber, 0.01);
  for (const x of [-0.09, 0.09])
    box(outlet, [0.027, 0.055, 0.047], [x, -0.009, 0.08], orange, 0.006);
  rod(outlet, [-0.105, 0.024, 0.108], [0.105, 0.024, 0.108], 0.022, orange, 20);
  for (const [dx, m, r] of [
    [-0.013, rubber, 0.021],
    [0.016, orange, 0.014],
  ]) {
    const points = Array.from({ length: 36 }, (_, i) =>
      surface(
        1.57 + dx + 0.12 * Math.sin((i / 35) * 1.6),
        -0.073 - (i / 35) * 1.19,
        0.037,
      ),
    );
    tube(tank, points, r, m);
    const plug = points.at(-1);
    rod(
      tank,
      [plug.x, 0, plug.z],
      [plug.x, plug.y + 0.006, plug.z],
      r + 0.005,
      rubber,
      16,
    );
  }
  const hatch = mount(tank, 1.6, 0.48, 0.005);
  box(hatch, [0.37, 0.27, 0.019], [0, 0, 0], orange, 0.012);
  for (const x of [-0.137, 0.137])
    for (const y of [-0.089, 0.089]) {
      rod(hatch, [x, y, 0.009], [x, y, 0.025], 0.018, orange, 6);
    }
  for (let i = 0; i < 8; i++) {
    const rivet = mount(tank, 1.32, 0.2 + i * 0.084, 0.003);
    rod(rivet, [0, 0, 0], [0, 0, 0.008], 0.01, orange, 12);
  }
  return { tank, paint };
}

import * as T from 'three';
import { STRIDER } from './specs.js';
import { addMesh, bevelBox, buildCableTube, updateCableTube } from './geometry.js';

// 辅助在电缆自由端添加高精度金属圆柱插头（带滚花环与端孔）
function addLoosePlug(parent, name, endPos, tangentDir, radius, materialBody, materialRing) {
  const g = new T.Group();
  g.name = name;
  g.position.copy(endPos);
  const dir = tangentDir.clone().normalize();
  g.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir);
  parent.add(g);

  const sleeve = addMesh(
    g,
    `${name}_尾套`,
    new T.CylinderGeometry(radius * 1.18, radius * 1.05, 0.024, 16),
    materialRing,
  );
  sleeve.position.y = 0.012;

  const body = addMesh(
    g,
    `${name}_金属体`,
    new T.CylinderGeometry(radius * 1.42, radius * 1.38, 0.036, 18),
    materialBody,
  );
  body.position.y = 0.042;

  const tip = addMesh(
    g,
    `${name}_端孔`,
    new T.CylinderGeometry(radius * 0.82, radius * 0.82, 0.008, 14),
    materialRing,
    { cast: false },
  );
  tip.position.y = 0.062;

  return g;
}

// 橡胶线缆重力跌落 + 落地微弹回稳曲线（返回值 0=插座原位 -> 1=平稳落至地面，绝不过冲穿地）
function cableDropCurve(u) {
  const t = T.MathUtils.clamp(u, 0, 1);
  if (t <= 0.78) {
    const k = t / 0.78;
    return k * k;
  }
  const b = (t - 0.78) / 0.22;
  const bounce = Math.sin(b * Math.PI) * (1 - b) * 0.11;
  return 1 - bounce;
}

const _tmpV = new T.Vector3();
const _tmpQ = new T.Quaternion();
const _tmpPos = new T.Vector3();
const _tmpScale = new T.Vector3();

function transformPt(pt, matrix) {
  _tmpV.set(pt[0], pt[1], pt[2]).applyMatrix4(matrix);
  return [_tmpV.x, _tmpV.y, _tmpV.z];
}

function lerpPt(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function buildCables(materials) {
  const root = new T.Group();
  root.name = '外部充能与数据线缆总成';

  const fp = STRIDER.chassis.frontPlate;
  const hub = STRIDER.hull.sideHub;
  const rFront = STRIDER.cables.frontRadius;
  const rSide = STRIDER.cables.sideRadius;
  const rBelly = STRIDER.cables.bellyRadius;

  // === 1. 前端双粗黑充能线缆（支持退缆弹脱 + 重力柔落留守起始工位） ===
  const frontNeckY = fp.socketY - fp.socketR - 0.042;
  const frontNeckZ = fp.z + 0.068;

  const frontRestPts = [
    [
      [fp.socketXs[0], frontNeckY, frontNeckZ],
      [fp.socketXs[0], 0.30, frontNeckZ + 0.01],
      [fp.socketXs[0] - 0.02, 0.12, frontNeckZ + 0.04],
      [fp.socketXs[0] - 0.09, rFront + 0.008, frontNeckZ + 0.14],
      [-0.36, rFront, 1.38],
      [-0.64, rFront, 1.44],
      [-0.86, rFront, 1.32],
      [-0.84, rFront, 1.12],
      [-0.58, rFront, 1.04],
      [-0.38, rFront, 1.16],
      [-0.46, rFront, 1.30],
      [-0.68, rFront, 1.28],
      [-0.58, rFront, 1.18],
    ],
    [
      [fp.socketXs[1], frontNeckY, frontNeckZ],
      [fp.socketXs[1], 0.30, frontNeckZ + 0.01],
      [fp.socketXs[1] - 0.02, 0.11, frontNeckZ + 0.05],
      [fp.socketXs[1] - 0.10, rFront + 0.010, frontNeckZ + 0.16],
      [-0.24, rFront, 1.45],
      [-0.56, rFront, 1.50],
      [-0.88, rFront, 1.38],
      [-0.92, rFront, 1.18],
      [-0.72, rFront, 1.06],
      [-0.44, rFront, 1.08],
      [-0.32, rFront, 1.20],
      [-0.44, rFront, 1.24],
    ],
  ];

  // 前端退缆落定后的地面平躺前四点（紧贴工位地面，绝不穿地）
  const frontDroppedHead = [
    [
      [fp.socketXs[0] - 0.04, rFront + 0.003, frontNeckZ + 0.08],
      [fp.socketXs[0] - 0.06, rFront, frontNeckZ + 0.15],
      [fp.socketXs[0] - 0.11, rFront, frontNeckZ + 0.21],
      [fp.socketXs[0] - 0.18, rFront, frontNeckZ + 0.22],
    ],
    [
      [fp.socketXs[1] + 0.02, rFront + 0.003, frontNeckZ + 0.10],
      [fp.socketXs[1] - 0.01, rFront, frontNeckZ + 0.18],
      [fp.socketXs[1] - 0.07, rFront, frontNeckZ + 0.24],
      [fp.socketXs[1] - 0.14, rFront, frontNeckZ + 0.25],
    ],
  ];

  const dockGroup = new T.Group();
  dockGroup.name = '外部充能工位线缆组';
  root.add(dockGroup);

  const frontMeshes = [];
  const frontDetachCaps = [];
  for (const [idx, pts] of frontRestPts.entries()) {
    const geo = buildCableTube(pts, rFront, { tubularSegments: 120, radialSegments: 14, minY: rFront });
    const mesh = addMesh(dockGroup, `前端充能黑缆_${idx}`, geo, materials.cableRubber);
    mesh.userData.dynamicGeometry = true;
    frontMeshes.push(mesh);

    const capGroup = new T.Group();
    capGroup.name = `前端退缆插头_${idx}`;
    const capBody = addMesh(
      capGroup,
      `前端退缆头壳_${idx}`,
      new T.CylinderGeometry(0.021, 0.016, 0.044, 16),
      materials.cableBoot,
    );
    capBody.position.y = 0.022;
    const capRing = addMesh(
      capGroup,
      `前端退缆橙环_${idx}`,
      new T.CylinderGeometry(0.0225, 0.0225, 0.010, 16),
      materials.orangeRecess,
    );
    capRing.position.y = 0.036;
    capGroup.visible = false;
    dockGroup.add(capGroup);
    frontDetachCaps.push(capGroup);

    const n = pts.length;
    const pEnd = new T.Vector3(...pts[n - 1]);
    const pPrev = new T.Vector3(...pts[n - 2]);
    pEnd.y = Math.max(pEnd.y, rFront * 1.42);
    const tan = new T.Vector3().subVectors(pEnd, pPrev);
    tan.y = 0;
    addLoosePlug(dockGroup, `前端黑缆插头_${idx}`, pEnd, tan, rFront, materials.cableBoot, materials.plugMetal);
  }

  // === 2. 近侧（+X）三联平行数据线缆 + 三个斜插矩形护套 ===
  const portZOffsets = [0.075, 0.0, -0.075];
  const hubX = STRIDER.hull.halfWBody + 0.044;
  const hubY = 0.768;

  const sideRestPts = [];
  const sideDroppedHead = [];
  const sideMeshes = [];
  const sideBoots = [];

  for (const [idx, dz] of portZOffsets.entries()) {
    const zPort = hub.zCenter + dz;
    const bootRestPos = new T.Vector3(hubX + 0.036, hubY - 0.022, zPort);
    const bootRestRotZ = -0.62;

    const bootGroup = new T.Group();
    bootGroup.name = `侧缆插头护套_${idx}`;
    bootGroup.position.copy(bootRestPos);
    bootGroup.rotation.z = bootRestRotZ;
    dockGroup.add(bootGroup);

    addMesh(bootGroup, `侧缆插头方壳_${idx}`, bevelBox(0.088, 0.042, 0.040, 0.005, 0.007), materials.cableBoot);
    const pin = addMesh(
      bootGroup,
      `侧缆插头短颈_${idx}`,
      bevelBox(0.036, 0.020, 0.020, 0.003, 0.004),
      materials.chassisDark,
    );
    pin.position.set(-0.044, 0.012, 0);
    sideBoots.push({ group: bootGroup, restPos: bootRestPos, restRotZ: bootRestRotZ, zPort, idx });

    const spread = (idx - 1) * 0.025;
    const sidePts = [
      [hubX + 0.068, hubY - 0.048, zPort],
      [hubX + 0.112 + spread * 0.25, 0.56, zPort - 0.02],
      [hubX + 0.138 + spread * 0.35, 0.30, zPort - 0.07],
      [hubX + 0.168 + spread * 0.45, 0.10, zPort - 0.16],
      [hubX + 0.25 + spread * 0.55, rSide + 0.006, zPort - 0.34],
      [hubX + 0.42 + spread * 0.70, rSide, -0.78 + spread * 0.65],
      [hubX + 0.60 + spread * 0.85, rSide, -0.94 + spread * 0.55],
      [hubX + 0.52 + spread * 0.80, rSide, -1.08 + spread * 0.50],
      [hubX + 0.28 + spread * 0.72, rSide, -0.96 + spread * 0.55],
      [hubX + 0.12 + spread * 0.70, rSide, -0.68 + spread * 0.65],
      [hubX - 0.02, rSide, -0.40 + idx * 0.038],
      [hubX - 0.14, rSide, -0.26 + idx * 0.038],
    ];
    sideRestPts.push(sidePts);

    sideDroppedHead.push([
      [hubX + 0.26 + spread * 0.85, 0.021, zPort - 0.04],
      [hubX + 0.28 + spread * 0.75, rSide, zPort - 0.15],
      [hubX + 0.29 + spread * 0.68, rSide, zPort - 0.26],
      [hubX + 0.30 + spread * 0.60, rSide, zPort - 0.36],
      [hubX + 0.32 + spread * 0.58, rSide, zPort - 0.44],
    ]);

    const geo = buildCableTube(sidePts, rSide, { tubularSegments: 120, radialSegments: 12, minY: rSide });
    const mesh = addMesh(dockGroup, `侧面三联数据缆_${idx}`, geo, materials.cableRubber);
    mesh.userData.dynamicGeometry = true;
    sideMeshes.push(mesh);

    const n = sidePts.length;
    const pEnd = new T.Vector3(...sidePts[n - 1]);
    const pPrev = new T.Vector3(...sidePts[n - 2]);
    pEnd.y = Math.max(pEnd.y, rSide * 1.45);
    const tan = new T.Vector3().subVectors(pEnd, pPrev);
    tan.y = 0;
    addLoosePlug(dockGroup, `侧缆银灰金属插头_${idx}`, pEnd, tan, rSide, materials.plugMetal, materials.chassisDark);
  }

  // === 3. 机腹双条亮青柠色悬垂跨接细线（随机体全程随行并带自然惯性摆动，绝不触地） ===
  const hsBootX = fp.halfW + 0.135;
  const hsBootY = fp.socketY + 0.010;
  const hsBootZ = fp.z - 0.015;

  const bellyRestPts = [
    [
      [hsBootX, hsBootY, hsBootZ],
      [hsBootX + 0.09, 0.44, 0.96],
      [0.52, 0.27, 0.66],
      [0.44, 0.21, 0.32],
      [0.46, 0.32, 0.02],
      [0.45, 0.45, -0.18],
    ],
    [
      [-0.14, 0.44, 1.00],
      [-0.08, 0.29, 0.82],
      [0.14, 0.23, 0.56],
      [0.36, 0.30, 0.34],
      [0.42, 0.44, 0.14],
    ],
  ];

  const bellyMeshes = [
    addMesh(
      root,
      '机腹青柠跨接线A',
      buildCableTube(bellyRestPts[0], rBelly, { tubularSegments: 72, radialSegments: 10, minY: rBelly + 0.05 }),
      materials.limeWire,
    ),
    addMesh(
      root,
      '机腹青柠跨接线B',
      buildCableTube(bellyRestPts[1], rBelly, { tubularSegments: 64, radialSegments: 10, minY: rBelly + 0.05 }),
      materials.limeWire,
    ),
  ];
  for (const m of bellyMeshes) m.userData.dynamicGeometry = true;

  let isStaticPose = true;

  function resetStatic() {
    dockGroup.visible = true;
    if (isStaticPose) return;
    for (let i = 0; i < 2; i++) {
      updateCableTube(frontMeshes[i].geometry, frontRestPts[i], rFront);
      frontDetachCaps[i].visible = false;
    }
    for (let i = 0; i < 3; i++) {
      updateCableTube(sideMeshes[i].geometry, sideRestPts[i], rSide);
      const b = sideBoots[i];
      b.group.position.copy(b.restPos);
      b.group.rotation.set(0, 0, b.restRotZ);
    }
    for (let i = 0; i < 2; i++) {
      updateCableTube(bellyMeshes[i].geometry, bellyRestPts[i], rBelly + 0.05);
    }
    isStaticPose = true;
  }

  function updateCables({ bodyMatrix, detach = 0, hideDock = false, time = 0, velZ = 0, crouch = 0 }) {
    isStaticPose = false;
    dockGroup.visible = !hideDock;
    bodyMatrix.decompose(_tmpPos, _tmpQ, _tmpScale);

    if (!hideDock) {
      // 1. 更新前端双充能黑缆
      const popU = T.MathUtils.clamp(detach / 0.24, 0, 1);
      const dropU = detach <= 0.22 ? 0 : cableDropCurve((detach - 0.22) / 0.78);

      for (let idx = 0; idx < 2; idx++) {
        const rest = frontRestPts[idx];
        const dropHead = frontDroppedHead[idx];
        const nextPts = rest.map(p => [p[0], p[1], p[2]]);

        if (detach <= 0.0001) {
          const weights = [1.0, 0.72, 0.34, 0.08];
          for (let k = 0; k < weights.length; k++) {
            const tp = transformPt(rest[k], bodyMatrix);
            nextPts[k] = lerpPt(rest[k], tp, weights[k]);
            nextPts[k][1] = Math.max(nextPts[k][1], rFront);
          }
          frontDetachCaps[idx].visible = false;
        } else {
          const popped0 = [rest[0][0], rest[0][1] - 0.058 * popU, rest[0][2] + 0.042 * popU];
          const popped1 = [rest[1][0], rest[1][1] - 0.045 * popU, rest[1][2] + 0.048 * popU];
          const popped2 = [rest[2][0], rest[2][1] - 0.020 * popU, rest[2][2] + 0.036 * popU];
          const popped3 = [rest[3][0], rest[3][1], rest[3][2] + 0.015 * popU];
          const poppedHead = [popped0, popped1, popped2, popped3];
          for (let k = 0; k < 4; k++) {
            const p = lerpPt(poppedHead[k], dropHead[k], dropU);
            if (k === 1 || k === 2) {
              p[2] += Math.sin(dropU * Math.PI) * 0.045;
            }
            p[1] = Math.max(p[1], rFront);
            nextPts[k] = p;
          }
          const cap = frontDetachCaps[idx];
          cap.visible = true;
          cap.position.set(nextPts[0][0], Math.max(nextPts[0][1], rFront + 0.008), nextPts[0][2]);
          const dir = new T.Vector3(
            nextPts[0][0] - nextPts[1][0],
            nextPts[0][1] - nextPts[1][1],
            nextPts[0][2] - nextPts[1][2],
          );
          if (dir.lengthSq() > 1e-6) {
            cap.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize());
          }
        }
        updateCableTube(frontMeshes[idx].geometry, nextPts, rFront);
      }

      // 2. 更新侧面三联数据黑缆与插头护套
      for (let idx = 0; idx < 3; idx++) {
        const rest = sideRestPts[idx];
        const dropHead = sideDroppedHead[idx];
        const b = sideBoots[idx];
        const nextPts = rest.map(p => [p[0], p[1], p[2]]);

        if (detach <= 0.0001) {
          const weights = [1.0, 0.74, 0.44, 0.16];
          for (let k = 0; k < weights.length; k++) {
            const tp = transformPt(rest[k], bodyMatrix);
            nextPts[k] = lerpPt(rest[k], tp, weights[k]);
            nextPts[k][1] = Math.max(nextPts[k][1], rSide);
          }
          b.group.position.copy(b.restPos).applyMatrix4(bodyMatrix);
          b.group.quaternion.copy(_tmpQ).multiply(
            new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), b.restRotZ),
          );
        } else {
          const spread = (idx - 1) * 0.025;
          const bootPopped = [
            b.restPos.x + 0.088 * popU,
            b.restPos.y - 0.048 * popU,
            b.restPos.z,
          ];
          const bootGround = [hubX + 0.24 + spread * 0.85, 0.022, b.zPort - 0.03];
          const bootNow = lerpPt(bootPopped, bootGround, dropU);
          bootNow[0] += Math.sin(dropU * Math.PI) * 0.06;
          b.group.position.set(bootNow[0], Math.max(0.021, bootNow[1]), bootNow[2]);
          const rotZ = T.MathUtils.lerp(b.restRotZ, -Math.PI * 0.5, dropU);
          b.group.rotation.set(0, dropU * 0.18 * (idx - 1), rotZ);

          const poppedHead = [
            [rest[0][0] + 0.088 * popU, rest[0][1] - 0.048 * popU, rest[0][2]],
            [rest[1][0] + 0.068 * popU, rest[1][1] - 0.036 * popU, rest[1][2]],
            [rest[2][0] + 0.040 * popU, rest[2][1] - 0.020 * popU, rest[2][2]],
            [rest[3][0] + 0.018 * popU, rest[3][1] - 0.010 * popU, rest[3][2]],
            [rest[4][0], rest[4][1], rest[4][2]],
          ];
          for (let k = 0; k < 5; k++) {
            const p = lerpPt(poppedHead[k], dropHead[k], dropU);
            if (k === 0) {
              p[0] = bootNow[0] + Math.cos(rotZ) * 0.044;
              p[1] = Math.max(rSide, bootNow[1] + Math.sin(rotZ) * 0.044);
              p[2] = bootNow[2];
            } else if (k <= 2) {
              p[0] += Math.sin(dropU * Math.PI) * 0.05;
            }
            p[1] = Math.max(p[1], rSide);
            nextPts[k] = p;
          }
        }
        updateCableTube(sideMeshes[idx].geometry, nextPts, rSide);
      }
    }

    // 3. 更新机腹双条自带亮青柠跨接线（全程随机体移动与起身高低起伏，底高严格 >= 0.055m 不触地！）
    const sway = Math.sin(time * 5.2) * (0.010 + Math.min(0.018, Math.abs(velZ) * 0.045));
    const lagZ = T.MathUtils.clamp(-velZ * 0.055, -0.05, 0.05);
    for (let idx = 0; idx < 2; idx++) {
      const rest = bellyRestPts[idx];
      const nextPts = rest.map((pt, k) => {
        const w = transformPt(pt, bodyMatrix);
        if (k > 0 && k < rest.length - 1) {
          const midFactor = Math.sin((k / (rest.length - 1)) * Math.PI);
          w[0] += sway * midFactor * (idx === 0 ? 1 : -0.85);
          w[2] += lagZ * midFactor;
          w[1] += crouch * 0.16 * midFactor;
          w[1] = Math.max(w[1], rBelly + 0.055);
        }
        return w;
      });
      updateCableTube(bellyMeshes[idx].geometry, nextPts, rBelly + 0.05);
    }
  }

  root.userData.updateCables = updateCables;
  root.userData.resetStatic = resetStatic;

  return root;
}

import * as T from 'three';
import { TAVERN_SPEC, GATEHOUSE_SPEC, localToWorld } from './specs.js';

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function wrap01(v) {
  const r = v % 1;
  return r < 0 ? r + 1 : r;
}

/**
 * 构建流线型海岸银鸥躯干（脊背蓝灰、胸腹柔和灰白、微探颈部与头部）
 * 局部坐标系：+Z 为飞行前进方向（喙尖方向），+Y 为背侧上方，+X 为鸟体左侧（右手系 det > 0）
 */
function createBirdBodyGeometry() {
  // 纵向截面站位：[z, yCenter, halfW, halfH]
  const stations = [
    [-0.25, 0.008, 0.016, 0.014], // 尾基部
    [-0.17, 0.004, 0.044, 0.036], // 尾臀
    [-0.08, -0.004, 0.068, 0.056], // 后腹
    [0.01, -0.006, 0.078, 0.066], // 饱满胸膛
    [0.10, 0.006, 0.066, 0.058], // 前胸肩部
    [0.17, 0.022, 0.044, 0.042], // 颈部
    [0.23, 0.036, 0.040, 0.038], // 头部
    [0.275, 0.035, 0.026, 0.024], // 前额喙根
    [0.295, 0.031, 0.008, 0.008], // 喙根收口
  ];

  const radialSegs = 10;
  const positions = [];
  const colors = [];
  const indices = [];

  const cBack = new T.Color('#5b7786');
  const cSide = new T.Color('#8ca2ae');
  const cBelly = new T.Color('#c8d6dc');
  const cHead = new T.Color('#b6c8d0');
  const cCrown = new T.Color('#4a6473');
  const cTmp = new T.Color();

  for (let s = 0; s < stations.length; s++) {
    const [z, yc, rx, ry] = stations[s];
    const headMix = smoothstep(0.16, 0.24, z);
    for (let r = 0; r < radialSegs; r++) {
      const a = (r / radialSegs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const x = ca * rx;
      const y = yc + sa * ry;
      positions.push(x, y, z);

      // 羽色分层：背侧蓝灰 -> 体侧柔灰 -> 胸腹浅灰白，头顶微深
      if (sa >= 0) {
        cTmp.copy(cSide).lerp(cBack, Math.pow(sa, 0.85));
      } else {
        cTmp.copy(cSide).lerp(cBelly, Math.pow(-sa, 0.75));
      }
      if (headMix > 0) {
        const targetHead = sa > 0.35 ? cCrown : cHead;
        cTmp.lerp(targetHead, headMix * 0.72);
      }
      colors.push(cTmp.r, cTmp.g, cTmp.b);
    }
  }

  for (let s = 0; s < stations.length - 1; s++) {
    const row0 = s * radialSegs;
    const row1 = (s + 1) * radialSegs;
    for (let r = 0; r < radialSegs; r++) {
      const rn = (r + 1) % radialSegs;
      const a = row0 + r;
      const b = row0 + rn;
      const c = row1 + rn;
      const d = row1 + r;
      // 朝外法线绕序（z 递增方向）
      indices.push(a, c, b, a, d, c);
    }
  }

  // 前后封口点
  const tailTipIdx = positions.length / 3;
  positions.push(0, 0.008, -0.27);
  colors.push(cBack.r, cBack.g, cBack.b);
  for (let r = 0; r < radialSegs; r++) {
    const rn = (r + 1) % radialSegs;
    indices.push(tailTipIdx, r, rn);
  }

  const headTipIdx = positions.length / 3;
  const lastRow = (stations.length - 1) * radialSegs;
  positions.push(0, 0.03, 0.304);
  colors.push(cHead.r, cHead.g, cHead.b);
  for (let r = 0; r < radialSegs; r++) {
    const rn = (r + 1) % radialSegs;
    indices.push(headTipIdx, lastRow + rn, lastRow + r);
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 构建分叉扇形尾羽几何（薄拱面 + 深炭蓝灰亚端尾斑）
 */
function createBirdTailGeometry() {
  // 局部坐标：z ∈ [0, -0.20]，扇面宽由 0.032 展开至 0.115
  const positions = [
    // 上表面（0..4）
    -0.032, 0.006, 0.0,
    0.0, 0.008, 0.0,
    0.032, 0.006, 0.0,
    -0.118, 0.002, -0.195,
    0.0, 0.005, -0.168, // 中央微凹燕尾缺口
    0.118, 0.002, -0.195,
    // 下表面（6..11）
    -0.032, -0.005, 0.0,
    0.0, -0.004, 0.0,
    0.032, -0.005, 0.0,
    -0.118, -0.004, -0.195,
    0.0, -0.003, -0.168,
    0.118, -0.004, -0.195,
  ];

  const cBase = new T.Color('#8ea5b0');
  const cTip = new T.Color('#283c48');
  const colors = [
    cBase.r, cBase.g, cBase.b,
    cBase.r, cBase.g, cBase.b,
    cBase.r, cBase.g, cBase.b,
    cTip.r, cTip.g, cTip.b,
    cTip.r, cTip.g, cTip.b,
    cTip.r, cTip.g, cTip.b,
    cBase.r, cBase.g, cBase.b,
    cBase.r, cBase.g, cBase.b,
    cBase.r, cBase.g, cBase.b,
    cTip.r, cTip.g, cTip.b,
    cTip.r, cTip.g, cTip.b,
    cTip.r, cTip.g, cTip.b,
  ];

  const indices = [
    // 上表面 (+Y)
    0, 1, 4, 0, 4, 3,
    1, 2, 5, 1, 5, 4,
    // 下表面 (-Y)
    6, 10, 7, 6, 9, 10,
    7, 11, 8, 7, 10, 11,
    // 后缘与两侧封边
    3, 4, 10, 3, 10, 9,
    4, 5, 11, 4, 11, 10,
    0, 3, 9, 0, 9, 6,
    2, 8, 11, 2, 11, 5,
  ];

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 构建带真实翼型弯度（Cambered Airfoil）与羽色渐变的 3D 翅段几何
 * 显式区分 side = +1（左翼 +X）与 side = -1（右翼 -X），严格保持正行列式法线朝外，不使用负缩放！
 */
function createAirfoilWingSegmentGeometry(side, isOuter) {
  // 沿展向站位：[spanX, leadZ, trailZ, camberY, halfThick]
  const sections = isOuter
    ? [
        [-0.018, 0.124, -0.092, 0.012, 0.0105],
        [0.09, 0.095, -0.098, 0.010, 0.0085],
        [0.20, 0.036, -0.105, 0.007, 0.006],
        [0.30, -0.044, -0.122, 0.004, 0.0042],
        [0.385, -0.118, -0.152, 0.002, 0.0026],
      ]
    : [
        [0.0, 0.115, -0.128, 0.014, 0.017],
        [0.095, 0.128, -0.116, 0.018, 0.015],
        [0.205, 0.132, -0.102, 0.016, 0.013],
        [0.305, 0.125, -0.092, 0.012, 0.011],
      ];

  // 闭合翼型轮廓（从前缘 -> 上表面 -> 后缘 -> 下表面，共 6 节点）
  const profileU = [0.0, 0.28, 0.65, 1.0, 0.62, 0.26];
  const profileTop = [0.0, 1.0, 0.72, 0.0, -0.32, -0.52];
  const profileCamber = [0.0, 0.85, 0.88, 0.0, 0.42, 0.35];

  const ringCount = profileU.length;
  const positions = [];
  const colors = [];
  const indices = [];

  const cInnerTop = new T.Color('#64808e');
  const cMidTop = new T.Color('#476270');
  const cTipDark = new T.Color('#1d2e38');
  const cUnderLight = new T.Color('#afc3cb');
  const cUnderTip = new T.Color('#2c3f4a');
  const cTmp = new T.Color();

  const maxSpan = sections[sections.length - 1][0];
  for (let s = 0; s < sections.length; s++) {
    const [span, leadZ, trailZ, camber, thick] = sections[s];
    const spanT = maxSpan > 0 ? span / maxSpan : 0;
    const x = side * span;

    for (let k = 0; k < ringCount; k++) {
      const u = profileU[k];
      const z = leadZ + (trailZ - leadZ) * u;
      const y = camber * profileCamber[k] + thick * profileTop[k];
      positions.push(x, y, z);

      const isUpper = k <= 3;
      if (isOuter) {
        if (isUpper) {
          cTmp.copy(cMidTop).lerp(cTipDark, smoothstep(0.18, 0.88, spanT));
        } else {
          cTmp.copy(cUnderLight).lerp(cUnderTip, smoothstep(0.28, 0.92, spanT));
        }
      } else {
        if (isUpper) {
          cTmp.copy(cInnerTop).lerp(cMidTop, spanT * 0.75 + u * 0.25);
        } else {
          cTmp.copy(cUnderLight).lerp(cInnerTop, u * 0.35);
        }
      }
      colors.push(cTmp.r, cTmp.g, cTmp.b);
    }
  }

  for (let s = 0; s < sections.length - 1; s++) {
    const r0 = s * ringCount;
    const r1 = (s + 1) * ringCount;
    for (let k = 0; k < ringCount; k++) {
      const kn = (k + 1) % ringCount;
      const a = r0 + k;
      const b = r0 + kn;
      const c = r1 + kn;
      const d = r1 + k;
      if (side > 0) {
        indices.push(a, d, c, a, c, b);
      } else {
        indices.push(a, c, d, a, b, c);
      }
    }
  }

  // 外翼翼尖：追加 3 枚舒展微裂的初级飞羽羽片（标志性海岸海鸟滑翔翼尖轮廓！）
  if (isOuter) {
    const feathers = [
      { x0: 0.34, z0: -0.095, x1: 0.435, z1: -0.145, w: 0.017, yLift: 0.008 },
      { x0: 0.33, z0: -0.115, x1: 0.415, z1: -0.182, w: 0.016, yLift: 0.004 },
      { x0: 0.31, z0: -0.128, x1: 0.382, z1: -0.208, w: 0.015, yLift: 0.0 },
    ];
    for (const f of feathers) {
      const base = positions.length / 3;
      positions.push(
        side * f.x0, 0.004, f.z0 + f.w,
        side * f.x0, 0.004, f.z0 - f.w,
        side * f.x1, f.yLift, f.z1,
      );
      for (let v = 0; v < 3; v++) {
        colors.push(cTipDark.r, cTipDark.g, cTipDark.b);
      }
      if (side > 0) {
        indices.push(base, base + 2, base + 1);
      } else {
        indices.push(base, base + 1, base + 2);
      }
    }
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 共享几何工厂：构建单只双关节拟真银鸥实例（零负缩放、双段肩/腕关节、扇尾与尖喙）
 */
function createBirdGeometryBank() {
  const beakGeo = new T.ConeGeometry(0.019, 0.095, 5);
  beakGeo.rotateX(Math.PI * 0.5 + 0.12);
  beakGeo.translate(0, 0.025, 0.338);

  return {
    body: createBirdBodyGeometry(),
    beak: beakGeo,
    tail: createBirdTailGeometry(),
    leftInner: createAirfoilWingSegmentGeometry(+1, false),
    leftOuter: createAirfoilWingSegmentGeometry(+1, true),
    rightInner: createAirfoilWingSegmentGeometry(-1, false),
    rightOuter: createAirfoilWingSegmentGeometry(-1, true),
  };
}

function createRealisticSeabird(geoBank, materials, scale, name) {
  const root = new T.Group();
  root.name = name;

  // 躯干容器（用于振翅时做微妙反作用上下升沉 Heave）
  const bodyRig = new T.Group();
  bodyRig.name = `${name}_Rig`;
  bodyRig.scale.setScalar(scale);

  const bodyMat = materials.birdBody || materials.birdInk;
  const wingMat = materials.birdWing || materials.birdInk;
  const beakMat = materials.birdBeak || materials.birdInk;

  const bodyMesh = new T.Mesh(geoBank.body, bodyMat);
  bodyMesh.name = `${name}_Body`;
  bodyRig.add(bodyMesh);

  const beakMesh = new T.Mesh(geoBank.beak, beakMat);
  beakMesh.name = `${name}_Beak`;
  bodyRig.add(beakMesh);

  const tailPivot = new T.Group();
  tailPivot.name = `${name}_TailPivot`;
  tailPivot.position.set(0, 0.008, -0.235);
  const tailMesh = new T.Mesh(geoBank.tail, bodyMat);
  tailMesh.name = `${name}_Tail`;
  tailPivot.add(tailMesh);
  bodyRig.add(tailPivot);

  const shoulderX = 0.062;
  const shoulderY = 0.024;
  const shoulderZ = 0.032;
  const innerSpan = 0.305;

  // 左翼双关节（+X 方向）
  const leftInnerPivot = new T.Group();
  leftInnerPivot.name = `${name}_LeftShoulder`;
  leftInnerPivot.position.set(shoulderX, shoulderY, shoulderZ);
  const leftInnerMesh = new T.Mesh(geoBank.leftInner, wingMat);
  leftInnerMesh.name = `${name}_LeftInnerWing`;
  leftInnerPivot.add(leftInnerMesh);

  const leftOuterPivot = new T.Group();
  leftOuterPivot.name = `${name}_LeftWrist`;
  leftOuterPivot.position.set(innerSpan, 0.012, 0.0);
  const leftOuterMesh = new T.Mesh(geoBank.leftOuter, wingMat);
  leftOuterMesh.name = `${name}_LeftOuterWing`;
  leftOuterPivot.add(leftOuterMesh);
  leftInnerPivot.add(leftOuterPivot);
  bodyRig.add(leftInnerPivot);

  // 右翼双关节（-X 方向）
  const rightInnerPivot = new T.Group();
  rightInnerPivot.name = `${name}_RightShoulder`;
  rightInnerPivot.position.set(-shoulderX, shoulderY, shoulderZ);
  const rightInnerMesh = new T.Mesh(geoBank.rightInner, wingMat);
  rightInnerMesh.name = `${name}_RightInnerWing`;
  rightInnerPivot.add(rightInnerMesh);

  const rightOuterPivot = new T.Group();
  rightOuterPivot.name = `${name}_RightWrist`;
  rightOuterPivot.position.set(-innerSpan, 0.012, 0.0);
  const rightOuterMesh = new T.Mesh(geoBank.rightOuter, wingMat);
  rightOuterMesh.name = `${name}_RightOuterWing`;
  rightOuterPivot.add(rightOuterMesh);
  rightInnerPivot.add(rightOuterPivot);
  bodyRig.add(rightInnerPivot);

  root.add(bodyRig);
  root.userData = {
    bodyRig,
    tailPivot,
    leftInnerPivot,
    leftOuterPivot,
    rightInnerPivot,
    rightOuterPivot,
  };
  return root;
}

/**
 * 构建纯环境氛围与动态元素（Story_Root，已按需求移除人物模型）：
 * 1. 主烟囱柔雾炊烟（Story_Smoke）：沿海风向左上方舒展飘散；
 * 2. 真实海岸银鸥双层 3D 动力学飞行群（Story_Birds）：
 *    - 3 只主角海鸥沿大尺度闭合 3D 样条航路环绕瞭望塔与海崖巡航，t = 0 精准锁定原画塔尖右上方构图；
 *    - 5 只远海滑翔海鸥沿东侧海崖与北湾热气流轨道慢速盘旋；
 *    - 完整切线航向 + 爬升俯仰 + 离心曲率转弯压坡（Bank/Roll）+ 双关节“振翅—滑翔—盘旋”节律；
 * 3. 3D 流动山谷与山腰云雾带（Story_MistRibbons）；
 * 4. 瞭望塔蓝白燕尾飘旗风浪形变。
 * 提供 100% 确定性无状态 update(timeSeconds, camera) 求值器，t = 0 精确复位原画基准。
 */
export function buildStory(materials, flagMesh) {
  const root = new T.Group();
  root.name = 'Story_Root';

  // =========================================================================
  // 1. 主烟囱柔雾炊烟（Story_Smoke）
  // =========================================================================
  const smokeGroup = new T.Group();
  smokeGroup.name = 'Story_Smoke';
  const mainChimneyTopWorld = localToWorld(
    [
      TAVERN_SPEC.mainChimney.localPos[0] + TAVERN_SPEC.mainChimney.leanX,
      TAVERN_SPEC.mainChimney.localPos[1] + TAVERN_SPEC.mainChimney.height + 0.35,
      TAVERN_SPEC.mainChimney.localPos[2],
    ],
    TAVERN_SPEC.origin,
    TAVERN_SPEC.yawDeg,
  );

  const smokePuffs = [];
  const puffCount = 15;
  const puffGeo = new T.PlaneGeometry(1, 1);
  for (let i = 0; i < puffCount; i++) {
    const puff = new T.Mesh(puffGeo, materials.smokePuff);
    puff.userData.skipWireframe = true;
    puff.userData.skipGtao = true;
    smokeGroup.add(puff);
    puff.userData.phase = i / puffCount;
    smokePuffs.push(puff);
  }
  root.add(smokeGroup);

  // =========================================================================
  // 2. 真实海岸银鸥双层 3D 样条航路与动力学集群（Story_Birds）
  // =========================================================================
  const birdsGroup = new T.Group();
  birdsGroup.name = 'Story_Birds';
  const tw = GATEHOUSE_SPEC.watchtower;
  const birdAnchorX = tw.center[0] + 4.45;
  const birdAnchorY = tw.center[1] + tw.shaftHeight + tw.hoardingHeight + tw.spireHeight - 0.55;
  const birdAnchorZ = tw.center[2] + 0.6;

  // 2.1 主角巡航航路（顺海风自外海掠过塔尖右上方，绕塔前高空爬升、穿山谷后盘旋出海；全程零撞塔！）
  const heroFlightCurve = new T.CatmullRomCurve3(
    [
      new T.Vector3(birdAnchorX, birdAnchorY, birdAnchorZ),           // P0 (u=0): 塔尖右上方原画基准点
      new T.Vector3(12.8, 22.0, -23.0),                               // P1: 塔前迎风爬升压坡右转
      new T.Vector3(-2.5, 23.6, -22.5),                               // P2: 掠过廊桥上方高空
      new T.Vector3(-12.5, 20.4, -49.0),                              // P3: 绕后屋北侧大弯折返
      new T.Vector3(2.8, 15.8, -70.0),                                // P4: 塔后北湾低空滑翔
      new T.Vector3(23.8, 16.4, -66.5),                               // P5: 东侧外海借气流抬升
      new T.Vector3(31.8, 21.0, -47.5),                               // P6: 海崖热气流高点盘旋
      new T.Vector3(21.6, 20.8, -37.2),                               // P7: 顺海风自东向西切入塔右
    ],
    true,
    'centripetal',
    0.5,
  );

  // 2.2 远海悬崖热气流滑翔航路（位于东海悬崖与北侧远岬上空，拉出宏观海岸生态层次）
  const offshoreThermalCurve = new T.CatmullRomCurve3(
    [
      new T.Vector3(24.5, 15.4, -52.0),
      new T.Vector3(44.0, 19.8, -40.0),
      new T.Vector3(62.5, 18.0, -61.0),
      new T.Vector3(53.5, 12.6, -91.0),
      new T.Vector3(30.5, 11.4, -93.0),
      new T.Vector3(20.5, 14.2, -72.0),
    ],
    true,
    'centripetal',
    0.5,
  );

  const birdGeoBank = createBirdGeometryBank();

  const birdSpecs = [
    // 主角三鸟编队（t = 0 严格对应原画瞭望塔右上三只海鸟）
    {
      role: 'hero',
      curve: heroFlightCurve,
      u0: 0.0,
      period: 21.0,
      heroOffset: [-0.95, -0.38, 0.35],
      driftAmp: [0.82, 0.55, 0.78],
      driftFreq: 0.42,
      scale: 1.06,
      flapFreq: 4.15,
      cycleFreq: 0.165,
      phase: 0.62,
      glideBias: 0.46,
      bankGain: 1.08,
    },
    {
      role: 'hero',
      curve: heroFlightCurve,
      u0: 0.0,
      period: 21.0,
      heroOffset: [0.35, 0.46, -1.15],
      driftAmp: [1.05, 0.65, 0.92],
      driftFreq: 0.37,
      scale: 0.94,
      flapFreq: 4.45,
      cycleFreq: 0.175,
      phase: 0.48,
      glideBias: 0.42,
      bankGain: 1.02,
    },
    {
      role: 'hero',
      curve: heroFlightCurve,
      u0: 0.0,
      period: 21.0,
      heroOffset: [1.62, -0.86, 0.85],
      driftAmp: [1.15, 0.62, 0.98],
      driftFreq: 0.33,
      scale: 1.0,
      flapFreq: 3.9,
      cycleFreq: 0.155,
      phase: 0.82,
      glideBias: 0.52,
      bankGain: 1.12,
    },
    // 远海悬崖盘旋滑翔群（5 只）
    {
      role: 'offshore',
      curve: offshoreThermalCurve,
      u0: 0.08,
      period: 29.0,
      heroOffset: [0.0, 1.2, 0.0],
      driftAmp: [2.2, 0.9, 2.0],
      driftFreq: 0.24,
      scale: 0.92,
      flapFreq: 3.65,
      cycleFreq: 0.13,
      phase: 0.22,
      glideBias: 0.64,
      bankGain: 1.15,
    },
    {
      role: 'offshore',
      curve: offshoreThermalCurve,
      u0: 0.25,
      period: 31.5,
      heroOffset: [1.8, -0.8, 1.2],
      driftAmp: [2.5, 1.1, 2.2],
      driftFreq: 0.21,
      scale: 0.86,
      flapFreq: 3.8,
      cycleFreq: 0.125,
      phase: 0.55,
      glideBias: 0.68,
      bankGain: 1.1,
    },
    {
      role: 'offshore',
      curve: offshoreThermalCurve,
      u0: 0.46,
      period: 28.0,
      heroOffset: [-1.4, 2.1, -1.6],
      driftAmp: [2.0, 0.85, 1.9],
      driftFreq: 0.26,
      scale: 0.82,
      flapFreq: 3.95,
      cycleFreq: 0.14,
      phase: 0.79,
      glideBias: 0.62,
      bankGain: 1.05,
    },
    {
      role: 'offshore',
      curve: offshoreThermalCurve,
      u0: 0.67,
      period: 33.0,
      heroOffset: [1.1, -1.2, -1.4],
      driftAmp: [2.4, 1.0, 2.3],
      driftFreq: 0.19,
      scale: 0.88,
      flapFreq: 3.55,
      cycleFreq: 0.12,
      phase: 0.34,
      glideBias: 0.7,
      bankGain: 1.18,
    },
    {
      role: 'offshore',
      curve: offshoreThermalCurve,
      u0: 0.86,
      period: 30.0,
      heroOffset: [-1.2, 0.6, 1.6],
      driftAmp: [2.1, 0.95, 1.8],
      driftFreq: 0.23,
      scale: 0.84,
      flapFreq: 3.72,
      cycleFreq: 0.135,
      phase: 0.66,
      glideBias: 0.65,
      bankGain: 1.12,
    },
  ];

  const birds = birdSpecs.map((spec, idx) => {
    const b = createRealisticSeabird(birdGeoBank, materials, spec.scale, `Story_Bird_${idx + 1}`);
    birdsGroup.add(b);
    return { node: b, spec };
  });

  // 复用临时向量，零每帧 GC 抖动
  const worldUp = new T.Vector3(0, 1, 0);
  const pPrev = new T.Vector3();
  const pCurr = new T.Vector3();
  const pNext = new T.Vector3();
  const vel = new T.Vector3();
  const acc = new T.Vector3();
  const fwd = new T.Vector3();
  const right0 = new T.Vector3();
  const up0 = new T.Vector3();
  const bankedUp = new T.Vector3();
  const bankedLeft = new T.Vector3();
  const basisMat = new T.Matrix4();

  function sampleBirdPosition(spec, t, outVec) {
    // 确定性时间参数化：t = 0 时 drift 与 weave 严格为 0，精准还原原画站位
    const weave = spec.role === 'hero' ? Math.sin(t * 0.24 + spec.phase * 6.283) * 0.008 - Math.sin(spec.phase * 6.283) * 0.008 : 0;
    const u = wrap01(spec.u0 + t / spec.period + weave);
    spec.curve.getPointAt(u, outVec);

    const ph = spec.phase * Math.PI * 2;
    const dx = (Math.sin(t * spec.driftFreq + ph) - Math.sin(ph)) * spec.driftAmp[0];
    const dy = (Math.sin(t * spec.driftFreq * 1.35 + ph * 1.3) - Math.sin(ph * 1.3)) * spec.driftAmp[1];
    const dz = (Math.cos(t * spec.driftFreq * 0.85 + ph * 0.7) - Math.cos(ph * 0.7)) * spec.driftAmp[2];

    outVec.x += spec.heroOffset[0] + dx;
    outVec.y += spec.heroOffset[1] + dy;
    outVec.z += spec.heroOffset[2] + dz;
    return outVec;
  }

  function evaluateBirdAt(entry, t) {
    const { node, spec } = entry;
    const dt = 0.08;
    sampleBirdPosition(spec, t - dt, pPrev);
    sampleBirdPosition(spec, t, pCurr);
    sampleBirdPosition(spec, t + dt, pNext);

    // 一阶导数速度向量 v(t) 与二阶导数加速度向量 a(t)
    vel.subVectors(pNext, pPrev).multiplyScalar(1 / (2 * dt));
    acc.copy(pNext).addScaledVector(pCurr, -2).add(pPrev).multiplyScalar(1 / (dt * dt));

    const speed = vel.length();
    if (speed > 1e-4) {
      fwd.copy(vel).divideScalar(speed);
    } else {
      fwd.set(1, 0, 0);
    }

    // 右手系航向基向量与转弯向心压坡角（Bank / Roll）
    right0.crossVectors(fwd, worldUp);
    if (right0.lengthSq() < 1e-6) {
      right0.set(1, 0, 0);
    } else {
      right0.normalize();
    }
    up0.crossVectors(right0, fwd).normalize();

    const latAccel = acc.dot(right0);
    // 重力等效常数调节压坡幅度（真实海鸥大弯压坡可达 ±38°）
    const bankRad = Math.max(-0.68, Math.min(0.68, Math.atan2(latAccel * spec.bankGain, 5.2)));

    // 右转（latAccel > 0）时右翼下压、背侧向圆心（+right0）倾斜；det([bankedLeft, bankedUp, fwd]) = +1
    bankedUp.copy(up0).multiplyScalar(Math.cos(bankRad)).addScaledVector(right0, Math.sin(bankRad)).normalize();
    bankedLeft.crossVectors(bankedUp, fwd).normalize();

    basisMat.makeBasis(bankedLeft, bankedUp, fwd);
    node.position.copy(pCurr);
    node.quaternion.setFromRotationMatrix(basisMat);

    // 生理级「振翅—滑翔—盘旋」状态机：爬升自动积极振翅，平飞/顺风俯冲交替展翼滑翔
    const climbDemand = smoothstep(-0.18, 0.72, vel.y);
    const cyclePos = wrap01(t * spec.cycleFreq + spec.phase);
    const activePortion = 1.0 - spec.glideBias;
    const periodicFlap =
      smoothstep(0.0, 0.1, cyclePos) * (1.0 - smoothstep(activePortion - 0.06, activePortion + 0.1, cyclePos));
    const flapActivity = Math.max(0, Math.min(1, Math.max(periodicFlap, climbDemand * 0.94)));

    // 双关节相位延迟振翅 + 海鸥标志性 M 型拱翼滑翔姿态
    const wingPhase = t * spec.flapFreq * Math.PI * 2 + spec.phase * Math.PI * 2;
    const windMicroFlutter = Math.sin(t * 7.8 + spec.phase * 14.0) * 0.026;

    const flapInner = 0.06 + 0.5 * (Math.sin(wingPhase) + 0.16 * Math.sin(wingPhase * 2.0));
    const flapOuter = -0.18 + 0.44 * Math.sin(wingPhase - 0.54);

    // 滑翔弓弧：内翼上扬形成稳态上反角（+0.20 rad），外翼自腕部下拱（-0.34 rad）
    const glideInner = 0.21 + windMicroFlutter;
    const glideOuter = -0.34 - windMicroFlutter * 1.3;

    const innerAngle = glideInner * (1 - flapActivity) + flapInner * flapActivity;
    const outerAngle = glideOuter * (1 - flapActivity) + flapOuter * flapActivity;

    const { bodyRig, tailPivot, leftInnerPivot, leftOuterPivot, rightInnerPivot, rightOuterPivot } = node.userData;
    leftInnerPivot.rotation.z = innerAngle;
    leftOuterPivot.rotation.z = outerAngle;
    rightInnerPivot.rotation.z = -innerAngle;
    rightOuterPivot.rotation.z = -outerAngle;

    // 翅膀微弱前掠/后收呼吸（下拍时腕部前展，滑翔时流畅后掠）
    const sweepY = -0.08 * (1 - flapActivity) + Math.cos(wingPhase) * 0.055 * flapActivity;
    leftOuterPivot.rotation.y = sweepY;
    rightOuterPivot.rotation.y = -sweepY;

    // 振翅反作用躯干微幅升沉（下拍瞬间机身微抬，视觉鲜活感极强）
    bodyRig.position.y = -Math.sin(wingPhase - 0.25) * 0.055 * flapActivity * spec.scale;
    bodyRig.rotation.x = Math.cos(wingPhase) * 0.045 * flapActivity;

    // 扇形尾羽充当空气舵面：爬升微压、滑翔微抬、转弯随压坡微偏
    tailPivot.rotation.x = -0.06 + climbDemand * 0.14 - (1 - flapActivity) * 0.07;
    tailPivot.rotation.z = -bankRad * 0.28;

    return {
      position: pCurr.clone(),
      velocity: vel.clone(),
      bankDeg: (bankRad * 180) / Math.PI,
      flapActivity,
      role: spec.role,
      name: node.name,
    };
  }

  birdsGroup.userData.birdCount = birds.length;
  birdsGroup.userData.heroBirdCount = birds.filter(b => b.spec.role === 'hero').length;
  birdsGroup.userData.flightCurves = {
    hero: heroFlightCurve,
    offshore: offshoreThermalCurve,
  };
  birdsGroup.userData.sampleAllBirdsAt = t => birds.map(entry => evaluateBirdAt(entry, t));

  root.add(birdsGroup);

  // =========================================================================
  // 3. 3D 流动低空山谷雾与山腰云缕（Story_MistRibbons）
  // =========================================================================
  const mistGroup = new T.Group();
  mistGroup.name = 'Story_MistRibbons';
  const mistGeo = new T.PlaneGeometry(1, 1);

  const mistSpecs = [
    // 酒馆与中景后屋之间的山谷乳白薄雾
    { base: [-6.5, 3.7, -28.5], sx: 18.0, sy: 5.5, speed: 0.22, range: 2.6, phase: 0.3 },
    { base: [-1.5, 3.3, -32.0], sx: 14.5, sy: 4.5, speed: 0.18, range: 2.2, phase: 1.9 },
    // 左侧远山山腰漂移云雾带
    { base: [-56.0, 16.5, -36.0], sx: 58.0, sy: 16.5, speed: 0.14, range: 5.5, phase: 0.7 },
    { base: [-78.0, 24.0, -58.0], sx: 72.0, sy: 20.0, speed: 0.12, range: 6.8, phase: 2.8 },
    // 瞭望塔右侧远海岬水面低雾
    { base: [34.0, -6.4, -124.0], sx: 62.0, sy: 14.0, speed: 0.15, range: 6.5, phase: 4.1 },
  ];

  const mistCards = mistSpecs.map((spec, idx) => {
    const card = new T.Mesh(mistGeo, materials.mistRibbon);
    card.name = `Story_Mist_${idx + 1}`;
    card.userData.skipWireframe = true;
    card.userData.skipGtao = true;
    card.position.set(...spec.base);
    card.scale.set(spec.sx, spec.sy, 1);
    mistGroup.add(card);
    return { node: card, spec };
  });
  root.add(mistGroup);

  // =========================================================================
  // 4. 确定性时间求值器 update(timeSeconds, camera)
  // =========================================================================
  function update(timeSeconds = 0, camera = null) {
    const t = Number.isFinite(timeSeconds) ? timeSeconds : 0;

    // 4.1 瞭望塔燕尾飘旗海风波浪
    if (flagMesh?.geometry) {
      const pos = flagMesh.geometry.getAttribute('position');
      const { flagBaseX, flagBaseY, flagSegsX, flagSegsY } = flagMesh.userData;
      for (let iy = 0; iy <= flagSegsY; iy++) {
        for (let ix = 0; ix <= flagSegsX; ix++) {
          const idx = iy * (flagSegsX + 1) + ix;
          const u = ix / flagSegsX;
          const pin = Math.pow(u, 1.15);
          const waveY =
            Math.sin(u * Math.PI * 2.2 - t * 3.4 + 0.35) * 0.22 * pin -
            u * 0.32 +
            Math.sin(u * Math.PI * 4.5 - t * 5.2) * 0.05 * pin;
          const waveZ = Math.cos(u * Math.PI * 2.6 - t * 3.1) * 0.28 * pin;
          const shrinkX = flagBaseX[idx] * (1 - 0.04 * pin);
          pos.setXYZ(idx, shrinkX, flagBaseY[idx] + waveY, waveZ);
        }
      }
      pos.needsUpdate = true;
      flagMesh.geometry.computeVertexNormals();
    }

    // 4.2 主烟囱柔和炊烟
    for (let i = 0; i < smokePuffs.length; i++) {
      const puff = smokePuffs[i];
      const life = (puff.userData.phase + t * 0.075) % 1;
      const driftX = -life * 8.2 + Math.sin(life * 5.2 + i) * 0.32;
      const driftY = life * 5.6;
      const driftZ = -life * 1.4 + Math.cos(life * 4.1 + i) * 0.25;
      puff.position.set(
        mainChimneyTopWorld[0] + driftX,
        mainChimneyTopWorld[1] + driftY,
        mainChimneyTopWorld[2] + driftZ,
      );
      const size = 1.15 + life * 3.9;
      puff.scale.set(size * 1.28, size * 1.04, 1);
      if (camera) {
        puff.quaternion.copy(camera.quaternion);
        puff.rotateZ(i * 0.78 + life * 1.4);
      }
    }

    // 4.3 真实海岸银鸥双层 3D 样条航路与动力学飞行
    for (let i = 0; i < birds.length; i++) {
      evaluateBirdAt(birds[i], t);
    }

    // 4.4 3D 流动山谷与山腰雾带（柔和左右呼吸飘移，t=0 精确锚定）
    for (const { node, spec } of mistCards) {
      const offsetX = Math.sin(t * spec.speed + spec.phase) * spec.range - Math.sin(spec.phase) * spec.range;
      const offsetY = Math.cos(t * spec.speed * 0.7 + spec.phase) * 0.45 - Math.cos(spec.phase) * 0.45;
      node.position.set(spec.base[0] + offsetX, spec.base[1] + offsetY, spec.base[2]);
      if (camera) {
        node.quaternion.copy(camera.quaternion);
      }
    }
  }

  update(0);

  return { root, update };
}

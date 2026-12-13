// 单位统一为米（m），坐标系：+Y 向上，平台顶面为 y = 0。
// 罐体轴向沿 X，左封头（手轮端）朝 -X，参考机位从 +Z 偏 -X 看向罐体。

export const TANK = {
  // 依据图上 "CAPACITY 75,000 LITERS" 反推：直径 3.40m、筒体 6.85m、封头深 1.17m（0.34D）
  // 筒体 62.2 m³ + 两封头约 12.6 m³ ≈ 74.8 m³。封头深度与筒体长度由参考图上
  // 左封头 / 筒体 / 右封头的投影宽度比反推，球顶半径由与折边相切的条件解出。
  radius: 1.70,             // 罐体半径，直径 3.40m
  length: 6.85,             // 筒体长度（不含封头）
  headDepth: 1.17,          // 碟形封头深度 0.34D
  headKnuckle: 0.17,        // 封头折边半径 0.1D
  centerY: 2.43,            // 罐轴线离平台顶面高度
  headBoss: { radius: 0.60, depth: 0.107 }, // 左封头中心圆盘（Ø1.2m，略凸出球面）
  headSegments: 8,          // 左封头径向分瓣数

  // 鞍座：两块近乎落地的竖直侧板，上边缘在罐体侧面约 65% 高度处
  skirt: {
    x0: -2.25, x1: 1.45,    // 侧板沿轴向范围（右端与右侧橙段起点对齐，露出橙段下部）
    top: 1.30,              // 侧板上边缘（与支腿法兰顶面齐平，约罐体下部 17%）
    bottom: 0.08,           // 侧板下边缘（离平台顶面 80mm）
    z: 1.72,                // 侧板平面距轴线（罐面在该高度半宽 1.59，留 130mm 缝）
    thickness: 0.06,
  },
  cradle: {                 // 罐底弧形托板，位于鞍座支腿正上方
    xs: [-1.9, -0.70, 0.60, 1.20],
    halfWidth: 0.14,        // 轴向半宽
    gap: 0.006,             // 内弧与罐面间隙
    thickness: 0.03,
    halfAngle: Math.PI * 0.28, // 包角 ±50°
  },

  // 液压式支腿：四对，前腿可见、后腿按对称推定
  legs: {
    xs: [-3.23, -0.70, 0.95, 3.85],
    z: 1.89,                // 鞍座支腿法兰内边贴侧板外面（1.72 + 0.03）
    headZ: 1.25,            // 两端封头支腿贴罐体下部侧面
    top: 1.30,              // 法兰顶面高度
    flange: 0.28, flangeHeight: 0.10,
    rodRadius: 0.085, rodLength: 0.56,
    barrelRadius: 0.115,
  },

  // 顶部护栏与桁架
  rig: {
    x0: -3.35, x1: 3.35,
    halfWidth: 0.56,
    deckClearance: 0.08,    // 桁架底板与罐顶间隙
    deckThickness: 0.05,
    trussHeight: 0.16,      // 底板到护栏下横杆
    railHeight: 0.24,       // 下横杆到上横杆
    posts: 9,
    tubeRadius: 0.03,
    postRadius: 0.025,
    struts: 6,              // 支撑底板的短柱数
  },

  // 手轮阀：阀体接左封头中心圆盘，手轮面向 -X；
  // 连杆沿封头母线贴面弯向边缘（直杆必穿入深封头球面），末端支座贴面
  wheel: { radius: 0.225, tube: 0.022, spokes: 5, standoff: 0.22, hub: 0.07 },
  link: { fromR: 0.0, toR: 1.55, clearance: 0.035, radius: 0.032, angle: -0.08 }, // angle 为环向角（自前方中线向上，负值略向下）
  linkSeat: { r: 1.55, width: 0.12, height: 0.28, depth: 0.10 },

  // 控制面板（贴侧板前面）与电缆插座（贴筒体末端罐面）
  panel: { x: -1.31, y: 0.66, z: 1.78, width: 0.60, height: 0.72, depth: 0.06 },
  socket: { x: 3.38, y: 2.12, z: 1.70, width: 0.34, height: 0.28, depth: 0.07 },
};

// 筒体涂装沿轴向五段（自左向右），长度按参考图扫描线透视校正后的比例换算到 6.85m
export const PAINT = {
  bands: [
    { key: 'sage', length: 1.507 },
    { key: 'orange', length: 0.274 },
    { key: 'stripes', length: 1.918 },
    { key: 'crosses', length: 1.233 },
    { key: 'orange', length: 1.918 },
  ],
  stripe: { width: 0.24, gap: 0.23, slant: 0.74 },   // 黑斜纹轴向宽、间隔、从罐底到罐顶的轴向偏移
  cross: { size: 0.13, stroke: 0.014, stepX: 0.31, stepY: 0.36, jitter: 0.05 },
  label: { fromX: 1.75, height: 0.16, rows: ['CAPACITY', '75,000 LITERS'] },
  colors: {
    sage: '#c6cfbe', orange: '#f4642a', ink: '#323230', charcoal: '#353b3b',
    deck: '#484649', wall: '#3b393a', wheel: '#3a3d40',
  },
};

// 相机机位。ref 对齐概念图（2000×1500，4:3 画幅）：近远封头直径比 1.334 给出相机轨迹
// (cx + 13.2)² + cz² = 160.6，取 cz = 10.5 得 cx = -6.12；相机高 1.4m，仰视约 5°
export const VIEWS = {
  scene: {
    hero: { pos: [-7.68, 1.28, 11.38], target: [-0.6, 2.42, 0.0], fov: 30 },
    ref:  { pos: [-7.68, 1.28, 11.38], target: [-0.6, 2.42, 0.0], fov: 30 },
    front: { pos: [-14.5, 2.6, 0.01], target: [0.0, 2.4, 0.0], fov: 30 },
    side:  { pos: [0.0, 2.6, 15.5], target: [0.0, 2.4, 0.0], fov: 30 },
    top:   { pos: [0.01, 17.0, 0.01], target: [0.0, 1.5, 0.0], fov: 30 },
    valve: { pos: [-7.6, 2.6, 2.4], target: [-4.3, 2.43, 0.0], fov: 28 },
    label: { pos: [4.2, 3.6, 6.2], target: [2.6, 2.9, 1.1], fov: 26 },
  },
  vessel: {
    hero: { pos: [-9.5, 3.2, 12.5], target: [0.0, 2.4, 0.0], fov: 30 },
    ref:  { pos: [-9.5, 3.2, 12.5], target: [0.0, 2.4, 0.0], fov: 30 },
    front: { pos: [-15.5, 2.6, 0.01], target: [0.0, 2.4, 0.0], fov: 30 },
    side:  { pos: [0.0, 2.6, 15.5], target: [0.0, 2.4, 0.0], fov: 30 },
    top:   { pos: [0.01, 17.0, 0.01], target: [0.0, 2.4, 0.0], fov: 30 },
    valve: { pos: [-7.6, 2.6, 2.4], target: [-4.3, 2.43, 0.0], fov: 28 },
    label: { pos: [4.2, 3.6, 6.2], target: [2.6, 2.9, 1.1], fov: 26 },
  },
};

// 平台、矮栅与背景墙（摄影棚的一部分，不进入单体四视图）
export const STAGE = {
  platform: { length: 13.0, depth: 6.0, height: 0.62, offsetZ: -0.7 },
  // 参考图中平台边缘是矮而密的装饰栅：栏杆顶与支腿底齐平，约 0.32m 高
  rail: { height: 0.32, postGap: 0.5, tube: 0.02, post: 0.018, levels: 2 },
  wall: { z: -4.5, height: 10.0, width: 40.0, panelX: 2.8, panelY: 3.0 },
};

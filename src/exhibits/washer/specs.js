// 小鹏 MONA M03 洗涤壶与洗涤泵总成 — 三维尺寸包络、坐标换算与对标机位规范
// 单位：米（1 unit = 1m），标准 Three.js 右手 Y-up 坐标系
// 原点 (0, 0, 0) = 洗涤壶主箱几何中心，对应 Blender 世界坐标 (-0.733, -1.983, 0.316) m

export const MM = 0.001;

export const BLENDER_ORIGIN = Object.freeze({
  x: -0.733,
  y: -1.983,
  z: 0.316,
});

// glTF 2.0 标准 Y-up -> Blender Z-up 坐标映射
export function threeToBlender(x, y, z) {
  return {
    x: BLENDER_ORIGIN.x + x,
    y: BLENDER_ORIGIN.y - z,
    z: BLENDER_ORIGIN.z + y,
  };
}

// 经全场景 BVH 零穿插验证的精确包络（mm）
export const ENVELOPE_MM = Object.freeze({
  tank: { xMin: -49, xMax: 49, yMin: -102, yMax: 102, zMin: -65, zMax: 65 },
  safety: { xMax: 54, yMin: -110 },
  seam: { yRear: 29.5, yFront: 34.5, thickness: 5.6, overhangOuter: 4.7, overhangInboard: 4.4 },
  cavity: { xMin: -49, xBack: -2.0, yMin: -102, yMax: 22, zStart: 5, zEnd: 65 },
  cage: { xMin: -52.0, xMax: -1.5, yMin: -107.0, yMax: -32.5, zMin: 6.5, zMax: 63.5, trayTop: -102.0 },
  filler: { x: 23, yBase: 84, yTankTop: 102, yTop: 154, z: -39, outerDia: 35.0, innerDia: 25.2 },
  pump: {
    x: -28,
    z: 35,
    yBottom: -102,
    yVoluteTop: -84,
    yBarrelTop: -28,
    yTop: -10,
    voluteDia: 36.0,
    barrelDia: 30.5,
    socketW: 17.0,
    socketL: 22.0,
    socketH: 18.0,
    nozzleStart: [-28, -95, 25],
    nozzleTip: [-38, -95, 8],
  },
  brackets: {
    b1: { x: -3, y: 114, z: -88, holeDia: 7.0, axis: 'x' },
    b2: { x: -3, y: -31, z: -90, holeDia: 7.0, axis: 'x' },
    a: { x: -13, y: 136, z: 41, holeDia: 7.0, axis: 'z' },
    frontEar: { x: -15, y: -11, z: 73 },
  },
  clips: {
    lower: [-58, -62, -2],
    upper: [-58, 32, -7],
  },
  hose: {
    radius: 3.8,
    // 必做段：泵底出水嘴 -> 底部平滑U弯 -> 经过下/上C形卡爪 -> 壶顶斜上延伸至 y=+210mm 收口
    tankSection: [
      [-33.5, -95.0, 15.6],
      [-37.8, -95.0, 8.3],
      [-45.0, -95.8, 3.0],
      [-53.2, -95.4, -0.4],
      [-57.4, -89.2, -1.5],
      [-58.0, -76.5, -1.8],
      [-58.0, -62.0, -2.0],
      [-58.0, -16.0, -4.6],
      [-58.0, 32.0, -7.0],
      [-57.5, 62.0, -10.5],
      [-56.0, 86.0, -15.0],
      [-52.2, 114.0, -22.5],
      [-48.0, 140.0, -31.0],
      [-43.0, 175.0, -43.5],
      [-38.0, 210.0, -57.0],
    ],
    // 可选前舱延伸段（经全场景 BVH 零穿插校验走廊）
    engineBaySection: [
      [-38.0, 210.0, -57.0],
      [-36.2, 250.0, -72.5],
      [-35.0, 289.0, -89.0],
      [-35.0, 364.0, -128.0],
      [-35.0, 436.0, -178.0],
      [-35.0, 478.0, -233.0],
      [-35.0, 492.0, -298.0],
      [-33.0, 504.0, -368.0],
      [-25.0, 512.0, -433.0],
    ],
  },
});

// 4 个手册原图对标机位 + 2 个结构细部诊断机位
export const CAMERA_VIEWS = Object.freeze({
  // 机位 1：对标 A01 / D01-WM2024-13-0068（正外侧）
  a01: {
    label: '0068 正外侧 (A01)',
    pos: [-0.74, 0.048, 0.062],
    target: [-0.01, 0.042, -0.008],
    fov: 31,
  },
  // 机位 2：对标 A02 / D01-WM2024-13-0067（右后斜视，由后轮外上方朝前下方看）
  a02: {
    label: '0067 右后斜视 (A02)',
    pos: [-0.52, 0.30, -0.41],
    target: [-0.012, 0.028, -0.004],
    fov: 32,
  },
  // 机位 3：对标 A03 / D01-WM2024-12-7500（洗涤泵与底框微距特写）
  a03: {
    label: '7500 泵与底框 (A03)',
    pos: [-0.25, -0.032, -0.072],
    target: [-0.028, -0.058, 0.028],
    fov: 30,
  },
  // 机位 4：对标 A04 / D01-WM2024-13-0066（灰模光影与细管下段）
  a04: {
    label: '0066 灰模光影 (A04)',
    pos: [-0.50, 0.18, -0.29],
    target: [-0.016, 0.018, -0.004],
    fov: 32,
  },
  // 诊断机位 5：安装耳 A 放大特写（对标 A01 右上角放大框，正对 U 槽与十字加强筋）
  earA: {
    label: '前上耳 A 特写',
    pos: [-0.022, 0.138, 0.165],
    target: [-0.013, 0.124, 0.041],
    fov: 28,
  },
  // 诊断机位 6：后内侧与加液口视角（核对内侧 +X 边界、后耳与加液口黑胶圈）
  inboard: {
    label: '后内侧与加液口',
    pos: [0.39, 0.24, -0.33],
    target: [0.005, 0.025, -0.015],
    fov: 32,
  },
  // 前舱延伸段全览机位
  engineBay: {
    label: '全管路走廊全览',
    pos: [-1.18, 0.44, -0.24],
    target: [-0.03, 0.22, -0.20],
    fov: 36,
  },
});

export const PART_BOUNDS_HINT = Object.freeze({
  assembly: { center: [-0.006, 0.028, -0.008], span: 0.34 },
  tank: { center: [-0.004, 0.022, -0.008], span: 0.31 },
  pump: { center: [-0.028, -0.056, 0.032], span: 0.125 },
});

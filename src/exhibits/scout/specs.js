// AR-04 Desert Recon Quadruped Bot (方案 A：原网格保真焊接 + 五通道 PBR 恢复 + 57 子壳语义绑定)
// 单位：米（m），按原始 FBX（100 FBX units = 1.0 m，居中于 X/Z，足底精准接地 y = 0）定标。
import { SCOUT_MANIFEST } from './assets/scout-manifest.js';

export const SCOUT = {
  envelope: {
    width: 0.8037,
    height: 0.7201,
    length: 0.6463,
  },
  pivots: SCOUT_MANIFEST.pivots,
  legs: Object.values(SCOUT_MANIFEST.legs),
};

export const PALETTE = {
  bgTop: '#20262e',
  bgHorizon: '#313842',
  floorBase: '#3b424c',
};

export const STAGE = {
  floorRadius: 9.0,
  backdropRadius: 12.0,
};

export const PART_BOUNDS_HINT = {
  scene: { center: [0, 0.36, 0], span: 1.06 },
  hull: { center: [0, 0.32, 0.02], span: 0.74 },
  radar: { center: [0, 0.60, -0.15], span: 0.42 },
  legs: { center: [0, 0.17, -0.01], span: 0.96 },
};

// 观察机位（兼顾 16:9 与 4:3 画幅，确保四足底垫与顶部雷达完全避开底部与顶部控件栏）
export const VIEWS = {
  scene: {
    hero:  { pos: [1.58, 0.92, 1.66], target: [0.0, 0.25, -0.02], fov: 28 },
    front: { pos: [0.0, 0.34, 1.84],  target: [0.0, 0.30, 0.0],   fov: 28 },
    side:  { pos: [1.88, 0.34, -0.02],target: [0.0, 0.30, -0.02], fov: 28 },
    rear:  { pos: [-1.36, 0.86, -1.52],target: [0.0, 0.28, -0.02],fov: 28 },
    top:   { pos: [0.0, 2.08, 0.02],  target: [0.0, 0.25, -0.02], fov: 28 },
    radar: { pos: [0.56, 0.76, 0.52], target: [0.0, 0.60, -0.15], fov: 28 },
    leg:   { pos: [0.92, 0.34, 0.78], target: [0.24, 0.16, 0.18], fov: 28 },
  },
  hull: {
    hero:  { pos: [1.08, 0.66, 1.14], target: [0.0, 0.32, 0.02],  fov: 28 },
    front: { pos: [0.0, 0.33, 1.35],  target: [0.0, 0.32, 0.02],  fov: 28 },
    side:  { pos: [1.35, 0.34, 0.02], target: [0.0, 0.32, 0.02],  fov: 28 },
    rear:  { pos: [-0.95, 0.58, -1.08],target: [0.0, 0.32, 0.02], fov: 28 },
    top:   { pos: [0.0, 1.55, 0.02],  target: [0.0, 0.32, 0.02],  fov: 28 },
    radar: { pos: [0.56, 0.66, 0.52], target: [0.0, 0.40, 0.08],  fov: 28 },
    leg:   { pos: [0.76, 0.34, 0.66], target: [0.0, 0.28, 0.12],  fov: 28 },
  },
  radar: {
    hero:  { pos: [0.52, 0.78, 0.48], target: [0.0, 0.60, -0.15], fov: 28 },
    front: { pos: [0.0, 0.62, 0.64],  target: [0.0, 0.60, -0.15], fov: 28 },
    side:  { pos: [0.68, 0.60, -0.15],target: [0.0, 0.60, -0.15], fov: 28 },
    rear:  { pos: [-0.48, 0.74, -0.78],target: [0.0, 0.60, -0.15],fov: 28 },
    top:   { pos: [0.0, 1.18, -0.14], target: [0.0, 0.58, -0.15], fov: 28 },
    radar: { pos: [0.46, 0.74, 0.38], target: [0.0, 0.60, -0.15], fov: 28 },
    leg:   { pos: [0.52, 0.68, 0.42], target: [0.0, 0.58, -0.15], fov: 28 },
  },
  legs: {
    hero:  { pos: [1.34, 0.66, 1.42], target: [0.0, 0.16, -0.02], fov: 28 },
    front: { pos: [0.0, 0.22, 1.65],  target: [0.0, 0.16, 0.0],   fov: 28 },
    side:  { pos: [1.70, 0.22, -0.02],target: [0.0, 0.16, -0.02], fov: 28 },
    rear:  { pos: [-1.22, 0.60, -1.38],target: [0.0, 0.16, -0.02],fov: 28 },
    top:   { pos: [0.0, 1.95, 0.01],  target: [0.0, 0.15, -0.02], fov: 28 },
    radar: { pos: [1.10, 0.56, 1.16], target: [0.0, 0.16, -0.02], fov: 28 },
    leg:   { pos: [0.88, 0.30, 0.74], target: [0.24, 0.15, 0.18], fov: 28 },
  },
};

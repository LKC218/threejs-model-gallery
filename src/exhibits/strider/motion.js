import * as T from 'three';
import { STRIDER } from './specs.js';

export const EMP_TARGET_Z = 1.52;
export const STAND_BODY_Y = 0.23; // 液压起身立腿高度（+23cm，小腿从 35° 立起至 62°~65°！）
export const CROUCH_BODY_Y = -0.11; // 重装低姿锚定部署下沉（与立姿落差达 34cm！）
export const EMP_BLAST_TIME = 10.75;

export const CLIPS = [
  { id: 'emp', label: '部署与 EMP 脉冲', duration: 15.0, loop: false },
  { id: 'walk', label: '立姿巡航行走', duration: 3.2, loop: true },
  { id: 'idle', label: '充能待机呼吸', duration: 5.0, loop: true },
];

// 三种姿态基准足位（均相对 bodyZ）：
// 1. 静姿低伏停机位（与参考图 100% 一致）
const REST_FEET = Object.fromEntries(STRIDER.legs.map(l => [l.id, [...l.foot]]));
const LEG_SIDES = Object.fromEntries(STRIDER.legs.map(l => [l.id, l.side]));

// 2. 高挑 X 型对称四足步行位（前腿内收立起、后腿微外展前收形成标准四足步行底盘！）
const STAND_FEET = {
  FL: [-1.08, 0, 1.04],
  FR: [1.08, 0, 1.04],
  RL: [-0.98, 0, -1.84],
  RR: [0.98, 0, -1.84],
};

// 3. 目标点重装低姿锚定外展位（四足宽距锁死地面，承接 EMP 爆发反冲）
const ANCHOR_FEET = {
  FL: [-1.44, 0, 1.04 + EMP_TARGET_Z],
  FR: [1.44, 0, 1.04 + EMP_TARGET_Z],
  RL: [-0.78, 0, -2.26 + EMP_TARGET_Z],
  RR: [0.78, 0, -2.26 + EMP_TARGET_Z],
};

// 六幕时间节点定义
const STAND_STEP_START = 1.05;
const STAND_STEP_DUR = 0.25; // 4 步收拢起身：1.05 -> 2.05s
const WALK_START = 2.35;
const WALK_STEP_DUR = 0.38; // 沉稳大跨步：3 周期 × 4 腿 = 12 步，2.35 -> 6.91s
const WALK_CYCLE_DZ = [0.48, 0.54, 0.50]; // 合计 +1.52 m
const WALK_END = WALK_START + WALK_CYCLE_DZ.length * 4 * WALK_STEP_DUR; // 6.91s
const ANCHOR_STEP_START = WALK_END;
const ANCHOR_STEP_DUR = 0.25; // 4 步外展锚定：6.91 -> 7.91s
const STEP_ORDER = ['FR', 'RL', 'FL', 'RR'];

// 预计算 `emp` 片段中全部 20 步（4 收拢起身 + 12 高姿大步 + 4 外展锚定）的精确轨迹
export const STEP_EVENTS = [];
export const WALK_LOOP_EVENTS = STEP_ORDER.map((id, idx) => ({ id, time: (idx + 1) * 0.8 - 0.02 }));
const LEG_SCHEDULE = { FL: [], FR: [], RL: [], RR: [] };

{
  const cursor = {
    FL: [...REST_FEET.FL],
    FR: [...REST_FEET.FR],
    RL: [...REST_FEET.RL],
    RR: [...REST_FEET.RR],
  };

  // (a) 4 步收拢至高挑 X 型步行站位
  for (let i = 0; i < 4; i++) {
    const id = STEP_ORDER[i];
    const t0 = STAND_STEP_START + i * STAND_STEP_DUR;
    const t1 = t0 + STAND_STEP_DUR;
    const from = [...cursor[id]];
    const to = [...STAND_FEET[id]];
    LEG_SCHEDULE[id].push({ id, kind: 'stand', t0, t1, from, to, lift: 0.115, hipLift: 0.38 });
    STEP_EVENTS.push({ id, time: t1, heavy: false });
    cursor[id] = [...to];
  }

  // (b) 12 步沉稳高姿大跨步（三足支撑，步幅 0.48~0.54 m，高抬腿 15.5cm + 明显提髋屈膝！）
  let walkIdx = 0;
  for (let c = 0; c < WALK_CYCLE_DZ.length; c++) {
    const dz = WALK_CYCLE_DZ[c];
    for (const id of STEP_ORDER) {
      const t0 = WALK_START + walkIdx * WALK_STEP_DUR;
      const t1 = t0 + WALK_STEP_DUR;
      const from = [...cursor[id]];
      const to = [from[0], 0, from[2] + dz];
      LEG_SCHEDULE[id].push({ id, kind: 'walk', t0, t1, from, to, lift: 0.155, hipLift: 0.54 });
      STEP_EVENTS.push({ id, time: t1, heavy: true });
      cursor[id] = [...to];
      walkIdx++;
    }
  }

  // (c) 4 步外展跨入重装低姿锚定位
  for (let i = 0; i < 4; i++) {
    const id = STEP_ORDER[i];
    const t0 = ANCHOR_STEP_START + i * ANCHOR_STEP_DUR;
    const t1 = t0 + ANCHOR_STEP_DUR;
    const from = [...cursor[id]];
    const to = [...ANCHOR_FEET[id]];
    LEG_SCHEDULE[id].push({ id, kind: 'anchor', t0, t1, from, to, lift: 0.105, hipLift: 0.32 });
    STEP_EVENTS.push({ id, time: t1, heavy: true });
    cursor[id] = [...to];
  }
}

function clamp01(v) {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(v) {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
}

function smootherstep(v) {
  const t = clamp01(v);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function evalEmpFootAt(id, t, outVec) {
  const rest = REST_FEET[id];
  if (t <= STAND_STEP_START) {
    outVec.set(rest[0], 0, rest[2]);
    return { inSwing: false, swingU: 0, hipLift: 0, walkDeltaZ: 0 };
  }
  const steps = LEG_SCHEDULE[id];
  let lastPos = rest;
  for (const s of steps) {
    if (t < s.t0) {
      outVec.set(lastPos[0], 0, lastPos[2]);
      return {
        inSwing: false,
        swingU: 0,
        hipLift: 0,
        walkDeltaZ: Math.max(0, lastPos[2] - STAND_FEET[id][2]),
      };
    }
    if (t <= s.t1) {
      const u = clamp01((t - s.t0) / (s.t1 - s.t0));
      const su = smoothstep(u);
      const x = s.from[0] + (s.to[0] - s.from[0]) * su;
      const z = s.from[2] + (s.to[2] - s.from[2]) * su;
      const lift = s.lift * Math.pow(Math.sin(Math.PI * u), 1.12);
      const hipLift = s.hipLift * Math.sin(Math.PI * u);
      outVec.set(x, lift, z);
      return {
        inSwing: true,
        swingU: u,
        hipLift,
        walkDeltaZ: s.kind === 'walk' ? Math.max(0, z - STAND_FEET[id][2]) : s.kind === 'anchor' ? EMP_TARGET_Z : 0,
      };
    }
    lastPos = s.to;
  }
  outVec.set(lastPos[0], 0, lastPos[2]);
  return { inSwing: false, swingU: 0, hipLift: 0, walkDeltaZ: EMP_TARGET_Z };
}

export function getClipMeta(clipId) {
  return CLIPS.find(c => c.id === clipId) || CLIPS[0];
}

// 纯函数确定性帧求值器（支持部署与EMP、独立立姿行走循环、充能待机呼吸三片段）
export function evaluateAnimation(clipId, rawSeconds) {
  const clip = getClipMeta(clipId);
  const t = clip.loop
    ? ((rawSeconds % clip.duration) + clip.duration) % clip.duration
    : T.MathUtils.clamp(rawSeconds, 0, clip.duration);

  const footTargets = {
    FL: new T.Vector3(...REST_FEET.FL),
    FR: new T.Vector3(...REST_FEET.FR),
    RL: new T.Vector3(...REST_FEET.RL),
    RR: new T.Vector3(...REST_FEET.RR),
  };
  const hipPitches = { FL: 0, FR: 0, RL: 0, RR: 0 };

  // === 片段 3：充能待机呼吸（保留原图低姿与全部 5 条外接黑缆） ===
  if (clip.id === 'idle') {
    const phase = (t / clip.duration) * Math.PI * 2;
    const breath = 0.5 - 0.5 * Math.cos(phase);
    const bodyY = -0.0075 * breath;
    const pitch = 0.004 * Math.sin(phase);
    const ledWave = 0.5 + 0.5 * Math.sin(phase);
    const bayWave = 0.5 + 0.5 * Math.sin(phase + 1.4);

    return {
      clipId: 'idle',
      time: t,
      duration: clip.duration,
      phaseLabel: '充能待机呼吸',
      body: { x: 0, y: bodyY, z: 0, pitch, yaw: 0, roll: 0, velZ: 0, crouch: 0 },
      footTargets,
      hipPitches,
      detach: 0,
      hideDock: false,
      visuals: {
        screen: {
          mode: 'idle',
          progress: 1,
          rotorAngle: t * 0.72,
          chargeLevel: 0,
          glitch: 0,
          time: t,
        },
        screenGlow: 1.06 + 0.14 * ledWave,
        chinIntensity: 2.25 + 0.45 * ledWave,
        neckIntensity: 2.20 + 0.42 * ledWave,
        bayIntensity: 2.25 + 0.55 * bayWave,
        tailIntensity: 2.25 + 0.45 * bayWave,
        capsuleGlows: Array.from({ length: 6 }, (_, i) =>
          Math.max(0, 0.45 * Math.sin(phase - i * 0.45)),
        ),
      },
      studio: { chinIntensity: 0.14 + 0.05 * ledWave, flashIntensity: 0, warmIntensity: 0, bloomBoost: 0 },
      empFx: { reticleAlpha: 0, reticleLock: 0, chargeLevel: 0, pinch: 0, empAge: -1, arcIntensity: 0 },
      distortion: { pinch: 0, radius1: 0, strength1: 0, width1: 0.07, radius2: 0, strength2: 0, width2: 0.056, chroma: 0 },
      cameraGuide: { offsetZ: 0, zoomDelta: 0, shakeX: 0, shakeY: 0 },
    };
  }

  // === 片段 2：独立立姿巡航行走循环（3.2s 无缝循环，高挑 X 型站姿 + 提髋屈膝大跨步，方便 360° 自由观察！） ===
  if (clip.id === 'walk') {
    const stride = 0.52;
    const halfStride = stride * 0.5;
    const baseHipPitch = -0.22;
    const phaseOffsets = { FR: 0.0, RL: 0.25, FL: 0.5, RR: 0.75 };
    const cyclePhase = t / clip.duration;

    let swingSide = 0;
    let swingEnv = 0;
    let activeStepPhase = 0;

    for (const id of STEP_ORDER) {
      const p = ((cyclePhase - phaseOffsets[id]) % 1 + 1) % 1;
      const base = STAND_FEET[id];
      if (p < 0.25) {
        const u = p / 0.25;
        const zOff = -halfStride + stride * smoothstep(u);
        const lift = 0.155 * Math.pow(Math.sin(Math.PI * u), 1.12);
        footTargets[id].set(base[0], lift, base[2] + zOff);
        hipPitches[id] = baseHipPitch + 0.54 * Math.sin(Math.PI * u);
        swingSide = LEG_SIDES[id];
        swingEnv = Math.sin(Math.PI * u);
        activeStepPhase = u;
      } else {
        const s = (p - 0.25) / 0.75;
        const zOff = halfStride - stride * s;
        footTargets[id].set(base[0], 0, base[2] + zOff);
        hipPitches[id] = baseHipPitch;
      }
    }

    const bob = Math.sin(activeStepPhase * Math.PI) * 0.016 - Math.exp(-activeStepPhase * 9) * 0.014;
    const bodyX = -swingSide * 0.032 * swingEnv;
    const bodyY = STAND_BODY_Y + bob;
    const roll = swingSide * 0.022 * swingEnv;
    const pitch = 0.014 + Math.sin(cyclePhase * Math.PI * 4) * 0.012;
    const pulse = 0.5 + 0.5 * Math.sin(cyclePhase * Math.PI * 4);

    return {
      clipId: 'walk',
      time: t,
      duration: clip.duration,
      phaseLabel: '立姿高步态巡航',
      body: { x: bodyX, y: bodyY, z: 0, pitch, yaw: 0, roll, velZ: 0.48, crouch: 0 },
      footTargets,
      hipPitches,
      detach: 1,
      hideDock: true,
      visuals: {
        screen: {
          mode: 'walk',
          progress: cyclePhase,
          rotorAngle: t * 2.2,
          chargeLevel: 0,
          glitch: 0,
          time: t,
        },
        screenGlow: 1.25,
        chinIntensity: 2.6 + pulse * 0.55,
        neckIntensity: 2.55 + pulse * 0.45,
        bayIntensity: 2.55,
        tailIntensity: 2.5 + pulse * 0.6,
        capsuleGlows: [1.5, 1.5, 0.8 * pulse, 0.8 * pulse, 0, 0],
      },
      studio: { chinIntensity: 0.24 + 0.06 * pulse, flashIntensity: 0, warmIntensity: 0, bloomBoost: 0 },
      empFx: { reticleAlpha: 0, reticleLock: 0, chargeLevel: 0, pinch: 0, empAge: -1, arcIntensity: 0 },
      distortion: { pinch: 0, radius1: 0, strength1: 0, width1: 0.07, radius2: 0, strength2: 0, width2: 0.056, chroma: 0 },
      cameraGuide: { offsetZ: 0, zoomDelta: 0.25, shakeX: 0, shakeY: 0 },
    };
  }

  // === 片段 1：部署与 EMP 脉冲（15.0s 六幕完整版：退缆 -> 液压起身立腿 -> 高姿大步走 -> 大幅降姿锚定 -> 过载内吸 -> EMP 扭曲） ===
  let bodyX = 0;
  let bodyY = 0;
  let bodyZ = 0;
  let pitch = 0;
  let roll = 0;
  let velZ = 0;
  let crouch = 0;

  // 1. 退缆（0.06s -> 1.02s）
  const detach = smootherstep((t - 0.06) / 0.96);

  // 2. 四足落点求值
  let sumWalkZ = 0;
  let swingId = null;
  let swingU = 0;
  const footHipLifts = { FL: 0, FR: 0, RL: 0, RR: 0 };
  for (const id of ['FL', 'FR', 'RL', 'RR']) {
    const info = evalEmpFootAt(id, t, footTargets[id]);
    sumWalkZ += info.walkDeltaZ;
    footHipLifts[id] = info.hipLift;
    if (info.inSwing) {
      swingId = id;
      swingU = info.swingU;
    }
  }
  const footCenterZ = sumWalkZ * 0.25;

  // 3. 车身高度轨迹（0 -> +0.23m 高姿站立 -> -0.11m 低姿锚定部署 -> 冷却微抬）与髋部基准俯仰角
  let baseHipPitch = 0;
  if (t < STAND_STEP_START) {
    // 退缆轻微机械顿挫
    const j1 = t > 0.14 ? Math.exp(-(t - 0.14) * 18) * Math.sin((t - 0.14) * 42) : 0;
    const j2 = t > 0.30 ? Math.exp(-(t - 0.30) * 18) * Math.sin((t - 0.30) * 38) : 0;
    bodyY = -0.004 * (j1 + j2);
    pitch = 0.005 * (j1 - j2);
  } else if (t < WALK_START) {
    // Act 2：液压起身立腿（随四足收拢同步顶高至 +0.23m，髋臂顺势下压至 -0.22rad 支撑起挺拔身姿！）
    const riseU = smootherstep((t - 1.00) / 1.18);
    const settleT = Math.max(0, t - 2.15);
    const settleBounce = t >= 2.15 ? Math.exp(-settleT * 11) * Math.sin(settleT * 22) * 0.008 : 0;
    bodyY = STAND_BODY_Y * riseU + settleBounce;
    baseHipPitch = -0.22 * riseU;
    pitch = -0.018 * Math.sin(riseU * Math.PI);
    if (swingId) {
      const side = LEG_SIDES[swingId];
      const env = Math.sin(swingU * Math.PI);
      bodyX = -side * 0.022 * env;
      roll = side * 0.015 * env;
    }
  } else if (t <= WALK_END) {
    // Act 3：高姿大跨步稳健走动（+0.23m 挺立行走，每步 0.50m，重心律动明显！）
    const walkU = (t - WALK_START) / (WALK_END - WALK_START);
    const smoothZ = EMP_TARGET_Z * smootherstep(walkU);
    bodyZ = footCenterZ * 0.72 + smoothZ * 0.28;
    velZ = 0.45 * Math.sin(Math.PI * walkU);

    const stepPhase = ((t - WALK_START) % WALK_STEP_DUR) / WALK_STEP_DUR;
    const bob = Math.sin(stepPhase * Math.PI) * 0.016 - Math.exp(-stepPhase * 10) * 0.014;
    bodyY = STAND_BODY_Y + bob;
    baseHipPitch = -0.22;

    if (swingId) {
      const side = LEG_SIDES[swingId];
      const shiftEnv = Math.sin(swingU * Math.PI);
      bodyX = -side * 0.030 * shiftEnv;
      roll = side * 0.020 * shiftEnv;
    }
    pitch = 0.015 * Math.sin(Math.PI * walkU) + Math.sin(stepPhase * Math.PI * 2) * 0.008;
  } else if (t < 13.1) {
    // Act 4：外展四足 + 车身从 +0.23m 大幅压低 34cm 至 -0.11m 锚定部署！
    bodyZ = EMP_TARGET_Z;
    const dropU = smootherstep((t - 7.02) / 1.32);
    const lockT = Math.max(0, t - 8.26);
    const lockBounce = t >= 8.26 && t < 8.95 ? Math.exp(-lockT * 10) * Math.sin(lockT * 24) * 0.011 : 0;
    crouch = dropU;
    bodyY = T.MathUtils.lerp(STAND_BODY_Y, CROUCH_BODY_Y, dropU) - lockBounce;
    baseHipPitch = T.MathUtils.lerp(-0.22, 0.14, dropU);
    pitch = 0.028 * dropU;
    if (swingId) {
      const side = LEG_SIDES[swingId];
      const env = Math.sin(swingU * Math.PI);
      bodyX = -side * 0.020 * env;
      roll = side * 0.012 * env;
    }
  } else {
    // Act 6 尾段：冷却回稳，从重装低姿缓步抬回待命态
    bodyZ = EMP_TARGET_Z;
    const recU = smootherstep((t - 13.1) / 1.8);
    crouch = 1 - recU;
    bodyY = T.MathUtils.lerp(CROUCH_BODY_Y, 0.04, recU);
    baseHipPitch = T.MathUtils.lerp(0.14, -0.04, recU);
    pitch = 0.028 * (1 - recU);
  }

  for (const id of ['FL', 'FR', 'RL', 'RR']) {
    hipPitches[id] = baseHipPitch + footHipLifts[id];
  }

  // 4. 电容过载微震颤与 EMP 反冲减震吸收
  const empAge = t >= EMP_BLAST_TIME ? t - EMP_BLAST_TIME : -1;
  if (t > 9.65 && t < EMP_BLAST_TIME) {
    const vibEnv = Math.pow(clamp01((t - 9.65) / (EMP_BLAST_TIME - 9.65)), 1.8);
    bodyY += Math.sin(t * 78) * 0.0022 * vibEnv;
    roll += Math.cos(t * 64) * 0.0025 * vibEnv;
  }
  if (empAge >= 0 && empAge < 1.1) {
    const recoil = Math.exp(-empAge * 6.8) * Math.sin(empAge * 21 + 0.35);
    bodyY -= 0.024 * Math.max(0, recoil) + 0.010 * Math.exp(-empAge * 5.0);
    pitch -= 0.016 * Math.exp(-empAge * 6.0) * Math.cos(empAge * 16);
  }

  // 5. 六幕文案、黑屏、指示灯与空间扭曲参数
  let phaseLabel = '静态参考';
  let screenMode = 'static';
  let screenProgress = 1;
  let chargeLevel = 0;
  let pinch = 0;
  let glitch = 0;
  let arcIntensity = 0;

  if (t < STAND_STEP_START) {
    phaseLabel = '解锁退缆';
    screenMode = 'unlatch';
    screenProgress = detach;
  } else if (t < WALK_START) {
    phaseLabel = '液压起身立腿';
    screenMode = 'walk';
    screenProgress = clamp01((t - STAND_STEP_START) / (WALK_START - STAND_STEP_START)) * 0.15;
  } else if (t <= WALK_END) {
    phaseLabel = '高姿大步行进';
    screenMode = 'walk';
    screenProgress = 0.15 + 0.85 * clamp01((t - WALK_START) / (WALK_END - WALK_START));
  } else if (t < 8.55) {
    phaseLabel = '大幅降姿锚定';
    screenMode = 'anchor';
    screenProgress = clamp01((t - WALK_END) / (8.55 - WALK_END));
  } else if (t < EMP_BLAST_TIME) {
    chargeLevel = smootherstep((t - 8.55) / 1.95);
    pinch = t >= 10.43 ? Math.pow(clamp01((t - 10.43) / (EMP_BLAST_TIME - 10.43)), 1.55) : 0;
    phaseLabel = pinch > 0.15 ? '临界蓄能 · 空间内吸' : '过载点亮蓄能';
    screenMode = 'charge';
    screenProgress = chargeLevel;
    arcIntensity = t > 9.65 ? clamp01((t - 9.65) / 1.05) * 0.92 : 0;
  } else if (t < 13.05) {
    phaseLabel = 'EMP 电磁脉冲释放';
    screenMode = empAge < 0.85 ? 'emp' : 'cooldown';
    screenProgress = clamp01((empAge - 0.85) / 3.4);
    glitch = empAge < 0.55 ? Math.exp(-empAge * 5.5) : 0;
    arcIntensity = empAge < 0.72 ? Math.exp(-empAge * 3.8) * 1.15 : 0;
  } else {
    phaseLabel = '冷却回稳';
    screenMode = 'cooldown';
    screenProgress = clamp01((t - 11.6) / 3.4);
  }

  let reticleAlpha = 0;
  let reticleLock = 0;
  if (t >= 1.4 && t < EMP_BLAST_TIME + 0.18) {
    const fadeIn = smootherstep((t - 1.4) / 0.8);
    const fadeOut = t >= EMP_BLAST_TIME ? 1 - clamp01((t - EMP_BLAST_TIME) / 0.18) : 1;
    reticleAlpha = fadeIn * fadeOut * (t > WALK_END ? 1.0 : 0.78);
    reticleLock = smootherstep((t - (WALK_END - 0.2)) / 1.5);
  }

  const flashDecay = empAge >= 0 ? Math.exp(-empAge * 4.6) : 0;
  const warmDecay = empAge >= 0 ? Math.exp(-empAge * 2.5) : 0;

  let screenGlow = 1.06;
  let chinIntensity = 2.35;
  let neckIntensity = 2.35;
  let bayIntensity = 2.45;
  let tailIntensity = 2.45;
  const capsuleGlows = [0, 0, 0, 0, 0, 0];

  if (t < STAND_STEP_START) {
    const pulse = 0.5 + 0.5 * Math.sin(t * 24);
    bayIntensity = 2.6 + pulse * 1.8;
    tailIntensity = 2.5 + pulse * 1.4;
    screenGlow = 1.25;
  } else if (t <= WALK_END) {
    const stridePulse = 0.5 + 0.5 * Math.sin(t * 9);
    screenGlow = 1.26;
    chinIntensity = 2.65 + stridePulse * 0.45;
    neckIntensity = 2.55 + stridePulse * 0.4;
    bayIntensity = 2.5;
    tailIntensity = 2.55 + stridePulse * 0.5;
    capsuleGlows[0] = 1.3;
    capsuleGlows[1] = 1.3;
  } else if (t < 8.55) {
    const u = clamp01((t - WALK_END) / (8.55 - WALK_END));
    screenGlow = 1.28 + u * 0.45;
    chinIntensity = 2.8 + u * 1.1;
    neckIntensity = 2.7 + u * 1.1;
    bayIntensity = 2.8 + u * 1.4;
    tailIntensity = 2.8 + u * 1.4;
    for (let i = 0; i < 6; i++) {
      capsuleGlows[i] = clamp01(u * 3 - i * 0.45) * 1.8;
    }
  } else if (t < EMP_BLAST_TIME) {
    const strobe = 0.72 + 0.28 * Math.sin(t * (16 + chargeLevel * 32));
    screenGlow = 1.65 + chargeLevel * 1.25 + pinch * 0.85;
    chinIntensity = (3.8 + chargeLevel * 3.2 + pinch * 2.4) * strobe;
    neckIntensity = (3.6 + chargeLevel * 3.0 + pinch * 2.0) * strobe;
    bayIntensity = (4.0 + chargeLevel * 2.8) * strobe;
    tailIntensity = (4.0 + chargeLevel * 2.6) * strobe;
    for (let i = 0; i < 6; i++) {
      const lvl = clamp01(chargeLevel * 6.4 - i);
      capsuleGlows[i] = lvl * (3.2 + chargeLevel * 2.2) * (0.82 + 0.18 * strobe);
    }
  } else {
    const cool = clamp01((t - EMP_BLAST_TIME) / 3.8);
    screenGlow = 1.08 + flashDecay * 2.4;
    chinIntensity = 2.35 + flashDecay * 5.2;
    neckIntensity = 2.35 + flashDecay * 4.5;
    bayIntensity = 2.45 + warmDecay * 3.4;
    tailIntensity = 2.45 + warmDecay * 3.2;
    for (let i = 0; i < 6; i++) {
      capsuleGlows[i] = Math.max(0, flashDecay * 4.5 - cool * 1.2);
    }
  }

  const studioChinLight = 0.15 + chargeLevel * 1.05 + pinch * 0.85 + flashDecay * 1.35;
  const flashIntensity = chargeLevel * 2.1 + pinch * 2.6 + flashDecay * 9.5;
  const warmIntensity = chargeLevel * 1.25 + warmDecay * 4.2;
  const bloomBoost = chargeLevel * 0.048 + pinch * 0.072 + flashDecay * 0.13;

  let radius1 = 0;
  let strength1 = 0;
  let radius2 = 0;
  let strength2 = 0;
  let chroma = 0;
  if (pinch > 0.005) chroma = pinch * 0.65;
  if (empAge >= 0 && empAge <= 2.25) {
    const p1 = clamp01(empAge / 1.75);
    const ease1 = 1 - Math.pow(1 - p1, 2.55);
    radius1 = 0.03 + ease1 * 1.58;
    strength1 = Math.sin(Math.min(1, p1 * 7.5) * Math.PI * 0.5) * Math.pow(1 - p1, 1.22);

    const p2 = clamp01((empAge - 0.26) / 1.75);
    const ease2 = 1 - Math.pow(1 - p2, 2.25);
    radius2 = 0.02 + ease2 * 1.46;
    strength2 = p2 > 0 ? Math.sin(Math.min(1, p2 * 6.5) * Math.PI * 0.5) * Math.pow(1 - p2, 1.32) * 0.78 : 0;

    chroma = Math.max(chroma, strength1 * 1.05 + strength2 * 0.55);
  }

  // 智能轻跟拍（起身微拉远展现高挑四足剪影 -> 行进平稳跟移 -> 锚定微推近 -> EMP 爆发拉远容纳完整扭曲波 + 微震）
  let zoomDelta = 0;
  if (t >= STAND_STEP_START && t < WALK_END) {
    const uStand = smootherstep((t - STAND_STEP_START) / 1.2);
    zoomDelta = 0.35 * uStand;
  } else if (t >= WALK_END && t < EMP_BLAST_TIME - 0.3) {
    const u = smootherstep((t - WALK_END) / 2.2);
    zoomDelta = 0.35 * (1 - u) - 0.42 * u;
  } else if (t >= EMP_BLAST_TIME - 0.3) {
    const widen = smootherstep((t - (EMP_BLAST_TIME - 0.3)) / 0.65);
    const relax = t > 13.0 ? smootherstep((t - 13.0) / 1.9) : 0;
    zoomDelta = -0.42 * (1 - widen) + 1.35 * widen * (1 - relax * 0.65);
  }

  let shakeX = 0;
  let shakeY = 0;
  if (empAge >= 0 && empAge < 0.42) {
    const sEnv = Math.exp(-empAge * 8.5);
    shakeX = Math.sin(empAge * 88) * 0.024 * sEnv;
    shakeY = Math.cos(empAge * 104) * 0.020 * sEnv;
  }

  let rotorAngle = t * 1.1;
  if (t > 8.55 && t < EMP_BLAST_TIME) {
    const dtC = t - 8.55;
    rotorAngle += dtC * dtC * 3.8;
  } else if (t >= EMP_BLAST_TIME) {
    rotorAngle += 2.2 * 2.2 * 3.8 + (t - EMP_BLAST_TIME) * 1.4;
  }

  return {
    clipId: 'emp',
    time: t,
    duration: clip.duration,
    phaseLabel,
    body: { x: bodyX, y: bodyY, z: bodyZ, pitch, yaw: 0, roll, velZ, crouch },
    footTargets,
    hipPitches,
    detach,
    hideDock: false,
    visuals: {
      screen: {
        mode: screenMode,
        progress: screenProgress,
        rotorAngle,
        chargeLevel,
        glitch,
        time: t,
      },
      screenGlow,
      chinIntensity,
      neckIntensity,
      bayIntensity,
      tailIntensity,
      capsuleGlows,
    },
    studio: { chinIntensity: studioChinLight, flashIntensity, warmIntensity, bloomBoost },
    empFx: { reticleAlpha, reticleLock, chargeLevel, pinch, empAge, arcIntensity },
    distortion: {
      pinch,
      radius1,
      strength1,
      width1: 0.068 + Math.min(0.036, empAge > 0 ? empAge * 0.022 : 0),
      radius2,
      strength2,
      width2: 0.056,
      chroma,
    },
    cameraGuide: { offsetZ: bodyZ, zoomDelta, shakeX, shakeY },
  };
}

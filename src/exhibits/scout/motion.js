import { SCOUT } from './specs.js';

const CLIPS = {
  scan: { id: 'scan', label: '雷达巡检', duration: 8.0, loop: true },
  walk: { id: 'walk', label: '四足行进', duration: 3.2, loop: true },
  stow: { id: 'stow', label: '雷达收纳', duration: 5.0, loop: false },
};

export function getClipMeta(clipId) {
  return CLIPS[clipId] || CLIPS.scan;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function baseFeet() {
  const out = {};
  for (const leg of SCOUT.legs) {
    out[leg.id] = [...leg.restFoot];
  }
  return out;
}

// 单一时间 seconds 确定性求值全部机械运动（零漂移、可任意拖动与精准复位）
export function evaluateAnimation(clipId, rawSeconds) {
  const meta = getClipMeta(clipId);
  const t = meta.loop
    ? ((rawSeconds % meta.duration) + meta.duration) % meta.duration
    : Math.max(0, Math.min(meta.duration, rawSeconds));

  const feet = baseFeet();
  let bodyPos = [0, 0, 0];
  let bodyRot = [0, 0, 0];
  let radarYaw = 0;
  let radarPitch = 0; // 相对原 FBX -14.8° 基准倾角的增量
  let eyeYaw = 0;
  let eyePitch = 0;
  let eyeIntensity = 1.65;
  let ledIntensity = 1.15;
  let phaseLabel = '静态参考';

  if (meta.id === 'scan') {
    const u = t / meta.duration;
    const p = u * Math.PI * 2;
    radarYaw = Math.sin(p) * 0.84; // ±48°
    radarPitch = Math.sin(p * 2) * 0.14;
    bodyPos = [0, Math.sin(p * 2) * 0.005, 0];
    bodyRot = [Math.sin(p * 2) * 0.022, Math.sin(p) * 0.08, Math.cos(p) * 0.014];
    eyeYaw = Math.sin(p + 0.35) * 0.10;
    eyePitch = Math.sin(p * 2) * 0.04;
    eyeIntensity = 1.65 + 0.55 * (0.5 + 0.5 * Math.sin(p * 4));
    ledIntensity = 1.15 + 0.20 * (0.5 + 0.5 * Math.sin(p * 2));

    if (radarYaw > 0.24) phaseLabel = '左向雷达扇扫';
    else if (radarYaw < -0.24) phaseLabel = '右向雷达扇扫';
    else phaseLabel = '中位态势感知';
  } else if (meta.id === 'walk') {
    // 四拍爬行步态（占空比 0.77，任意时刻至少 3 足稳固接地）
    const order = [
      { id: 'FL', offset: 0.0 },
      { id: 'RR', offset: 0.25 },
      { id: 'FR', offset: 0.5 },
      { id: 'RL', offset: 0.75 },
    ];
    const u = t / meta.duration;
    const strideZ = 0.040;
    const liftH = 0.040;
    const swingFrac = 0.23;

    let shiftX = 0;
    let shiftZ = 0;
    for (const item of order) {
      const localU = ((u - item.offset) % 1 + 1) % 1;
      const leg = SCOUT.legs.find(l => l.id === item.id);
      if (localU < swingFrac) {
        const s = localU / swingFrac;
        const zDelta = (smoothstep(0, 1, s) - 0.5) * strideZ;
        const yLift = Math.sin(s * Math.PI) * liftH;
        feet[item.id] = [leg.restFoot[0], yLift, leg.restFoot[2] + zDelta];
        shiftX -= leg.side * Math.sin(s * Math.PI) * 0.012;
        shiftZ -= (leg.isFront ? 1 : -1) * Math.sin(s * Math.PI) * 0.010;
      } else {
        const s = (localU - swingFrac) / (1 - swingFrac);
        const zDelta = (0.5 - s) * strideZ;
        feet[item.id] = [leg.restFoot[0], 0.0, leg.restFoot[2] + zDelta];
      }
    }

    const p = u * Math.PI * 2;
    bodyPos = [shiftX, -0.008 + Math.sin(p * 4) * 0.004, shiftZ];
    bodyRot = [Math.sin(p * 2) * 0.018, Math.sin(p) * 0.028, shiftX * 0.75];
    radarYaw = -bodyRot[1] * 1.4;
    radarPitch = 0.05;
    eyeIntensity = 1.9;
    phaseLabel = '四足稳态步进';
  } else if (meta.id === 'stow') {
    const down = smoothstep(0.15, 1.35, t);
    const up = smoothstep(3.55, 4.85, t);
    const fold = down * (1 - up);

    bodyPos = [0, -0.068 * fold, -0.010 * fold];
    bodyRot = [0.025 * fold, 0, 0];
    // 在原 -14.8° 基础前倾 +1.28 rad 折伏于顶甲上方，安全避让前端提手
    radarPitch = 1.28 * fold;
    radarYaw = 0;
    eyeIntensity = 1.65 - 1.25 * fold;
    ledIntensity = 1.15 - 0.85 * fold;

    if (fold < 0.05) phaseLabel = '展开就绪';
    else if (t < 1.4) phaseLabel = '降低重心并折收雷达';
    else if (t < 3.55) phaseLabel = '低姿潜伏收纳';
    else phaseLabel = '重展雷达并恢复立姿';
  }

  return {
    clipId: meta.id,
    time: t,
    phaseLabel,
    bodyPos,
    bodyRot,
    feet,
    radarYaw,
    radarPitch,
    eyeYaw,
    eyePitch,
    visuals: { eyeIntensity, ledIntensity },
  };
}

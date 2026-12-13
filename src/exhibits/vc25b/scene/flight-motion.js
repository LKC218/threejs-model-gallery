import { MathUtils } from 'three';
import { takeoffDuration, cycleDuration, flightPhases, rigPhases } from '../content/flight.js';

const ease = (t, a, b) => MathUtils.smoothstep(t, a, b);
const integral = (t, a, b) => {
  const u = MathUtils.clamp((t - a) / (b - a), 0, 1);
  return (b - a) * (u ** 3 - 0.5 * u ** 4) + Math.max(0, t - b);
};

// 演示秒数、隐藏机构行程及航迹均为展陈参数；取样只依赖绝对时间。
export function sampleFlight(seconds, mode = 'takeoff') {
  const bench = mode === 'gear';
  const t = MathUtils.clamp(seconds, 0, bench ? cycleDuration : takeoffDuration);
  const phases = bench ? rigPhases : flightPhases;
  const phase = phases.findLast(([start]) => t >= start)[1];
  if (bench) {
    const lowering = t >= 8;
    return { phase, pitch: 0, yaw: 0, bank: 0, distance: 0, altitude: 0, lateral: 0,
      tireTravel: 0, noseTravel: 0, unload: 1, noseUnload: 1, lowering,
      progress: lowering ? 1 - ease(t, 9, 15) : ease(t, 1, 7) };
  }
  const runwayDistance = s => 0.5 * 3.6 * Math.min(s, 12) ** 2 + 43.2 * Math.max(0, s - 12);
  const distance = runwayDistance(t);
  const vertical = 5.4 * integral(t, 12, 16);
  const lateral = 9 * integral(t, 23, 31);
  // 以路径导数定航向，滚转只出现在航向变化的过渡段。
  const yaw = Math.atan2(9 * ease(t, 23, 31), 43.2);
  const bank = 0.17 * Math.sin(Math.PI * MathUtils.clamp((t - 23) / 8, 0, 1)) ** 2;
  const pitch = MathUtils.degToRad(8 * ease(t, 9, 12.8) + 3 * ease(t, 12.8, 16) - 3.6 * ease(t, 20, 30));
  function rollingTravel(lift, stop) {
    const free = Math.max(0, t - lift);
    const coast = Math.min(free, stop);
    const speed = 3.6 * Math.min(12, lift);
    return runwayDistance(Math.min(t, lift)) + speed * (coast - coast * coast / (2 * stop));
  }
  return { phase, pitch, yaw, bank, distance, altitude: vertical, lateral,
    tireTravel: rollingTravel(12, 3.4), noseTravel: rollingTravel(9, 8),
    unload: ease(t, 12, 13.7), noseUnload: ease(t, 9, 10.6),
    progress: ease(t, 15, 23), lowering: false };
}

export function mechanismAt(progress, lowering, kind) {
  // 两个主轮架共用翼身交界处的空间，翼架先向机内收，放下时按相反次序让位。
  const start = kind === 'body' ? 0.47 : 0.20;
  const end = kind === 'wing' ? 0.61 : 0.84;
  const fold = ease(progress, start - (lowering ? 0.015 : 0), end - (lowering ? 0.015 : 0));
  const door = ease(progress, 0, 0.19) * (1 - ease(progress, 0.86, 1));
  return { fold, door, smallDoor: 1 - ease(progress, 0.86, 1) };
}

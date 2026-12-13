export const WALK_DURATION = 8;
const STRIDE = 0.36;
export const WALK_BEAT = 0.40;
export const WALK_START = 0.60;
const CYCLES = 4;
const TOTAL_BEATS = CYCLES * 4;
export const WALK_STOP = WALK_START + WALK_BEAT * TOTAL_BEATS;
// 左后、左前、右后、右前依次移足；数组下标沿用模型的近前、远前、近后、远后顺序。
const FOOT_BEATS = [1, 3, 0, 2];
const clamp = x => Math.max(0, Math.min(1, x));
const ease = x => x * x * (3 - 2 * x);

export function sampleWalk(seconds) {
  const beats = Math.max(0, Math.min(TOTAL_BEATS, (seconds - WALK_START) / WALK_BEAT));
  const cycle = Math.floor(beats / 4);
  const beatInCycle = beats - cycle * 4;
  const feet = FOOT_BEATS.map(offset => {
    const swing = clamp(beatInCycle - offset);
    // 提前提膝，后半拍伸足落地，起落两端速度都收回到零。
    const liftPhase = swing + 0.38 * swing * (1 - swing);
    const arc = Math.sin(Math.PI * liftPhase) ** 2;
    return { z: STRIDE * (cycle + ease(swing) - CYCLES), y: 0.14 * arc };
  });
  // 前后各一拍加减速，并以相同速度衔接中段匀速前送。
  const edge = Math.min(1, beats, TOTAL_BEATS - beats);
  const ramp = edge * edge * (2 - edge);
  const progress = beats < 1 ? ramp : beats > TOTAL_BEATS - 1 ? TOTAL_BEATS - ramp : beats;
  const weight = ease(clamp(seconds / WALK_START)) * ease(clamp((WALK_DURATION - seconds) / (WALK_DURATION - WALK_STOP)));
  const sway = Math.cos(Math.PI * (beats - 0.85) / 2);
  return {
    feet,
    z: STRIDE * (progress / 4 - CYCLES),
    x: -0.030 * weight * sway,
    y: weight * (0.148 - 0.021 * Math.cos(2 * Math.PI * beats)),
    pitch: weight * (0.024 + 0.006 * Math.sin(2 * Math.PI * beats)),
    phase: seconds < WALK_START ? '移重起步' : seconds < WALK_STOP ? '四足行进' : '收步站稳',
  };
}

export function sequenceTime(clip, seconds) {
  if (clip !== 'sequence') return { clip, seconds };
  return seconds < WALK_DURATION
    ? { clip: 'walk', seconds }
    : { clip: 'salvo', seconds: seconds - WALK_DURATION };
}

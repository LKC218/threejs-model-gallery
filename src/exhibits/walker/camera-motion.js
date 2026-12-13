import { CubicInterpolant, ZeroSlopeEnding } from 'three';
import { sequenceTime, WALK_STOP, WALK_DURATION } from './walk.js';

// 25 秒「全程火力演练」一镜到底运镜关键帧：[时刻, eyeX, eyeY, eyeZ, targetX, targetY, targetZ]
// 起止精确锁回参考图同款主机位，中间依次覆盖沉腰部署、翼舱近景开舱、低仰角导弹齐射爬升与收舱回位
const SALVO_FRAMES = [
  [0.0, 6.02, 5.92, 4.88, -0.20, 1.12, -0.02],   // 参考图定场起幅
  [1.4, 6.02, 5.92, 4.88, -0.20, 1.12, -0.02],   // 定格致敬 1.4s
  [4.0, 4.45, 3.85, 5.85, -0.10, 1.18, +0.10],   // 压低推进至左前 3/4 视点
  [7.0, 2.35, 1.85, 6.75, +0.02, 1.18, +0.20],   // 绕至前侧低机位看沉腰驻锄部署
  [10.2, 3.40, 2.75, 4.35, +0.58, 1.92, +0.25],  // 近侧翼舱特写：上仰脱锁与双瓣外翻开舱
  [12.0, 3.85, 1.80, 7.15, -0.25, 2.02, +0.85],  // 拉至低仰角英雄机位（上方留足天空看弹道）
  [16.2, 4.75, 2.08, 7.45, -0.35, 2.35, +0.95],  // 轻微随动上拉接住齐射火药烟弧与爬升轨迹
  [19.5, 5.40, 3.70, 5.80, -0.15, 1.45, +0.20],  // 收舱排烟，准备回升
  [23.6, 6.02, 5.92, 4.88, -0.20, 1.12, -0.02],  // 精准回落参考图机位
  [25.0, 6.02, 5.92, 4.88, -0.20, 1.12, -0.02],  // 无缝闭合定格 1.4s
];

const salvoTrack = new CubicInterpolant(
  SALVO_FRAMES.map(f => f[0]),
  SALVO_FRAMES.flatMap(f => f.slice(1)),
  6,
);
salvoTrack.settings = { endingStart: ZeroSlopeEnding, endingEnd: ZeroSlopeEnding };

export function sampleSalvoCamera(seconds) {
  const t = Math.max(0, Math.min(25.0, seconds));
  const v = salvoTrack.evaluate(t);
  return {
    eye: [v[0], v[1], v[2]],
    target: [v[3], v[4], v[5]],
  };
}

export function sampleTourCamera(clip, seconds) {
  const local = sequenceTime(clip, seconds);
  if (local.clip !== 'walk') return sampleSalvoCamera(local.seconds);

  // 低机位斜侧跟拍，地面刻线保留前进参照；最后一秒平滑接到原分镜首帧。
  const progress = Math.max(0, Math.min(1, local.seconds / WALK_STOP));
  const follow = progress * progress * (3 - 2 * progress);
  const eye = [10.45 - 0.55 * follow, 2.15 + 0.35 * follow, 4.05 + 1.50 * follow];
  const target = [0, 1.10, -1.15 + 1.07 * follow];
  const end = Math.max(0, Math.min(1, (local.seconds - WALK_STOP) / (WALK_DURATION - WALK_STOP)));
  const mix = end * end * (3 - 2 * end);
  const hero = SALVO_FRAMES[0];
  return {
    eye: eye.map((v, i) => v + (hero[i + 1] - v) * mix),
    target: target.map((v, i) => v + (hero[i + 4] - v) * mix),
  };
}

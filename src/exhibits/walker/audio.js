import { scores } from './sound-score.js';
import { createNoiseBuffer, createSoundStage } from './walk-foley.js';

const LOOKAHEAD = 0.14;
const FADE = 0.015;
export const OUTPUT_GAIN = 0.94;

function playEvent(stage, event, at, locate) {
  if (event.leg !== undefined) stage.foot(event, at, locate(event));
  else stage.mechanism(event, at);
}

// 试听和实际展台共用声部与事件表，离线渲染只替换音频时钟。
export function renderSoundtrack(ctx, clip, locate) {
  const score = scores[clip];
  const output = ctx.createGain();
  output.gain.value = OUTPUT_GAIN;
  output.connect(ctx.destination);
  const stage = createSoundStage(ctx, output, createNoiseBuffer(ctx));
  stage.motor(score.motor, 0, 0, score.motor.at(-1)[0]);
  for (const event of score.events) playEvent(stage, event, event.time, locate);
}

export function createWalkerAudio(locate) {
  let ctx, noise, active, timer;
  let muted = false;
  let lastClip, lastTime = 0, playing = false;
  let scheduled = 0;

  function stopAll() {
    clearInterval(timer);
    timer = undefined;
    if (!active) return;
    const { stage, output } = active;
    active = null;
    const now = ctx.currentTime;
    output.gain.cancelAndHoldAtTime(now);
    output.gain.linearRampToValueAtTime(0, now + FADE);
    stage.stop(now + FADE);
    setTimeout(() => output.disconnect(), 40);
  }

  function pump() {
    if (!active || ctx.state !== 'running') return;
    const { score, origin, stage } = active;
    const now = ctx.currentTime;
    while (active.index < score.events.length) {
      const event = score.events[active.index];
      const at = origin + event.time;
      if (at > now + LOOKAHEAD) break;
      active.index++;
      // 背景恢复或主线程停顿后略过过时的瞬态，避免积压事件一起响。
      if (at < now - 0.025) continue;
      playEvent(stage, event, Math.max(now, at), locate);
      scheduled++;
    }
  }

  function begin(clip, t) {
    stopAll();
    const now = ctx.currentTime;
    const score = scores[clip];
    const output = ctx.createGain();
    output.gain.setValueAtTime(0, now);
    output.gain.linearRampToValueAtTime(OUTPUT_GAIN, now + FADE);
    output.connect(ctx.destination);
    const stage = createSoundStage(ctx, output, noise);
    const first = score.events.findIndex(event => event.time >= t - 1e-6);
    active = { clip, origin: now - t, index: first < 0 ? score.events.length : first, output, score, stage };
    stage.motor(score.motor, t, now, score.motor.at(-1)[0]);
    // 从中途恢复时只接续仍在运动的机构与气流。
    for (const e of score.events) {
      const remaining = e.time + (e.length || 0) - t;
      if (['load', 'unload', 'vent'].includes(e.kind) && e.time < t - 1e-6 && remaining > 0.15) {
        stage.mechanism({ ...e, length: remaining }, now);
      }
    }
    pump();
    timer = setInterval(pump, 35);
  }

  function update(clip, time, isPlaying) {
    const wrapped = lastClip === clip && time < lastTime - 0.001;
    lastClip = clip;
    lastTime = time;
    playing = isPlaying;
    if (!ctx || ctx.state !== 'running' || !playing || muted || !scores[clip] || document.hidden) {
      if (active) stopAll();
      return;
    }
    if (!active || active.clip !== clip || wrapped || Math.abs(ctx.currentTime - active.origin - time) > 0.09) begin(clip, time);
    else pump();
  }

  return {
    async unlock() {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return false;
      if (!ctx) {
        ctx = new Audio({ latencyHint: 'interactive' });
        noise = createNoiseBuffer(ctx);
      }
      try {
        if (ctx.state !== 'running') await ctx.resume();
      } catch { return false; }
      update(lastClip, lastTime, playing);
      return ctx.state === 'running';
    },
    isUnlocked: () => ctx?.state === 'running',
    isMuted: () => muted,
    setMuted(value) {
      muted = Boolean(value);
      update(lastClip, lastTime, playing);
    },
    stopAll() { playing = false; stopAll(); },
    update,
    stats: () => ({ scheduled, activeSources: active?.stage.count() ?? 0, timers: Number(timer !== undefined) }),
  };
}

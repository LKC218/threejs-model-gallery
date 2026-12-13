import { STEP_EVENTS, WALK_LOOP_EVENTS, EMP_BLAST_TIME } from './motion.js';

// 纯代码 WebAudio 程序化机械与 EMP 电磁脉冲音效合成器（零外部音频资产，离线单文件同样可发声）
export function createStriderAudio() {
  let ctx = null;
  let noiseBuf = null;
  let master = null;
  let enabled = true;

  function ensureContext() {
    if (!enabled || typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      ctx = new AudioCtx();
      master = ctx.createGain();
      master.gain.value = 0.42;
      master.connect(ctx.destination);

      // 预生成 1.5s 白噪声缓冲，供液压泄气与电弧高频爆裂复用
      const len = Math.floor(ctx.sampleRate * 1.5);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playClick(freq = 980, dur = 0.055, vol = 0.22) {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.28, now + dur);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  function playFootstep(heavy = true) {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime;
    // 沉稳重型橡胶足垫低频闷响
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(heavy ? 76 : 92, now);
    osc.frequency.exponentialRampToValueAtTime(heavy ? 32 : 44, now + 0.14);
    g.gain.setValueAtTime(heavy ? 0.30 : 0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.17);

    // 细微机械减震高频嗒声
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    const filt = ac.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = heavy ? 580 : 760;
    filt.Q.value = 2.2;
    const ng = ac.createGain();
    ng.gain.setValueAtTime(heavy ? 0.08 : 0.05, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    src.connect(filt).connect(ng).connect(master);
    src.start(now);
    src.stop(now + 0.075);
  }

  function playHydraulicRise() {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime;
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    const filt = ac.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(320, now);
    filt.frequency.exponentialRampToValueAtTime(980, now + 0.95);
    filt.Q.value = 3.0;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.15);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
    src.connect(filt).connect(g).connect(master);
    src.start(now);
    src.stop(now + 1.1);
  }

  function playHydraulicCrouch() {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime;
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    const filt = ac.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(920, now);
    filt.frequency.exponentialRampToValueAtTime(280, now + 1.05);
    filt.Q.value = 3.2;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.15);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
    src.connect(filt).connect(g).connect(master);
    src.start(now);
    src.stop(now + 1.2);
  }

  function playChargeRise() {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime;
    // 双失谐锯齿/正弦电容升频充能嗡鸣（持续 1.9s -> 8.9s 处进入真空断层！）
    for (const [type, f0, f1, vol] of [
      ['sine', 85, 520, 0.22],
      ['sawtooth', 128, 780, 0.07],
    ]) {
      const osc = ac.createOscillator();
      const filt = ac.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(380, now);
      filt.frequency.exponentialRampToValueAtTime(2400, now + 1.85);
      const g = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f1, now + 1.88);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(vol, now + 1.65);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.92);
      osc.connect(filt).connect(g).connect(master);
      osc.start(now);
      osc.stop(now + 1.95);
    }
  }

  function playVacuumPinch() {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime;
    // 爆发前 0.28s 向心真空内吸断层（反向包络 + 低频骤降）
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.26);
    g.gain.setValueAtTime(0.02, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.20);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  function playEmpBlast() {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime;

    // 1. 极具冲击力的超低频空间震荡 Sub-Boom（125Hz -> 24Hz）
    const sub = ac.createOscillator();
    const subG = ac.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(125, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 1.15);
    subG.gain.setValueAtTime(0.68, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 1.45);
    sub.connect(subG).connect(master);
    sub.start(now);
    sub.stop(now + 1.5);

    // 2. 金属共鸣电磁扫频波（模拟空间电磁脉冲撕裂感）
    const wave = ac.createOscillator();
    const wf = ac.createBiquadFilter();
    wf.type = 'bandpass';
    wf.frequency.setValueAtTime(1800, now);
    wf.frequency.exponentialRampToValueAtTime(140, now + 1.25);
    wf.Q.value = 4.5;
    const wg = ac.createGain();
    wave.type = 'sawtooth';
    wave.frequency.setValueAtTime(340, now);
    wave.frequency.exponentialRampToValueAtTime(48, now + 1.1);
    wg.gain.setValueAtTime(0.28, now);
    wg.gain.exponentialRampToValueAtTime(0.001, now + 1.3);
    wave.connect(wf).connect(wg).connect(master);
    wave.start(now);
    wave.stop(now + 1.35);

    // 3. 高压电离爆裂尾音
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    const nf = ac.createBiquadFilter();
    nf.type = 'highpass';
    nf.frequency.setValueAtTime(1400, now);
    nf.frequency.exponentialRampToValueAtTime(420, now + 0.9);
    const ng = ac.createGain();
    ng.gain.setValueAtTime(0.32, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
    src.connect(nf).connect(ng).connect(master);
    src.start(now);
    src.stop(now + 1.1);
  }

  function crossed(prevT, curT, targetT) {
    return prevT < targetT && curT >= targetT;
  }

  function updatePlayback(clipId, prevT, curT) {
    if (!enabled) return;
    if (clipId === 'walk') {
      const wrapped = curT < prevT;
      if (!wrapped && curT - prevT > 0.35) return;
      for (const ev of WALK_LOOP_EVENTS) {
        if ((!wrapped && crossed(prevT, curT, ev.time)) || (wrapped && (ev.time >= prevT || ev.time <= curT))) {
          playFootstep(true);
        }
      }
      return;
    }
    if (clipId !== 'emp' || curT <= prevT || curT - prevT > 0.35) return;
    if (crossed(prevT, curT, 0.14)) playClick(1120, 0.05, 0.22);
    if (crossed(prevT, curT, 0.30)) playClick(780, 0.065, 0.20);
    if (crossed(prevT, curT, 1.12)) playHydraulicRise();
    for (const ev of STEP_EVENTS) {
      if (crossed(prevT, curT, ev.time)) playFootstep(ev.heavy);
    }
    if (crossed(prevT, curT, 7.05)) playHydraulicCrouch();
    if (crossed(prevT, curT, 8.26)) playClick(320, 0.11, 0.28);
    if (crossed(prevT, curT, 8.58)) playChargeRise();
    if (crossed(prevT, curT, EMP_BLAST_TIME - 0.31)) playVacuumPinch();
    if (crossed(prevT, curT, EMP_BLAST_TIME)) playEmpBlast();
  }

  return {
    setEnabled(flag) {
      enabled = Boolean(flag);
      if (master && ctx) master.gain.value = enabled ? 0.42 : 0.0;
    },
    isEnabled() {
      return enabled;
    },
    unlock() {
      ensureContext();
    },
    updatePlayback,
  };
}

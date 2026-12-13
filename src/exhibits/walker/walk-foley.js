// 两组试听共用动作事件，差异来自材料共振、负载与地台反射。
const voices = {
  industrial: { pad: 97, ring: 0.072, mass: 0.58, latch: 0.18, drive: 0.15, room: 0.11 },
  cinematic: { pad: 71, ring: 0.135, mass: 0.92, latch: 0.11, drive: 0.19, room: 0.24 },
};

export function createNoiseBuffer(ctx) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  let seed = 350;
  for (let i = 0; i < samples.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    samples[i] = seed / 2147483648 - 1;
  }
  return buffer;
}

export function createSoundStage(ctx, output, noise, style = 'industrial') {
  const sources = new Set();
  function track(source) {
    sources.add(source);
    source.onended = () => {
      sources.delete(source);
      source.disconnect();
    };
    return source;
  }
  const voice = voices[style];
  const floor = ctx.createGain();
  floor.connect(output);
  for (const [delay, level, cutoff] of [[0.036, 1, 1600], [0.073, 0.42, 1060]]) {
    const echo = ctx.createDelay();
    echo.delayTime.value = delay;
    const filter = ctx.createBiquadFilter();
    filter.frequency.value = cutoff;
    const gain = ctx.createGain();
    gain.gain.value = voice.room * level;
    floor.connect(echo).connect(filter).connect(gain).connect(output);
  }

  function pulse(at, length, attack, volume, output) {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.00001, at + length);
    gain.connect(output);
    return gain;
  }

  function tone(at, length, attack, from, to, level, output, type = 'sine') {
    const source = track(ctx.createOscillator());
    source.type = type;
    source.frequency.setValueAtTime(from, at);
    source.frequency.exponentialRampToValueAtTime(to, at + length * 0.7);
    source.connect(pulse(at, length, attack, level, output));
    source.start(at);
    source.stop(at + length);
  }

  function texture(at, length, attack, high, low, level, output, offset) {
    const source = track(ctx.createBufferSource());
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.82;
    filter.frequency.setValueAtTime(high, at);
    filter.frequency.exponentialRampToValueAtTime(low, at + length);
    source.connect(filter).connect(pulse(at, length, attack, level, output));
    source.loop = true;
    source.start(at, offset, length);
  }

  function motor(points, offset, start, duration) {
    // 从当前负载插值进入，拖动后重新播放也能接上电机声。
    const next = points.findIndex(([t]) => t > offset);
    if (next < 0) return;
    const [t0, f0, g0] = points[Math.max(0, next - 1)];
    const [t1, f1, g1] = points[next];
    const ratio = (offset - t0) / (t1 - t0 || 1);
    const curve = [[offset, f0 + (f1 - f0) * ratio, g0 + (g1 - g0) * ratio], ...points.slice(next)];
    for (const [harmonic, level] of [[1, 0.42], [2.03, 0.19], [5.91, 0.055]]) {
      const source = track(ctx.createOscillator());
      const gain = ctx.createGain();
      for (const [t, hz, load] of curve) {
        source.frequency.linearRampToValueAtTime(hz * harmonic, start + t - offset);
        gain.gain.linearRampToValueAtTime(load * voice.drive * level, start + t - offset);
      }
      source.connect(gain).connect(output);
      source.start(start);
      source.stop(start + duration - offset);
    }
  }

  function foot(event, at, { pan, near }) {
    const { kind, leg, index, last } = event;
    const side = ctx.createStereoPanner();
    side.pan.value = pan;
    const distance = ctx.createGain();
    distance.gain.value = near ? 1 : 0.77;
    const air = ctx.createBiquadFilter();
    air.frequency.value = near ? 5600 : 3200;
    distance.connect(air).connect(side).connect(floor);
    const scale = [1.03, 1.065, 0.94, 0.975][leg];
    const offset = ((37 * index) % 71) / 100;
    const weight = (near ? 1 : 0.86) * (last ? 1.10 : 1);
    // 抬脚时的细伺服与足垫剥离声先于接触，低频承重始终居中。
    if (kind === 'lift') {
      tone(at + 0.012, 0.135, 0.045, 167 * scale, 273 * scale, 0.035, distance, 'triangle');
      texture(at + 0.012, 0.105, 0.02, 1200, 560, 0.085, distance, offset);
      return;
    }
    tone(at, voice.ring * 2.2, 0.006, voice.pad * 1.58, voice.pad * 0.68, voice.mass * weight, floor);
    texture(at, 0.10, 0.004, 1250, 390, 0.62 * weight, distance, offset);
    const latch = at + 0.025 + leg * 0.0015;
    texture(latch, 0.054, 0.0014, 3100, 1400, voice.latch * 2.6, distance, offset + 0.08);
    for (const [hz, level, decay] of [[392, 0.78, 1.1], [741, 0.52, 0.9], [1389, 0.27, 0.75]]) {
      tone(latch, voice.ring * decay, 0.002, hz * scale, hz * scale * 0.97, voice.latch * level, distance);
    }
  }

  function mechanism(event, at) {
    const { kind, length = 0.22, pan = 0 } = event;
    const position = ctx.createStereoPanner();
    position.pan.value = pan;
    position.connect(floor);
    if (kind === 'latch') {
      texture(at, 0.065, 0.002, 2700, 1050, 0.52, position, 0.25);
      tone(at + 0.009, 0.13, 0.004, 440, 373, 0.18, position);
    } else if (kind === 'accent') {
      tone(at, 0.32, 0.008, 147, 43, 0.58, floor);
      tone(at + 0.016, 0.16, 0.002, 534, 219, 0.16, position, 'triangle');
      texture(at, 0.24, 0.005, 2020, 390, 0.88, position, 0.21);
    } else if (kind === 'vent') {
      texture(at, length, 0.12, 1750, 600, 0.75, position, 0.06);
    } else {
      const rising = kind === 'load';
      tone(at, length, Math.min(0.10, length / 3), rising ? 118 : 170, rising ? 197 : 85, 0.16, position, 'triangle');
      texture(at, length, 0.07, rising ? 630 : 1200, rising ? 1450 : 440, 0.38, position, 0.18);
    }
  }
  return {
    motor, foot, mechanism,
    count: () => sources.size,
    stop(time) {
      for (const source of sources) source.stop(time);
    },
  };
}

export const walkMotor = [[0, 49, 0], [0.60, 69, 0.9], [1.2, 72, 1], [6.60, 73, 1], [7.18, 62, 0.7], [7.82, 51, 0.45], [8, 50, 0]];

export function renderWalkStudy(ctx, style, contacts, duration) {
  const stage = createSoundStage(ctx, ctx.destination, createNoiseBuffer(ctx), style);
  stage.motor(walkMotor, 0, 0, duration);
  for (const [index, contact] of contacts.entries()) {
    for (const kind of ['lift', 'land']) {
      stage.foot({ ...contact, kind, index, last: index === contacts.length - 1 }, contact[kind], contact);
    }
  }
}

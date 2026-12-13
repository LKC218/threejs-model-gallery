import { sampleWalk, WALK_BEAT, WALK_START, WALK_STOP, WALK_DURATION } from './walk.js';
import { walkMotor } from './walk-foley.js';
import { LAUNCH_SCHEDULES } from './fx.js';

const cue = (time, kind, length, pan = 0) => ({ time, kind, length, pan });
const steps = Math.round((WALK_STOP - WALK_START) / WALK_BEAT);
const walk = [];
for (let index = 0; index < steps; index++) {
  const time = WALK_START + index * WALK_BEAT;
  const leg = sampleWalk(time + WALK_BEAT / 2).feet.findIndex(foot => foot.y > 0.01);
  const foot = { leg, index, last: index === steps - 1 };
  walk.push({ ...foot, kind: 'lift', time }, { ...foot, kind: 'land', time: WALK_START + (index + 1) * WALK_BEAT });
}
const accents = clip => LAUNCH_SCHEDULES[clip].map(ev => cue(ev.t, 'accent', 0.32, ev.pod ? -0.23 : 0.23));
const salvo = [
  cue(1.6, 'load', 0.65), cue(3.6, 'load', 2.8), cue(6.6, 'latch'),
  cue(7.6, 'load', 2.2), cue(9.6, 'unload', 1.2), cue(10.8, 'latch'),
  ...accents('salvo'), cue(15, 'vent', 3.9), cue(19.6, 'unload', 1), cue(20.6, 'latch'),
  cue(20.7, 'unload', 2.45), cue(23.4, 'latch'),
];
const salvoMotor = [[0, 50, 0.36], [3.6, 54, 0.6], [6.6, 72, 1], [10.8, 60, 0.7],
  [12.1, 59, 0.36], [15.1, 63, 0.42], [19.5, 67, 0.82], [23.4, 50, 0.36], [25, 49, 0]];
export const scores = {
  walk: { events: walk, motor: walkMotor },
  salvo: { events: salvo, motor: salvoMotor },
  sequence: {
    events: [...walk, ...salvo.map(e => ({ ...e, time: e.time + WALK_DURATION }))],
    motor: [...walkMotor.slice(0, -1), ...salvoMotor.map(([t, f, g]) => [t + WALK_DURATION, f, g])],
  },
  deploy: {
    events: [cue(0.3, 'load', 1.5), cue(2.4, 'unload', 0.9), cue(3.3, 'latch'), cue(4.9, 'unload', 0.8), cue(5.7, 'latch'), cue(6.2, 'unload', 1.5)],
    motor: [[0, 50, 0.25], [2.4, 70, 1], [5.7, 63, 0.65], [8, 49, 0]],
  },
  fire: {
    events: [cue(0, 'load', 0.4), cue(0.4, 'latch'), ...accents('fire'), cue(4.1, 'vent', 1.8), cue(7, 'unload', 0.8), cue(7.8, 'latch')],
    motor: [[0, 54, 0.4], [0.8, 68, 0.7], [3.7, 61, 0.38], [6.8, 59, 0.65], [8, 49, 0]],
  },
  stance: { events: [cue(0.25, 'load', 1.2), cue(2.25, 'unload', 1.35)], motor: [[0, 49, 0.2], [1.6, 67, 1], [4, 49, 0.2]] },
  idle: { events: [cue(1.2, 'vent', 0.75)], motor: [[0, 49, 0.28], [3, 53, 0.55], [6, 49, 0.28]] },
};

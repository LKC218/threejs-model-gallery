import test from 'node:test';
import assert from 'node:assert/strict';
import { scores } from '../../src/exhibits/walker/sound-score.js';
import { sampleWalk, WALK_DURATION } from '../../src/exhibits/walker/walk.js';
import { CLIPS } from '../../src/exhibits/walker/motion.js';

test('甲版音轨覆盖全部动态片段，完整流程与独立片段按同一时刻发声', () => {
  for (const [clip, info] of Object.entries(CLIPS)) {
    if (clip === 'static') { assert.equal(scores[clip], undefined); continue; }
    const { motor, events } = scores[clip];
    assert.equal(motor[0][0], 0);
    assert.equal(motor.at(-1)[0], info.duration);
    assert.ok(motor.slice(1).every(([t], i) => t > motor[i][0]));
    assert.ok(events.every((e, i) => e.time >= (events[i - 1]?.time ?? 0) && e.time < info.duration));
  }
  const all = scores.sequence.events;
  assert.deepEqual(all.filter(e => e.time < WALK_DURATION), scores.walk.events);
  assert.deepEqual(all.filter(e => e.time >= WALK_DURATION), scores.salvo.events.map(e => ({ ...e, time: e.time + WALK_DURATION })));
});

test('十六次落脚重音贴合足垫由空中转入支撑的帧', () => {
  const contacts = scores.walk.events.filter(e => e.kind === 'land');
  assert.equal(contacts.length, 16);
  contacts.forEach(({ time, leg }, i) => {
    assert.ok(Math.abs(time - (1 + 0.4 * i)) < 1e-8);
    assert.ok(sampleWalk(time - 1 / 30).feet[leg].y > 0.0001);
    assert.ok(sampleWalk(time).feet[leg].y < 1e-8);
    assert.ok(sampleWalk(time + 1 / 30).feet[leg].y < 1e-8);
  });
});

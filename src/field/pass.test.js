import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LENGTH, LIMIT, STEP, SWATH, advance, applyStrip, comparison,
  newAssistedPass, newPass, sendGust, stats, steerInput,
} from './pass.js';

function start(pass = newPass()) {
  assert.equal(pass.phase, 'ready');
  pass.phase = 'flying';
  return pass;
}
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
function fly(pass, seconds, steering = 0) {
  for (let i = 0; i < Math.round(seconds / STEP); i++) advance(pass, steering);
}

test('short taps register between frames, held keys release and pauses clear input', () => {
  const input = steerInput();
  input.press(1, -1);
  input.release(1);
  assert.equal(input.step(), -1);
  for (let i = 0; i < 10; i++) input.step();
  assert.equal(input.step(), 0);
  input.press('KeyD', 1);
  for (let i = 0; i < 50; i++) assert.equal(input.step(), 1);
  input.release('KeyD');
  assert.equal(input.step(), 0);
  input.press(2, -1);
  input.clear();
  assert.equal(input.step(), 0);
});

test('only a finished manual flight unlocks assistance, and neither ghost unlocks a report', () => {
  const pass = start(newPass(true));
  assert.equal(pass.assist, false);
  assert.throws(() => { pass.assist = true; }, TypeError);
  fly(pass, 23);
  assert.equal(comparison(pass), null);
  assert.throws(() => newAssistedPass(pass.recording));
  assert.throws(() => newAssistedPass({ pilot: pass.pilot, frames: [] }));
  fly(pass, 1);
  assert.equal(pass.phase, 'finished');
  assert.equal(comparison(pass), null);
  assert.ok(Object.isFrozen(pass.recording));
  assert.ok(Object.isFrozen(pass.recording.pilot));
  assert.ok(Object.isFrozen(pass.recording.frames[0]));
  assert.throws(() => newAssistedPass({ ...pass.recording }));
  assert.deepEqual(pass.recording.pilot.track, pass.pilot.track);
  const assisted = start(newAssistedPass(pass.recording));
  assert.equal(assisted.assist, true);
  fly(assisted, 23);
  assert.equal(comparison(assisted), null);
  assert.equal(newPass().assist, false);
});

test('the same crosswind pass has less drift and better coverage with assistance', () => {
  const pass = start();
  fly(pass, 24);
  const replay = start(newAssistedPass(pass.recording));
  fly(replay, 24);
  const { manual, assisted } = comparison(replay);
  assert.ok(manual.drift > 1 && assisted.drift < manual.drift / 2);
  assert.ok(assisted.coverage > manual.coverage && assisted.coverage <= 100);
  assert.ok(assisted.outside < manual.outside);
  assert.equal(pass.distance, LENGTH);
  near(pass.remaining, 0);
  for (const craft of [pass.pilot, replay.pilot]) {
    near(craft.covered + craft.offTarget, LENGTH * SWATH);
    assert.equal(craft.track.at(-1).d, LENGTH);
  }
});

test('both ghosts match the corresponding real aircraft at every step under matching steering', () => {
  const manual = start();
  const samples = [];
  const pose = ({ x, velocity, bank }) => [x, velocity, bank];
  for (let step = 0; step < 2400 && manual.phase === 'flying'; step++) {
    if (step === 35 || step === 300) sendGust(manual);
    if (step === 130) manual.cruise = 8;
    if (step === 380) manual.cruise = 4;
    manual.spray = step < 110 || step >= 190;
    const steering = Math.sin(0.035 * step);
    advance(manual, steering);
    samples.push({
      steering, pilot: pose(manual.pilot), ghost: pose(manual.ghost),
      conditions: [manual.distance, manual.speed, manual.cruise, manual.wind,
        manual.gustTime, manual.spray, manual.remaining],
    });
  }
  const second = start(newAssistedPass(manual.recording));
  const beforeGust = second.gustTime;
  sendGust(second);
  assert.equal(second.gustTime, beforeGust);
  for (const sample of samples) {
    advance(second, sample.steering);
    assert.deepEqual(pose(second.ghost), sample.pilot);
    assert.deepEqual(pose(second.pilot), sample.ghost);
    assert.deepEqual([second.distance, second.speed, second.cruise, second.wind,
      second.gustTime, second.spray, second.remaining], sample.conditions);
  }
  assert.equal(second.phase, 'finished');
});

test('an assisted retry keeps the original manual result and scores fresh steering even if worse', () => {
  const first = start();
  fly(first, 24);
  const manual = stats(first.pilot, LENGTH);
  const attempt = start(newAssistedPass(first.recording));
  fly(attempt, 4, -1);
  assert.equal(comparison(attempt), null);
  const retry = start(newAssistedPass(attempt.recording));
  assert.equal(retry.recording, first.recording);
  assert.equal(retry.distance, 0);
  assert.equal(retry.pilot.covered, 0);
  fly(retry, 24, 1);
  const assisted = stats(retry.pilot, LENGTH);
  assert.ok(assisted.coverage < manual.coverage);
  assert.deepEqual(comparison(retry), { manual, assisted });
  assert.deepEqual(stats(first.recording.pilot, LENGTH), manual);
});

test('gusts follow the prevailing wind, cannot stack and fade after two seconds', () => {
  for (const wait of [0, 5]) {
    const pass = start(), calm = start();
    fly(pass, wait);
    const direction = Math.sign(pass.wind);
    sendGust(pass);
    fly(pass, 1);
    fly(calm, wait + 1);
    near(pass.wind - calm.wind, direction * 5.5);
    sendGust(pass);
    near(pass.gustTime, wait);
    fly(pass, 1);
    fly(calm, 1);
    near(pass.wind, calm.wind);
    assert.ok((pass.pilot.x - calm.pilot.x) * direction > 0);
  }
});

test('steering works in both modes and reversing releases the field boundary', () => {
  const pass = start();
  fly(pass, 6, 1);
  assert.equal(pass.pilot.x, LIMIT);
  assert.equal(pass.pilot.velocity, 0);
  assert.ok(pass.ghost.x > 0 && pass.ghost.x < LIMIT);
  fly(pass, 7, -1);
  assert.equal(pass.pilot.x, -LIMIT);
  assert.ok(pass.ghost.x < 0 && pass.ghost.x > -LIMIT);
});

test('strip overlap accounts for spray drift, a complete miss and a skipped strip', () => {
  const craft = newPass().pilot;
  assert.deepEqual(stats(craft, 0), { coverage: 0, drift: 0, outside: 0 });
  craft.x = -1;
  near(applyStrip(craft, 10, 5, true), -0.7);
  near(craft.covered, 43);
  near(craft.offTarget, 7);
  craft.x = SWATH + 1;
  applyStrip(craft, 2, 0, true);
  applyStrip(craft, 8, 0, false);
  const result = stats(craft, 20);
  near(result.coverage, 43);
  near(result.outside, 17);
  near(result.drift, 3.5);
});

test('speed ramps up while spray is off, saving the skipped distance in the tank', () => {
  const pass = start();
  pass.cruise = 7;
  pass.spray = false;
  advance(pass, 0);
  assert.ok(pass.speed > 5 && pass.speed < 7);
  fly(pass, 3);
  const skipped = pass.distance;
  assert.ok(skipped > 15);
  assert.equal(pass.remaining, 1);
  pass.spray = true;
  advance(pass, 0);
  assert.equal(pass.pilot.track.at(-1).spray, true);
  fly(pass, 20);
  assert.equal(pass.phase, 'finished');
  assert.ok(pass.time < 24);
  near(pass.remaining, skipped / LENGTH);
  near(pass.pilot.covered + pass.pilot.offTarget, (LENGTH - skipped) * SWATH);
});

test('waiting, paused and finished passes ignore control and gust inputs', () => {
  const pass = newPass();
  for (const phase of ['ready', 'paused', 'finished']) {
    pass.phase = phase;
    const before = structuredClone(pass);
    sendGust(pass);
    advance(pass, 1);
    assert.deepEqual(pass, before);
  }
});

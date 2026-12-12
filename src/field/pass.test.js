import test from 'node:test';
import assert from 'node:assert/strict';
import { LENGTH, LIMIT, STEP, SWATH, advance, applyStrip, newPass, sendGust, stats, steerInput } from './pass.js';

const start = (assist = false) => ({ ...newPass(assist), phase: 'flying' });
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

test('the same crosswind pass has less drift and better coverage with assistance', () => {
  const pass = start();
  fly(pass, 24);
  assert.equal(pass.phase, 'finished');
  const manual = stats(pass.manual, LENGTH);
  const assisted = stats(pass.assisted, LENGTH);
  assert.ok(manual.drift > 1 && assisted.drift < manual.drift / 2);
  assert.ok(assisted.coverage > manual.coverage && assisted.coverage <= 100);
  assert.ok(assisted.outside < manual.outside);
  assert.equal(pass.distance, LENGTH);
  near(pass.remaining, 0);
  for (const craft of [pass.manual, pass.assisted]) {
    near(craft.covered + craft.offTarget, LENGTH * SWATH);
    assert.equal(craft.track.at(-1).d, LENGTH);
  }
});

test('both comparison flights replay the same inputs even when the pilot switches modes', () => {
  const manual = start(), assisted = start(true), mixed = start();
  for (const pass of [manual, assisted, mixed]) {
    fly(pass, 2, -0.35);
    sendGust(pass);
    if (pass === mixed) pass.assist = true;
    fly(pass, 3, 0.4);
    if (pass === mixed) pass.assist = false;
    fly(pass, 25);
  }
  assert.deepEqual(manual.pilot, mixed.manual);
  assert.deepEqual(assisted.pilot, mixed.assisted);
  near(mixed.assistedDistance, 15);
  near(assisted.assistedDistance, LENGTH);
  assert.equal(mixed.pilot.track[0].x, manual.pilot.track[0].x);
  assert.notEqual(mixed.pilot.covered, manual.pilot.covered);
  assert.notEqual(mixed.pilot.covered, assisted.pilot.covered);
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
    assert.ok((pass.manual.x - calm.manual.x) * direction > 0);
  }
});

test('steering works in both modes and reversing releases the field boundary', () => {
  const pass = start();
  fly(pass, 6, 1);
  assert.equal(pass.pilot.x, LIMIT);
  assert.equal(pass.pilot.velocity, 0);
  assert.ok(pass.assisted.x > 0 && pass.assisted.x < LIMIT);
  fly(pass, 7, -1);
  assert.equal(pass.pilot.x, -LIMIT);
  assert.ok(pass.assisted.x < 0 && pass.assisted.x > -LIMIT);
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

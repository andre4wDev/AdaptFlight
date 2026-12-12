// A fixed timestep keeps the pass repeatable across displays and camera views.
// All units and coefficients are illustrative, for this browser simulation only.
export const LENGTH = 120;
export const SWATH = 5;
export const STEP = 1 / 60;
export const LIMIT = 9;
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

// A quick tap can start and finish between frames. Hold its signal for at
// least nine physics steps. Longer presses last until the pilot lets go.
export function steerInput() {
  const inputs = new Map();
  return {
    press(id, direction) {
      inputs.set(id, { direction, held: true, steps: 9 });
    },
    release(id) {
      const input = inputs.get(id);
      if (input) input.held = false;
    },
    active(direction) {
      return [...inputs.values()].some(input => input.direction === direction);
    },
    clear() { inputs.clear(); },
    step() {
      let total = 0;
      for (const [id, input] of inputs) {
        if (input.held || input.steps > 0) total += input.direction;
        if (input.steps > 0) input.steps--;
        if (!input.held && !input.steps) inputs.delete(id);
      }
      return clamp(total, -1, 1);
    },
  };
}

function motion() {
  return { x: 0, velocity: 0, estimate: 0, bank: 0 };
}

function aircraft() {
  return {
    ...motion(), driftSum: 0, covered: 0, offTarget: 0, track: [],
  };
}

// Only a manual finish can issue a recording for the second flight. Keeping
// it in memory also means a new visit always starts at the manual pass.
const recordings = new WeakSet();

function makePass(recording) {
  const first = recording?.frames[0];
  const pass = {
    phase: 'ready', spray: first?.spray ?? true, time: 0, distance: 0,
    speed: first?.speed ?? 5, cruise: first?.cruise ?? 5,
    wind: windAt(0), gustTime: -10, gustDirection: 1, remaining: 1,
    pilot: aircraft(), ghost: motion(), recording, frames: [], step: 0,
  };
  Object.defineProperty(pass, 'assist', { value: Boolean(recording), enumerable: true });
  return pass;
}

export function newPass() {
  return makePass(null);
}

export function newAssistedPass(recording) {
  if (!recordings.has(recording)) throw new Error('Finish a manual pass first.');
  return makePass(recording);
}

function saveManual(pass) {
  const pilot = pass.pilot;
  pilot.track.forEach(Object.freeze);
  Object.freeze(pilot.track);
  const recording = Object.freeze({
    pilot: Object.freeze(pilot),
    frames: Object.freeze(pass.frames),
  });
  recordings.add(recording);
  return recording;
}

function windAt(t) {
  return 3.3 * Math.cos(0.49 * t - 0.16) + 1.4 * Math.sin(1.12 * t) + 0.55 * Math.sin(2.45 * t);
}

export function sendGust(pass) {
  if (pass.assist || pass.phase !== 'flying' || pass.time - pass.gustTime < 2) return;
  pass.gustTime = pass.time;
  pass.gustDirection = pass.wind < 0 ? -1 : 1;
}

// Each strip is visited once. The overlap of two equal-width bands is the
// treated width. Spray outside the target and sections skipped are distinct.
export function applyStrip(craft, meters, wind, spray) {
  const offset = craft.x + 0.06 * wind;
  const overlap = Math.max(0, SWATH - Math.abs(offset));
  if (spray) {
    craft.covered += overlap * meters;
    craft.offTarget += (SWATH - overlap) * meters;
  }
  craft.driftSum += Math.abs(craft.x) * meters;
  return offset;
}

function fly(craft, assist, steer, pass) {
  const { wind, remaining } = pass;
  // A lighter aircraft responds more quickly to both the pilot and gusts.
  const response = 1 / (0.8 + 0.4 * remaining);
  const pilot = steer * 5.5 * response;
  const drag = 1.7 * craft.velocity;
  const disturbance = wind * 0.55 * response;
  const correction = assist ? clamp(-craft.estimate - 2.45 * craft.x - 1.45 * craft.velocity, -8, 8) : 0;
  const accel = pilot + correction + disturbance - drag;
  craft.velocity += accel * STEP;
  craft.x = clamp(craft.x + craft.velocity * STEP, -LIMIT, LIMIT);
  if (Math.abs(craft.x) >= LIMIT) craft.velocity = 0;
  // Estimate uncommanded acceleration from motion, with a short response lag.
  const residual = accel - pilot - correction + drag;
  craft.estimate += (residual - craft.estimate) * STEP * 4;
  craft.bank += (clamp(-(pilot + correction) * 0.052, -0.34, 0.34) - craft.bank) * STEP * 6;
}

// Ghosts only have motion data. The scoring path never sees a ghost.
function scorePilot(pass, meters) {
  const { pilot: craft, wind, spray, distance } = pass;
  const offset = applyStrip(craft, meters, wind, spray);
  const last = craft.track.at(-1);
  if (!last || distance - last.d >= 0.25 || spray !== last.spray || distance >= LENGTH) {
    craft.track.push({ d: distance, x: craft.x, offset, spray });
  }
}

export function advance(pass, steering) {
  if (pass.phase !== 'flying') return;
  pass.time = (pass.step + 1) * STEP;
  if (pass.assist) {
    const frame = pass.recording.frames[pass.step];
    pass.ghost = frame;
    pass.speed = frame.speed;
    pass.cruise = frame.cruise;
    pass.spray = frame.spray;
    pass.wind = frame.wind;
    pass.gustTime = frame.gustTime;
  } else {
    const pulse = clamp((pass.time - pass.gustTime) / 2, 0, 1);
    pass.wind = windAt(pass.time) + pass.gustDirection * 5.5 * Math.sin(Math.PI * pulse);
    pass.speed += (pass.cruise - pass.speed) * STEP * 3;
  }
  const left = LENGTH - pass.distance;
  const meters = left <= pass.speed * STEP + 1e-9 ? left : pass.speed * STEP;
  pass.distance += meters;
  fly(pass.pilot, pass.assist, steering, pass);
  scorePilot(pass, meters);
  if (!pass.assist) {
    fly(pass.ghost, true, steering, pass);
    const { x, velocity, bank } = pass.pilot;
    const { speed, cruise, spray, wind, gustTime } = pass;
    pass.frames.push(Object.freeze({ x, velocity, bank, speed, cruise, spray, wind, gustTime }));
  }
  pass.step++;
  if (pass.spray) pass.remaining = Math.max(0, pass.remaining - meters / LENGTH);
  if (pass.remaining < 1e-9) pass.remaining = 0;
  if (pass.distance >= LENGTH) {
    pass.phase = 'finished';
    if (!pass.assist) pass.recording = saveManual(pass);
  }
}

export function comparison(pass) {
  if (!pass.assist || pass.phase !== 'finished' || pass.distance !== LENGTH) return null;
  return {
    manual: stats(pass.recording.pilot, LENGTH),
    assisted: stats(pass.pilot, LENGTH),
  };
}

export function stats(craft, distance) {
  return {
    coverage: distance ? 100 * craft.covered / (distance * SWATH) : 0,
    drift: distance ? craft.driftSum / distance : 0,
    outside: craft.offTarget,
  };
}

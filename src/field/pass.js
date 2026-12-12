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

function aircraft() {
  return {
    x: 0, velocity: 0, estimate: 0, bank: 0, driftSum: 0,
    covered: 0, offTarget: 0, track: [],
  };
}

export function newPass(assist = false) {
  return {
    phase: 'ready', assist, spray: true, time: 0, distance: 0, speed: 5, cruise: 5,
    wind: windAt(0), gustTime: -10, gustDirection: 1, remaining: 1,
    pilot: aircraft(), manual: aircraft(), assisted: aircraft(), assistedDistance: 0,
  };
}

function windAt(t) {
  return 3.3 * Math.cos(0.49 * t - 0.16) + 1.4 * Math.sin(1.12 * t) + 0.55 * Math.sin(2.45 * t);
}

export function sendGust(pass) {
  if (pass.phase !== 'flying' || pass.time - pass.gustTime < 2) return;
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

function fly(craft, assist, steer, pass, meters) {
  const { wind, remaining, spray, distance } = pass;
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
  const offset = applyStrip(craft, meters, wind, spray);
  const last = craft.track.at(-1);
  if (!last || distance - last.d >= 0.25 || spray !== last.spray || distance >= LENGTH) {
    craft.track.push({ d: distance, x: craft.x, offset, spray });
  }
}

export function advance(pass, steering) {
  if (pass.phase !== 'flying') return;
  pass.time += STEP;
  const pulse = clamp((pass.time - pass.gustTime) / 2, 0, 1);
  pass.wind = windAt(pass.time) + pass.gustDirection * 5.5 * Math.sin(Math.PI * pulse);
  pass.speed += (pass.cruise - pass.speed) * STEP * 3;
  const left = LENGTH - pass.distance;
  const meters = left <= pass.speed * STEP + 1e-9 ? left : pass.speed * STEP;
  pass.distance += meters;
  if (pass.assist) pass.assistedDistance += meters;

  // Two reference flights receive the exact same inputs. Switching assistance
  // changes only the aircraft being flown, without moving it to another path.
  fly(pass.pilot, pass.assist, steering, pass, meters);
  fly(pass.manual, false, steering, pass, meters);
  fly(pass.assisted, true, steering, pass, meters);
  if (pass.spray) pass.remaining = Math.max(0, pass.remaining - meters / LENGTH);
  if (pass.remaining < 1e-9) pass.remaining = 0;
  if (pass.distance >= LENGTH) pass.phase = 'finished';
}

export function stats(craft, distance) {
  return {
    coverage: distance ? 100 * craft.covered / (distance * SWATH) : 0,
    drift: distance ? craft.driftSum / distance : 0,
    outside: craft.offTarget,
  };
}

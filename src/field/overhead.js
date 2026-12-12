import { clamp, LENGTH, SWATH } from './pass.js';

const TAU = Math.PI * 2;
const TILE_WIDTH = 48;
const TILE_HEIGHT = 18;
const LIME = '#c4f85c';
const CARBON = '#172120';
const NOZZLES = [-1.56, -0.56, 0.56, 1.56];

function line(ctx, color, width, x1, y1, x2, y2) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function oval(ctx, color, x, y, rx, ry = rx, angle = 0) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, angle, 0, TAU);
  ctx.fill();
}

// Cache all the fine foliage and dirt detail. Scrolling the field then takes
// just a few drawImage calls, even on devices without graphics acceleration.
function fieldTile(canvas) {
  const tile = canvas.ownerDocument.createElement('canvas');
  const scale = 48;
  tile.width = TILE_WIDTH * scale;
  tile.height = TILE_HEIGHT * scale;
  const ctx = tile.getContext('2d', { alpha: false });
  ctx.setTransform(scale, 0, 0, scale, tile.width / 2, 0);
  let seed = 941;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const strip = (color, x, w) => {
    ctx.fillStyle = color;
    ctx.fillRect(x - w / 2, 0, w, TILE_HEIGHT);
  };

  strip('#839645', 0, TILE_WIDTH);
  strip('#735636', 0, 24);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 12; i++) {
      strip(i % 2 ? '#c3ab52' : '#d6bf64', (16 + i * 0.75) * side, 0.78);
    }
    strip('#ccb07a', 13.13 * side, 1.85);
    for (const wheel of [-0.51, 0.51]) strip('#b69464', 13.13 * side + wheel, 0.23);
    strip('#506633', 14.41 * side, 0.21);
    strip('#b29864', 14.31 * side, 0.08);
    for (let i = 0; i < TILE_HEIGHT; i += 3) oval(ctx, '#574c36', 14.31 * side, i + 1, 0.115);
  }
  for (let i = 0; i < 12500; i++) {
    ctx.fillStyle = i % 2 ? '#3d331d33' : '#fff7b42a';
    ctx.fillRect((random() - 0.5) * TILE_WIDTH, random() * TILE_HEIGHT, 0.065, random() * 0.14);
  }

  // Several leaf layers and a shifted contact shadow distinguish each bed.
  const palette = ['#25491f', '#417023', '#639329', '#8db739', '#b0c949'];
  for (let row = 0; row < 30; row++) {
    const center = (row - 14.5) * 0.8;
    strip('#413e25', center + 0.06, 0.65);
    strip('#2e4c1d', center, 0.48);
    for (let y = 0.1; y < TILE_HEIGHT; y += 0.29) {
      const x = center + (random() - 0.5) * 0.13;
      for (let layer = 0; layer < 2; layer++) {
        for (let j = 0; j < 8; j++) {
          const a = (j + random()) * TAU / 8;
          const r = 0.13 + 0.06 * random() - 0.071 * layer;
          const c = Math.floor(random() * 2.8) + layer + (Math.cos(a) < 0 ? 1 : 0);
          oval(ctx, palette[c], x + Math.cos(a) * r, y + Math.sin(a) * r, r * 1.06, r * 0.43, a);
        }
      }
    }
  }
  for (const side of [-1, 1]) {
    for (let n = 0; n < 4; n++) {
      const x = (15.05 + random()) * side, y = 2.25 + n * 4.5;
      const r = 1.1 + random() * 0.68;
      oval(ctx, '#29321985', x + 0.48, y + 0.46, r * 1.22, r);
      oval(ctx, '#274a2a', x, y, r);
      for (let j = 0; j < 75; j++) {
        const a = random() * TAU, d = random() * r * 0.88;
        const dx = Math.cos(a) * d, dy = Math.sin(a) * d;
        const light = clamp(32 + random() * 12 - (dx + dy) * 7, 18, 54);
        oval(ctx, `hsl(85 49% ${light}%)`, x + dx, y + dy, r * (0.09 + 0.17 * random()));
      }
    }
  }
  return tile;
}

function lane(ctx, pass, scale) {
  const half = SWATH / 2;
  const { track, x } = pass.pilot;
  ctx.fillStyle = '#ceff601c';
  ctx.fillRect(-half, -LENGTH, SWATH, LENGTH);

  // Join sections in one path so adjacent strips do not leave hairline gaps.
  ctx.beginPath();
  let last = { d: 0, offset: track[0]?.offset ?? 0, spray: track[0]?.spray };
  for (let i = 0; i <= track.length; i++) {
    const next = track[i] ?? { d: pass.distance, offset: x + 0.06 * pass.wind };
    if (last.spray) {
      ctx.moveTo(last.offset - half, -last.d);
      ctx.lineTo(next.offset - half, -next.d);
      ctx.lineTo(next.offset + half, -next.d);
      ctx.lineTo(last.offset + half, -last.d);
      ctx.closePath();
    }
    last = next;
  }
  ctx.fillStyle = '#31dff58c';
  ctx.fill();
  const width = Math.max(0.065, 2 / scale);
  for (const edge of [-half, half]) {
    line(ctx, '#162f1cb0', width * 2.25, edge, 0, edge, -LENGTH);
    line(ctx, LIME, width, edge, 0, edge, -LENGTH);
    for (let d = 10; d < LENGTH; d += 10) line(ctx, LIME, width, edge, -d, edge * 1.16, -d);
  }
  ctx.setLineDash([0.64, 0.55]);
  line(ctx, '#ffffffe0', width, 0, 0, 0, -LENGTH);
  ctx.setLineDash([]);
  for (const d of [0, LENGTH]) line(ctx, LIME, width * 1.4, -half, -d, half, -d);
}

function mist(ctx, pass) {
  for (const nozzle of NOZZLES) {
    const drift = 0.06 * pass.wind + nozzle * 0.19;
    const fan = ctx.createLinearGradient(0, 0.4, 0, 2.15);
    fan.addColorStop(0, '#dfffffc7');
    fan.addColorStop(1, '#c5f7ff00');
    ctx.fillStyle = fan;
    ctx.beginPath();
    ctx.moveTo(nozzle, 0.4);
    ctx.lineTo(nozzle + drift - 0.66, 2.15);
    ctx.lineTo(nozzle + drift + 0.66, 2.15);
    ctx.fill();
    for (let i = 0; i < 42; i++) {
      const t = (i * 0.618 + pass.time * 1.62) % 1;
      const spread = Math.sin(i * 53 + nozzle) * 0.63;
      oval(ctx, '#ecffffad', nozzle + t * (drift + spread), 0.42 + t * 1.73, 0.022, 0.045);
    }
  }
}

function aircraft(ctx, pass, lead = 0) {
  const ghost = lead > 0;
  const pilot = ghost ? pass.ghost : pass.pilot;
  const tint = pass.assist ? '#ffa27e' : '#66f1ff';
  const frame = ghost ? tint : CARBON;
  const accent = ghost ? '#fff' : LIME;
  ctx.save();
  ctx.translate(pilot.x, -pass.distance - lead);
  ctx.lineCap = 'round';
  if (ghost) {
    const halo = ctx.createRadialGradient(0, 0, 0.25, 0, 0, 2.25);
    halo.addColorStop(0, '#11222b80');
    halo.addColorStop(0.58, tint + '4d');
    halo.addColorStop(1, tint + '00');
    oval(ctx, halo, 0, 0, 2.25);
    ctx.globalAlpha = 0.79;
  } else {
    const shade = ctx.createRadialGradient(0.55, 0.7, 0.15, 0.55, 0.7, 1.85);
    shade.addColorStop(0, '#091b1bb0');
    shade.addColorStop(1, '#091b1b00');
    oval(ctx, shade, 0.55, 0.7, 1.86);
    if (pass.spray && (pass.phase === 'flying' || pass.phase === 'paused')) mist(ctx, pass);
  }
  ctx.scale(Math.cos(pilot.bank), 1);
  ctx.rotate(-pilot.bank * 0.18);
  line(ctx, frame, 0.08, -1.58, 0.39, 1.58, 0.39);
  for (const x of NOZZLES) line(ctx, accent, 0.086, x, 0.4, x, 0.5);
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const x = sx * 1.075, y = sy * 0.745;
      line(ctx, frame, 0.18, 0, 0, x, y);
      line(ctx, ghost ? '#eaffff' : '#879492', 0.045, 0, -0.04, x, y - 0.04);
      line(ctx, accent, 0.17, x * 0.45, y * 0.45, x * 0.52, y * 0.52);
      oval(ctx, ghost ? tint + '50' : '#14232866', x, y, 0.67);
      ctx.strokeStyle = ghost ? tint : '#e7f3d785';
      ctx.lineWidth = ghost ? 0.06 : 0.025;
      ctx.stroke();
      const angle = (pass.time * (ghost ? 12 : 19) + 0.72) * sx * sy;
      for (const sign of [-1, 1]) {
        const dx = sign * Math.cos(angle), dy = sign * Math.sin(angle);
        line(ctx, ghost ? tint : '#172120ba', 0.107, x, y, x + 0.61 * dx, y + 0.61 * dy);
        line(ctx, ghost ? accent : '#cefb83bf', 0.08, x + 0.57 * dx, y + 0.57 * dy, x + 0.615 * dx, y + 0.615 * dy);
      }
      oval(ctx, frame, x, y, 0.15);
      oval(ctx, accent, x, y, 0.093);
      oval(ctx, ghost ? tint : '#596365', x, y, 0.057);
    }
  }
  const casing = (paint, w, h, r, y = 0) => {
    ctx.fillStyle = paint;
    ctx.beginPath();
    ctx.roundRect(-w / 2, y - h / 2, w, h, r);
    ctx.fill();
  };
  casing(frame, 0.96, 1.22, 0.21, 0.05);
  casing(accent, 0.88, 1.15, 0.18);
  casing(ghost ? tint : '#f6faf1', 0.87, 1.05, 0.18, -0.05);
  casing(ghost ? '#162834a8' : CARBON, 0.44, 0.76, 0.08);
  for (const side of [-1, 1]) {
    line(ctx, accent, 0.065, 0, -0.17, side * 0.126, 0.066);
    for (let j = 0; j < 4; j++) {
      const y = -0.2 + j * 0.108;
      line(ctx, '#606965', 0.045, side * 0.3, y, side * 0.36, y);
    }
  }
  line(ctx, accent, 0.05, -0.056, 0.15, 0.056, 0.15);
  ctx.restore();
}

export function createOverhead(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const tile = fieldTile(canvas);
  function draw(pass, overhead = false) {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const ratio = Math.min(globalThis.devicePixelRatio || 1, 2);
    const width = Math.round(w * ratio), height = Math.round(h * ratio);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    // Frame both aircraft, even when the pilot flies to the opposite field edge.
    const left = Math.min(pass.pilot.x, pass.ghost.x);
    const right = Math.max(pass.pilot.x, pass.ghost.x);
    const span = overhead ? clamp(24 * w / h, 32, TILE_WIDTH)
      : clamp(14.5 * w / h, Math.max(16, right - left + 6), TILE_WIDTH);
    const scale = width / span;
    const room = (TILE_WIDTH - span) / 2;
    const focus = clamp(pass.pilot.x * 0.45, right + 3 - span / 2, left - 3 + span / 2);
    const follow = overhead ? 0 : clamp(focus, -room, room);
    const origin = height * 0.63 + pass.distance * scale;
    ctx.setTransform(scale, 0, 0, scale, width / 2 - follow * scale, origin);
    const top = Math.floor(-origin / scale / TILE_HEIGHT) * TILE_HEIGHT;
    for (let y = top; y < (height - origin) / scale; y += TILE_HEIGHT) {
      ctx.drawImage(tile, -TILE_WIDTH / 2, y, TILE_WIDTH, TILE_HEIGHT + 1 / scale);
    }
    lane(ctx, pass, scale);
    // Offset the ghost only in the view. Both samples represent the same distance.
    const lead = 3.35;
    aircraft(ctx, pass, lead);
    aircraft(ctx, pass);
    return {
      x: 0.5 + (pass.ghost.x - follow) / span,
      y: clamp(0.63 - (lead + 1.56) * scale / height, 0, 1),
    };
  }
  return { draw, dispose() { tile.width = tile.height = 0; } };
}

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const NOZZLES = [-1.56, -0.56, 0.56, 1.56];
const BOOM_Z = 0.39;
const TIP_Y = -0.5;

// Each disc has a pair of soft swept blades, a blur trail and painted tips.
// Rendering the sweep avoids strobing or reversing at lower frame rates.
function spinningDiscs(geometry, clock, tint = null) {
  const material = new THREE.ShaderMaterial({
    uniforms: { clock, ghost: { value: !!tint }, tint: { value: tint ?? new THREE.Color() } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: `
      varying vec2 disc;
      varying float spin;
      void main() {
        disc = uv * 2.0 - 1.0;
        spin = sign(position.x * position.z);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float clock;
      uniform bool ghost;
      uniform vec3 tint;
      varying vec2 disc;
      varying float spin;
      void main() {
        float r = length(disc);
        float angle = atan(disc.y, disc.x) * spin + clock * 19.0 + r * r * 0.32;
        float blade = pow(0.5 + 0.5 * cos(2.0 * angle), 15.0);
        float trail = pow(0.5 + 0.5 * cos(2.0 * angle - 0.55), 4.0);
        float tips = smoothstep(0.87, 0.91, r) * (1.0 - smoothstep(0.96, 0.99, r));
        float alpha = 0.19 + 0.48 * blade + 0.23 * trail + 0.12 * tips;
        vec3 paint = mix(vec3(0.009, 0.016, 0.014), vec3(0.68, 0.98, 0.31), tips * (0.28 + blade * 0.72));
        if (ghost) {
          paint = mix(tint, vec3(1.0), blade * 0.58);
          alpha = 0.24 + 0.45 * blade + 0.18 * trail + 0.6 * smoothstep(0.93, 0.99, r);
        }
        gl_FragColor = vec4(paint, alpha);
        #include <colorspace_fragment>
      }
    `,
  });
  return new THREE.Mesh(geometry, material);
}

// Reuse the pilot's airframe and rotor geometry. A translucent shell with
// brighter grazing edges keeps the ghost distinct from the solid aircraft.
function referenceDrone(body, rotors, clock) {
  const group = new THREE.Group();
  const tint = new THREE.Color(0x62efff);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { tint: { value: tint } },
    vertexShader: `
      varying float rim;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.);
        rim = 1. - abs(dot(normalize(normalMatrix * normal), normalize(view.xyz)));
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: `
      uniform vec3 tint;
      varying float rim;
      void main() {
        gl_FragColor = vec4(mix(tint, vec3(1.), 0.62 * rim * rim), 0.52 + 0.42 * rim);
        #include <colorspace_fragment>
      }
    `,
  });
  group.add(new THREE.Mesh(body, material), spinningDiscs(rotors, clock, tint));
  return { group, tint };
}

// Use one point cloud for both the fine mist and the larger sunlit drops.
// The origin banks with the aircraft, while gravity and drift stay in field space.
function createMist(clock, drift) {
  const positions = [];
  const seeds = [];
  let state = 341;
  const random = () => {
    state = state * 16807 % 2147483647;
    return state / 2147483647;
  };
  for (const x of NOZZLES) {
    for (let i = 0; i < 500; i++) {
      positions.push(x, TIP_Y, BOOM_Z);
      seeds.push(random(), random() * 2 - 1, random() * 2 - 1, i % 3 === 0 ? 1 : 0);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 4));
  const screen = new THREE.Vector2();
  const material = new THREE.ShaderMaterial({
    uniforms: { clock, drift, screen: { value: screen } },
    transparent: true, depthWrite: false,
    vertexShader: `
      uniform float clock, drift;
      uniform vec2 screen;
      attribute vec4 seed;
      varying float opacity;
      void main() {
        float t = fract(seed.x + clock * (1.83 + seed.z * 0.21));
        vec3 origin = (modelMatrix * vec4(position, 1.0)).xyz;
        float outward = sign(position.x) * (abs(position.x) > 1.0 ? 1.86 : 0.62);
        float targetX = modelMatrix[3].x + outward + 0.64 * seed.y;
        vec3 p = vec3(mix(origin.x, targetX, t) + drift * t * t,
                      mix(origin.y, 0.45, t),
                      origin.z + t * (0.43 * seed.z + 0.64 * t));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        float diameter = mix(0.023, 0.07 + 0.37 * t, seed.w);
        gl_PointSize = max(1.0, diameter * screen.y * projectionMatrix[1][1] / (2.0 * gl_Position.w));
        opacity = mix(0.76, 0.145, seed.w) * (1.0 - smoothstep(0.74, 1.0, t));
      }
    `,
    fragmentShader: `
      varying float opacity;
      void main() {
        vec2 q = gl_PointCoord * 2.0 - 1.0;
        float falloff = max(0.0, 1.0 - dot(q, q));
        gl_FragColor = vec4(0.81, 0.96, 1.0, opacity * falloff * falloff);
        #include <colorspace_fragment>
      }
    `,
  });
  const mist = new THREE.Points(geometry, material);
  mist.onBeforeRender = renderer => renderer.getDrawingBufferSize(screen);
  mist.frustumCulled = false;
  mist.visible = false;
  mist.renderOrder = 5;
  return mist;
}

export function createSprayer() {
  const group = new THREE.Group();
  const clock = { value: 0 };
  const drift = { value: 0 };
  const carbon = 0x202729, black = 0x0e1517, steel = 0x647379;
  const lime = 0xb6f443, white = 0xf3f6ed;
  const solids = [], lights = [], discs = [];

  // Bake the frame and accessories into one draw call, and the LEDs into another.
  function part(shape, color, x, y, z, batch = solids) {
    const geometry = shape.index ? shape.toNonIndexed() : shape;
    geometry.translate(x, y, z);
    const colors = new Float32Array(geometry.attributes.position.count * 3);
    const tint = new THREE.Color(color);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    batch.push(geometry);
  }

  function box(color, x, y, z, w, h, d, bevel = 0, batch = solids) {
    part(bevel ? new RoundedBoxGeometry(w, h, d, 1, bevel) : new THREE.BoxGeometry(w, h, d),
      color, x, y, z, batch);
  }
  function tube(color, start, end, radius, endRadius = radius) {
    const a = new THREE.Vector3(...start), b = new THREE.Vector3(...end);
    const mid = a.clone().lerp(b, 0.5);
    const shape = new THREE.CylinderGeometry(endRadius, radius, a.distanceTo(b), 12);
    shape.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize()));
    part(shape, color, mid.x, mid.y, mid.z);
  }

  // Tank, dark chassis, white flight computer cover and recessed battery.
  box(white, 0, -0.19, 0.025, 0.65, 0.41, 0.68, 0.11);
  box(carbon, 0, -0.36, 0.025, 0.44, 0.115, 0.51, 0.045);
  box(black, 0, 0.015, 0, 0.78, 0.17, 0.83, 0.065);
  box(lime, 0, 0.1, 0, 0.726, 0.045, 0.78, 0.02);
  box(white, 0, 0.157, -0.023, 0.71, 0.135, 0.789, 0.065);
  box(carbon, 0, 0.221, 0.05, 0.36, 0.079, 0.56, 0.037);
  box(black, 0, 0.26, 0.05, 0.31, 0.032, 0.48, 0.013);
  for (const side of [-1, 1]) {
    // The same lime chevron as the AdaptFlight wordmark.
    tube(lime, [0, 0.277, -0.1], [0.096 * side, 0.277, 0.076], 0.023);
    box(steel, 0.244 * side, 0.224, 0.014, 0.055, 0.018, 0.316, 0.009);
    for (let i = 0; i < 5; i++) box(black, 0.244 * side, 0.234, i * 0.057 - 0.1, 0.054, 0.009, 0.029);
    box(black, 0.2 * side, -0.2, 0.365, 0.038, 0.315, 0.02);
    box(steel, 0.2 * side, -0.15, 0.38, 0.048, 0.047, 0.015);
    box(lime, 0.197 * side, 0.022, 0.416, 0.23, 0.036, 0.016, 0, lights);
  }
  box(lime, 0, 0.278, 0.14, 0.118, 0.01, 0.03);
  tube(black, [0, 0.002, 0.388], [0, 0.002, 0.461], 0.08, 0.069);
  tube(steel, [0, 0.002, 0.46], [0, 0.002, 0.476], 0.04);
  tube(0x182f3c, [0, 0.002, 0.475], [0, 0.002, 0.485], 0.029);
  box(carbon, 0, -0.182, 0.363, 0.272, 0.073, 0.024, 0.012);
  const gauge = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.033, 0.01).translate(0.12, 0, 0),
    new THREE.MeshBasicMaterial({ color: lime }));
  gauge.position.set(-0.12, -0.182, 0.378);
  group.add(gauge);

  for (const side of [-1, 1]) {
    const foot = 0.51 * side;
    tube(black, [foot, -0.644, -0.49], [foot, -0.644, 0.49], 0.032);
    tube(carbon, [0.24 * side, -0.24, 0.28], [1.02 * side, -0.39, BOOM_Z], 0.016);
    tube(steel, [0.15 * side, -0.35, 0.21], [0.15 * side, -0.39, BOOM_Z], 0.025);
    for (const end of [-1, 1]) {
      const z = 0.29 * end;
      tube(carbon, [0.339 * side, 0.01, z], [foot, -0.64, z], 0.03, 0.021);
      tube(lime, [foot, -0.644, 0.43 * end], [foot, -0.644, 0.472 * end], 0.034);
      tube(black, [foot, -0.644, 0.49 * end], [foot, -0.59, 0.57 * end], 0.032, 0.023);

      const x = 1.075 * side, y = end < 0 ? 0.133 : 0.049, armZ = 0.745 * end;
      const along = t => [x * t, y * t, armZ * t];
      tube(carbon, along(0.26), along(1), 0.063, 0.048);
      tube(black, along(0.31), along(0.46), 0.086, 0.068);
      tube(lime, along(0.41), along(0.436), 0.082);
      tube(steel, along(0.855), along(0.889), 0.056);
      tube(black, along(0.89), along(1), 0.066);
      const motor = (color, base, height, r, topR) =>
        tube(color, [x, y + base, armZ], [x, y + base + height, armZ], r, topR);
      motor(carbon, -0.086, 0.128, 0.083, 0.109);
      motor(lime, 0.041, 0.025, 0.108);
      motor(black, 0.066, 0.077, 0.107, 0.088);
      motor(steel, 0.14, 0.045, 0.06, 0.042);
      motor(black, 0.185, 0.014, 0.034);
      box(side < 0 ? 0xff4938 : 0x50ffb2, x, y - 0.031, armZ + 0.095, 0.095, 0.037, 0.018, 0, lights);
      discs.push(new THREE.CircleGeometry(0.67, 64).rotateX(-Math.PI / 2).translate(x, y + 0.16, armZ));
    }
  }
  tube(carbon, [-1.58, -0.39, BOOM_Z], [1.58, -0.39, BOOM_Z], 0.024);
  for (const x of NOZZLES) {
    tube(black, [x, -0.351, BOOM_Z], [x, -0.45, BOOM_Z], 0.043, 0.055);
    tube(lime, [x, -0.45, BOOM_Z], [x, TIP_Y, BOOM_Z], 0.046, 0.032);
  }

  const mist = createMist(clock, drift);
  const body = mergeGeometries(solids);
  const rotors = mergeGeometries(discs);
  group.add(
    new THREE.Mesh(body, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0.16 })),
    new THREE.Mesh(mergeGeometries(lights), new THREE.MeshBasicMaterial({ vertexColors: true })),
    spinningDiscs(rotors, clock), mist,
  );

  return {
    group,
    ghost: referenceDrone(body, rotors, clock),
    animate(time, spraying, wind, tankFraction) {
      clock.value = time;
      drift.value = wind * 0.06;
      gauge.scale.x = THREE.MathUtils.clamp(tankFraction, 0, 1);
      mist.visible = spraying && tankFraction > 0;
    },
  };
}

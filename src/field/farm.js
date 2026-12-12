import * as THREE from 'three';

const TAU = Math.PI * 2;
const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => x * x * (3 - 2 * x);

// Repeatable scenery keeps the visual references identical for both flights.
function randomSequence() {
  let seed = 113;
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function texture(data, width, height) {
  const map = new THREE.DataTexture(data, width, height);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

// Bake a band of soft clouds once, so the sky only costs one texture lookup.
function addSky(scene, random) {
  const values = Float32Array.from({ length: 65536 }, random);
  function noise(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const u = smooth(x - ix), v = smooth(y - iy);
    const a = (ix & 255), b = ((ix + 1) & 255);
    const row = (iy & 255) << 8, next = ((iy + 1) & 255) << 8;
    return (values[row + a] * (1 - u) + values[row + b] * u) * (1 - v)
      + (values[next + a] * (1 - u) + values[next + b] * u) * v;
  }
  const width = 2048, height = 256;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const elevation = y / height;
    const blue = Math.pow(clamp(elevation * 1.7), 0.55);
    for (let x = 0; x < width; x++) {
      const u = x / 44, v = y / 13;
      const n = noise(u, v) * 0.52 + noise(u * 2, v * 2) * 0.26
        + noise(u * 4, v * 4) * 0.14 + noise(u * 8, v * 8) * 0.08;
      const cloud = smooth(clamp((n - 0.51) * 4.1)) * clamp(elevation * 12);
      const i = 4 * (y * width + x);
      data[i] = (229 - blue * 178) * (1 - cloud) + cloud * 253;
      data[i + 1] = (239 - blue * 100) * (1 - cloud) + cloud * 252;
      data[i + 2] = (235 - blue * 29) * (1 - cloud) + cloud * 241;
      data[i + 3] = 255;
    }
  }
  const map = texture(new Uint8Array(data.buffer), width, height);
  map.wrapT = THREE.ClampToEdgeWrapping;
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(398, 64, 16, 0, TAU, Math.PI / 2 - 0.7, 0.7),
    new THREE.MeshBasicMaterial({ map, fog: false, side: THREE.BackSide, depthWrite: false }),
  );
  sky.position.z = -60;
  sky.renderOrder = -10;
  scene.add(sky);
}

function addRidge(scene, random, mountains) {
  const geo = new THREE.PlaneGeometry(620, 100, 128, 10).rotateX(-Math.PI / 2);
  const positions = geo.attributes.position;
  const colors = [];
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), z = positions.getZ(i);
    const ridge = Math.cos((z + 9 * Math.sin(x / 22)) / 34);
    const peak = mountains
      ? 35 - 12 * Math.cos(x / 34) + 6 * Math.sin(x / 14) + 8 * random()
      : 12 + 5 * Math.cos(x / 17) + 3 * random();
    const y = peak * ridge - 3;
    positions.setXYZ(i, x, y, z - (mountains ? 275 : 215));
    const c = new THREE.Color(mountains ? 0x526e85 : 0x446b52);
    c.lerp(new THREE.Color(mountains ? 0xf5f3ec : 0xbbc376),
      mountains ? clamp((y - 39 + random() * 5) / 9) : clamp(y / 23) * random());
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })));
}

// Four strips of leaves share an atlas. Each leaf has a shaded half, a midrib
// and a tapered end. A cutout at the edges breaks up the outline of each row.
function leafAtlas(random) {
  const width = 512, height = 1024;
  const pixels = new Uint8ClampedArray(width * height * 4);
  function leaf(x, y, angle, length, shade) {
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const radius = length * (0.18 + 0.14 * random());
    const cx = x + dx * length * 0.5, cy = y + dy * length * 0.5;
    const w = Math.abs(dx * length / 2) + radius;
    const h = Math.abs(dy * length / 2) + radius;
    for (let py = Math.floor(cy - h); py <= cy + h; py++) {
      for (let px = Math.floor(cx - w); px <= cx + w; px++) {
        const u = ((px - x) * dx + (py - y) * dy) / length;
        const v = ((py - y) * dx - (px - x) * dy) / radius;
        if (Math.abs(v) > 4 * u * (1 - u)) continue;
        const light = shade * (0.56 + 0.42 * u + (v > 0 ? 0.13 : 0) + (Math.abs(v) < 0.06 ? 0.25 : 0));
        const i = ((py & 1023) * width + (px & 511)) * 4;
        pixels[i] = 17 + 130 * light;
        pixels[i + 1] = 42 + 148 * light;
        pixels[i + 2] = 16 + 30 * light;
        pixels[i + 3] = 255;
      }
    }
  }
  for (let layer = 0; layer < 3; layer++) {
    for (let strip = 0; strip < 4; strip++) {
      for (let plant = 0; plant < 32; plant++) {
        const x = 64 + strip * 128 + (random() - 0.5) * 22;
        const y = plant * 32 + random() * 14;
        for (let i = 0; i < 12; i++) {
          const angle = (i + random()) * TAU / 12;
          const length = 46 + random() * 14 - 14 * layer;
          leaf(x, y, angle, length, 0.18 + layer * 0.26 + random() * 0.47);
        }
      }
    }
  }
  return texture(new Uint8Array(pixels.buffer), width, height);
}

function addCrops(scene, random) {
  const soil = new Uint8Array(256 * 512 * 4);
  for (let i = 0; i < soil.length; i += 4) {
    const u = (i / 4 % 64) / 64;
    const shade = 0.56 + random() * 0.36 + 0.23 * Math.cos(TAU * (u - 0.06));
    soil[i] = 120 * shade;
    soil[i + 1] = 83 * shade;
    soil[i + 2] = 52 * shade;
    soil[i + 3] = 255;
  }
  const map = texture(soil, 256, 512);
  map.repeat.set(12.5, 150 / 6.4);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 150), new THREE.MeshBasicMaterial({ map }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.z = -60;
  scene.add(ground);

  // A continuous raised canopy per row rather than a mesh per plant.
  const positions = [], colors = [], uv = [], indices = [];
  for (let row = 0; row < 50; row++) {
    const center = (row - 24.5) * 0.8;
    const offset = random(), tint = 0.86 + random() * 0.26;
    for (let i = 0; i <= 300; i++) {
      const z = 15 - i * 0.5;
      const width = 0.33 + random() * 0.062;
      for (let j = 0; j < 4; j++) {
        const edge = j === 0 || j === 3;
        const y = (edge ? 0.08 : 0.31) + random() * 0.14;
        const light = (edge ? 0.63 : 1) * (j >= 2 ? 0.76 : 1) * tint * (0.78 + random() * 0.42);
        const index = positions.length / 3;
        positions.push(center + (j / 1.5 - 1) * width, y, z);
        colors.push(light, light, light);
        uv.push((row % 4 + j / 3) / 4, offset + i / 12.8);
        if (i > 0 && j > 0) indices.push(index - 5, index - 4, index, index - 5, index, index - 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    map: leafAtlas(random), vertexColors: true, alphaTest: 0.45,
  })));
}

function addScenery(scene, random) {
  // Group by primitive, not by color. All the trees and buildings together
  // need only a handful of draw calls and no real-time shadow map.
  const batches = new Map();
  const lit = new THREE.MeshLambertMaterial();
  function batch(geometry, material = lit) {
    const parts = [];
    batches.set(geometry, { parts, material });
    return (color, x, y, z, width, height, depth, angle = 0, yaw = 0, pitch = 0) => {
      const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, angle));
      const matrix = new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z), rotation, new THREE.Vector3(width, height, depth),
      );
      parts.push({ matrix, color: new THREE.Color(color) });
    };
  }
  const box = batch(new THREE.BoxGeometry());
  const drum = batch(new THREE.CylinderGeometry(1, 1, 1, 16));
  const cap = batch(new THREE.ConeGeometry(1, 1, 12));
  const crown = batch(new THREE.IcosahedronGeometry(1));
  const gable = batch(new THREE.CylinderGeometry(1, 1, 1, 3));
  const disc = new THREE.CircleGeometry(1, 12).rotateX(-Math.PI / 2);
  const alpha = [];
  for (let i = 0; i < disc.attributes.position.count; i++) alpha.push(1, 1, 1, i ? 0 : 0.75);
  disc.setAttribute('color', new THREE.Float32BufferAttribute(alpha, 4));
  const shade = batch(disc, new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, vertexColors: true,
  }));
  const shadow = (x, z, w, d) => shade(0x1c291d, x, 0.035, z, w, 1, d);

  box(0x8a9d48, 0, -0.56, -90, 620, 1, 510);
  for (const side of [-1, 1]) {
    const road = side * 22.5;
    box(0xc69d6b, road, -0.12, -59, 3.7, 0.2, 157);
    for (const track of [-0.85, 0.85]) box(0xe1bd8b, road + track, -0.115, -59, 0.43, 0.2, 157);
    for (let i = 0; i <= 50; i++) box(0x775737, side * 25, 0.6, 15 - i * 3, 0.16, 1.3, 0.16);
    for (const y of [0.47, 1.04]) box(0xb09266, side * 25, y, -60, 0.08, 0.15, 150);
    for (let i = 0; i < 38; i++) {
      box(i % 2 ? 0x9dad48 : 0x879b40, side * (65 + 2 * i), -0.135, -64, 2, 0.2, 159);
    }
  }
  box(0xd2ab76, 0, -0.11, -138, 260, 0.2, 4);
  for (let i = 0; i < 80; i++) {
    box(i % 2 ? 0xeaca67 : 0xd9b54e, 44, -0.116, 13 - i * 1.8, 38, 0.2, 1.8);
  }
  for (let i = 0; i < 15; i++) {
    const x = 30 + random() * 30, z = -120 + random() * 120;
    drum(0xe2a842, x, 1.05, z, 1.07, 2, 1.07, 0, 0, Math.PI / 2);
    drum(0xfad46e, x, 1.05, z, 0.89, 2.03, 0.89, 0, 0, Math.PI / 2);
    shadow(x + 0.5, z, 2.1, 1.8);
  }

  function barn(x, z, siding, roof) {
    const white = 0xfff4da, glass = 0x22383f;
    const face = z + 9;
    shadow(x + 2, z, 17, 16);
    box(siding, x, 2.95, z, 14, 6, 18);
    // A triangular prism closes the front and back of the pitched roof.
    gable(siding, x, 7.25, z, 8.08, 18, 2.7, 0, 0, -Math.PI / 2);
    for (const side of [-1, 1]) {
      box(roof, x + side * 3.75, 7.94, z, 8.84, 0.27, 19.5, -side * 0.525);
      box(white, x + side * 3.75, 7.92, face + 0.79, 8.84, 0.27, 0.12, -side * 0.525);
      box(white, x + side * 6.94, 3, face, 0.28, 6, 0.28);
      box(white, x + side * 6.94, 5.82, z, 0.3, 0.24, 18.1);
      for (let i = 0; i < 5; i++) {
        const wz = z - 7 + i * 3.5;
        box(white, x + side * 7, 3.55, wz, 0.14, 1.87, 1.65);
        box(glass, x + side * 7, 3.55, wz, 0.17, 1.55, 1.34);
      }
      box(0x872921, x + side * 1.52, 2.32, face + 0.06, 3, 4.68, 0.12);
      box(white, x + side * 3, 2.32, face + 0.16, 0.22, 4.78, 0.12);
      for (const angle of [-1, 1]) {
        box(white, x + side * 1.5, 2.3, face + 0.15, 5.4, 0.16, 0.1, angle);
      }
    }
    box(white, x, 4.7, face + 0.18, 6.36, 0.23, 0.13);
    box(white, x, 2.35, face + 0.18, 0.17, 4.7, 0.13);
    box(white, x, 5.8, face + 0.1, 14, 0.26, 0.11);
    box(white, x, 7.33, face + 0.1, 2, 1.94, 0.15);
    box(glass, x, 7.33, face + 0.2, 1.67, 1.64, 0.1);
    box(white, x, 7.33, face + 0.29, 0.12, 1.65, 0.12);
    box(white, x, 7.33, face + 0.29, 1.65, 0.12, 0.12);
  }
  barn(-35, -63, 0xd8442e, 0x39464b);
  barn(31, -161, 0xe8d8af, 0x3a6650);
  for (const [x, z, height] of [[-46, -57, 14], [-32, -78, 16], [43, -156, 12]]) {
    drum(0xc7cbc7, x, height / 2, z, 3.1, height, 3.1);
    cap(0x829099, x, height + 1.1, z, 3.36, 2.3, 3.36);
    for (let y = 0.5; y < height; y += 1.3) drum(0x898e87, x, y, z, 3.14, 0.1, 3.14);
    shadow(x + 2.6, z - 1, 9, 6);
  }

  function tree(x, z, size) {
    const green = new THREE.Color(0x285f37).lerp(new THREE.Color(0x97aa35), random() * 0.8);
    box(0x60452b, x, size * 0.28, z, size * 0.07, size * 0.6, size * 0.07);
    shadow(x + size * 0.25, z - size * 0.14, size * 0.92, size * 0.65);
    for (let n = 0; n < 6; n++) {
      const a = n * TAU / 5, radius = n === 5 ? 0 : size * 0.2;
      const y = size * (n === 5 ? 0.81 : 0.49 + random() * 0.21);
      const r = size * (0.19 + random() * 0.11);
      const color = green.clone().multiplyScalar(n === 5 ? 1.14 : 0.68 + random() * 0.35);
      crown(color, x + Math.cos(a) * radius, y, z + Math.sin(a) * radius, r, r * 1.21, r, a, random());
    }
  }
  for (let i = 0; i < 75; i++) {
    const z = -134 + random() * 155;
    tree(-54 - random() * 12, z, 5 + random() * 8);
    tree(64 + random() * 13, z, 5 + random() * 7);
    if (z < -84 || z > -25) tree(-28 - random() * 15, z, 4 + random() * 6);
  }
  for (let i = 0; i < 124; i++) {
    const x = random() * 280 - 140;
    if (x < 19 || x > 49) tree(x, -147 - random() * 28, 3.2 + random() * 6);
  }
  for (let i = 0; i < 160; i++) {
    const height = 5 + random() * 8;
    cap(0x265542, -160 + i * 2, height / 2, -175 - random() * 10, 2.4, height, 2.4);
  }

  for (const [x, z, h] of [[58, -174, 26], [90, -182, 23], [-83, -189, 24]]) {
    drum(0xfefff9, x, h / 2, z, 0.56, h, 0.56);
    box(0xf6f9f9, x, h, z, 1.65, 1.6, 3);
    for (let i = 0; i < 3; i++) {
      const a = i * TAU / 3 + x * 0.4;
      cap(0xfefef7, x - Math.sin(a) * 5.5, h + Math.cos(a) * 5.5, z + 1.65, 0.61, 11.2, 0.21, a);
    }
  }

  for (const [geometry, { parts, material }] of batches) {
    const mesh = new THREE.InstancedMesh(geometry, material, parts.length);
    parts.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
    });
    scene.add(mesh);
  }
}

export function buildFarm(scene) {
  const random = randomSequence();
  scene.background = new THREE.Color(0x5796c7);
  scene.fog = new THREE.Fog(0xd9e4e6, 32, 366);
  const sun = new THREE.DirectionalLight(0xffefd5, 2.6);
  sun.position.set(-45, 58, 22);
  scene.add(sun, new THREE.HemisphereLight(0xe1f1ff, 0xa5a47d, 1.85));
  addSky(scene, random);
  addRidge(scene, random, true);
  addRidge(scene, random, false);
  addScenery(scene, random);
  addCrops(scene, random);
}

import * as THREE from 'three';
import { buildFarm } from './farm.js';
import { createSprayer } from './sprayer.js';
import { LENGTH, SWATH, clamp } from './pass.js';

function surface(scene, width, length, px, py, elevation) {
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = py;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(width, length),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(0, elevation, -length / 2);
  plane.renderOrder = Math.round((elevation - 0.45) * 100);
  scene.add(plane);
  return { plane, ctx: canvas.getContext('2d'), map };
}

function drawLane(scene) {
  const { ctx } = surface(scene, 6, LENGTH, 192, 3840, 0.48);
  ctx.scale(32, 32);
  ctx.fillStyle = 'rgba(203,255,93,0.12)';
  ctx.fillRect(0.5, 0, SWATH, LENGTH);
  ctx.shadowColor = '#122b0b';
  ctx.shadowBlur = 4;
  ctx.fillStyle = '#c9ff49';
  for (const x of [0.5, 5.5]) ctx.fillRect(x - 0.045, 0, 0.09, LENGTH);
  ctx.fillStyle = 'white';
  for (let i = 0; i < LENGTH; i += 2.5) ctx.fillRect(2.93, i, 0.14, 1.32);
  for (let i = 0; i < 20; ++i) {
    ctx.fillStyle = i % 2 ? '#fff' : '#172022';
    ctx.fillRect(0.5 + 0.25 * i, 0, 0.25, 0.25);
    ctx.fillStyle = i % 2 ? '#172022' : '#fff';
    ctx.fillRect(0.5 + 0.25 * i, 0.25, 0.25, 0.25);
  }
}

// Reuse one transparent texture. Only new pieces of the spray trail are drawn.
function sprayTrail(scene) {
  const { ctx, map } = surface(scene, 24, LENGTH, 384, 1920, 0.46);
  let source, drawn;
  ctx.scale(16, 16);
  ctx.fillStyle = 'rgba(65,223,255,0.54)';
  return track => {
    if (track !== source) {
      source = track;
      drawn = 0;
      ctx.clearRect(0, 0, 24, LENGTH);
      map.needsUpdate = true;
    }
    if (drawn === track.length) return;
    for (; drawn < track.length; drawn++) {
      const sample = track[drawn];
      if (!sample.spray) continue;
      const prev = track[drawn - 1]?.d ?? 0;
      ctx.fillRect(12 + sample.offset - SWATH / 2, LENGTH - sample.d, SWATH, sample.d - prev + 0.015);
    }
    map.needsUpdate = true;
  };
}

function groundShadow(scene) {
  const { ctx, plane } = surface(scene, 4.6, 3.8, 256, 216, 0.49);
  ctx.filter = 'blur(6px)';
  ctx.fillStyle = '#122511';
  ctx.fillRect(102, 77, 52, 62);
  ctx.strokeStyle = '#122511';
  ctx.lineWidth = 9;
  for (const x of [-60, 60]) {
    for (const y of [-42, 42]) {
      ctx.beginPath();
      ctx.moveTo(128, 108);
      ctx.lineTo(128 + x, 108 + y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(128 + x, 108 + y, 37, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  plane.material.opacity = 0.46;
  return plane;
}

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.08, 560);
  buildFarm(scene);
  drawLane(scene);
  const paint = sprayTrail(scene);
  const shadow = groundShadow(scene);
  const drone = createSprayer();
  const { ghost } = drone;
  const anchor = new THREE.Vector3();
  scene.add(drone.group, ghost.group);

  let width, height;
  function draw(pass, overhead) {
    if (width !== canvas.clientWidth || height !== canvas.clientHeight) {
      width = Math.max(1, canvas.clientWidth);
      height = Math.max(1, canvas.clientHeight);
      renderer.setPixelRatio(Math.min(1.6, devicePixelRatio, Math.sqrt(2100000 / (width * height))));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    }
    const { x, bank, velocity, track } = pass.pilot;
    const z = -pass.distance;
    drone.group.position.set(x, 3 + 0.022 * Math.sin(pass.time * 3), z);
    drone.group.rotation.set(-0.012 * pass.speed, -0.045 * velocity, bank);
    drone.animate(pass.time, pass.phase === 'flying' && pass.spray, pass.wind, pass.remaining);
    shadow.position.set(x + 1.45, 0.49, z - 0.77);
    paint(track);

    // Both poses come from this exact instant. Stagger them only for display
    // so the two silhouettes stay visible even along the same centerline.
    const reference = pass.ghost;
    const center = 0.60 * x + 0.40 * reference.x;
    const separation = Math.abs(x - reference.x);
    const aspect = camera.aspect;
    ghost.tint.setHex(pass.assist ? 0xff915b : 0x39eaff);
    ghost.group.rotation.set(-0.012 * pass.speed, -0.045 * reference.velocity, reference.bank);
    if (overhead) {
      const altitude = Math.max(20, (separation / 2 + 3.1) / (0.44 * aspect) + 3);
      camera.position.set((x + reference.x) / 2, altitude, z - 1.85);
      camera.rotation.set(-Math.PI / 2, 0, 0);
      ghost.group.position.set(reference.x, 3, z - 3.7);
      anchor.set(reference.x, 3.2, z - 5.2);
    } else {
      const zoom = Math.max(clamp(1.48 / aspect, 1, 1.85), (0.4 * separation + 2.1) / (3 * aspect));
      camera.position.set(center, 3 + 2.5 * zoom, z + 7.6 * zoom);
      camera.rotation.set(-0.255, 0, 0);
      ghost.group.position.set(reference.x, 3 + 0.77 * zoom, z - 4.6 * zoom);
      anchor.copy(ghost.group.position);
      anchor.y += 0.52 + Math.abs(reference.bank);
    }
    renderer.render(scene, camera);
    anchor.project(camera);
    return { x: (1 + anchor.x) / 2, y: (1 - anchor.y) / 2 };
  }

  function dispose() {
    const geometries = new Set();
    scene.traverse(obj => {
      if (obj.isInstancedMesh) obj.dispose();
      if (obj.geometry) geometries.add(obj.geometry);
      obj.material?.map?.dispose();
      obj.material?.dispose();
    });
    geometries.forEach(geometry => geometry.dispose());
    renderer.dispose();
  }

  return { draw, dispose };
}

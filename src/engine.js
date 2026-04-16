import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';

// ── Scene ─────────────────────────────────────────────────────────────────────
export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0804);
scene.fog = new THREE.Fog(0x0a0804, 20, 80);

// ── Camera ────────────────────────────────────────────────────────────────────
export const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 200);
camera.position.set(-20, 1.7, -20);

// ── Renderer ──────────────────────────────────────────────────────────────────
export const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.getElementById('app').appendChild(renderer.domElement);

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ── Pointer Lock Controls ─────────────────────────────────────────────────────
export const controls = new PointerLockControls(camera, renderer.domElement);
scene.add(controls.getObject());

// ── Clock ─────────────────────────────────────────────────────────────────────
export const clock = new THREE.Clock();

// ── Walk Physics ──────────────────────────────────────────────────────────────
const PLAYER_HEIGHT = 1.7;
const WALK_SPEED    = 7.0;
const GRAVITY       = 18;
const JUMP_POWER    = 7;

export const walkState = {
  velY:     0,
  onGround: true,
  keys:     {},
};

document.addEventListener('keydown', e => { walkState.keys[e.code] = true; });
document.addEventListener('keyup',   e => { walkState.keys[e.code] = false; });

// Wall segments: { x0,z0, x1,z1 } — player is a circle radius 0.4
// Populated by world.js after building rooms
export const wallSegments = [];

// AABB obstacles (for machines, furniture): { minX,maxX,minZ,maxZ }
export const obstacles = [];

const _dir = new THREE.Vector3();

export function updateWalk(delta, isPaused) {
  if (isPaused) return;
  const k = walkState.keys;

  // Gravity
  if (!walkState.onGround) {
    walkState.velY -= GRAVITY * delta;
  }

  // Horizontal movement
  const forward = new THREE.Vector3();
  camera.getWorldDirection(forward);
  forward.y = 0; forward.normalize();
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0,1,0));

  let mx = 0, mz = 0;
  if (k['KeyW'] || k['ArrowUp'])   { mx += forward.x; mz += forward.z; }
  if (k['KeyS'] || k['ArrowDown']) { mx -= forward.x; mz -= forward.z; }
  if (k['KeyA'] || k['ArrowLeft']) { mx -= right.x;   mz -= right.z; }
  if (k['KeyD'] || k['ArrowRight']){ mx += right.x;   mz += right.z; }

  const len = Math.sqrt(mx*mx + mz*mz);
  if (len > 0) { mx /= len; mz /= len; }

  const spd = WALK_SPEED * delta;
  let nx = camera.position.x + mx * spd;
  let nz = camera.position.z + mz * spd;

  // Simple AABB obstacle push-out (radius 0.4)
  const R = 0.4;
  for (const o of obstacles) {
    const cx = Math.max(o.minX, Math.min(nx, o.maxX));
    const cz = Math.max(o.minZ, Math.min(nz, o.maxZ));
    const dx = nx - cx, dz = nz - cz;
    const dist = Math.sqrt(dx*dx + dz*dz);
    if (dist < R && dist > 0) {
      nx += (dx/dist) * (R - dist);
      nz += (dz/dist) * (R - dist);
    }
  }

  // Wall segment push-out
  for (const w of wallSegments) {
    pushOutOfWall(w, nx, nz, R, result => { nx = result.x; nz = result.z; });
  }

  camera.position.x = nx;
  camera.position.z = nz;

  // Vertical
  camera.position.y += walkState.velY * delta;
  const floorY = getFloorY(camera.position.x, camera.position.z);
  if (camera.position.y <= floorY + PLAYER_HEIGHT) {
    camera.position.y = floorY + PLAYER_HEIGHT;
    walkState.velY = 0;
    walkState.onGround = true;
  } else {
    walkState.onGround = false;
  }

  // Jump
  if ((k['Space']) && walkState.onGround) {
    walkState.velY = JUMP_POWER;
    walkState.onGround = false;
  }
}

// Floor height — all rooms are at y=0, some platforms at y=1
function getFloorY(x, z) {
  return 0;
}

// Push player circle out of a wall segment (thick wall)
// Wall is defined as a thick box: {minX,maxX,minZ,maxZ}
function pushOutOfWall(w, x, z, r, cb) {
  const cx = Math.max(w.minX, Math.min(x, w.maxX));
  const cz = Math.max(w.minZ, Math.min(z, w.maxZ));
  const dx = x - cx, dz = z - cz;
  const dist = Math.sqrt(dx*dx + dz*dz);
  if (dist < r) {
    const pen = r - dist;
    if (dist < 0.001) {
      cb({ x: x, z: z + r }); // edge case
    } else {
      cb({ x: x + (dx/dist)*pen, z: z + (dz/dist)*pen });
    }
  }
}

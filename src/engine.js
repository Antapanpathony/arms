import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';

export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x5a5040);
scene.fog = new THREE.Fog(0x5a5040, 55, 150);

export const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 200);
camera.position.set(-20, 1.7, -20);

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

export const controls = new PointerLockControls(camera, renderer.domElement);
scene.add(controls.getObject());

export const clock = new THREE.Clock();

// ── Walk physics ──────────────────────────────────────────────────────────────
const PLAYER_HEIGHT = 1.7;
const WALK_SPEED    = 7.5;
const GRAVITY       = 20;
const R             = 0.45; // player collision radius

export const walkState = { velY: 0, onGround: true, keys: {} };
document.addEventListener('keydown', e => { walkState.keys[e.code] = true;  });
document.addEventListener('keyup',   e => { walkState.keys[e.code] = false; });

// All collision boxes — walls and obstacles share this array
// { minX, maxX, minZ, maxZ }
export const colliders = [];

// Separate X then Z — the only way to get smooth wall-sliding without zigzag
function resolveX(nx, z, R) {
  for (const b of colliders) {
    // Closest point on box in Z
    const cz = Math.max(b.minZ, Math.min(z, b.maxZ));
    const dz = z - cz;
    // Only relevant if Z overlap is within radius
    if (dz * dz >= R * R) continue;
    // Check X penetration
    if (nx > b.minX - R && nx < b.maxX + R) {
      // Push to nearest X edge
      const mid = (b.minX + b.maxX) * 0.5;
      nx = nx < mid ? b.minX - R : b.maxX + R;
    }
  }
  return nx;
}

function resolveZ(x, nz, R) {
  for (const b of colliders) {
    const cx = Math.max(b.minX, Math.min(x, b.maxX));
    const dx = x - cx;
    if (dx * dx >= R * R) continue;
    if (nz > b.minZ - R && nz < b.maxZ + R) {
      const mid = (b.minZ + b.maxZ) * 0.5;
      nz = nz < mid ? b.minZ - R : b.maxZ + R;
    }
  }
  return nz;
}

export function updateWalk(delta, isPaused) {
  if (isPaused) return;
  const k = walkState.keys;

  // Gravity
  if (!walkState.onGround) walkState.velY -= GRAVITY * delta;

  // Movement direction from camera
  const fwd = new THREE.Vector3();
  camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
  const rgt = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0));

  let mx = 0, mz = 0;
  if (k['KeyW'] || k['ArrowUp'])    { mx += fwd.x; mz += fwd.z; }
  if (k['KeyS'] || k['ArrowDown'])  { mx -= fwd.x; mz -= fwd.z; }
  if (k['KeyA'] || k['ArrowLeft'])  { mx -= rgt.x; mz -= rgt.z; }
  if (k['KeyD'] || k['ArrowRight']) { mx += rgt.x; mz += rgt.z; }
  const len = Math.sqrt(mx * mx + mz * mz);
  if (len > 0) { mx /= len; mz /= len; }

  const spd = WALK_SPEED * delta;

  // X: move then resolve
  const nx = resolveX(camera.position.x + mx * spd, camera.position.z, R);
  camera.position.x = nx;

  // Z: move then resolve (using already-resolved X)
  const nz = resolveZ(camera.position.x, camera.position.z + mz * spd, R);
  camera.position.z = nz;

  // Vertical
  camera.position.y += walkState.velY * delta;
  if (camera.position.y <= PLAYER_HEIGHT) {
    camera.position.y = PLAYER_HEIGHT;
    walkState.velY = 0;
    walkState.onGround = true;
  } else {
    walkState.onGround = false;
  }

  if ((k['Space']) && walkState.onGround) {
    walkState.velY = 7;
    walkState.onGround = false;
  }
}

// Kept for legacy compatibility — world.js now uses colliders directly
export const wallSegments = colliders;
export const obstacles    = colliders;

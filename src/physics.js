import * as THREE from 'three';
import { camera } from './engine.js';
import { state, gameState } from './data.js';

const _forward = new THREE.Vector3();
const _euler   = new THREE.Euler(0, 0, 0, 'YXZ');

// Matches the height formula used in environment.js buildEnvironment()
function terrainHeightAt(x, z) {
  return Math.sin(x * 0.03)  * Math.cos(z * 0.025)  * 12
       + Math.sin(x * 0.07 + 1.3) * Math.cos(z * 0.055 + 0.9) * 6;
}

export function updateFlightPhysics(delta) {
  if (!state.currentAircraft) return;
  const { mapKeys } = state;

  // ── THROTTLE  (W = more, S = less) ──────────────────────────────────
  if (mapKeys['KeyW'] || mapKeys['ArrowUp'])   state.throttle = Math.min(1.0,  state.throttle + 0.55 * delta);
  if (mapKeys['KeyS'] || mapKeys['ArrowDown'])  state.throttle = Math.max(0.05, state.throttle - 0.55 * delta);

  // ── FORWARD MOTION ────────────────────────────────────────────────
  const speed = state.currentAircraft.speed * state.throttle;
  camera.getWorldDirection(_forward);
  camera.position.addScaledVector(_forward, speed * delta);

  // ── TERRAIN COLLISION ─────────────────────────────────────────────
  // Sample the procedural terrain height at current X/Z and enforce a
  // minimum clearance so the player can't fly through hills or the ground.
  const px = camera.position.x;
  const pz = camera.position.z;

  // Airstrip zones are flat — use 0 as terrain height there
  const nearFriendlyStrip = Math.abs(pz - gameState.airstrip.friendly.position.z) < 120;
  const nearEnemyStrip    = Math.abs(pz - gameState.airstrip.enemy.position.z)    < 120;
  const rawTerrainH = (nearFriendlyStrip || nearEnemyStrip) ? 0 : terrainHeightAt(px, pz);
  const minAlt = rawTerrainH + 7;   // 7-unit clearance above terrain surface

  if (camera.position.y < minAlt) {
    camera.position.y = minAlt;
    // Level the nose off if pointing steeply into the ground
    _euler.setFromQuaternion(camera.quaternion, 'YXZ');
    if (_euler.x > 0.08) {
      _euler.x = 0.08;
      camera.quaternion.setFromEuler(_euler);
    }
    // Scratch the hull if crashing (fast dive)
    if (_forward.y > 0.25) gameState.health -= 8;
  }

  if (camera.position.y > 850) camera.position.y = 850;

  // ── MAP BOUNDS ────────────────────────────────────────────────────
  const B = 575;
  if (camera.position.x < -B) camera.position.x = -B;
  if (camera.position.x >  B) camera.position.x =  B;
  if (camera.position.z < -B) camera.position.z = -B;
  if (camera.position.z >  B) camera.position.z =  B;
}

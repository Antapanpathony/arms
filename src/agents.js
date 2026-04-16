import * as THREE from 'three';
import { scene, camera } from './engine.js';
import { agents, activeProjectiles, state, gameState, aircraftCatalog } from './data.js';
import { buildAircraftMesh } from './theme.js';

const US_POOL  = ['f4phantom', 'a1skyraider'];
const NVA_POOL = ['mig17', 'mig21'];

export function spawnEntities(mode) {
  // Remove old agents
  for (const a of agents) scene.remove(a.mesh);
  agents.length = 0;

  const faction   = gameState.playerFaction;
  const pool      = faction === 'us' ? NVA_POOL : US_POOL;
  const enemyZ    = faction === 'us' ? -350 : 350;
  const count     = 4;
  const desigIdx  = Math.floor(Math.random() * count);

  for (let i = 0; i < count; i++) {
    const key  = pool[i % pool.length];
    const isD  = (i === desigIdx);
    const ag   = new AircraftAgent(key, isD, enemyZ);
    ag.mesh.position.set(
      (Math.random() - 0.5) * 200,
      80 + Math.random() * 80,
      enemyZ + (Math.random() - 0.5) * 120
    );
    agents.push(ag);
  }

  state.designatedTarget = agents.find(a => a.isDesignated) || null;
}

export class AircraftAgent {
  constructor(aircraftKey, isDesignated, enemyBaseZ) {
    this.aircraftKey  = aircraftKey;
    this.aircraftDef  = aircraftCatalog[aircraftKey];
    this.isDesignated = isDesignated;
    this.team = 1;

    const diff = state.difficultyMult;
    this.health    = this.aircraftDef.health * diff * (isDesignated ? 1.6 : 1.0);
    this.maxHealth = this.health;
    this.speed     = this.aircraftDef.speed * (0.42 + Math.random() * 0.16) * (isDesignated ? 1.25 : 1.0);
    this.lastFired        = 0;
    this.lastMissileFired = 0;
    this.mode = 'patrol';

    // Patrol parameters
    this.orbitRadius  = 60 + Math.random() * 70;
    this.orbitAngle   = Math.random() * Math.PI * 2;
    this.orbitSpeed   = (0.22 + Math.random() * 0.22) * (Math.random() > 0.5 ? 1 : -1);
    this.orbitCenterX = (Math.random() - 0.5) * 240;
    this.orbitCenterZ = enemyBaseZ + (Math.random() - 0.5) * 80;
    this.orbitAlt     = 75 + Math.random() * 90;

    this.mesh = buildAircraftMesh(this.aircraftDef, isDesignated);
    scene.add(this.mesh);

    // Pre-allocated scratch
    this._toTarget  = new THREE.Vector3();
    this._targetPos = new THREE.Vector3();
  }

  takeDamage(dmg) {
    this.health -= dmg;
    // Quick white flash
    this.mesh.traverse(child => {
      if (child.isMesh && child.material && child.material.emissive) {
        const orig = child.material.emissive.getHex();
        child.material.emissive.setHex(0xffffff);
        setTimeout(() => child.material.emissive && child.material.emissive.setHex(orig), 80);
      }
    });
    return this.health <= 0;
  }

  update(delta) {
    const distToPlayer = this.mesh.position.distanceTo(camera.position);

    // ── Mode transitions ────────────────────────────────────────────
    if      (distToPlayer < 450)  this.mode = 'intercept';
    else if (distToPlayer > 650)  this.mode = 'patrol';

    // ── Break-off zone: never enter the player's cockpit ────────────
    // If inside MIN_DIST, enter a timed break-away pass instead of
    // continuing to drive into the player.
    const MIN_DIST = 38;
    if (distToPlayer < MIN_DIST) {
      // Fly tangentially away (perpendicular + slight climb)
      const breakDir = new THREE.Vector3(
        Math.cos(this.orbitAngle + Math.PI / 2),
        0.18,
        Math.sin(this.orbitAngle + Math.PI / 2)
      ).normalize();
      this.mesh.position.addScaledVector(breakDir, this.speed * 1.6 * delta);
      // Re-point the nose in the escape direction
      const lookAway = this.mesh.position.clone().add(breakDir.clone().negate());
      this.mesh.lookAt(lookAway);
      // Pull to a wider orbit so we don't immediately come back
      this.mode = 'patrol';
      this.orbitCenterX = this.mesh.position.x;
      this.orbitCenterZ = this.mesh.position.z;
      this.orbitRadius  = Math.max(this.orbitRadius, 90);
      // Still fire while passing
      if (distToPlayer < 200) this._fireWeapons();
      // Altitude guard
      if (this.mesh.position.y < 14) this.mesh.position.y = 14;
      return;
    }

    // ── Normal movement ──────────────────────────────────────────────
    if (this.mode === 'patrol') {
      this.orbitAngle += this.orbitSpeed * delta;
      this._targetPos.set(
        this.orbitCenterX + Math.cos(this.orbitAngle) * this.orbitRadius,
        this.orbitAlt,
        this.orbitCenterZ + Math.sin(this.orbitAngle) * this.orbitRadius
      );
    } else {
      // Aim for a point slightly ahead of the player (lead pursuit)
      // and offset so the agent doesn't zero in on the exact camera pos
      this._targetPos.copy(camera.position);
      // Offset in a circle around the player to encourage fly-by
      const circleOffset = 55;
      this._targetPos.x += Math.cos(this.orbitAngle) * circleOffset;
      this._targetPos.z += Math.sin(this.orbitAngle) * circleOffset;
      this.orbitAngle   += this.orbitSpeed * 0.35 * delta; // slowly rotate aim-point
      if (this._targetPos.y < 20) this._targetPos.y = 20;
    }

    this._toTarget.subVectors(this._targetPos, this.mesh.position);
    if (this._toTarget.lengthSq() > 0.25) {
      this._toTarget.normalize();
      this.mesh.position.addScaledVector(this._toTarget, this.speed * delta);
      // Orient nose (-Z) toward destination
      const lookPt = this.mesh.position.clone().add(this._toTarget.clone().negate());
      this.mesh.lookAt(lookPt);
    }

    // Altitude guard
    if (this.mesh.position.y < 14) this.mesh.position.y = 14;
    if (this.mesh.position.y > 500) this.mesh.position.y = 500;

    // Fire weapons when in range
    if (distToPlayer < 320) this._fireWeapons();
  }

  _fireWeapons() {
    const now = Date.now();
    const def = this.aircraftDef;
    const dist = this.mesh.position.distanceTo(camera.position);

    // Cannon — close range
    if (def.cannon && dist < 220) {
      const rate = def.cannon.fireRate * (this.isDesignated ? 1.5 : 2.5);
      if (now - this.lastFired > rate) {
        this.lastFired = now;
        this._spawnShell(def.cannon, false);
      }
    }

    // Missiles — longer range, infrequent
    if (def.missiles && dist < 320) {
      const mRate = def.missiles.fireRate * (this.isDesignated ? 3 : 5);
      if (now - this.lastMissileFired > mRate) {
        this.lastMissileFired = now;
        this._spawnShell(def.missiles, true);
      }
    }
  }

  _spawnShell(wpn, isMissile) {
    const dir = new THREE.Vector3().subVectors(camera.position, this.mesh.position).normalize();
    const spread = isMissile ? 0.015 : 0.065;
    dir.x += (Math.random() - 0.5) * spread;
    dir.y += (Math.random() - 0.5) * spread;
    dir.normalize();

    const radius = isMissile ? 0.45 : 0.18;
    const proj = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 6, 6),
      new THREE.MeshBasicMaterial({ color: wpn.color || 0xff4400 })
    );
    proj.position.copy(this.mesh.position);
    scene.add(proj);

    activeProjectiles.push({
      mesh: proj,
      velocity: dir.clone().multiplyScalar(isMissile ? (wpn.speed || 180) : 220),
      gravity: isMissile ? 0 : 0,   // enemy projectiles fly level
      team: 1,
      owner: this.mesh,
      damage: wpn.damage,
      blastRadius: isMissile ? (wpn.blastRadius || 18) : 3,
      proxyRadius: isMissile ? 16 : 2.5,
      born: Date.now(),
      fuse: isMissile ? 7000 : 3200,
      isBomb: false,
      isMissile,
      isHoming: isMissile,   // enemy missiles home on player
      lockAgent: null,       // enemy missiles target player via proxyRadius, not lockAgent
      flareTarget: null,
    });
  }
}

import * as THREE from 'three';
import { scene, camera } from './engine.js';
import { agents, lasers, activeProjectiles, explosions, state, gameState } from './data.js';

// ── Gun group (empty — crosshair is the reticle) ───────────────────────────
export const gunGroup = new THREE.Group();
export let gunMaterialGlow = null;
export let gunMesh = null;

export function initCombat() {
  gunGroup.visible = false;
  camera.add(gunGroup);
}

// ── Flare system ─────────────────────────────────────────────────────────────
export const flares = [];   // live flare particles

export function deployFlares() {
  if (state.flareCount <= 0) return;
  state.flareCount--;

  const flareMat = new THREE.MeshBasicMaterial({ color: 0xffee44, transparent: true, opacity: 1.0 });
  const flareGeo = new THREE.SphereGeometry(0.55, 6, 6);

  for (let i = 0; i < 4; i++) {
    const mesh = new THREE.Mesh(flareGeo, flareMat.clone());
    mesh.position.copy(camera.position);
    mesh.position.x += (Math.random() - 0.5) * 6;
    mesh.position.z += (Math.random() - 0.5) * 6;
    scene.add(mesh);

    const vel = new THREE.Vector3(
      (Math.random() - 0.5) * 22,
      -8 - Math.random() * 8,
      (Math.random() - 0.5) * 22
    );
    flares.push({ mesh, velocity: vel, born: Date.now(), duration: 3200 });
  }
}

export function updateFlares(delta) {
  const now = Date.now();
  for (let i = flares.length - 1; i >= 0; i--) {
    const f = flares[i];
    f.mesh.position.addScaledVector(f.velocity, delta);
    f.velocity.y -= 6 * delta;
    const age = now - f.born;
    if (age > f.duration) {
      scene.remove(f.mesh);
      flares.splice(i, 1);
    } else {
      // Flicker effect
      f.mesh.material.opacity = (1 - age / f.duration) * (0.6 + Math.sin(now * 0.025) * 0.4);
    }
  }
}

// ── Lock-on scan (called every frame while in-flight) ────────────────────────
const _fwd = new THREE.Vector3();
const _toAg = new THREE.Vector3();

export function updateLockOn() {
  if (state.fireMode !== 'missile' || agents.length === 0) {
    if (state.fireMode !== 'missile') state.lockTarget = null;
    return;
  }
  camera.getWorldDirection(_fwd);

  let bestScore = -Infinity;
  let bestAgent = null;

  for (const ag of agents) {
    if (ag.health <= 0) continue;
    _toAg.subVectors(ag.mesh.position, camera.position);
    const dist = _toAg.length();
    if (dist > 550) continue;
    _toAg.normalize();
    const align = _fwd.dot(_toAg);   // 1 = dead ahead, -1 = behind
    if (align < 0.45) continue;       // outside ~63° half-cone
    const score = align * 2 - dist / 300;
    if (score > bestScore) { bestScore = score; bestAgent = ag; }
  }

  state.lockTarget = bestAgent;
}

// ── Module-level scratch ──────────────────────────────────────────────────────
const raycaster = new THREE.Raycaster();

// ── Reload no-op (API compat) ─────────────────────────────────────────────────
export function startReload() {}

// ── Player Fire ───────────────────────────────────────────────────────────────
export function shoot() {
  const weapon = state.currentWeapon;
  if (!weapon) return;
  if (weapon.ammo !== undefined && weapon.ammo <= 0) return;

  const now = Date.now();
  if (now - weapon.lastFired < weapon.fireRate) return;
  weapon.lastFired = now;
  if (weapon.ammo !== undefined && weapon.ammo < 99990) weapon.ammo--;

  if (state.fireMode === 'bomb')    return _dropBomb(weapon, now);
  if (state.fireMode === 'missile') return _launchMissile(weapon, now);
  _fireCannon(weapon, now);
}

// ── Cannon ────────────────────────────────────────────────────────────────────
function _fireCannon(weapon, now) {
  const rays = weapon.rays || 1;
  for (let r = 0; r < rays; r++) {
    const dir = new THREE.Vector3(0, 0, -1);
    dir.x += (Math.random() - 0.5) * (weapon.spread || 0.01);
    dir.y += (Math.random() - 0.5) * (weapon.spread || 0.01);
    dir.applyQuaternion(camera.quaternion).normalize();

    raycaster.set(camera.position, dir);
    raycaster.far = 800;

    const hits = raycaster.intersectObjects(scene.children, true);
    const endpoint = new THREE.Vector3();
    raycaster.ray.at(800, endpoint);

    for (const hit of hits) {
      // ── Agent hit ──────────────────────────────────────────────
      let agentHit = false;
      for (let i = agents.length - 1; i >= 0; i--) {
        let matched = false;
        agents[i].mesh.traverse(c => { if (c === hit.object) matched = true; });
        if (matched) {
          agentHit = true;
          endpoint.copy(hit.point);
          if (agents[i].team !== 0) {
            const dead = agents[i].takeDamage(weapon.damage);
            if (dead) {
              gameState.score += agents[i].isDesignated ? 500 : 100;
              if (agents[i].isDesignated) gameState.designatedKilled = true;
              if (state.designatedTarget === agents[i]) state.designatedTarget = null;
              if (state.lockTarget === agents[i]) state.lockTarget = null;
              scene.remove(agents[i].mesh);
              agents.splice(i, 1);
            }
          }
          break;
        }
      }
      if (agentHit) break;

      // ── Enemy airstrip hit ─────────────────────────────────────
      // Walk up ancestor chain to find isSolid / isAirstrip tag
      let obj = hit.object;
      let isEnemyStrip = false;
      while (obj) {
        if (obj.userData && obj.userData.isAirstrip === 'enemy') { isEnemyStrip = true; break; }
        obj = obj.parent;
      }
      if (isEnemyStrip) {
        endpoint.copy(hit.point);
        const eas = gameState.airstrip.enemy;
        if (!eas.destroyed) {
          eas.health -= weapon.damage * 0.18;
          if (eas.health <= 0) { eas.health = 0; eas.destroyed = true; }
        }
        // Small impact flash
        _spawnImpactFlash(hit.point, weapon.color || 0xffee88, 3);
        break;
      }
    }

    // Tracer line
    const geo = new THREE.BufferGeometry().setFromPoints([camera.position.clone(), endpoint]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: weapon.color || 0xffee88 }));
    scene.add(line);
    lasers.push({ mesh: line, born: now });
  }
}

// ── Missile ───────────────────────────────────────────────────────────────────
function _launchMissile(weapon, now) {
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
  const pos = camera.position.clone().addScaledVector(dir, 3);

  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.35, 1.4, 8),
    new THREE.MeshBasicMaterial({ color: weapon.color || 0x00ccff })
  );
  mesh.rotation.x = Math.PI / 2;
  mesh.position.copy(pos);
  scene.add(mesh);

  // Missile exhaust trail light
  const mLight = new THREE.PointLight(weapon.color || 0x00aaff, 2, 12);
  mesh.add(mLight);

  activeProjectiles.push({
    mesh,
    velocity: dir.multiplyScalar(weapon.speed || 200),
    gravity: 10,          // gentle arc → naturally descends toward ground targets
    team: 0,
    owner: camera,
    damage: weapon.damage,
    blastRadius: weapon.blastRadius || 22,
    proxyRadius: 18,
    born: now,
    fuse: 9000,
    isBomb: false,
    isMissile: true,
    isHoming: true,
    lockAgent: state.lockTarget,   // snapshot the current lock at fire time
    flareTarget: null,
  });
}

// ── Bomb ──────────────────────────────────────────────────────────────────────
function _dropBomb(weapon, now) {
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
  const pos = camera.position.clone();
  pos.y -= 1.5;

  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.35, 1.8, 8),
    new THREE.MeshStandardMaterial({ color: weapon.color || 0xff7700, emissive: weapon.color || 0xff7700, emissiveIntensity: 0.4 })
  );
  mesh.rotation.x = Math.PI / 2;
  mesh.position.copy(pos);
  scene.add(mesh);

  const spd = state.currentAircraft ? state.currentAircraft.speed * state.throttle : 80;
  activeProjectiles.push({
    mesh,
    velocity: new THREE.Vector3(dir.x * spd * 0.6, dir.y * spd * 0.3 - 15, dir.z * spd * 0.6),
    gravity: 55,
    team: 0,
    owner: camera,
    damage: weapon.damage,
    blastRadius: weapon.blastRadius || 50,
    proxyRadius: 30,
    born: now,
    fuse: 14000,
    isBomb: true,
    isMissile: false,
    isHoming: false,
  });
}

// ── Laser tracer cleanup ──────────────────────────────────────────────────────
export function updateLasers() {
  const now = Date.now();
  for (let i = lasers.length - 1; i >= 0; i--) {
    if (now - lasers[i].born > 80) {
      scene.remove(lasers[i].mesh);
      lasers[i].mesh.geometry.dispose();
      lasers[i].mesh.material.dispose();
      lasers.splice(i, 1);
    }
  }
}

// ── Projectile update ─────────────────────────────────────────────────────────
const _steer = new THREE.Vector3();

export function updateProjectiles(delta) {
  const now = Date.now();

  for (let i = activeProjectiles.length - 1; i >= 0; i--) {
    const p = activeProjectiles[i];

    // ── Gravity ──────────────────────────────────────────────────
    if (p.gravity) p.velocity.y -= p.gravity * delta;

    // ── Homing guidance (player missiles) ────────────────────────
    if (p.isHoming && p.team === 0) {
      const target = p.lockAgent && p.lockAgent.health > 0 ? p.lockAgent.mesh.position : null;
      if (target) {
        const spd = p.velocity.length();
        _steer.subVectors(target, p.mesh.position).normalize().multiplyScalar(spd);
        p.velocity.lerp(_steer, 0.055);            // gentle turn rate
        p.velocity.normalize().multiplyScalar(spd); // constant speed
      }
    }

    // ── Flare seduction (enemy homing missiles) ───────────────────
    if (p.isHoming && p.team === 1 && flares.length > 0 && !p.flareTarget) {
      // Each frame there's a small chance a flare seduces the missile
      if (Math.random() < 0.022) {
        p.flareTarget = flares[Math.floor(Math.random() * flares.length)];
      }
    }
    if (p.flareTarget) {
      if (!flares.includes(p.flareTarget)) {
        p.flareTarget = null; // flare burned out
      } else {
        const spd = p.velocity.length();
        _steer.subVectors(p.flareTarget.mesh.position, p.mesh.position).normalize().multiplyScalar(spd);
        p.velocity.lerp(_steer, 0.12);
        p.velocity.normalize().multiplyScalar(spd);
      }
    }

    // ── Move ──────────────────────────────────────────────────────
    p.mesh.position.addScaledVector(p.velocity, delta);
    // Orient missile nose along velocity
    if (p.isMissile || p.isBomb) {
      const ahead = p.mesh.position.clone().add(p.velocity.clone().normalize().negate());
      p.mesh.lookAt(ahead);
    }

    let exploded = false;

    // ── Ground hit (player projectiles — bombs AND missiles) ──────
    if (!exploded && p.team === 0 && p.mesh.position.y < 1.8) {
      exploded = true;
      detonateExplosion(p, p.mesh.position.clone());
    }

    // ── Proximity: player projectile vs agents ────────────────────
    if (!exploded && p.team === 0) {
      for (let j = agents.length - 1; j >= 0; j--) {
        const ag = agents[j];
        if (ag.health <= 0) continue;
        if (p.mesh.position.distanceTo(ag.mesh.position) < (p.proxyRadius || 3)) {
          exploded = true;
          const dead = ag.takeDamage(p.damage);
          if (dead) {
            gameState.score += ag.isDesignated ? 500 : 100;
            if (ag.isDesignated) gameState.designatedKilled = true;
            if (state.designatedTarget === ag) state.designatedTarget = null;
            if (state.lockTarget === ag) state.lockTarget = null;
            scene.remove(ag.mesh);
            agents.splice(j, 1);
          }
          detonateExplosion(p, p.mesh.position.clone());
          break;
        }
      }
    }

    // ── Proximity: enemy projectile vs player ─────────────────────
    if (!exploded && p.team === 1) {
      if (p.mesh.position.distanceTo(camera.position) < (p.proxyRadius || 2.5)) {
        exploded = true;
        gameState.health -= p.damage * 0.12;
        detonateExplosion(p, p.mesh.position.clone());
      }
    }

    // ── Fuse timeout — ALL projectiles explode ────────────────────
    if (!exploded && now - p.born > p.fuse) {
      exploded = true;
      detonateExplosion(p, p.mesh.position.clone());
    }

    if (exploded) {
      scene.remove(p.mesh);
      activeProjectiles.splice(i, 1);
    }
  }
}

// ── Detonation ────────────────────────────────────────────────────────────────
export function detonateExplosion(p, impactPoint) {
  // ── Enemy airstrip damage (player weapons only) ───────────────
  if (p.team === 0) {
    const eas = gameState.airstrip.enemy;
    if (!eas.destroyed) {
      const dx = impactPoint.x - eas.position.x;
      const dz = impactPoint.z - eas.position.z;
      const flatDist = Math.sqrt(dx * dx + dz * dz);
      const effectRange = p.blastRadius + 90;
      if (flatDist < effectRange) {
        const frac = Math.max(0, 1 - flatDist / effectRange);
        eas.health -= p.damage * frac * 0.32;
        if (eas.health <= 0) { eas.health = 0; eas.destroyed = true; }
      }
    }
  }

  // ── Area damage to agents ─────────────────────────────────────
  for (let i = agents.length - 1; i >= 0; i--) {
    const ag = agents[i];
    if (ag.health <= 0 || ag.team === p.team) continue;
    const d = ag.mesh.position.distanceTo(impactPoint);
    if (d < p.blastRadius) {
      const dead = ag.takeDamage(p.damage * (1 - d / p.blastRadius));
      if (dead) {
        gameState.score += ag.isDesignated ? 500 : 100;
        if (ag.isDesignated) gameState.designatedKilled = true;
        if (state.designatedTarget === ag) state.designatedTarget = null;
        if (state.lockTarget === ag) state.lockTarget = null;
        scene.remove(ag.mesh);
        agents.splice(i, 1);
      }
    }
  }

  // ── Player splash damage ──────────────────────────────────────
  if (p.team === 1) {
    const d = camera.position.distanceTo(impactPoint);
    if (d < p.blastRadius) gameState.health -= p.damage * (1 - d / p.blastRadius) * 0.1;
  }

  // ── Visual explosion ──────────────────────────────────────────
  const color = p.isBomb ? 0xff4400 : (p.isMissile ? 0xff9900 : 0xff6600);
  const exp = new THREE.Mesh(
    new THREE.SphereGeometry(1, 10, 10),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.88 })
  );
  exp.position.copy(impactPoint);
  scene.add(exp);
  explosions.push({ mesh: exp, born: Date.now(), maxScale: Math.min(p.blastRadius * 0.65, 60) });

  if (p.isBomb || (p.isMissile && p.blastRadius > 30)) {
    const smoke = new THREE.Mesh(
      new THREE.SphereGeometry(1, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x443322, transparent: true, opacity: 0.55 })
    );
    smoke.position.set(impactPoint.x, impactPoint.y + 6, impactPoint.z);
    scene.add(smoke);
    explosions.push({ mesh: smoke, born: Date.now(), maxScale: p.blastRadius * 0.45 });
  }
}

export function updateExplosions(delta) {
  const now = Date.now();
  for (let i = explosions.length - 1; i >= 0; i--) {
    const e = explosions[i];
    const age = now - e.born;
    const dur = 500;
    if (age > dur) {
      scene.remove(e.mesh);
      explosions.splice(i, 1);
    } else {
      const t = age / dur;
      const s = 1 + t * e.maxScale;
      e.mesh.scale.set(s, s, s);
      e.mesh.material.opacity = (1 - t) * 0.88;
    }
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function _spawnImpactFlash(point, color, maxScale) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 6, 6),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 })
  );
  mesh.position.copy(point);
  scene.add(mesh);
  explosions.push({ mesh, born: Date.now(), maxScale });
}

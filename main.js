import * as THREE from 'three';
import { scene, camera, renderer, controls, clock, updateWalk } from './src/engine.js';
import { gState, economy, reputation, pushEvent, fmtMoney, activeContracts, researchQueue, RESEARCH_TREES, worldEvents, getLine } from './src/data.js';
import { buildWorld, liveObjects } from './src/world.js';
import { checkInteraction } from './src/interaction.js';
import { tickDay, updateHUD } from './src/systems.js';
import { updateScreenTexturesFull, closeTerminal, isTerminalOpen } from './src/terminals.js';

// ── Expose game data for canvas drawing functions ─────────────────────────────
window._gameRefs = { economy, reputation, fmtMoney, activeContracts, researchQueue, RESEARCH_TREES, worldEvents };

// ── Build world ───────────────────────────────────────────────────────────────
buildWorld();

// ── Screen texture update interval (every 2s real time) ───────────────────────
let screenUpdateTimer = 0;

// ── Menu & input ──────────────────────────────────────────────────────────────
document.getElementById('btn-start').addEventListener('click', () => {
  document.getElementById('menu-overlay').classList.add('hidden');
  controls.lock();
});

document.getElementById('btn-resume').addEventListener('click', () => {
  document.getElementById('pause-overlay').classList.add('hidden');
  gState.paused = false;
  controls.lock();
});

document.getElementById('btn-restart').addEventListener('click', () => {
  window.location.reload();
});

controls.addEventListener('lock', () => {
  gState.started = true;
  gState.paused  = false;
});

controls.addEventListener('unlock', () => {
  if (gState.started && !gState.ended && !isTerminalOpen()) {
    gState.paused = true;
    document.getElementById('pause-overlay').classList.remove('hidden');
  }
});

// ESC key — handled by PointerLockControls automatically (unlock → shows pause)

// ── Animation loop ────────────────────────────────────────────────────────────
function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);

  if (!gState.ended) {
    // Walk physics
    updateWalk(delta, gState.paused || !controls.isLocked);

    // Day timer
    if (gState.started && !gState.paused && controls.isLocked) {
      gState.dayTimer += delta;
      if (gState.dayTimer >= gState.DAY_DURATION) {
        gState.dayTimer -= gState.DAY_DURATION;
        tickDay();
      }
    }

    // Interaction check (raycasting every frame)
    checkInteraction();

    // Screen texture update every 2 real seconds
    screenUpdateTimer += delta;
    if (screenUpdateTimer >= 2.0) {
      screenUpdateTimer = 0;
      updateScreenTexturesFull();
    }

    // HUD update
    updateHUD();

    // Animate status lights on machines
    animateStatusLights();

    // Animate production lines
    animateProductionLines(delta);
  }

  renderer.render(scene, camera);
}

// ── Status light animation (machine online = green pulse, offline = dim red) ──
let _lightPulse = 0;
function animateStatusLights() {
  _lightPulse += 0.05;
  const pulse = 0.5 + 0.5 * Math.sin(_lightPulse * 3);
  scene.traverse(obj => {
    if (obj.userData.lightMesh && obj.material) {
      const line = getLine(obj.userData.lineId);
      if (line) {
        obj.material.color.setHex(line.active
          ? (0x009922 + Math.floor(pulse * 0x006600))
          : 0x440000);
      }
    }
  });
}

// ── Production line animation ─────────────────────────────────────────────────
let _animTime = 0;
function animateProductionLines(delta) {
  _animTime += delta;
  for (const pl of liveObjects.productionLines) {
    const line = getLine(pl.lineId);
    const active = line && line.active;
    const workerCount = line ? line.workers : 0;
    const speed = active ? (0.04 + workerCount * 0.003) : 0; // belt speed

    // Move products along belt
    for (const p of pl.products) {
      p.visible = active;
      if (!active) continue;
      p.userData.progress += speed * delta;
      if (p.userData.progress > 1) p.userData.progress -= 1;
      const px = pl.beltStartX + p.userData.progress * pl.beltLen;
      p.position.set(px, 1.18, pl.beltZ + (Math.sin(_animTime * 2 + px) * 0.05));
      // Slight rotation as it moves
      p.rotation.y += delta * 0.3;
    }

    // Animate workers — show/hide based on worker count, bob when active
    for (let wi = 0; wi < pl.workers.length; wi++) {
      const w = pl.workers[wi];
      const visible = wi < workerCount;
      w.visible = visible;
      if (!visible || !active) continue;
      // Bob torso up/down
      const bob = Math.sin(_animTime * 2.5 + w.userData.bobSeed) * 0.04;
      w.position.y = bob;
      // Swing right arm (working motion)
      const arm = w.userData.armRA;
      if (arm) arm.rotation.z = -0.4 + Math.sin(_animTime * 3 + w.userData.bobSeed) * 0.4;
    }
  }
}

// ── Initial screen draw ───────────────────────────────────────────────────────
updateScreenTexturesFull();
updateHUD();
pushEvent('ARMSCORP FACILITY OPERATIONAL — NAVIGATE TO TERMINALS TO BEGIN OPERATIONS');

// ── Scanline overlay ──────────────────────────────────────────────────────────
const scanlines = document.createElement('div');
scanlines.className = 'scanline-overlay';
document.body.appendChild(scanlines);

animate();

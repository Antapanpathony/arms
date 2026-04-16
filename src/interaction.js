import * as THREE from 'three';
import { camera, scene } from './engine.js';
import { interactables } from './world.js';
import { gState } from './data.js';
import { openTerminal } from './terminals.js';

const raycaster = new THREE.Raycaster();
const CENTER = new THREE.Vector2(0, 0);
const INTERACT_DIST = 4.5;

let _nearest = null;
const _promptEl = document.getElementById('interact-prompt');

export function checkInteraction() {
  if (gState.paused || gState.ended || !gState.started) { _promptEl.textContent = ''; return; }

  raycaster.setFromCamera(CENTER, camera);
  const meshes = interactables.map(i => i.mesh);
  const hits = raycaster.intersectObjects(meshes, false);

  if (hits.length > 0 && hits[0].distance < INTERACT_DIST) {
    const hit = hits[0].object;
    const item = interactables.find(i => i.mesh === hit);
    if (item) {
      _nearest = item;
      _promptEl.textContent = item.label;
      return;
    }
  }

  _nearest = null;
  _promptEl.textContent = '';
}

export function tryInteract() {
  if (!_nearest) return;
  openTerminal(_nearest.id);
}

// E key
document.addEventListener('keydown', e => {
  if (e.code === 'KeyE') tryInteract();
});

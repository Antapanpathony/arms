import * as THREE from 'three';
import { scene, environmentGroup } from './engine.js';
import { collidableBoxes, gameState } from './data.js';

// Airstrip mesh references exported for visual-damage updates
export let enemyAirstripGroup   = null;
export let friendlyAirstripGroup = null;

export function setupLighting() {
  scene.add(new THREE.AmbientLight(0xfff0cc, 0.9));
  scene.add(new THREE.HemisphereLight(0x87ceeb, 0x3a6b3a, 1.1));

  const sun = new THREE.DirectionalLight(0xfff5cc, 3.2);
  sun.position.set(120, 350, 80);
  sun.castShadow = true;
  sun.shadow.camera.top    =  700;
  sun.shadow.camera.bottom = -700;
  sun.shadow.camera.left   = -700;
  sun.shadow.camera.right  =  700;
  sun.shadow.mapSize.width  = 2048;
  sun.shadow.mapSize.height = 2048;
  scene.add(sun);
}

export function buildEnvironment(mapType) {
  while (environmentGroup.children.length > 0)
    environmentGroup.remove(environmentGroup.children[0]);
  collidableBoxes.length = 0;

  // Airstrip placement depends on player faction
  const friendlyZ = gameState.playerFaction === 'us' ? 350 : -350;
  const enemyZ    = gameState.playerFaction === 'us' ? -350 : 350;

  // Store positions in gameState for combat hit-detection
  gameState.airstrip.friendly.position.set(0, 0, friendlyZ);
  gameState.airstrip.enemy.position.set(0, 0, enemyZ);
  gameState.airstrip.enemy.health    = gameState.airstrip.enemy.maxHealth;
  gameState.airstrip.enemy.destroyed = false;

  // ── TERRAIN ──────────────────────────────────────────────────────────────
  const SIZE = 1200;
  const geo  = new THREE.PlaneGeometry(SIZE, SIZE, 80, 80);
  const pos  = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const dFriendly = Math.abs(y - friendlyZ);
    const dEnemy    = Math.abs(y - enemyZ);
    const flatten   = Math.min(1, Math.min(dFriendly, dEnemy) / 60);
    const h = (Math.sin(x * 0.03) * Math.cos(y * 0.025) * 12
             + Math.sin(x * 0.07 + 1.3) * Math.cos(y * 0.055 + 0.9) * 6) * flatten;
    pos.setZ(i, h);
  }
  geo.computeVertexNormals();
  const terrainMesh = new THREE.Mesh(geo,
    new THREE.MeshStandardMaterial({ color: 0x3d6e3a, roughness: 1.0, metalness: 0 }));
  terrainMesh.rotation.x = -Math.PI / 2;
  terrainMesh.receiveShadow = true;
  environmentGroup.add(terrainMesh);

  // ── JUNGLE TREES ─────────────────────────────────────────────────────────
  const trunkMat   = new THREE.MeshStandardMaterial({ color: 0x5c3d1e, roughness: 1.0 });
  const canopyMats = [
    new THREE.MeshStandardMaterial({ color: 0x2d6b2d, roughness: 0.9 }),
    new THREE.MeshStandardMaterial({ color: 0x4a8f3a, roughness: 0.85 }),
    new THREE.MeshStandardMaterial({ color: 0x3a7a30, roughness: 0.9 }),
  ];
  const trunkGeo  = new THREE.CylinderGeometry(0.5, 0.85, 8, 6);
  const canopyGeo = new THREE.SphereGeometry(5, 7, 5);

  for (let i = 0; i < 500; i++) {
    const tx = (Math.random() - 0.5) * 1100;
    const tz = (Math.random() - 0.5) * 1100;
    if (Math.abs(tz - friendlyZ) < 80 || Math.abs(tz - enemyZ) < 80) continue;
    const ty = Math.sin(tx * 0.03) * Math.cos(tz * 0.025) * 12
             + Math.sin(tx * 0.07 + 1.3) * Math.cos(tz * 0.055 + 0.9) * 6;
    const h  = 6 + Math.random() * 9;
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.set(tx, ty + 4, tz);
    trunk.scale.y = h / 8;
    environmentGroup.add(trunk);
    const canopy = new THREE.Mesh(canopyGeo, canopyMats[Math.floor(Math.random() * 3)]);
    canopy.position.set(tx, ty + h + 2, tz);
    canopy.scale.set(1, 0.65 + Math.random() * 0.45, 1);
    environmentGroup.add(canopy);
  }

  // ── RIVER ────────────────────────────────────────────────────────────────
  const river = new THREE.Mesh(
    new THREE.PlaneGeometry(28, 1100),
    new THREE.MeshStandardMaterial({ color: 0x2a5f8a, metalness: 0.4, roughness: 0.3, transparent: true, opacity: 0.82 }));
  river.rotation.x = -Math.PI / 2;
  river.position.set(160, 0.3, 0);
  environmentGroup.add(river);

  // ── AIRSTRIPS ────────────────────────────────────────────────────────────
  friendlyAirstripGroup = _buildAirstrip(0, friendlyZ, 'friendly');
  enemyAirstripGroup    = _buildAirstrip(0, enemyZ,    'enemy');
  environmentGroup.add(friendlyAirstripGroup);
  environmentGroup.add(enemyAirstripGroup);

  // ── CLOUDS ───────────────────────────────────────────────────────────────
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.78, roughness: 1 });
  for (let c = 0; c < 28; c++) {
    const cx = (Math.random() - 0.5) * 1000;
    const cy = 200 + Math.random() * 180;
    const cz = (Math.random() - 0.5) * 1000;
    const cg = new THREE.Group();
    for (let j = 0; j < 5; j++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(1, 7, 5), cloudMat);
      puff.position.set((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 7, (Math.random() - 0.5) * 20);
      puff.scale.set(12 + Math.random() * 8, 5 + Math.random() * 4, 10 + Math.random() * 8);
      cg.add(puff);
    }
    cg.position.set(cx, cy, cz);
    environmentGroup.add(cg);
  }
}

function _buildAirstrip(x, z, side) {
  const group = new THREE.Group();
  const isEnemy = side === 'enemy';

  const rwColor  = isEnemy ? 0x997766 : 0x888880;
  const runwayMat = new THREE.MeshStandardMaterial({ color: rwColor, roughness: 0.95, metalness: 0.05 });

  // Runway slab
  const runway = new THREE.Mesh(new THREE.BoxGeometry(18, 0.6, 200), runwayMat);
  runway.position.set(x, 0.3, z);
  runway.receiveShadow = true;
  runway.userData.isSolid = true;
  runway.userData.isAirstrip = side;
  group.add(runway);

  // Runway centre-line markings
  const markMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (let i = -4; i <= 4; i++) {
    const mark = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.05, 10), markMat);
    mark.position.set(x, 0.66, z + i * 22);
    group.add(mark);
  }

  // Hangars
  const hangarMat = new THREE.MeshStandardMaterial({ color: 0x7a7a6a, metalness: 0.3, roughness: 0.85 });
  for (let i = 0; i < 3; i++) {
    const hangar = new THREE.Mesh(new THREE.BoxGeometry(20, 10, 16), hangarMat);
    hangar.position.set(x + 26, 5, z - 50 + i * 50);
    hangar.castShadow = true;
    hangar.receiveShadow = true;
    hangar.userData.isSolid   = true;
    hangar.userData.isAirstrip = side;
    group.add(hangar);
    collidableBoxes.push(new THREE.Box3().setFromObject(hangar));
  }

  // Control tower
  const tower = new THREE.Mesh(new THREE.BoxGeometry(8, 22, 8), hangarMat);
  tower.position.set(x + 26, 11, z);
  tower.castShadow = true;
  tower.userData.isSolid   = true;
  tower.userData.isAirstrip = side;
  group.add(tower);
  collidableBoxes.push(new THREE.Box3().setFromObject(tower));

  // AA guns (enemy side only)
  if (isEnemy) {
    const aaMat = new THREE.MeshStandardMaterial({ color: 0x445533, metalness: 0.7, roughness: 0.5 });
    [[-42, -35], [42, -35], [-42, 35], [42, 35]].forEach(([dx, dz]) => {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(2, 2.6, 3, 8), aaMat);
      base.position.set(x + dx, 1.5, z + dz);
      group.add(base);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 6, 6), aaMat);
      barrel.rotation.z = Math.PI / 4;
      barrel.position.set(x + dx + 1.2, 5, z + dz);
      group.add(barrel);
    });
  }

  return group;
}

// Called from main.js each frame to visually degrade enemy airstrip
export function updateAirstripVisuals() {
  const as = gameState.airstrip.enemy;
  if (!enemyAirstripGroup || as.destroyed) return;
  const t = 1 - (as.health / as.maxHealth);   // 0 = intact, 1 = destroyed
  enemyAirstripGroup.traverse(child => {
    if (child.isMesh && child.material && child.userData.isAirstrip === 'enemy') {
      const baseColor = new THREE.Color(0x997766);
      const burnColor = new THREE.Color(0x3a2010);
      child.material.color.lerpColors(baseColor, burnColor, t);
      if (t > 0.3) {
        child.material.emissive = child.material.emissive || new THREE.Color(0);
        child.material.emissive.setHex(0x441100);
        child.material.emissiveIntensity = (t - 0.3) * 0.8;
      }
    }
  });
}

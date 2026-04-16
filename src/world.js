import * as THREE from 'three';
import { scene, wallSegments, obstacles } from './engine.js';

// ── Materials ──────────────────────────────────────────────────────────────
const MAT = {
  floor:    new THREE.MeshLambertMaterial({ color: 0x111008 }),
  wall:     new THREE.MeshLambertMaterial({ color: 0x1a1a12 }),
  ceiling:  new THREE.MeshLambertMaterial({ color: 0x0e0e0a }),
  metal:    new THREE.MeshLambertMaterial({ color: 0x2a2820 }),
  dark:     new THREE.MeshLambertMaterial({ color: 0x141410 }),
  screen:   new THREE.MeshBasicMaterial({ color: 0x001a08 }),
  glow_amb: new THREE.MeshBasicMaterial({ color: 0xff8800 }),
  glow_red: new THREE.MeshBasicMaterial({ color: 0xff2200 }),
  glow_grn: new THREE.MeshBasicMaterial({ color: 0x00ff88 }),
  glow_blu: new THREE.MeshBasicMaterial({ color: 0x0044ff }),
  map_holo: new THREE.MeshBasicMaterial({ color: 0x004488, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
};

const H = 5.0; // room height

// All interactables: { mesh, id, label, roomId }
export const interactables = [];

// Canvas textures for live screens
export const screenTextures = {};

function makeCanvas(w, h, id) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const tex = new THREE.CanvasTexture(canvas);
  screenTextures[id] = { canvas, tex, ctx: canvas.getContext('2d') };
  return tex;
}

// ── Geometry helpers ───────────────────────────────────────────────────────
function box(w, h, d, mat) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
}
function addObstacle(mesh, pw, pd) {
  const p = mesh.position;
  obstacles.push({ minX: p.x - pw/2, maxX: p.x + pw/2, minZ: p.z - pd/2, maxZ: p.z + pd/2 });
}

// Register a wall slab as a collision wall segment
function addWall(mesh, isXAligned, length) {
  const p = mesh.position;
  const t = 0.25; // half-thickness
  if (isXAligned) {
    wallSegments.push({ minX: p.x - length/2, maxX: p.x + length/2, minZ: p.z - t, maxZ: p.z + t });
  } else {
    wallSegments.push({ minX: p.x - t, maxX: p.x + t, minZ: p.z - length/2, maxZ: p.z + length/2 });
  }
}

function room(cx, cz, W, D) {
  // Floor
  const fl = box(W, 0.1, D, MAT.floor); fl.position.set(cx, 0, cz);
  fl.receiveShadow = true; scene.add(fl);
  // Ceiling
  const ce = box(W, 0.1, D, MAT.ceiling); ce.position.set(cx, H, cz);
  scene.add(ce);
}

// Build a solid wall with optional door gap
function wallX(cx, cz, len, hasDoorAt) {
  // hasDoorAt: {center, width} in local X
  if (!hasDoorAt) {
    const w = box(len, H, 0.3, MAT.wall);
    w.position.set(cx, H/2, cz);
    w.castShadow = true; w.receiveShadow = true;
    scene.add(w);
    addWall(w, true, len);
  } else {
    const dh = 2.8, dw = hasDoorAt.width;
    const dc = hasDoorAt.center;
    // left segment
    const lLen = (dc - dw/2) - (cx - len/2);
    if (lLen > 0.2) {
      const lx = (cx - len/2) + lLen/2;
      const lw = box(lLen, H, 0.3, MAT.wall); lw.position.set(lx, H/2, cz);
      lw.castShadow = true; scene.add(lw);
      wallSegments.push({ minX: lx - lLen/2, maxX: lx + lLen/2, minZ: cz - 0.25, maxZ: cz + 0.25 });
    }
    // right segment
    const rStart = dc + dw/2, rEnd = cx + len/2;
    const rLen = rEnd - rStart;
    if (rLen > 0.2) {
      const rx = rStart + rLen/2;
      const rw = box(rLen, H, 0.3, MAT.wall); rw.position.set(rx, H/2, cz);
      rw.castShadow = true; scene.add(rw);
      wallSegments.push({ minX: rx - rLen/2, maxX: rx + rLen/2, minZ: cz - 0.25, maxZ: cz + 0.25 });
    }
    // lintel above door
    const li = box(dw, H - dh, 0.3, MAT.wall); li.position.set(dc, dh + (H-dh)/2, cz);
    scene.add(li);
  }
}

function wallZ(cx, cz, len, hasDoorAt) {
  if (!hasDoorAt) {
    const w = box(0.3, H, len, MAT.wall);
    w.position.set(cx, H/2, cz);
    w.castShadow = true; w.receiveShadow = true;
    scene.add(w);
    wallSegments.push({ minX: cx - 0.25, maxX: cx + 0.25, minZ: cz - len/2, maxZ: cz + len/2 });
  } else {
    const dh = 2.8, dw = hasDoorAt.width;
    const dc = hasDoorAt.center;
    const lLen = (dc - dw/2) - (cz - len/2);
    if (lLen > 0.2) {
      const lz = (cz - len/2) + lLen/2;
      const lw = box(0.3, H, lLen, MAT.wall); lw.position.set(cx, H/2, lz);
      lw.castShadow = true; scene.add(lw);
      wallSegments.push({ minX: cx - 0.25, maxX: cx + 0.25, minZ: lz - lLen/2, maxZ: lz + lLen/2 });
    }
    const rStart = dc + dw/2, rEnd = cz + len/2;
    const rLen = rEnd - rStart;
    if (rLen > 0.2) {
      const rz = rStart + rLen/2;
      const rw = box(0.3, H, rLen, MAT.wall); rw.position.set(cx, H/2, rz);
      rw.castShadow = true; scene.add(rw);
      wallSegments.push({ minX: cx - 0.25, maxX: cx + 0.25, minZ: rz - rLen/2, maxZ: rz + rLen/2 });
    }
    const li = box(0.3, H - dh, dw, MAT.wall); li.position.set(cx, dh + (H-dh)/2, dc);
    scene.add(li);
  }
}

// ── Screen plane helper ────────────────────────────────────────────────────
function screenPlane(w, h, texId, px, py, pz, ry) {
  const tex = makeCanvas(512, 256, texId);
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.FrontSide });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.position.set(px, py, pz);
  mesh.rotation.y = ry;
  scene.add(mesh);
  // Glow frame
  const frame = box(w + 0.1, h + 0.1, 0.05, new THREE.MeshBasicMaterial({ color: 0xff6600 }));
  frame.position.set(px, py, pz + 0.01 * Math.sign(Math.sin(ry)));
  frame.rotation.y = ry;
  scene.add(frame);
  return mesh;
}

function addLight(px, py, pz, color, intensity, dist) {
  const l = new THREE.PointLight(color, intensity, dist);
  l.position.set(px, py, pz);
  scene.add(l);
  return l;
}

// ── ROOM LAYOUT ────────────────────────────────────────────────────────────
//
//  [Factory -50..0, -50..0]  |  [Boardroom 5..55, -50..0]
//  ————————————————————————  |  ————————————————————————
//  [R&D Lab  -50..0,  5..55] |  [War Room  5..55,  5..55]
//
// Door positions (world-space center of opening):
//  Factory E wall (x=0) at z=-25:  Factory <-> Boardroom
//  Factory S wall (z=0) at x=-25:  Factory <-> R&D
//  Boardroom S wall (z=0) at x=30: Boardroom <-> War Room
//  R&D E wall (x=0) at z=30:       R&D <-> War Room

export function buildWorld() {
  buildFactoryFloor();
  buildBoardroom();
  buildRDLab();
  buildWarRoom();
  buildSharedWalls();
  addGlobalLighting();
}

// ── Shared / outer walls ───────────────────────────────────────────────────
function buildSharedWalls() {
  // Outer perimeter
  wallX(-25, -50, 50, null); // Factory N
  wallX( 30, -50, 50, null); // Boardroom N
  wallX(-25,  55, 50, null); // R&D S
  wallX( 30,  55, 50, null); // War Room S
  wallZ(-50, -22.5, 50, null); // Factory W
  wallZ( 55, -22.5, 50, null); // Boardroom E
  wallZ(-50,  30,   50, null); // R&D W
  wallZ( 55,  30,   50, null); // War Room E

  // Internal wall Factory/Boardroom (x=0, z=-50..0 with gap at z=-25)
  wallZ(0, -25, 50, { center: -25, width: 3 });
  // Internal wall R&D/War Room (x=0, z=5..55 with gap at z=30)
  wallZ(0, 30, 50, { center: 30, width: 3 });
  // Internal wall Factory/R&D (z=0, x=-50..0 with gap at x=-25)
  wallX(-25, 0, 50, { center: -25, width: 3 });
  // Internal wall Boardroom/War Room (z=0, x=5..55 with gap at x=30)
  wallX(30, 0, 50, { center: 30, width: 3 });
}

// ── FACTORY FLOOR ──────────────────────────────────────────────────────────
function buildFactoryFloor() {
  const CX = -25, CZ = -25; // room center
  room(CX, CZ, 50, 50);
  // Stripe floor markings
  addLight(-25, 4, -25, 0xff6600, 1.5, 30);
  addLight(-35, 4, -40, 0xff3300, 0.8, 20);
  addLight(-15, 4, -10, 0xff3300, 0.8, 20);

  // Room sign on north wall
  makeRoomSign(-25, 3.5, -49.5, 0, 'FACTORY FLOOR', 0xff6600);

  // 6 production line machines in two rows
  const lines = [
    { id:'small_arms',   x:-42, z:-42, color:0x884400 },
    { id:'artillery',    x:-34, z:-42, color:0x886600 },
    { id:'armoured_veh', x:-26, z:-42, color:0x886622 },
    { id:'aircraft',     x:-42, z:-20, color:0x446688 },
    { id:'naval',        x:-34, z:-20, color:0x224466 },
    { id:'missiles',     x:-26, z:-20, color:0x662244 },
  ];
  for (const l of lines) buildProductionMachine(l);

  // Central control panel
  buildControlPanel(-16, -25, 'control_panel', 'CONTROL PANEL');

  // Status whiteboard on east wall
  buildWallScreen(-1.5, 2.5, -25, Math.PI/2, 'factory_status', 'PRODUCTION STATUS');

  // Warning lights
  addAmberStrip(-25, 4.8, -25);
}

function buildProductionMachine({ id, x, z, color }) {
  // Machine body
  const body = box(4, 3, 3, new THREE.MeshLambertMaterial({ color }));
  body.position.set(x, 1.5, z);
  body.castShadow = true; scene.add(body);
  obstacles.push({ minX: x-2.2, maxX: x+2.2, minZ: z-1.7, maxZ: z+1.7 });

  // Screen on front face
  const tex = makeCanvas(256, 128, 'machine_' + id);
  const smat = new THREE.MeshBasicMaterial({ map: tex });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.9), smat);
  scr.position.set(x, 2.2, z + 1.52);
  scene.add(scr);

  // Status light on top
  const litMat = new THREE.MeshBasicMaterial({ color: 0xff2200 });
  const lit = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 6), litMat);
  lit.position.set(x + 1.5, 3.15, z);
  scene.add(lit);
  lit.userData.lightMesh = true;
  lit.userData.lineId = id;

  // Point light
  const pl = addLight(x, 3.5, z + 1, 0xff6600, 0.4, 6);

  // Interactable trigger
  const trigger = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 3), new THREE.MeshBasicMaterial({ visible: false }));
  trigger.position.set(x, 1.5, z);
  scene.add(trigger);
  interactables.push({ mesh: trigger, id: 'machine_' + id, label: 'E — MANAGE ' + id.replace(/_/g,' ').toUpperCase(), roomId: 'factory' });
}

function buildControlPanel(x, z, id, label) {
  const desk = box(3, 1, 1.5, MAT.metal);
  desk.position.set(x, 0.5, z);
  desk.castShadow = true; scene.add(desk);
  obstacles.push({ minX: x-1.6, maxX: x+1.6, minZ: z-0.85, maxZ: z+0.85 });

  const tex = makeCanvas(512, 256, id);
  const smat = new THREE.MeshBasicMaterial({ map: tex });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), smat);
  scr.position.set(x, 1.7, z - 0.4);
  scr.rotation.x = -0.3;
  scene.add(scr);

  addLight(x, 2.5, z, 0xffaa00, 0.6, 5);

  const trigger = new THREE.Mesh(new THREE.BoxGeometry(3, 2, 2), new THREE.MeshBasicMaterial({ visible: false }));
  trigger.position.set(x, 1, z);
  scene.add(trigger);
  interactables.push({ mesh: trigger, id, label: 'E — ' + label, roomId: 'factory' });
}

function buildWallScreen(x, y, z, ry, id, label) {
  const tex = makeCanvas(512, 256, id);
  const smat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.FrontSide });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.5), smat);
  scr.position.set(x, y, z); scr.rotation.y = ry;
  scene.add(scr);
  const frame = box(3.1, 1.6, 0.08, MAT.metal);
  frame.position.set(x, y, z); frame.rotation.y = ry;
  scene.add(frame);
  const trigger = new THREE.Mesh(new THREE.BoxGeometry(3, 2, 3), new THREE.MeshBasicMaterial({ visible: false }));
  trigger.position.set(x, y, z);
  scene.add(trigger);
  interactables.push({ mesh: trigger, id, label: 'E — VIEW ' + label, roomId: 'auto' });
}

// ── BOARDROOM / ARMS MARKET ────────────────────────────────────────────────
function buildBoardroom() {
  const CX = 30, CZ = -25;
  room(CX, CZ, 50, 50);
  addLight(30, 4, -25, 0xff9900, 1.2, 35);
  addLight(20, 4, -40, 0xff5500, 0.6, 15);
  addLight(40, 4, -10, 0xff5500, 0.6, 15);

  makeRoomSign(30, 3.5, -49.5, 0, 'ARMS MARKET', 0xffaa00);

  // Large deal terminal desk
  buildDealDesk(30, -25);

  // Nation screens on east wall
  const nations = ['novaria','valdoria','khazstan','solentia','arcturia','mercia','sundavar','pyrelia'];
  const xPositions = [8, 14, 20, 26, 34, 40, 46, 52];
  for (let i = 0; i < 8; i++) {
    buildNationScreen(xPositions[i], 2.5, -49, 0, nations[i]);
  }

  // Conference table
  buildConferenceTable(30, -25);

  addLight(30, 4, -25, 0xff8800, 1.0, 40);
}

function buildDealDesk(x, z) {
  const desk = box(6, 1.1, 2.5, MAT.metal);
  desk.position.set(x, 0.55, z + 8);
  desk.castShadow = true; scene.add(desk);
  obstacles.push({ minX: x-3.2, maxX: x+3.2, minZ: z+6.7, maxZ: z+9.3 });

  const tex = makeCanvas(512, 256, 'deal_terminal');
  const smat = new THREE.MeshBasicMaterial({ map: tex });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 1.6), smat);
  scr.position.set(x, 2.0, z + 7.2);
  scr.rotation.x = -0.25;
  scene.add(scr);
  addLight(x, 3, z+8, 0xffbb44, 0.8, 8);

  const trigger = new THREE.Mesh(new THREE.BoxGeometry(5, 2.5, 4), new THREE.MeshBasicMaterial({ visible: false }));
  trigger.position.set(x, 1.2, z + 8);
  scene.add(trigger);
  interactables.push({ mesh: trigger, id: 'deal_terminal', label: 'E — DEAL TERMINAL', roomId: 'boardroom' });
}

function buildNationScreen(x, y, z, ry, nationId) {
  const tex = makeCanvas(256, 256, 'nation_' + nationId);
  const smat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.FrontSide });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), smat);
  scr.position.set(x, y, z); scr.rotation.y = ry;
  scene.add(scr);
  const frame = box(1.5, 1.5, 0.06, MAT.metal);
  frame.position.set(x, y, z + 0.01);
  scene.add(frame);
  const trigger = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2, 3), new THREE.MeshBasicMaterial({ visible: false }));
  trigger.position.set(x, y, z + 1);
  scene.add(trigger);
  interactables.push({ mesh: trigger, id: 'nation_' + nationId, label: 'E — INTEL: ' + nationId.toUpperCase(), roomId: 'boardroom' });
}

function buildConferenceTable(x, z) {
  const table = box(8, 0.1, 3.5, new THREE.MeshLambertMaterial({ color: 0x1a1000 }));
  table.position.set(x, 1.0, z);
  table.castShadow = true; scene.add(table);
  const leg = (lx, lz) => {
    const l = box(0.15, 1.0, 0.15, MAT.metal);
    l.position.set(lx, 0.5, lz); scene.add(l);
  };
  leg(x-3.8, z-1.6); leg(x+3.8, z-1.6);
  leg(x-3.8, z+1.6); leg(x+3.8, z+1.6);
  obstacles.push({ minX: x-4.2, maxX: x+4.2, minZ: z-2, maxZ: z+2 });
}

// ── R&D LAB ────────────────────────────────────────────────────────────────
function buildRDLab() {
  const CX = -25, CZ = 30;
  room(CX, CZ, 50, 50);
  addLight(-25, 4, 30, 0x4488ff, 1.0, 35);
  addLight(-35, 4, 20, 0x2255aa, 0.5, 12);
  addLight(-15, 4, 40, 0x2255aa, 0.5, 12);

  makeRoomSign(-25, 3.5, 5.5, Math.PI, 'R&D LABORATORY', 0x4488ff);

  buildResearchTerminal(-40, 20, 'r_conventional', 'CONVENTIONAL UPGRADES', 0x224488);
  buildResearchTerminal(-25, 20, 'r_divisions',    'NEW DIVISIONS',         0x224422);
  buildResearchTerminal(-10, 20, 'r_experimental', 'EXPERIMENTAL WEAPONS',  0x442222);

  buildResearchWhiteboard(-1.5, 2.5, 30, Math.PI/2, 'rd_status');

  // Lab benches
  for (let i = 0; i < 3; i++) {
    const bx = -40 + i * 15, bz = 45;
    const b = box(5, 1, 2, new THREE.MeshLambertMaterial({ color: 0x151510 }));
    b.position.set(bx, 0.5, bz); b.castShadow = true; scene.add(b);
    obstacles.push({ minX: bx-2.6, maxX: bx+2.6, minZ: bz-1.1, maxZ: bz+1.1 });
    addLight(bx, 2.5, bz, 0x4466ff, 0.4, 6);
  }
}

function buildResearchTerminal(x, z, id, label, color) {
  const body = box(2.5, 2.5, 1.2, new THREE.MeshLambertMaterial({ color }));
  body.position.set(x, 1.25, z);
  body.castShadow = true; scene.add(body);
  obstacles.push({ minX: x-1.4, maxX: x+1.4, minZ: z-0.7, maxZ: z+0.7 });

  const tex = makeCanvas(256, 256, id);
  const smat = new THREE.MeshBasicMaterial({ map: tex });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.5), smat);
  scr.position.set(x, 1.9, z + 0.62);
  scene.add(scr);
  addLight(x, 3.5, z, 0x3366ff, 0.6, 8);

  const trigger = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 3), new THREE.MeshBasicMaterial({ visible: false }));
  trigger.position.set(x, 1.5, z);
  scene.add(trigger);
  interactables.push({ mesh: trigger, id, label: 'E — ' + label, roomId: 'rdlab' });
}

function buildResearchWhiteboard(x, y, z, ry, id) {
  const tex = makeCanvas(512, 256, id);
  const smat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.FrontSide });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(4, 2), smat);
  scr.position.set(x, y, z); scr.rotation.y = ry;
  scene.add(scr);
  const bg = box(4.2, 2.2, 0.1, new THREE.MeshLambertMaterial({ color: 0x0a0a08 }));
  bg.position.set(x, y, z); bg.rotation.y = ry;
  scene.add(bg);
  const trigger = new THREE.Mesh(new THREE.BoxGeometry(2, 3, 4), new THREE.MeshBasicMaterial({ visible: false }));
  trigger.position.set(x + 1.5, y, z);
  scene.add(trigger);
  interactables.push({ mesh: trigger, id, label: 'E — RESEARCH STATUS', roomId: 'rdlab' });
}

// ── WAR ROOM ───────────────────────────────────────────────────────────────
function buildWarRoom() {
  const CX = 30, CZ = 30;
  room(CX, CZ, 50, 50);
  addLight(30, 4, 30, 0x2244ff, 0.8, 40);
  addLight(20, 4, 20, 0x0022aa, 0.5, 15);
  addLight(40, 4, 40, 0x0022aa, 0.5, 15);

  makeRoomSign(30, 3.5, 5.5, Math.PI, 'WAR ROOM', 0x2266ff);

  // Holographic map table
  buildMapTable(30, 30);

  // Nation intel screens on walls
  const wallScreens = [
    { x: 8,  z: 30, ry: Math.PI/2, id: 'war_intel_1', label: 'FRONT INTEL: EAST' },
    { x: 52, z: 30, ry: -Math.PI/2, id: 'war_intel_2', label: 'FRONT INTEL: NORTH' },
    { x: 30, z: 8,  ry: Math.PI, id: 'war_intel_3', label: 'FRONT INTEL: CENTRAL' },
  ];
  for (const s of wallScreens) buildWarScreen(s);

  // World events ticker screen on south wall
  buildWorldTicker(30, 3, 54, Math.PI, 'world_events');

  // Proxy war terminal
  buildProxyTerminal(30, 18);

  // Ambient blue map glow
  addLight(30, 0.5, 30, 0x0088ff, 2.0, 20);
}

function buildMapTable(x, z) {
  // Table surface
  const table = box(12, 0.15, 8, new THREE.MeshLambertMaterial({ color: 0x0a0a12 }));
  table.position.set(x, 1.1, z);
  scene.add(table);
  obstacles.push({ minX: x-6.2, maxX: x+6.2, minZ: z-4.2, maxZ: z+4.2 });

  // Table legs
  [[x-5.5, z-3.5],[x+5.5, z-3.5],[x-5.5, z+3.5],[x+5.5, z+3.5]].forEach(([lx,lz]) => {
    const leg = box(0.3, 1.1, 0.3, MAT.metal);
    leg.position.set(lx, 0.55, lz); scene.add(leg);
  });

  // Holographic map surface
  const tex = makeCanvas(512, 341, 'holo_map');
  const hmat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.9 });
  const holo = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 7.5), hmat);
  holo.rotation.x = -Math.PI / 2;
  holo.position.set(x, 1.19, z);
  scene.add(holo);

  // Holographic glow
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x0044ff, transparent: true, opacity: 0.12, side: THREE.DoubleSide });
  for (let i = 1; i <= 3; i++) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 7.5), glowMat.clone());
    g.rotation.x = -Math.PI/2;
    g.position.set(x, 1.19 + i * 0.2, z);
    scene.add(g);
  }

  const trigger = new THREE.Mesh(new THREE.BoxGeometry(12, 2, 8), new THREE.MeshBasicMaterial({ visible: false }));
  trigger.position.set(x, 1, z);
  scene.add(trigger);
  interactables.push({ mesh: trigger, id: 'holo_map', label: 'E — WORLD MAP / WAR STATUS', roomId: 'warroom' });
}

function buildWarScreen({ x, z, ry, id, label }) {
  const tex = makeCanvas(512, 256, id);
  const smat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.FrontSide });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 1.75), smat);
  scr.position.set(x, 2.5, z); scr.rotation.y = ry;
  scene.add(scr);
  const frame = box(3.6, 1.85, 0.08, MAT.metal);
  frame.position.set(x, 2.5, z); frame.rotation.y = ry;
  scene.add(frame);
  const trigger = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 3), new THREE.MeshBasicMaterial({ visible: false }));
  trigger.position.set(x, 2.5, z + (ry === 0 ? -1.5 : ry === Math.PI ? 1.5 : 0));
  trigger.position.x += ry === Math.PI/2 ? 1.5 : (ry === -Math.PI/2 ? -1.5 : 0);
  scene.add(trigger);
  interactables.push({ mesh: trigger, id, label: 'E — ' + label, roomId: 'warroom' });
}

function buildWorldTicker(x, y, z, ry, id) {
  const tex = makeCanvas(1024, 128, id);
  const smat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.FrontSide });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.2), smat);
  scr.position.set(x, y, z); scr.rotation.y = ry;
  scene.add(scr);
  const frame = box(10.1, 1.3, 0.1, MAT.metal);
  frame.position.set(x, y, z); frame.rotation.y = ry;
  scene.add(frame);
}

function buildProxyTerminal(x, z) {
  const body = box(2, 2.8, 1, MAT.metal);
  body.position.set(x, 1.4, z);
  body.castShadow = true; scene.add(body);
  obstacles.push({ minX: x-1.1, maxX: x+1.1, minZ: z-0.6, maxZ: z+0.6 });

  const tex = makeCanvas(256, 256, 'proxy_terminal');
  const smat = new THREE.MeshBasicMaterial({ map: tex });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), smat);
  scr.position.set(x, 2.2, z + 0.52);
  scene.add(scr);
  addLight(x, 3.5, z, 0xff2244, 0.8, 6);

  const trigger = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 3), new THREE.MeshBasicMaterial({ visible: false }));
  trigger.position.set(x, 1.5, z);
  scene.add(trigger);
  interactables.push({ mesh: trigger, id: 'proxy_terminal', label: 'E — PROXY WAR OPERATIONS', roomId: 'warroom' });
}

// ── Shared helpers ─────────────────────────────────────────────────────────
function makeRoomSign(x, y, z, ry, text, color) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 512, 96);
  ctx.font = 'bold 36px Courier New';
  ctx.fillStyle = '#' + color.toString(16).padStart(6,'0');
  ctx.textAlign = 'center';
  ctx.fillText(text, 256, 60);
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.FrontSide });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(5, 0.9), mat);
  mesh.position.set(x, y, z); mesh.rotation.y = ry;
  scene.add(mesh);
}

function addAmberStrip(x, y, z) {
  const strip = box(40, 0.05, 0.05, new THREE.MeshBasicMaterial({ color: 0xff8800 }));
  strip.position.set(x, y, z);
  scene.add(strip);
}

function addGlobalLighting() {
  const ambient = new THREE.AmbientLight(0x1a1208, 0.8);
  scene.add(ambient);
  // Weak directional for depth
  const dir = new THREE.DirectionalLight(0xff9944, 0.3);
  dir.position.set(10, 20, 10);
  scene.add(dir);
}

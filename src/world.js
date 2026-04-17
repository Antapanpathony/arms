import * as THREE from 'three';
import { scene, colliders } from './engine.js';
import { PRODUCTION_LINES, CONFLICTS, NATIONS, getLine } from './data.js';

// ── Shared materials ──────────────────────────────────────────────────────────
const M = {
  floor:      mat(0x706858),
  floorDark:  mat(0x302820),
  wall:       mat(0x8a7a68),
  ceiling:    mat(0x9a8e7c),
  steel:      mat(0x6a7078),
  darkSteel:  mat(0x303840),
  rust:       mat(0x6a4030),
  concrete:   mat(0x787068),
  wood:       mat(0x3a2818),
  rubber:     mat(0x181818),
  coverall:   mat(0x2a3a5a),  // worker
  skin:       mat(0xe8c898),
  hardHat:    mat(0xffcc00),
  whiteCoat:  mat(0xf0f0f0),
  glass:      mat(0x334466),
};
function mat(hex) { return new THREE.MeshLambertMaterial({ color: hex }); }
function matB(hex) { return new THREE.MeshBasicMaterial({ color: hex }); }

const H = 5.5; // ceiling height

// ── Live objects for main.js animation ───────────────────────────────────────
export const liveObjects = {
  productionLines: [],  // conveyor-type lines
  specialBays:     [],  // AV, aircraft, naval workers
};

export const interactables = [];
export const screenTextures = {};

function makeCanvas(w, h, id) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const tex = new THREE.CanvasTexture(canvas);
  screenTextures[id] = { canvas, tex, ctx: canvas.getContext('2d') };
  return tex;
}

// ── Geometry primitives ───────────────────────────────────────────────────────
function box(w, h, d, m)     { const o = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), m); o.castShadow=true; o.receiveShadow=true; return o; }
function cyl(rt, rb, h, m, s=8) { const o = new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,s), m); o.castShadow=true; return o; }
function sph(r, m)           { const o = new THREE.Mesh(new THREE.SphereGeometry(r,8,6), m); o.castShadow=true; return o; }
function add(mesh, x, y, z)  { mesh.position.set(x,y,z); scene.add(mesh); return mesh; }
function col(minX,maxX,minZ,maxZ) { colliders.push({minX,maxX,minZ,maxZ}); }
function pt(x,y,z,c,i,d)    { const l=new THREE.PointLight(c,i,d); l.position.set(x,y,z); scene.add(l); return l; }

// ── Ceiling fluorescent light ─────────────────────────────────────────────────
function strip(x, z, color=0xfff8e0, intensity=3.5, dist=24) {
  const tube = box(4.5, 0.06, 0.1, matB(0xfffde8));
  tube.position.set(x, H-0.1, z); scene.add(tube);
  pt(x, H-0.3, z, color, intensity, dist);
}

// ── Room floor + ceiling ──────────────────────────────────────────────────────
function room(cx,cz,W,D,fc=0x706858) {
  add(box(W,0.1,D,new THREE.MeshLambertMaterial({color:fc})), cx,0,cz);
  add(box(W,0.1,D,M.ceiling), cx,H,cz);
}

// ── Walls with door cutout ────────────────────────────────────────────────────
function wallX(cx,cz,len,door) {
  if (!door) {
    add(box(len,H,0.3,M.wall), cx,H/2,cz);
    col(cx-len/2,cx+len/2,cz-0.2,cz+0.2); return;
  }
  const {center:dc,width:dw}=door, dh=2.9;
  for (const [x1,x2] of [[cx-len/2,dc-dw/2],[dc+dw/2,cx+len/2]]) {
    const sl=x2-x1; if(sl<0.1)continue;
    add(box(sl,H,0.3,M.wall), x1+sl/2,H/2,cz);
    col(x1,x2,cz-0.2,cz+0.2);
  }
  add(box(dw,H-dh,0.3,M.wall), dc, dh+(H-dh)/2, cz);
}
function wallZ(cx,cz,len,door) {
  if (!door) {
    add(box(0.3,H,len,M.wall), cx,H/2,cz);
    col(cx-0.2,cx+0.2,cz-len/2,cz+len/2); return;
  }
  const {center:dc,width:dw}=door, dh=2.9;
  for (const [z1,z2] of [[cz-len/2,dc-dw/2],[dc+dw/2,cz+len/2]]) {
    const sl=z2-z1; if(sl<0.1)continue;
    add(box(0.3,H,sl,M.wall), cx,H/2,z1+sl/2);
    col(cx-0.2,cx+0.2,z1,z2);
  }
  add(box(0.3,H-dh,dw,M.wall), cx, dh+(H-dh)/2, dc);
}

// ── Room sign ─────────────────────────────────────────────────────────────────
function roomSign(x,y,z,ry,text,color) {
  const cv=document.createElement('canvas'); cv.width=640; cv.height=96;
  const c=cv.getContext('2d');
  c.fillStyle='#000'; c.fillRect(0,0,640,96);
  c.font='bold 44px Courier New'; c.fillStyle='#'+color.toString(16).padStart(6,'0');
  c.textAlign='center'; c.fillText(text,320,62);
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(6,0.9),
    new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(cv),side:THREE.FrontSide}));
  mesh.position.set(x,y,z); mesh.rotation.y=ry; scene.add(mesh);
}

// ── Wall screen + interactable ────────────────────────────────────────────────
function wallScreen(x,y,z,ry,id,label,W=3.5,H2=1.8) {
  const tex=makeCanvas(512,256,id);
  const scr=new THREE.Mesh(new THREE.PlaneGeometry(W,H2),
    new THREE.MeshBasicMaterial({map:tex,side:THREE.FrontSide}));
  scr.position.set(x,y,z); scr.rotation.y=ry; scene.add(scr);
  const fr=box(W+0.1,H2+0.1,0.08,M.steel);
  fr.position.set(x,y,z); fr.rotation.y=ry; scene.add(fr);
  const trig=box(W+0.5,H2+1,3,new THREE.MeshBasicMaterial({visible:false}));
  trig.position.set(x,y,z); scene.add(trig);
  interactables.push({mesh:trig,id,label:'E — '+label,roomId:'auto'});
}

// ─────────────────────────────────────────────────────────────────────────────
// BUILD WORLD
// ─────────────────────────────────────────────────────────────────────────────
export function buildWorld() {
  buildSharedWalls();
  buildFactoryFloor();
  buildBoardroom();
  buildRDLab();
  buildWarRoom();
  buildAircraftHangar();
  buildVehicleBay();
  buildNavalDrydockRoom();
  addGlobalLighting();
}

function buildSharedWalls() {
  // ── Main building outer perimeter ─────────────────────────────────────────
  wallX(-25,-50,50,{center:-25,width:4.0}); // factory south → Vehicle Bay door
  wallX(30,-50, 50,{center: 30,width:4.0}); // boardroom south → Naval Wing door
  wallX(-25,55,50,null); wallX(30,55,50,null);
  wallZ(-50,-22.5,50,null);
  wallZ(55,-22.5,50,{center:-25,width:4.0}); // boardroom east → Aircraft Hangar door
  wallZ(-50,30,50,null); wallZ(55,30,50,null);
  // Internal dividers
  wallZ(0,-25,50,{center:-25,width:3.5}); // factory ↔ boardroom
  wallZ(0, 30,50,{center: 30,width:3.5}); // r&d ↔ warroom
  wallX(-25,0,50,{center:-25,width:3.5}); // factory ↔ r&d
  wallX( 30,0,50,{center: 30,width:3.5}); // boardroom ↔ warroom

  // ── Vehicle Bay outer walls (x=-50..0, z=-95..-50) ────────────────────────
  wallZ(-50,-72.5,45,null); wallZ(0,-72.5,45,null);
  wallX(-25,-95,50,null);

  // ── Naval Wing outer walls (x=5..55, z=-95..-50) ──────────────────────────
  wallZ(5,-72.5,45,null); wallZ(55,-72.5,45,null);
  wallX(30,-95,50,null);

  // ── Aircraft Hangar outer walls (x=55..105, z=-50..0) ─────────────────────
  wallX(80,-50,50,null);
  wallZ(105,-22.5,50,null);
  wallX(80,0,50,null);
}

// ═════════════════════════════════════════════════════════════════════════════
// FACTORY FLOOR  (-50..0, -50..0)
//
//  Back half (z=-50..-26): 3 conveyor lines
//    • Small Arms assembly line
//    • Artillery shell line
//    • Missile assembly line
//
//  Front half (z=-25..-2):
//    • West bay:   Aircraft HANGAR
//    • Centre bay: Armoured Vehicle assembly (car-factory style)
//    • East bay:   Naval Drydock
// ═════════════════════════════════════════════════════════════════════════════
function buildFactoryFloor() {
  room(-25,-25,50,50,0x585040);

  // Ceiling lights — bright industrial grid
  for (let xi=0;xi<4;xi++) for (let zi=0;zi<4;zi++)
    strip(-46+xi*12, -47+zi*12, 0xfff5d8, 3.8, 26);

  // Aisle lines between conveyor lanes
  hazardLine(-25,0.06,-26.5,0,38); // between missiles and artillery lanes
  hazardLine(-25,0.06,-34.5,0,38); // between artillery and small arms lanes

  roomSign(-25,4.3,-49.5,0,'FACTORY FLOOR',0xff8800);
  wallScreen(-1.5,2.8,-25,Math.PI/2,'factory_status','PRODUCTION STATUS',3.5,1.8);
  buildControlPanel(-8,-32);

  // ── 3 conveyor lines — all centred at cx=-32, staggered along Z ─────────
  // cx=-32 → bx=-44, machine at x=-46 (fits inside west wall at x=-50)
  // belt runs x=-44 to x=-18, clear aisles on both sides
  buildConveyorLine('small_arms', -32, -44, 0x7a6020, makeRifle);
  buildConveyorLine('artillery',  -32, -36, 0x6a5030, makeShell);
  buildConveyorLine('missiles',   -32, -28, 0x3a2840, makeMissile);
}

// ── Hazard line (yellow stripe) ───────────────────────────────────────────────
function hazardLine(x,y,z,ry,len) {
  const mat2=matB(0xffcc00);
  for(let i=0;i<len;i+=0.8) if(Math.floor(i/0.8)%2===0) {
    const s=box(ry===0?0.4:0.06, 0.001, ry===0?0.06:0.4, mat2);
    s.position.set(x+(ry===0?i:0), y, z+(ry!==0?i:0)); scene.add(s);
  }
}

// ── Conveyor production line ──────────────────────────────────────────────────
function buildConveyorLine(lineId, cx, bz, machineColor, makeProduct) {
  const BL = 26; // belt length along X
  const bx = cx - BL/2 + 1;

  // Belt table
  const tbl=box(BL,0.1,1.1,M.darkSteel); tbl.position.set(cx,0.88,bz); scene.add(tbl);
  const body=box(BL,0.78,1.0,M.steel);    body.position.set(cx,0.44,bz); scene.add(body);
  // Belt surface
  const belt=box(BL-0.2,0.05,0.8,M.rubber); belt.position.set(cx,0.94,bz); scene.add(belt);
  // Side rails
  for(const dz of [-0.58,0.58]) {
    const rail=box(BL,0.28,0.05,M.steel); rail.position.set(cx,1.06,bz+dz); scene.add(rail);
  }
  // Rollers every 3 units
  for(let rx=bx;rx<=bx+BL;rx+=3) {
    const r=cyl(0.1,0.1,0.9,M.steel); r.rotation.z=Math.PI/2;
    r.position.set(rx,0.93,bz); scene.add(r);
  }
  col(bx-0.2,bx+BL+0.2,bz-0.65,bz+0.65);

  // Head machine (assembly machine at start)
  const mMat=new THREE.MeshLambertMaterial({color:machineColor});
  const mBody=box(2.5,2.8,2.2,mMat); mBody.position.set(bx-2,1.4,bz); scene.add(mBody);
  // Mechanical arm on top
  const arm=box(0.2,0.6,0.2,M.darkSteel); arm.position.set(bx-2,3.1,bz); scene.add(arm);
  const armH=box(1.2,0.15,0.15,M.darkSteel); armH.position.set(bx-1.4,3.35,bz); scene.add(armH);
  col(bx-3.3,bx-0.7,bz-1.2,bz+1.2);

  // Machine screen
  const tex=makeCanvas(256,128,'machine_'+lineId);
  const scr=new THREE.Mesh(new THREE.PlaneGeometry(1.6,0.9),
    new THREE.MeshBasicMaterial({map:tex}));
  scr.position.set(bx-2,2.0,bz+1.12); scene.add(scr);

  // Status light
  const litMat=new THREE.MeshBasicMaterial({color:0xff2200});
  const lit=new THREE.Mesh(new THREE.SphereGeometry(0.1,8,6),litMat);
  lit.position.set(bx-1.1,2.9,bz+1.12);
  lit.userData.lightMesh=true; lit.userData.lineId=lineId; scene.add(lit);

  pt(bx-2,3.0,bz+1,0xff8800,1.2,8);

  // Interactable
  const trig=box(3.5,3,3,new THREE.MeshBasicMaterial({visible:false}));
  trig.position.set(bx-2,1.5,bz); scene.add(trig);
  interactables.push({mesh:trig,id:'machine_'+lineId,label:'E — MANAGE '+lineId.replace(/_/g,' ').toUpperCase(),roomId:'factory'});

  // Output bin at end
  const bin=box(1.2,0.9,1.1,M.rust); bin.position.set(bx+BL+0.8,0.45,bz); scene.add(bin);

  // Products
  const products=[];
  for(let i=0;i<6;i++) {
    const p=makeProduct();
    p.position.set(bx+i*(BL/6),1.14,bz);
    p.userData.progress=i/6;
    p.visible=false;
    scene.add(p); products.push(p);
  }

  // Workers (4 stations on south side, facing belt)
  const workers=[];
  for(let wi=0;wi<4;wi++) {
    const wx=bx+4+wi*6, wz=bz+1.7;
    const w=buildWorker(wx,wz,wi,'factory'); workers.push(w);
  }

  liveObjects.productionLines.push({
    lineId, beltStartX:bx, beltLen:BL, beltZ:bz, products, workers
  });
}

// ── Product shapes ────────────────────────────────────────────────────────────
function makeRifle() {
  const g=new THREE.Group();
  // Receiver (body)
  const body=box(0.65,0.055,0.05,mat(0x303030)); body.position.set(0,0,0); g.add(body);
  // Stock
  const stock=box(0.2,0.07,0.055,mat(0x5a3a18)); stock.position.set(-0.32,0.006,0); g.add(stock);
  // Barrel
  const barrel=cyl(0.012,0.012,0.28,mat(0x222222)); barrel.rotation.z=Math.PI/2;
  barrel.position.set(0.46,0.01,0); g.add(barrel);
  // Grip
  const grip=box(0.055,0.12,0.055,mat(0x5a3a18)); grip.position.set(-0.05,-0.07,0); g.add(grip);
  // Mag
  const mag=box(0.06,0.14,0.04,mat(0x252525)); mag.position.set(0.05,-0.07,0); g.add(mag);
  g.rotation.y=Math.PI/2; // orient along belt direction
  return g;
}

function makeShell() {
  const g=new THREE.Group();
  const body=cyl(0.09,0.09,0.38,mat(0xbbaa44)); body.position.set(0,0.1,0); g.add(body);
  const tip=cyl(0.09,0.005,0.16,mat(0x997700)); tip.position.set(0,0.37,0); g.add(tip);
  const base=cyl(0.11,0.11,0.06,mat(0x888844)); base.position.set(0,-0.1,0); g.add(base);
  return g;
}

function makeMissile() {
  const g=new THREE.Group();
  const body=cyl(0.055,0.055,0.55,mat(0x445566)); body.position.set(0,0.12,0); g.add(body);
  const nose=cyl(0.055,0.004,0.18,mat(0x223344)); nose.position.set(0,0.48,0); g.add(nose);
  // Fins
  for(let i=0;i<4;i++) {
    const fin=box(0.02,0.14,0.1,mat(0x334455));
    fin.position.set(Math.sin(i*Math.PI/2)*0.07,-0.18,Math.cos(i*Math.PI/2)*0.07);
    fin.rotation.y=i*Math.PI/2; g.add(fin);
  }
  return g;
}

// ═════════════════════════════════════════════════════════════════════════════
// AIRCRAFT HANGAR  (x=55..105, z=-50..0)  — entered from boardroom east wall
// ═════════════════════════════════════════════════════════════════════════════
function buildAircraftHangar() {
  room(80,-25,50,50,0x404038);
  for(const cx of [68,80,92]) for(const cz of [-38,-18]) strip(cx,cz,0xfff0d8,3.8,26);
  pt(80,0.5,-25,0xffeedd,2.0,35);
  roomSign(80,4.3,-49.5,0,'AIRCRAFT HANGAR',0x88aaff);

  // Large hangar doors on north wall
  for(let p=0;p<5;p++) {
    const panel=box(9.0,H-1.2,0.16,mat(0x282828));
    panel.position.set(59+p*9.5,H/2-0.6,-49.6); scene.add(panel);
  }
  // Door frame
  const frame=box(50,H,0.4,M.darkSteel); frame.position.set(80,H/2,-49.8); scene.add(frame);

  // Overhead gantry crane (runs full width)
  const crane=box(48,0.22,0.35,M.darkSteel); crane.position.set(80,H-0.5,-25); scene.add(crane);
  const trolley=box(1.2,0.5,0.6,M.steel); trolley.position.set(72,H-0.8,-25); scene.add(trolley);
  const hook=box(0.08,2.0,0.08,M.steel); hook.position.set(72,H-2.2,-25); scene.add(hook);

  // Aircraft 1 — nearly complete, paint scheme
  buildAircraft(72,-35,0xcc8833,'F/A-44 ALPHA');
  // Aircraft 2 — bare frame with scaffolding
  buildAircraft(88,-15,0x446688,'STEALTH PROTO',true);

  // Tool carts along walls
  for(let i=0;i<4;i++) {
    const cart=box(0.9,0.9,0.6,M.darkSteel); cart.position.set(57,0.45,-12-i*9); scene.add(cart);
    const top=box(0.9,0.08,0.6,mat(0x444444)); top.position.set(57,0.9,-12-i*9); scene.add(top);
  }

  // Status screen + light
  const tex=makeCanvas(256,128,'machine_aircraft');
  const scr=new THREE.Mesh(new THREE.PlaneGeometry(2.2,1.2),
    new THREE.MeshBasicMaterial({map:tex}));
  scr.position.set(56.2,2.4,-25); scr.rotation.y=Math.PI/2; scene.add(scr);
  const litMat=new THREE.MeshBasicMaterial({color:0xff2200});
  const lit=new THREE.Mesh(new THREE.SphereGeometry(0.12,8,6),litMat);
  lit.position.set(56.2,3.4,-25);
  lit.userData.lightMesh=true; lit.userData.lineId='aircraft'; scene.add(lit);

  // Interactable
  const trig=box(48,4,48,new THREE.MeshBasicMaterial({visible:false}));
  trig.position.set(80,2,-25); scene.add(trig);
  interactables.push({mesh:trig,id:'machine_aircraft',label:'E — MANAGE AIRCRAFT PRODUCTION',roomId:'hangar'});

  // Workers around both aircraft
  const workers=[];
  for(const [wx,wz,ry] of [
    [66,-33,0.5],[78,-33,-0.5],[66,-38,1.2],[78,-38,-1.2],
    [82,-13,0.0],[96,-13,Math.PI],[82,-18,0.8],[96,-18,-0.8]
  ]) {
    const w=buildWorker(wx,wz,workers.length,'factory',ry); workers.push(w);
  }
  liveObjects.specialBays.push({lineId:'aircraft',workers});
}

function buildAircraft(cx, cz, color, label, skeleton=false) {
  const cMat=new THREE.MeshLambertMaterial({color});
  const greyMat=mat(0x666666);
  const usedMat=skeleton?greyMat:cMat;

  // Fuselage
  const fus=cyl(0.55,0.45,9.5,usedMat,12); fus.rotation.z=Math.PI/2;
  fus.position.set(cx,1.5,cz); scene.add(fus);
  // Nose cone
  const nose=cyl(0.45,0.03,1.8,usedMat,12); nose.rotation.z=Math.PI/2;
  nose.position.set(cx+5.6,1.5,cz); scene.add(nose);
  // Wings
  const wings=box(0.25,0.06,11,usedMat); wings.position.set(cx-0.5,1.38,cz); scene.add(wings);
  // Winglets
  const wlL=box(0.15,0.6,0.12,usedMat); wlL.position.set(cx-0.5,1.7,cz-5.4); scene.add(wlL);
  const wlR=wlL.clone(); wlR.position.set(cx-0.5,1.7,cz+5.4); scene.add(wlR);
  // Tail horizontal
  const tailH=box(0.15,0.05,4.5,usedMat); tailH.position.set(cx-4.5,1.65,cz); scene.add(tailH);
  // Tail vertical
  const tailV=box(0.12,1.1,0.12,usedMat); tailV.position.set(cx-4.3,2.05,cz); scene.add(tailV);
  // Engines (under wings)
  for(const dz of [-2.5,2.5]) {
    const eng=cyl(0.25,0.22,1.8,mat(0x444444),10); eng.rotation.z=Math.PI/2;
    eng.position.set(cx-0.6,1.0,cz+dz); scene.add(eng);
    const inlet=cyl(0.25,0.25,0.15,matB(0x111111),10); inlet.rotation.z=Math.PI/2;
    inlet.position.set(cx+0.5,1.0,cz+dz); scene.add(inlet);
  }
  // Landing gear
  for(const [dx,dz2] of [[2,0],[-2,-1],[-2,1]]) {
    const strut=cyl(0.04,0.04,0.9,M.steel); strut.position.set(cx+dx,0.45,cz+dz2); scene.add(strut);
    const wheel=cyl(0.14,0.14,0.1,mat(0x111111),10); wheel.rotation.z=Math.PI/2;
    wheel.position.set(cx+dx,0.06,cz+dz2); scene.add(wheel);
  }
  // Scaffolding if skeleton
  if(skeleton) {
    for(const [sx,sz] of [[-43,-6],[-37,-6],[-43,-10],[-37,-10]]) {
      const post=cyl(0.05,0.05,2.5,M.steel);
      post.position.set(sx,1.25,cz+sz-cz); scene.add(post);
    }
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// VEHICLE BAY  (x=-50..0, z=-95..-50)  — entered from factory south wall
// ═════════════════════════════════════════════════════════════════════════════
function buildVehicleBay() {
  room(-25,-72.5,50,45,0x3a3428);
  for(const cx of [-38,-25,-12]) for(const cz of [-62,-74,-86]) strip(cx,cz,0xffe8c8,4.0,26);
  pt(-25,0.5,-72.5,0xff8800,1.8,40);
  roomSign(-25,4.3,-94.5,Math.PI,'ARMOURED VEHICLE BAY',0xff6600);

  // Three assembly stations
  buildAPC(-38,-63,'APC-01');
  buildAPC(-25,-74,'APC-02');
  buildTank(-12,-85,'MBT-01');

  // Overhead crane rail running full length
  const craneRail=box(48,0.22,0.35,M.darkSteel); craneRail.position.set(-25,H-0.5,-72.5); scene.add(craneRail);
  // Hanging chains
  for(let i=0;i<6;i++) {
    const chain=box(0.05,1.4,0.05,M.steel); chain.position.set(-42+i*8,H-1.6,-72.5); scene.add(chain);
  }

  // Hydraulic lift platform
  const lift=box(4.5,0.18,3.2,mat(0x222222)); lift.position.set(-38,0.09,-63); scene.add(lift);
  for(const dx of [-1.5,1.5]) {
    const post=cyl(0.1,0.1,0.6,M.steel); post.position.set(-38+dx,0.35,-63); scene.add(post);
  }

  // Parts storage racks on west wall
  for(let i=0;i<4;i++) {
    const shelf=box(0.3,0.08,3.0,M.darkSteel); shelf.position.set(-49.5,0.9+i*0.9,-72.5); scene.add(shelf);
    const back=box(0.12,3.6,3.0,mat(0x282820)); back.position.set(-49.7,1.9,-72.5); scene.add(back);
  }

  // Status screen + light
  const tex=makeCanvas(256,128,'machine_armoured_veh');
  const scr=new THREE.Mesh(new THREE.PlaneGeometry(2.2,1.2),
    new THREE.MeshBasicMaterial({map:tex}));
  scr.position.set(-49.2,2.4,-72.5); scr.rotation.y=Math.PI/2; scene.add(scr);
  const litMat=new THREE.MeshBasicMaterial({color:0xff2200});
  const lit=new THREE.Mesh(new THREE.SphereGeometry(0.12,8,6),litMat);
  lit.position.set(-49.2,3.4,-72.5);
  lit.userData.lightMesh=true; lit.userData.lineId='armoured_veh'; scene.add(lit);

  // Interactable
  const trig=box(48,4,43,new THREE.MeshBasicMaterial({visible:false}));
  trig.position.set(-25,2,-72.5); scene.add(trig);
  interactables.push({mesh:trig,id:'machine_armoured_veh',label:'E — MANAGE ARMOURED VEHICLES',roomId:'vehiclebay'});

  const workers=[];
  for(const [wx,wz,ry] of [
    [-42,-63,1.5],[-34,-63,-1.5],[-29,-74,0.8],[-21,-74,-0.8],[-16,-83,0.3],[-8,-83,-0.3]
  ]) {
    const w=buildWorker(wx,wz,workers.length,'factory',ry); workers.push(w);
  }
  liveObjects.specialBays.push({lineId:'armoured_veh',workers});
}

function buildAPC(cx,cz,label) {
  const hMat=mat(0x4a5a30); // olive green
  // Hull
  const hull=box(3.5,1.0,1.8,hMat); hull.position.set(cx,0.5,cz); scene.add(hull);
  // Sloped front
  const front=box(0.8,0.7,1.8,hMat); front.rotation.x=0.3;
  front.position.set(cx+2.0,0.65,cz); scene.add(front);
  // Tracks (both sides)
  for(const dz of [-1.05,1.05]) {
    const track=box(3.8,0.3,0.35,mat(0x181818)); track.position.set(cx,0.15,cz+dz); scene.add(track);
    // Road wheels
    for(let wi=0;wi<6;wi++) {
      const wh=cyl(0.18,0.18,0.1,mat(0x222222),8); wh.rotation.z=Math.PI/2;
      wh.position.set(cx-1.5+wi*0.6,0.2,cz+dz+0.05); scene.add(wh);
    }
  }
  // Turret box
  const turret=box(1.2,0.5,1.0,hMat); turret.position.set(cx-0.3,1.25,cz); scene.add(turret);
  // Gun barrel
  const gun=cyl(0.05,0.05,1.6,mat(0x222222)); gun.rotation.z=Math.PI/2;
  gun.position.set(cx+0.9,1.35,cz); scene.add(gun);
  // Antenna
  const ant=cyl(0.01,0.01,0.9,M.steel); ant.position.set(cx-0.5,1.75,cz-0.3); scene.add(ant);
  col(cx-2.0,cx+2.2,cz-1.1,cz+1.1);
}

function buildTank(cx,cz,label) {
  const hMat=mat(0x3a4828);
  const hull=box(4.2,0.9,2.2,hMat); hull.position.set(cx,0.45,cz); scene.add(hull);
  // Front glacis
  const glacis=box(0.9,0.75,2.2,hMat); glacis.rotation.x=0.4;
  glacis.position.set(cx+2.3,0.65,cz); scene.add(glacis);
  // Tracks
  for(const dz of [-1.25,1.25]) {
    const track=box(4.5,0.4,0.4,mat(0x181818)); track.position.set(cx,0.2,cz+dz); scene.add(track);
    for(let wi=0;wi<7;wi++) {
      const wh=cyl(0.22,0.22,0.12,mat(0x222222),8); wh.rotation.z=Math.PI/2;
      wh.position.set(cx-1.8+wi*0.6,0.22,cz+dz+0.06); scene.add(wh);
    }
  }
  // Turret (round)
  const turret=cyl(0.9,0.8,0.55,hMat,12); turret.position.set(cx-0.2,1.17,cz); scene.add(turret);
  // Main gun (long)
  const gun=cyl(0.06,0.06,3.5,mat(0x1a1a1a)); gun.rotation.z=Math.PI/2;
  gun.position.set(cx+1.8,1.35,cz); scene.add(gun);
  // Mantlet
  const mant=cyl(0.18,0.18,0.22,mat(0x2a3018)); mant.rotation.z=Math.PI/2;
  mant.position.set(cx+0.3,1.35,cz); scene.add(mant);
  col(cx-2.4,cx+2.6,cz-1.35,cz+1.35);
}

// ═════════════════════════════════════════════════════════════════════════════
// NAVAL DRYDOCK  (x=5..55, z=-95..-50)  — entered from boardroom south wall
// ═════════════════════════════════════════════════════════════════════════════
function buildNavalDrydockRoom() {
  room(30,-72.5,50,45,0x252830);
  for(const cx of [17,30,43]) for(const cz of [-60,-75,-88]) strip(cx,cz,0xd0e8ff,3.5,24);
  pt(30,0.5,-72.5,0x2255ff,1.5,40);
  roomSign(30,4.3,-94.5,Math.PI,'NAVAL DRYDOCK',0x4488ff);

  // Dock pit floor (darker concrete)
  const dockFloor=box(38,0.12,28,mat(0x222028)); dockFloor.position.set(30,-0.04,-72.5); scene.add(dockFloor);
  // Pit walls
  for(const [ox,oz,w2,d2] of [[-19,0,0.5,28],[19,0,0.5,28],[0,-14,38,0.5],[0,14,38,0.5]]) {
    const pw=box(w2,1.3,d2,mat(0x363030)); pw.position.set(30+ox,-0.35,-72.5+oz); scene.add(pw);
  }
  // Keel blocks ship rests on
  for(let i=0;i<6;i++) {
    const blk=box(0.9,0.7,1.4,mat(0x4a3a28)); blk.position.set(20+i*4,0.35,-72.5); scene.add(blk);
  }

  // Ship hull in dock
  buildShipHull(30,-72.5);

  // Scaffold towers at dock corners
  for(const [sx,sz] of [[12,-60],[48,-60],[12,-85],[48,-85]]) buildScaffoldTower(sx,sz);

  // Welding sparks rig (visual detail — bright point light)
  pt(30,1.8,-66,0xffffff,3.0,6);

  // Status screen + light
  const tex=makeCanvas(256,128,'machine_naval');
  const scr=new THREE.Mesh(new THREE.PlaneGeometry(2.2,1.2),
    new THREE.MeshBasicMaterial({map:tex}));
  scr.position.set(5.2,2.4,-72.5); scr.rotation.y=Math.PI/2; scene.add(scr);
  const litMat=new THREE.MeshBasicMaterial({color:0xff2200});
  const lit=new THREE.Mesh(new THREE.SphereGeometry(0.12,8,6),litMat);
  lit.position.set(5.2,3.4,-72.5);
  lit.userData.lightMesh=true; lit.userData.lineId='naval'; scene.add(lit);

  // Interactable
  const trig=box(48,4,43,new THREE.MeshBasicMaterial({visible:false}));
  trig.position.set(30,2,-72.5); scene.add(trig);
  interactables.push({mesh:trig,id:'machine_naval',label:'E — MANAGE NAVAL PRODUCTION',roomId:'navaldock'});

  // Workers on dock platforms
  const workers=[];
  for(const [wx,wz,ry] of [
    [12,-68,0.4],[48,-68,-0.4],[12,-76,0.6],[48,-76,-0.6],[30,-63,0],[30,-82,Math.PI]
  ]) {
    const w=buildWorker(wx,wz,workers.length,'factory',ry); workers.push(w);
  }
  liveObjects.specialBays.push({lineId:'naval',workers});
}

function buildShipHull(cx,cz) {
  const hMat=mat(0x2a3a50);
  const rMat=mat(0x6a2020); // red anti-fouling bottom
  // Main hull
  const hull=box(11.5,1.5,2.8,hMat); hull.position.set(cx,0.95,cz); scene.add(hull);
  // Lower hull (waterline)
  const lower=box(11.0,0.7,2.6,rMat); lower.position.set(cx,0.35,cz); scene.add(lower);
  // Bow (tapered)
  const bow=box(1.5,1.4,2.0,hMat); bow.rotation.z=-0.35;
  bow.position.set(cx+6.2,0.8,cz); scene.add(bow);
  // Superstructure
  const bridge=box(3.5,1.8,2.4,mat(0x485868)); bridge.position.set(cx-1,2.6,cz); scene.add(bridge);
  const mast=cyl(0.05,0.05,2.0,M.steel); mast.position.set(cx-0.5,4.3,cz); scene.add(mast);
  // Deck equipment
  const winch=box(0.5,0.4,0.4,M.darkSteel); winch.position.set(cx+3.5,2.02,cz); scene.add(winch);
  const hatch=box(0.8,0.15,0.6,mat(0x445566)); hatch.position.set(cx+1,2.02,cz+0.5); scene.add(hatch);
  // Propeller shaft exposed
  const shaft=cyl(0.08,0.08,0.6,M.steel); shaft.rotation.z=Math.PI/2;
  shaft.position.set(cx-5.5,0.6,cz); scene.add(shaft);
  // Propeller blades
  for(let i=0;i<3;i++) {
    const blade=box(0.06,0.5,0.18,mat(0x888855));
    blade.rotation.z=i*Math.PI*2/3; blade.rotation.x=0.2;
    blade.position.set(cx-5.8+Math.sin(i*2.09)*0.22,0.6+Math.cos(i*2.09)*0.22,cz);
    scene.add(blade);
  }
}

function buildScaffoldTower(x,z) {
  const h=2.6;
  for(const [dx,dz2] of [[0.3,0.3],[0.3,-0.3],[-0.3,0.3],[-0.3,-0.3]]) {
    const post=cyl(0.04,0.04,h,M.steel); post.position.set(x+dx,h/2,z+dz2); scene.add(post);
  }
  const plat=box(0.7,0.06,0.7,mat(0x3a2a18)); plat.position.set(x,h-0.1,z); scene.add(plat);
  // Diagonal braces
  const br=box(0.03,0.85,0.03,M.steel); br.rotation.z=Math.PI/4;
  br.position.set(x,1.2,z); scene.add(br);
}

// ── Control panel ─────────────────────────────────────────────────────────────
function buildControlPanel(x,z) {
  const desk=box(3.8,1.1,1.8,M.darkSteel); desk.position.set(x,0.55,z); scene.add(desk);
  const top=box(3.9,0.08,1.9,M.steel); top.position.set(x,1.14,z); scene.add(top);
  col(x-2.0,x+2.0,z-1.0,z+1.0);
  const stand=box(0.1,0.65,0.1,M.steel); stand.position.set(x,1.5,z-0.5); scene.add(stand);
  const tex=makeCanvas(512,256,'control_panel');
  const scr=new THREE.Mesh(new THREE.PlaneGeometry(3.0,1.4),
    new THREE.MeshBasicMaterial({map:tex}));
  scr.position.set(x,2.2,z-0.5); scr.rotation.x=-0.25; scene.add(scr);
  pt(x,3.0,z,0xfff0cc,2.0,10);
  const trig=box(4,2.5,3,new THREE.MeshBasicMaterial({visible:false}));
  trig.position.set(x,1.2,z); scene.add(trig);
  interactables.push({mesh:trig,id:'control_panel',label:'E — CONTROL PANEL',roomId:'factory'});
}

// ── WORKER FIGURE ─────────────────────────────────────────────────────────────
function buildWorker(x,z,seed,type,facingY=Math.PI) {
  const g=new THREE.Group();
  const bMat=type==='scientist'?M.whiteCoat:M.coverall;
  const torso=box(0.28,0.55,0.2,bMat); torso.position.set(0,0.95,0); g.add(torso);
  const hips=box(0.30,0.18,0.22,bMat); hips.position.set(0,0.64,0); g.add(hips);
  const ll=box(0.12,0.50,0.14,bMat); ll.position.set(-0.09,0.27,0); g.add(ll);
  const rl=box(0.12,0.50,0.14,bMat); rl.position.set( 0.09,0.27,0); g.add(rl);
  const la=box(0.10,0.45,0.12,bMat); la.position.set(-0.20,0.92,0); la.rotation.z= 0.3; g.add(la);
  const ra=box(0.10,0.45,0.12,bMat); ra.position.set( 0.20,0.92,0); ra.rotation.z=-0.5; g.add(ra);
  const head=sph(0.16,M.skin); head.position.set(0,1.38,0); g.add(head);
  if(type==='scientist') {
    // Glasses
    const gl=box(0.32,0.04,0.04,M.glass); gl.position.set(0,1.40,0.14); g.add(gl);
  } else {
    // Hard hat
    const hat=cyl(0.18,0.16,0.1,M.hardHat,10); hat.position.set(0,1.52,0); g.add(hat);
    const brim=cyl(0.24,0.24,0.04,M.hardHat,10); brim.position.set(0,1.48,0); g.add(brim);
  }
  g.position.set(x,0,z);
  g.rotation.y=facingY;
  g.userData.bobSeed=seed*1.3+Math.random()*0.5;
  g.userData.armRA=ra;
  g.userData.armLA=la;
  scene.add(g);
  return g;
}

// ═════════════════════════════════════════════════════════════════════════════
// BOARDROOM / ARMS MARKET  (5..55, -50..0)
// ═════════════════════════════════════════════════════════════════════════════
function buildBoardroom() {
  room(30,-25,50,50,0x443828);
  for(const cx of [18,30,42]) for(const cz of [-38,-18]) strip(cx,cz,0xfff8e8,4.0,24);
  pt(30,2.5,-25,0xffeedd,3.5,22); // pendant over table

  // Dark wood wall panelling
  for(let i=0;i<5;i++) {
    const p=box(8,3.2,0.14,mat(0x2a1e10)); p.position.set(8+i*10,1.8,-49.6); scene.add(p);
  }

  roomSign(30,4.3,-49.5,0,'ARMS MARKET',0xffaa00);
  buildDealDesk(30,-25);

  const nations=['novaria','valdoria','khazstan','solentia','arcturia','mercia','sundavar','pyrelia'];
  const xs=[8,14,20,26,34,40,46,52];
  for(let i=0;i<8;i++) buildNationScreen(xs[i],2.6,-49,0,nations[i]);

  buildConferenceTable(30,-25);
}

function buildDealDesk(x,z) {
  const desk=box(6,1.1,2.5,mat(0x2a1c10)); desk.position.set(x,0.55,z+8); scene.add(desk);
  col(x-3.2,x+3.2,z+6.7,z+9.3);
  const stand=box(0.12,0.55,0.12,M.steel); stand.position.set(x,1.38,z+7.4); scene.add(stand);
  const tex=makeCanvas(512,256,'deal_terminal');
  const scr=new THREE.Mesh(new THREE.PlaneGeometry(3.2,1.6),
    new THREE.MeshBasicMaterial({map:tex}));
  scr.position.set(x,2.1,z+7.2); scr.rotation.x=-0.2; scene.add(scr);
  pt(x,3.2,z+8,0xffeebb,2.2,10);
  const trig=box(5,2.5,4,new THREE.MeshBasicMaterial({visible:false}));
  trig.position.set(x,1.2,z+8); scene.add(trig);
  interactables.push({mesh:trig,id:'deal_terminal',label:'E — DEAL TERMINAL',roomId:'boardroom'});
}

function buildNationScreen(x,y,z,ry,nid) {
  const tex=makeCanvas(256,256,'nation_'+nid);
  const scr=new THREE.Mesh(new THREE.PlaneGeometry(1.5,1.5),
    new THREE.MeshBasicMaterial({map:tex,side:THREE.FrontSide}));
  scr.position.set(x,y,z); scr.rotation.y=ry; scene.add(scr);
  const fr=box(1.6,1.6,0.07,M.steel); fr.position.set(x,y,z+0.01); scene.add(fr);
  const trig=box(1.5,2,3,new THREE.MeshBasicMaterial({visible:false}));
  trig.position.set(x,y,z+1); scene.add(trig);
  interactables.push({mesh:trig,id:'nation_'+nid,label:'E — INTEL: '+nid.toUpperCase(),roomId:'boardroom'});
}

function buildConferenceTable(x,z) {
  const tbl=box(10,0.12,4,mat(0x2a1c10)); tbl.position.set(x,1.02,z); scene.add(tbl);
  for(let i=0;i<4;i++) { const l=cyl(0.06,0.06,1.02,M.steel); l.position.set(x-4+i*2.7,0.51,z); scene.add(l); }
  // Chairs
  for(let i=-3;i<=3;i+=1.4) for(const dz of [-2.8,2.8]) {
    const c=box(0.5,0.07,0.5,mat(0x181208)); c.position.set(x+i,0.5,z+dz); scene.add(c);
    const b=box(0.5,0.55,0.06,mat(0x181208)); b.position.set(x+i,0.82,z+dz+(dz<0?0.22:-0.22)); scene.add(b);
  }
  col(x-5.2,x+5.2,z-2.2,z+2.2);
}

// ═════════════════════════════════════════════════════════════════════════════
// R&D LAB  (-50..0, 5..55)
// ═════════════════════════════════════════════════════════════════════════════
function buildRDLab() {
  room(-25,30,50,50,0x2a2a38);
  for(const cx of [-38,-25,-12]) for(const cz of [18,30,42]) strip(cx,cz,0xe8f0ff,3.8,22);
  roomSign(-25,4.3,5.5,Math.PI,'R&D LABORATORY',0x88aaff);

  buildRDTerminal(-40,20,'r_conventional','CONVENTIONAL UPGRADES',0x1a2844);
  buildRDTerminal(-25,20,'r_divisions',   'NEW DIVISIONS',        0x1a2820);
  buildRDTerminal(-10,20,'r_experimental','EXPERIMENTAL WEAPONS', 0x3a1a1a);

  wallScreen(-1.5,2.8,30,Math.PI/2,'rd_status','RESEARCH STATUS',4.0,2.2);

  // Lab benches
  for(let i=0;i<3;i++) {
    const bx=-40+i*15, bz=46;
    const bench=box(5.5,0.09,2,mat(0xe8e8e0)); bench.position.set(bx,0.9,bz); scene.add(bench);
    const body=box(5.5,0.9,1.9,M.steel); body.position.set(bx,0.45,bz); scene.add(body);
    col(bx-2.9,bx+2.9,bz-1.1,bz+1.1);
    // Lab equipment on bench
    for(let j=0;j<4;j++) {
      const eq=box(0.3+Math.random()*0.3,0.3+Math.random()*0.4,0.3,mat(0x334466+j*0x110000));
      eq.position.set(bx-2+j*1.3,0.95+eq.geometry.parameters.height/2,bz-0.3); scene.add(eq);
    }
    pt(bx,2.6,bz,0xaabbff,1.4,8);
  }

  // Scientist NPC
  buildWorker(-25,46,0,'scientist',Math.PI);
  buildWorker(-38,44,1,'scientist',2.3);
}

function buildRDTerminal(x,z,id,label,color) {
  const body=box(2.5,2.5,1.2,new THREE.MeshLambertMaterial({color}));
  body.position.set(x,1.25,z); scene.add(body);
  col(x-1.4,x+1.4,z-0.7,z+0.7);
  const tex=makeCanvas(256,256,id);
  const scr=new THREE.Mesh(new THREE.PlaneGeometry(2.0,1.5),
    new THREE.MeshBasicMaterial({map:tex}));
  scr.position.set(x,1.9,z+0.62); scene.add(scr);
  pt(x,3.5,z,0x8899ff,1.4,8);
  const trig=box(3,3,3,new THREE.MeshBasicMaterial({visible:false}));
  trig.position.set(x,1.5,z); scene.add(trig);
  interactables.push({mesh:trig,id,label:'E — '+label,roomId:'rdlab'});
}

// ═════════════════════════════════════════════════════════════════════════════
// WAR ROOM  (5..55, 5..55)
//
// The main feature: a large TERRITORY WAR MAP on the south wall showing
// all 8 nations as coloured regions with live borders that shift as
// conflicts progress. Nations at war show arrows; territory changes in real-time.
// ═════════════════════════════════════════════════════════════════════════════
function buildWarRoom() {
  room(30,30,50,50,0x1a1a28);
  for(const cx of [18,30,42]) for(const cz of [18,42]) strip(cx,cz,0xb0c0ff,2.5,20);
  pt(30,0.5,30,0x0055ff,3.0,28);
  roomSign(30,4.3,5.5,Math.PI,'WAR ROOM',0x6688ff);

  // ── MAIN WALL MAP (south wall z=54, facing north) ──────────────────────
  buildTerritoryMap(30, 3.0, 54, Math.PI);

  // ── Holographic table (aerial tactical view) ───────────────────────────
  buildMapTable(30,30);

  // ── Conflict display on west wall ─────────────────────────────────────
  wallScreen(8,2.8,30,Math.PI/2,'war_conflicts','ACTIVE CONFLICTS',3.8,2.0);

  // ── World events ticker on east wall ──────────────────────────────────
  buildWorldTicker(52,2.8,30,-Math.PI/2,'world_events');

  // ── Proxy war terminal ────────────────────────────────────────────────
  buildProxyTerminal(30,18);
}

function buildTerritoryMap(x,y,z,ry) {
  // Large map screen — 12 wide × 7 tall
  const tex=makeCanvas(1024,600,'territory_map');
  const scr=new THREE.Mesh(new THREE.PlaneGeometry(12,7),
    new THREE.MeshBasicMaterial({map:tex,side:THREE.FrontSide}));
  scr.position.set(x,y,z); scr.rotation.y=ry; scene.add(scr);
  // Frame with glowing edge
  const fr=box(12.2,7.2,0.12,M.darkSteel); fr.position.set(x,y,z); fr.rotation.y=ry; scene.add(fr);
  const glow=box(12.4,7.4,0.04,matB(0x2255aa)); glow.position.set(x,y,z); glow.rotation.y=ry; scene.add(glow);
  pt(x,y+3,z,0x2244cc,1.0,15);
  // Interactable
  const trig=box(12,7,3,new THREE.MeshBasicMaterial({visible:false}));
  trig.position.set(x,y,z+(ry===Math.PI?1.5:-1.5)); scene.add(trig);
  interactables.push({mesh:trig,id:'territory_map',label:'E — TERRITORY WAR MAP',roomId:'warroom'});
}

function buildMapTable(x,z) {
  const base=box(12.5,0.9,8.5,mat(0x1a1a24)); base.position.set(x,0.45,z); scene.add(base);
  const top=box(12.5,0.1,8.5,mat(0x0a0a18)); top.position.set(x,0.96,z); scene.add(top);
  // Edge glows
  for(const [dx,dz2,w2,d2] of [[0,-4.2,12.5,0.06],[0,4.2,12.5,0.06],[-6.2,0,0.06,8.5],[6.2,0,0.06,8.5]]) {
    const s=box(w2,0.04,d2,matB(0x0033ff)); s.position.set(x+dx,1.02,z+dz2); scene.add(s);
  }
  col(x-6.4,x+6.4,z-4.4,z+4.4);
  // Holo surface
  const tex=makeCanvas(512,341,'holo_map');
  const holo=new THREE.Mesh(new THREE.PlaneGeometry(12,8),
    new THREE.MeshBasicMaterial({map:tex,transparent:true,opacity:0.9}));
  holo.rotation.x=-Math.PI/2; holo.position.set(x,1.02,z); scene.add(holo);
  // Floating ghost layers
  for(let i=1;i<=4;i++) {
    const g=new THREE.Mesh(new THREE.PlaneGeometry(12,8),
      new THREE.MeshBasicMaterial({color:0x0044ff,transparent:true,opacity:0.05,side:THREE.DoubleSide}));
    g.rotation.x=-Math.PI/2; g.position.set(x,1.02+i*0.22,z); scene.add(g);
  }
  const trig=box(13,2,9,new THREE.MeshBasicMaterial({visible:false}));
  trig.position.set(x,1,z); scene.add(trig);
  interactables.push({mesh:trig,id:'holo_map',label:'E — TACTICAL OVERVIEW',roomId:'warroom'});
}

function buildWorldTicker(x,y,z,ry,id) {
  const tex=makeCanvas(1024,128,id);
  const scr=new THREE.Mesh(new THREE.PlaneGeometry(10,1.4),
    new THREE.MeshBasicMaterial({map:tex,side:THREE.FrontSide}));
  scr.position.set(x,y,z); scr.rotation.y=ry; scene.add(scr);
  const fr=box(10.1,1.5,0.1,M.darkSteel); fr.position.set(x,y,z); fr.rotation.y=ry; scene.add(fr);
  pt(x,y+1,z,0xff2200,0.8,10);
}

function buildProxyTerminal(x,z) {
  const body=box(2.2,2.8,1.1,M.darkSteel); body.position.set(x,1.4,z); scene.add(body);
  col(x-1.2,x+1.2,z-0.65,z+0.65);
  const tex=makeCanvas(256,256,'proxy_terminal');
  const scr=new THREE.Mesh(new THREE.PlaneGeometry(1.7,1.7),
    new THREE.MeshBasicMaterial({map:tex}));
  scr.position.set(x,2.3,z+0.57); scene.add(scr);
  pt(x,3.8,z,0xff2244,1.2,8);
  const trig=box(3,3,3,new THREE.MeshBasicMaterial({visible:false}));
  trig.position.set(x,1.5,z); scene.add(trig);
  interactables.push({mesh:trig,id:'proxy_terminal',label:'E — PROXY WAR OPERATIONS',roomId:'warroom'});
}

// ─────────────────────────────────────────────────────────────────────────────
// GLOBAL LIGHTING
// ─────────────────────────────────────────────────────────────────────────────
function addGlobalLighting() {
  scene.add(new THREE.AmbientLight(0xfff8f0, 2.4));
  scene.add(new THREE.HemisphereLight(0xfff0e0, 0x445566, 1.4));
}

// ─────────────────────────────────────────────────────────────────────────────
// CANVAS TEXTURE UPDATER  (called from main.js every ~2s)
// ─────────────────────────────────────────────────────────────────────────────
export function updateScreenTextures() {
  drawMachineScreens();
  drawControlPanel();
  drawFactoryStatus();
  drawNationScreens();
  drawStatusBoards();
  drawWarIntel();
  drawTerritoryMap();   // big wall map
  drawHoloMap();        // table
  drawWorldTicker();
}

function ctx(id, bg='#050401') {
  const s=screenTextures[id]; if(!s) return null;
  s.ctx.fillStyle=bg; s.ctx.fillRect(0,0,s.canvas.width,s.canvas.height);
  return s;
}

function drawMachineScreens() {
  for(const line of PRODUCTION_LINES) {
    const s=ctx('machine_'+line.id,'#020100'); if(!s) continue;
    const {ctx:c,canvas:cv}=s;
    c.font='bold 18px Courier New';
    c.fillStyle=line.active?'#00ff88':'#ff2244';
    c.fillText(line.active?'■ ONLINE':'■ OFFLINE',8,28);
    c.font='13px Courier New'; c.fillStyle='#ff9500';
    c.fillText(line.name.toUpperCase(),8,52);
    c.fillStyle='#aaa';
    c.fillText('W:'+line.workers+'  T'+line.tier,8,74);
    s.tex.needsUpdate=true;
  }
}

function drawControlPanel() {
  const { economy, reputation, fmtMoney } = window._gameRefs || {};
  if(!economy) return;
  const s=ctx('control_panel','#020100'); if(!s) return;
  const {ctx:c}=s;
  c.font='bold 16px Courier New'; c.fillStyle='#ff9500';
  c.fillText('ARMSCORP CONTROL',12,30);
  c.font='14px Courier New';
  c.fillStyle=economy.money<0?'#ff2244':'#00ff88';
  c.fillText(fmtMoney(Math.floor(economy.money)),12,58);
  c.fillStyle='#aaa';
  c.fillText('DAY: '+economy.day,12,80);
  c.fillText('PUB: '+Math.round(reputation.public)+'  COV: '+Math.round(reputation.covert),12,100);
  s.tex.needsUpdate=true;
}

function drawFactoryStatus() {
  const s=ctx('factory_status','#020100'); if(!s) return;
  const {ctx:c}=s;
  c.font='bold 16px Courier New'; c.fillStyle='#ff9500';
  c.fillText('PRODUCTION',16,30);
  c.font='12px Courier New';
  let y=56;
  for(const l of PRODUCTION_LINES) {
    c.fillStyle=l.active?'#00ff88':'#444';
    c.fillText(l.name.substring(0,14).padEnd(14)+' T'+l.tier+' '+(l.active?'ON':'OFF'),16,y);
    y+=22;
  }
  s.tex.needsUpdate=true;
}

function drawNationScreens() {
  for(const n of NATIONS) {
    const s=ctx('nation_'+n.id,'#030203'); if(!s) return;
    const {ctx:c,canvas:cv}=s;
    const W=cv.width;
    c.fillStyle=n.color+'44'; c.fillRect(0,0,W,50);
    c.fillStyle=n.color; c.fillRect(0,0,W,6);
    c.font='bold 20px Courier New'; c.fillStyle='#fff'; c.textAlign='center';
    c.fillText(n.name.toUpperCase(),W/2,36);
    c.textAlign='left'; c.font='13px Courier New';
    c.fillStyle='#ff9500'; c.fillText('REL:'+n.relations+' STR:'+n.armyStr,10,70);
    c.fillStyle=n.embargo?'#ff2244':'#00ff88';
    c.fillText(n.embargo?'■ EMBARGO':'■ OPEN',10,95);
    const { activeContracts } = window._gameRefs || {};
    if(activeContracts?.some(ct=>ct.nationId===n.id)) {
      c.fillStyle='#00ff88'; c.fillText('◆ CONTRACT',10,120);
    }
    s.tex.needsUpdate=true;
  }
}

function drawStatusBoards() {
  const { researchQueue, RESEARCH_TREES, economy } = window._gameRefs || {};
  if(!researchQueue) return;
  const s=ctx('rd_status','#020204'); if(!s) return;
  const {ctx:c}=s;
  c.font='bold 15px Courier New'; c.fillStyle='#4488ff'; c.fillText('R&D STATUS',12,28);
  c.font='12px Courier New'; let y=54;
  const cur=researchQueue[0];
  if(cur) {
    c.fillStyle='#ffcc00'; c.fillText('► '+cur.label.substring(0,22),12,y); y+=22;
    c.fillText(cur.daysRemaining+'d left',12,y); y+=26;
  }
  if(RESEARCH_TREES) for(const br of Object.values(RESEARCH_TREES)) {
    const done=br.items.filter(i=>i.done).length;
    c.fillStyle='#aaa'; c.fillText(br.label.substring(0,22)+': '+done+'/'+br.items.length,12,y);
    y+=20;
  }
  s.tex.needsUpdate=true;
}

function drawWarIntel() {
  const s=ctx('war_conflicts','#010108'); if(!s) return;
  const {ctx:c,canvas:cv}=s;
  c.font='bold 15px Courier New'; c.fillStyle='#4488ff'; c.fillText('ACTIVE CONFLICTS',12,28);
  c.font='12px Courier New';
  let y=52;
  for(const cf of CONFLICTS) {
    const atk=NATIONS.find(n=>n.id===cf.attackerId);
    const def=NATIONS.find(n=>n.id===cf.defenderId);
    c.fillStyle=cf.escalated?'#ff2244':'#ffaa00';
    c.fillText(cf.name.toUpperCase()+(cf.escalated?' ■ HOT WAR':''),12,y); y+=20;
    // Progress bar
    c.fillStyle='#333'; c.fillRect(12,y,300,10);
    c.fillStyle=cf.escalated?'#ff2244':'#ff8800';
    c.fillRect(12,y,cf.progress*3,10); y+=18;
    c.fillStyle='#888';
    c.fillText((atk?.name||'?')+'  vs  '+(def?.name||'?')+'  DAY '+cf.days,12,y); y+=26;
  }
  s.tex.needsUpdate=true;
}

// ── Territory War Map (big wall canvas) ───────────────────────────────────────
export function drawTerritoryMap() {
  const s=screenTextures['territory_map']; if(!s) return;
  const {ctx:c,canvas:cv}=s;
  const W=cv.width, H2=cv.height;

  // Ocean background
  c.fillStyle='#0a1a2e'; c.fillRect(0,0,W,H2);
  // Grid lines
  c.strokeStyle='rgba(30,60,120,0.4)'; c.lineWidth=1;
  for(let x=0;x<W;x+=48) { c.beginPath(); c.moveTo(x,0); c.lineTo(x,H2); c.stroke(); }
  for(let y=0;y<H2;y+=48) { c.beginPath(); c.moveTo(0,y); c.lineTo(W,y); c.stroke(); }

  // Draw territories using Voronoi-like coloring
  // Precompute nation pixel positions
  const npts=NATIONS.map(n=>({
    ...n, px:Math.floor(n.mapX*W), py:Math.floor(n.mapY*H2),
    // territory radius scales with armyStr
    r: 40 + n.armyStr * 0.8
  }));

  // Draw territory fills as gradient blobs
  for(const n of npts) {
    // Adjust position based on conflict progress (territory shift)
    const atk=CONFLICTS.find(cf=>cf.attackerId===n.id);
    const def=CONFLICTS.find(cf=>cf.defenderId===n.id);
    let shift={x:0,y:0};
    if(atk&&atk.active) { // attacker — expand toward defender
      const d=npts.find(p=>p.id===atk.defenderId);
      if(d) { const dx=d.px-n.px, dy=d.py-n.py, len=Math.sqrt(dx*dx+dy*dy);
        shift={x:(dx/len)*(atk.progress-50)*0.5, y:(dy/len)*(atk.progress-50)*0.5}; }
    }
    if(def&&def.active) { // defender — territory shrinks when losing
      shift={x:-(def.progress-50)*0.4,y:0};
    }
    const cx2=n.px+shift.x, cy=n.py+shift.y;
    const r=n.r + (atk&&atk.progress>50?(atk.progress-50)*0.4:0) - (def&&def.progress>50?(def.progress-50)*0.3:0);

    const grad=c.createRadialGradient(cx2,cy,0,cx2,cy,r);
    grad.addColorStop(0,n.color+'ee');
    grad.addColorStop(0.5,n.color+'88');
    grad.addColorStop(1,n.color+'08');
    c.fillStyle=grad;
    c.beginPath(); c.arc(cx2,cy,r,0,Math.PI*2); c.fill();

    // Nation label
    c.font='bold 13px Courier New'; c.fillStyle='#fff'; c.textAlign='center';
    c.fillText(n.name.toUpperCase(),cx2,cy+4);
    c.font='11px Courier New'; c.fillStyle=n.color;
    c.fillText('STR:'+n.armyStr,cx2,cy+18);
  }

  // Draw borders between adjacent nations in same conflict
  c.setLineDash([6,4]);
  for(const cf of CONFLICTS) {
    if(!cf.active) continue;
    const a=npts.find(n=>n.id===cf.attackerId), d=npts.find(n=>n.id===cf.defenderId);
    if(!a||!d) continue;
    // Border line shifts toward losing side
    const t=cf.progress/100; // 0=def winning, 1=atk winning
    const bx=a.px+(d.px-a.px)*t, by=a.py+(d.py-a.py)*t;
    // Draw midpoint border
    c.strokeStyle=cf.escalated?'#ff2244cc':'#ffaa0099';
    c.lineWidth=cf.escalated?3:2;
    const angle=Math.atan2(d.py-a.py,d.px-a.px)+Math.PI/2;
    const len2=50;
    c.beginPath();
    c.moveTo(bx+Math.cos(angle)*len2,by+Math.sin(angle)*len2);
    c.lineTo(bx-Math.cos(angle)*len2,by-Math.sin(angle)*len2);
    c.stroke();
    // Arrow from attacker toward defender
    c.setLineDash([]);
    c.strokeStyle=cf.escalated?'#ff2244':'#ffaa00';
    c.lineWidth=2;
    c.beginPath(); c.moveTo(a.px+(d.px-a.px)*0.35,a.py+(d.py-a.py)*0.35);
    c.lineTo(a.px+(d.px-a.px)*0.65,a.py+(d.py-a.py)*0.65);
    // arrowhead
    const ax=a.px+(d.px-a.px)*0.65, ay=a.py+(d.py-a.py)*0.65;
    const ang=Math.atan2(d.py-a.py,d.px-a.px);
    c.lineTo(ax-12*Math.cos(ang-0.4),ay-12*Math.sin(ang-0.4));
    c.moveTo(ax,ay);
    c.lineTo(ax-12*Math.cos(ang+0.4),ay-12*Math.sin(ang+0.4));
    c.stroke();
    c.setLineDash([6,4]);
    // War declared label
    if(cf.escalated) {
      c.font='bold 11px Courier New'; c.fillStyle='#ff2244'; c.textAlign='center';
      c.fillText('⚔ WAR',(a.px+d.px)/2,(a.py+d.py)/2-6);
    }
  }
  c.setLineDash([]);

  // Day counter overlay
  const { economy } = window._gameRefs || {};
  c.font='bold 16px Courier New'; c.fillStyle='#4499ff'; c.textAlign='left';
  c.fillText('DAY '+(economy?.day||1),10,22);
  c.font='12px Courier New'; c.fillStyle='rgba(255,255,255,0.4)';
  c.fillText('LIVE TERRITORY FEED — ARMSCORP WAR INTELLIGENCE',10,H2-10);

  s.tex.needsUpdate=true;
}

function drawHoloMap() {
  const s=screenTextures['holo_map']; if(!s) return;
  const {ctx:c,canvas:cv}=s;
  const W=cv.width, H2=cv.height;
  c.fillStyle='#000a14'; c.fillRect(0,0,W,H2);
  c.strokeStyle='rgba(0,60,160,0.35)'; c.lineWidth=1;
  for(let x=0;x<W;x+=40) { c.beginPath(); c.moveTo(x,0); c.lineTo(x,H2); c.stroke(); }
  for(let y=0;y<H2;y+=40) { c.beginPath(); c.moveTo(0,y); c.lineTo(W,y); c.stroke(); }
  for(const n of NATIONS) {
    const nx2=n.mapX*W, ny=n.mapY*H2;
    c.beginPath(); c.arc(nx2,ny,16+n.armyStr/8,0,Math.PI*2);
    c.fillStyle=n.color+'99'; c.fill();
    c.strokeStyle=n.color; c.lineWidth=1.5; c.stroke();
    const {activeContracts}=window._gameRefs||{};
    if(activeContracts?.some(ct=>ct.nationId===n.id)) {
      c.strokeStyle='#ffcc00'; c.lineWidth=2;
      c.beginPath(); c.arc(nx2,ny,22+n.armyStr/8,0,Math.PI*2); c.stroke();
    }
    c.font='bold 11px Courier New'; c.fillStyle='#fff'; c.textAlign='center';
    c.fillText(n.name.substring(0,4).toUpperCase(),nx2,ny+4);
  }
  for(const cf of CONFLICTS) {
    if(!cf.active) continue;
    const a=NATIONS.find(n=>n.id===cf.attackerId), d=NATIONS.find(n=>n.id===cf.defenderId);
    if(!a||!d) continue;
    c.strokeStyle=cf.escalated?'rgba(255,30,30,0.8)':'rgba(255,120,0,0.7)';
    c.lineWidth=cf.escalated?2.5:1.5; c.setLineDash([5,4]);
    c.beginPath(); c.moveTo(a.mapX*W,a.mapY*H2); c.lineTo(d.mapX*W,d.mapY*H2); c.stroke();
    c.setLineDash([]);
  }
  s.tex.needsUpdate=true;
}

function drawWorldTicker() {
  const s=screenTextures['world_events']; if(!s) return;
  const {ctx:c,canvas:cv}=s;
  c.fillStyle='#000'; c.fillRect(0,0,cv.width,cv.height);
  c.font='bold 14px Courier New'; c.fillStyle='#ff2244'; c.fillText('■ WORLD FEED',10,30);
  c.font='12px Courier New'; c.fillStyle='#ff9500';
  const {worldEvents}=window._gameRefs||{};
  const recent=(worldEvents||[]).slice(-3).reverse();
  let y=58; for(const ev of recent) { c.fillText(ev.msg.substring(0,70),10,y); y+=22; }
  s.tex.needsUpdate=true;
}

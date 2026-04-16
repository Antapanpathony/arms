import * as THREE from 'three';

/**
 * Build a simple 3D aircraft mesh.
 * Aircraft nose points toward -Z (Three.js lookAt compatible).
 */
export function buildAircraftMesh(aircraftDef, isDesignated = false) {
  const group = new THREE.Group();
  const c = aircraftDef.color;

  const matBody = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.2, metalness: 0.7, roughness: 0.35 });
  const matDark = new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.8, roughness: 0.2 });
  const matEngine = new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.9, roughness: 0.2 });

  const type     = aircraftDef.type    || 'fighter';
  const wingspan = aircraftDef.wingspan || 8;

  // Dimensions by aircraft type
  const fuseLen = type === 'bomber' ? 14 : 7;
  const fuseW   = type === 'bomber' ? 2.2 : 1.0;
  const fuseH   = type === 'bomber' ? 1.6 : 0.9;

  // Fuselage
  group.add(_mesh(new THREE.BoxGeometry(fuseW, fuseH, fuseLen), matBody));

  // Nose cone (points toward -Z)
  const nose = _mesh(new THREE.ConeGeometry(fuseW * 0.45, 2.2, 8), matDark);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = -(fuseLen / 2 + 1.0);
  group.add(nose);

  // Cockpit canopy (fighters/attack only)
  if (type !== 'bomber') {
    const canopy = _mesh(new THREE.BoxGeometry(fuseW * 0.55, fuseH * 0.7, 2.2), matDark);
    canopy.position.set(0, fuseH * 0.72, -fuseLen * 0.18);
    group.add(canopy);
  }

  // Main wings — swept back for fighters, straight for bombers/attack
  const sweepZ = type === 'fighter' ? 0.8 : 0;
  const wingDepth = type === 'bomber' ? 4.5 : 2.8;
  const halfSpan  = wingspan / 2;

  const lWing = _mesh(new THREE.BoxGeometry(halfSpan, 0.18, wingDepth), matBody);
  lWing.position.set(-halfSpan / 2, 0, sweepZ);
  group.add(lWing);

  const rWing = _mesh(new THREE.BoxGeometry(halfSpan, 0.18, wingDepth), matBody);
  rWing.position.set( halfSpan / 2, 0, sweepZ);
  group.add(rWing);

  // Vertical tail fin
  const tailFin = _mesh(new THREE.BoxGeometry(fuseW * 0.15, 2.4, 2.0), matBody);
  tailFin.position.set(0, 1.5, fuseLen * 0.42);
  group.add(tailFin);

  // Horizontal stabilizers
  const hStab = _mesh(new THREE.BoxGeometry(wingspan * 0.42, 0.14, 1.6), matBody);
  hStab.position.z = fuseLen * 0.40;
  group.add(hStab);

  // Engines
  if (type === 'fighter') {
    [-1.4, 1.4].forEach(ex => {
      const eng = _mesh(new THREE.CylinderGeometry(0.32, 0.32, 2.8, 8), matEngine);
      eng.rotation.x = Math.PI / 2;
      eng.position.set(ex, -0.35, 0.6);
      group.add(eng);
      // Afterburner glow
      const glow = _mesh(new THREE.CylinderGeometry(0.28, 0.1, 1.2, 8), new THREE.MeshBasicMaterial({ color: 0xff6600, transparent: true, opacity: 0.7 }));
      glow.rotation.x = Math.PI / 2;
      glow.position.set(ex, -0.35, 1.8);
      group.add(glow);
    });
  } else if (type === 'bomber') {
    [-5, -2.2, 2.2, 5].forEach(ex => {
      const eng = _mesh(new THREE.CylinderGeometry(0.42, 0.42, 2.4, 8), matEngine);
      eng.rotation.x = Math.PI / 2;
      eng.position.set(ex, -0.55, -0.3);
      group.add(eng);
    });
  } else if (type === 'attack') {
    // Propeller disk (A-1 Skyraider type)
    const prop = _mesh(new THREE.CylinderGeometry(3.5, 3.5, 0.12, 16), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
    prop.rotation.x = Math.PI / 2;
    prop.position.z = -(fuseLen / 2 + 2.4);
    group.add(prop);
    const hub = _mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.6, 8), matDark);
    hub.rotation.x = Math.PI / 2;
    hub.position.z = -(fuseLen / 2 + 2.3);
    group.add(hub);
  }

  // Designated interceptor marker — red pulsing ring + bright light
  if (isDesignated) {
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xff0000 });
    const ring = _mesh(new THREE.TorusGeometry(wingspan * 0.75, 0.28, 6, 24), ringMat);
    ring.rotation.x = Math.PI / 2;
    group.add(ring);
    group.add(new THREE.PointLight(0xff0000, 4, 30));
  } else {
    const lc = aircraftDef.faction === 'us' ? 0x4488ff : 0xff3300;
    group.add(new THREE.PointLight(lc, 1.5, 18));
  }

  return group;
}

function _mesh(geo, mat) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}

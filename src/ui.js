import { state, gameState, agents, aircraftCatalog, initAircraft } from './data.js';
import { controls, camera } from './engine.js';
import { deployFlares } from './combat.js';
import * as THREE from 'three';

export let instructions = null;
let blockMenu = null;

// ── Menu Setup ────────────────────────────────────────────────────────────
export function setupMenu(onBuildEnvironment, onSpawnEntities) {
  blockMenu = document.createElement('div');
  blockMenu.id = 'blocker';
  Object.assign(blockMenu.style, {
    position: 'absolute', top: '0', left: '0',
    width: '100%', height: '100%',
    backgroundColor: 'rgba(5,10,3,0.88)',
    display: 'flex', flexDirection: 'column',
    justifyContent: 'center', alignItems: 'center',
    color: '#fff', zIndex: '20', overflowY: 'auto',
  });

  instructions = document.createElement('div');
  instructions.style.cssText = 'text-align:center; width:100%; max-width:1100px; padding:20px;';
  blockMenu.appendChild(instructions);
  document.body.appendChild(blockMenu);

  _renderMenu();

  // Event delegation for all menu interactions
  blockMenu.addEventListener('click', e => {
    if (gameState.health <= 0) return;

    if (e.target.dataset.faction) {
      gameState.playerFaction = e.target.dataset.faction;
      gameState.playerAircraftKey = gameState.playerFaction === 'us' ? 'f4phantom' : 'mig17';
      _renderMenu();
      return;
    }

    if (e.target.dataset.aircraft) {
      gameState.playerAircraftKey = e.target.dataset.aircraft;
      _renderMenu();
      return;
    }

    if (e.target.id === 'cheat-toggle') {
      gameState.cheatMode = !gameState.cheatMode;
      if (gameState.cheatMode && !['f35','j20','b2','a10','ac130'].includes(gameState.playerAircraftKey)) {
        gameState.playerAircraftKey = 'f35';
      }
      _renderMenu();
      return;
    }

    if (e.target.id === 'scramble-btn') {
      if (!state.hasStarted) {
        initAircraft(gameState.playerAircraftKey);
        onBuildEnvironment(state.currentMap);
        onSpawnEntities(state.currentGameMode);
        state.hasStarted = true;
        // Set starting position + orientation
        const faction = gameState.playerFaction;
        camera.position.set(0, 80, faction === 'us' ? 320 : -320);
        if (faction === 'nva') {
          camera.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
        } else {
          camera.quaternion.set(0, 0, 0, 1);
        }
      }
      controls.lock();
    }
  });

  controls.addEventListener('lock', () => {
    blockMenu.style.display = 'none';
    gameState.isPaused = false;
  });
  controls.addEventListener('unlock', () => {
    blockMenu.style.display = 'flex';
    gameState.isPaused = true;
  });
}

function _renderMenu() {
  const faction = gameState.playerFaction;
  const selKey  = gameState.playerAircraftKey;
  const cheat   = gameState.cheatMode;

  // Aircraft options for current faction (+ cheat if enabled)
  const factionKeys = faction === 'us'
    ? ['f4phantom', 'a1skyraider', 'b52']
    : ['mig17', 'mig21'];
  const cheatKeys = ['f35', 'j20', 'b2', 'a10', 'ac130'];
  const allKeys = cheat ? [...factionKeys, ...cheatKeys] : factionKeys;

  const acCards = allKeys.map(key => {
    const ac  = aircraftCatalog[key];
    const sel = key === selKey;
    const isC = ac.faction === 'cheat';
    const hexColor = '#' + ac.color.toString(16).padStart(6, '0');
    const border = sel ? `2px solid ${hexColor}` : '1px solid rgba(255,255,255,0.15)';
    const bg = sel
      ? `rgba(${_hexToRgb(ac.color)},0.18)`
      : (isC ? 'rgba(60,0,60,0.5)' : 'rgba(10,20,10,0.6)');

    const weapons = [
      ac.cannon   ? `<span style="color:#ffdd88">GUN</span>` : '',
      ac.missiles ? `<span style="color:#88ccff">MSL</span>` : '',
      ac.bombs    ? `<span style="color:#ff8844">BMB</span>` : '',
    ].filter(Boolean).join(' · ');

    return `
      <div data-aircraft="${key}" style="
        cursor:pointer; border:${border}; background:${bg}; border-radius:10px;
        padding:14px 18px; min-width:190px; transition:all 0.2s;
        box-shadow:${sel ? `0 0 18px ${hexColor}55` : 'none'};
      ">
        <div style="color:${hexColor}; font-size:13px; font-weight:900; letter-spacing:1px; pointer-events:none">
          ${isC ? '★ ' : ''}${ac.name}
        </div>
        <div style="font-size:11px; color:rgba(255,255,255,0.55); margin:5px 0; line-height:1.4; pointer-events:none">
          ${ac.description}
        </div>
        <div style="font-size:11px; color:rgba(255,255,255,0.4); pointer-events:none">
          SPD ${ac.speed} · HP ${ac.health >= 99999 ? '∞' : ac.health}<br>${weapons}
        </div>
      </div>`;
  }).join('');

  instructions.innerHTML = `
    <h1 class="menu-title" style="font-size:4vw; color:#a8d060;">VIETNAM AIR WAR</h1>
    <div class="menu-subtitle" style="font-size:13px; margin-bottom:28px; line-height:2.4;">
      [MOUSE] STEER &nbsp;·&nbsp; [W/S] THROTTLE &nbsp;·&nbsp; [L-CLICK] FIRE<br>
      [1] CANNON &nbsp;·&nbsp; [2] MISSILES &nbsp;·&nbsp; [3] BOMBS &nbsp;·&nbsp; [TAB] CYCLE LOCK &nbsp;·&nbsp; [F] FLARES
    </div>

    <h3 style="color:#a8d060; letter-spacing:3px; margin:0 0 12px;">CHOOSE SIDE</h3>
    <div style="display:flex; gap:14px; justify-content:center; margin-bottom:26px;">
      <button data-faction="us" style="
        padding:12px 36px; font-family:inherit; font-size:16px; font-weight:700;
        letter-spacing:2px; cursor:pointer; border-radius:8px; border:2px solid;
        background:${faction==='us' ? 'rgba(68,102,170,0.45)' : 'rgba(20,30,20,0.6)'};
        border-color:${faction==='us' ? '#5588ff' : 'rgba(255,255,255,0.2)'};
        color:${faction==='us' ? '#88aaff' : '#aaa'};
      ">🇺🇸 US FORCES</button>
      <button data-faction="nva" style="
        padding:12px 36px; font-family:inherit; font-size:16px; font-weight:700;
        letter-spacing:2px; cursor:pointer; border-radius:8px; border:2px solid;
        background:${faction==='nva' ? 'rgba(170,40,20,0.45)' : 'rgba(20,30,20,0.6)'};
        border-color:${faction==='nva' ? '#ff4422' : 'rgba(255,255,255,0.2)'};
        color:${faction==='nva' ? '#ff8866' : '#aaa'};
      ">☆ NVA / VC FORCES</button>
    </div>

    <h3 style="color:#a8d060; letter-spacing:3px; margin:0 0 14px;">SELECT AIRCRAFT</h3>
    <div style="display:flex; gap:12px; justify-content:center; flex-wrap:wrap; margin-bottom:22px;">
      ${acCards}
    </div>

    <div style="display:flex; gap:16px; justify-content:center; align-items:center; margin-bottom:14px;">
      <button id="cheat-toggle" style="
        padding:10px 28px; font-family:inherit; font-size:14px; font-weight:700;
        letter-spacing:2px; cursor:pointer; border-radius:8px;
        background:${cheat ? 'rgba(180,0,180,0.4)' : 'rgba(30,10,30,0.6)'};
        border:1px solid ${cheat ? '#ff00ff' : 'rgba(200,0,200,0.4)'};
        color:${cheat ? '#ff88ff' : '#aa44aa'};
      ">${cheat ? '★ CHEAT MODE ON ★' : 'ENABLE CHEAT MODE'}</button>

      <button id="scramble-btn" style="
        padding:14px 52px; font-family:inherit; font-size:20px; font-weight:900;
        letter-spacing:3px; cursor:pointer; border-radius:8px;
        background:rgba(80,150,40,0.35); border:2px solid #a8d060; color:#a8d060;
        text-transform:uppercase; box-shadow:0 0 20px rgba(168,208,96,0.3);
        transition:all 0.2s;
      ">SCRAMBLE!</button>
    </div>
    <div style="font-size:12px; color:rgba(255,255,255,0.35); letter-spacing:2px; margin-top:8px;">
      VICTORY: Destroy enemy airstrip OR shoot down the designated interceptor (RED RING)
    </div>
  `;
}

function _hexToRgb(hex) {
  const r = (hex >> 16) & 0xff;
  const g = (hex >> 8)  & 0xff;
  const b =  hex        & 0xff;
  return `${r},${g},${b}`;
}

// ── Input Setup ───────────────────────────────────────────────────────────
export function setupInput(onSwitchFireMode) {
  document.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('mousedown', e => { if (!gameState.isPaused && e.button === 0) state.isMouseDown = true; });
  document.addEventListener('mouseup',   e => { if (e.button === 0) state.isMouseDown = false; });

  document.addEventListener('keydown', e => {
    state.mapKeys[e.code] = true;
    if (!gameState.isPaused) {
      if (e.code === 'Digit1') onSwitchFireMode('cannon');
      if (e.code === 'Digit2') onSwitchFireMode('missile');
      if (e.code === 'Digit3') onSwitchFireMode('bomb');

      // Cycle lock-on target manually (Tab)
      if (e.code === 'Tab') {
        e.preventDefault();
        const alive = agents.filter(a => a.health > 0);
        if (alive.length > 0) {
          const idx = state.lockTarget ? alive.indexOf(state.lockTarget) : -1;
          state.lockTarget = alive[(idx + 1) % alive.length];
        }
      }

      // Deploy flares (F)
      if (e.code === 'KeyF') deployFlares();
    }
  });
  document.addEventListener('keyup', e => { state.mapKeys[e.code] = false; });
}

// ── HUD Update (called every frame) ──────────────────────────────────────
export function updateHUD() {
  // Score
  const scoreEl = document.getElementById('score-val');
  if (scoreEl) scoreEl.innerText = gameState.score.toString().padStart(5, '0');

  // Hull integrity
  const hVal = Math.max(0, Math.floor(gameState.health));
  const hvEl = document.getElementById('health-val');
  const hBar = document.getElementById('health-bar-fill');
  if (hvEl) hvEl.innerText = hVal;
  if (hBar) {
    hBar.style.width = hVal + '%';
    const lowHP = hVal < 30;
    hBar.style.backgroundColor = lowHP ? 'var(--danger-glow)' : 'var(--primary-glow)';
    hBar.style.boxShadow = `0 0 10px ${lowHP ? 'var(--danger-glow)' : 'var(--primary-glow)'}`;
    if (hvEl) {
      hvEl.style.color = lowHP ? 'var(--danger-glow)' : 'var(--primary-glow)';
    }
  }

  // Weapon / fire mode
  const weapon = state.currentWeapon;
  if (weapon) {
    const hexColor = '#' + (weapon.color || 0xffffff).toString(16).padStart(6, '0');
    const wEl = document.getElementById('weapon-val');
    if (wEl) {
      wEl.innerText = weapon.name ? weapon.name.toUpperCase() : state.fireMode.toUpperCase();
      wEl.style.color = hexColor;
      wEl.style.textShadow = `0 0 10px ${hexColor}`;
    }
    const ammoEl = document.getElementById('ammo-val');
    if (ammoEl) {
      const ammo = weapon.ammo;
      const max  = weapon.maxAmmo;
      if (ammo >= 99990) {
        ammoEl.innerHTML = `<span style="color:#ff88ff">∞</span>`;
      } else {
        const ratio = ammo / max;
        const col = ratio <= 0 ? 'var(--danger-glow)' : ratio <= 0.25 ? '#ffaa00' : hexColor;
        ammoEl.innerHTML = `<span style="color:${col}">${ammo}</span><span style="color:#444;font-size:0.8em"> / ${max}</span>`;
      }
    }
  }

  // Altitude & speed
  const altEl   = document.getElementById('altitude-val');
  const spdEl   = document.getElementById('speed-val');
  const thrEl   = document.getElementById('throttle-val');
  if (altEl) altEl.innerText = Math.round(camera.position.y) + ' m';
  if (spdEl && state.currentAircraft) {
    spdEl.innerText = Math.round(state.currentAircraft.speed * state.throttle) + ' kts';
  }
  if (thrEl) thrEl.innerText = Math.round(state.throttle * 100) + '%';

  // Throttle bar
  const tBar = document.getElementById('throttle-bar-fill');
  if (tBar) {
    tBar.style.height = (state.throttle * 100) + '%';
    tBar.style.backgroundColor = state.throttle > 0.8 ? '#ff6600' : state.throttle > 0.4 ? '#a8d060' : '#4488ff';
  }

  // Enemy airstrip health
  const asEl   = document.getElementById('airstrip-bar-fill');
  const asText = document.getElementById('airstrip-val');
  const as     = gameState.airstrip.enemy;
  const asPct  = Math.max(0, (as.health / as.maxHealth) * 100);
  if (asEl) {
    asEl.style.width = asPct + '%';
    asEl.style.backgroundColor = asPct > 60 ? '#a8d060' : asPct > 25 ? '#ffaa00' : '#ff2200';
  }
  if (asText) asText.innerText = Math.round(asPct) + '%';

  // Designated target indicator
  const dtEl = document.getElementById('target-indicator');
  if (dtEl) {
    const dt = state.designatedTarget;
    if (dt && dt.health > 0) {
      const dist = Math.round(dt.mesh.position.distanceTo(camera.position));
      dtEl.style.display = 'block';
      dtEl.innerText = `⊕ INTERCEPT TARGET  ${dist}m`;
    } else {
      dtEl.style.display = 'none';
    }
  }

  // Missile lock indicator
  const lockEl = document.getElementById('lock-indicator');
  if (lockEl) {
    const lt = state.lockTarget;
    if (state.fireMode === 'missile' && lt && lt.health > 0) {
      const dist = Math.round(lt.mesh.position.distanceTo(camera.position));
      const hpPct = Math.round((lt.health / lt.maxHealth) * 100);
      const col = lt.isDesignated ? '#ff5533' : '#44eeff';
      lockEl.style.display  = 'block';
      lockEl.style.color    = col;
      lockEl.style.borderColor = col;
      lockEl.innerHTML =
        `◈ LOCK: ${lt.aircraftDef.name.toUpperCase()}<br>` +
        `${dist}m &nbsp;|&nbsp; HP ${hpPct}%`;
    } else if (state.fireMode === 'missile') {
      lockEl.style.display = 'block';
      lockEl.style.color = 'rgba(255,255,255,0.35)';
      lockEl.style.borderColor = 'rgba(255,255,255,0.15)';
      lockEl.innerHTML = '◇ NO LOCK &nbsp;<span style="font-size:10px">[TAB to cycle]</span>';
    } else {
      lockEl.style.display = 'none';
    }
  }

  // Flare count
  const flareEl = document.getElementById('flare-val');
  if (flareEl) {
    const fc = state.flareCount;
    flareEl.innerText  = fc >= 999 ? '∞' : fc;
    flareEl.style.color = fc <= 0 ? 'var(--danger-glow)' : fc <= 2 ? '#ffaa00' : '#a8d060';
  }
}

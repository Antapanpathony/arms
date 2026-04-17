import {
  PRODUCTION_LINES, RESEARCH_TREES, CONFLICTS, NATIONS, economy, reputation,
  activeContracts, researchQueue, worldEvents, gState, calcDailyRevenue,
  fmtMoney, getNation, newContractId, pushEvent, getLine
} from './data.js';
import { screenTextures } from './world.js';
import { controls } from './engine.js';

const overlay  = document.getElementById('terminal-overlay');
const titleEl  = document.getElementById('terminal-title');
const bodyEl   = document.getElementById('terminal-body');
let _currentId = null;

// ── Open / Close ──────────────────────────────────────────────────────────────
export function openTerminal(id) {
  _currentId = id;
  overlay.classList.remove('hidden');
  controls.unlock();
  gState.paused = true;
  renderTerminal(id);
}

export function closeTerminal() {
  overlay.classList.add('hidden');
  _currentId = null;
  gState.paused = false;
  document.getElementById('pause-overlay').classList.add('hidden');
  controls.lock();
}

export function isTerminalOpen() {
  return !overlay.classList.contains('hidden');
}

document.getElementById('terminal-close').addEventListener('click', closeTerminal);
window.closeTerminal = closeTerminal;

// Re-render if still open (called each tick)
export function refreshTerminal() {
  if (_currentId && !overlay.classList.contains('hidden')) {
    // only redraw static content every few seconds — skip for perf
  }
}

// ── Router ────────────────────────────────────────────────────────────────────
function renderTerminal(id) {
  titleEl.textContent = '■ ' + id.replace(/_/g,' ').toUpperCase();

  if (id === 'control_panel')     return renderControlPanel();
  if (id === 'factory_status')    return renderFactoryStatus();
  if (id.startsWith('machine_'))  return renderMachine(id.replace('machine_',''));
  if (id === 'deal_terminal')     return renderDealTerminal();
  if (id.startsWith('nation_'))   return renderNationIntel(id.replace('nation_',''));
  if (id === 'r_conventional')    return renderResearch('conventional');
  if (id === 'r_divisions')       return renderResearch('divisions');
  if (id === 'r_experimental')    return renderResearch('experimental');
  if (id === 'rd_status')         return renderRDStatus();
  if (id === 'holo_map')          return renderWarMap();
  if (id === 'territory_map')     return renderTerritoryMap();
  if (id === 'war_conflicts')     return renderWarConflicts();
  if (id === 'proxy_terminal')    return renderProxyTerminal();
  if (id.startsWith('war_intel')) return renderWarIntel(id);
  if (id === 'world_events')      return renderWorldEvents();
  bodyEl.innerHTML = `<div class="t-warn">Terminal not configured.</div>`;
}

// ── FACTORY: Control Panel ─────────────────────────────────────────────────────
function renderControlPanel() {
  const totalWorkers = PRODUCTION_LINES.reduce((s,l)=>s+l.workers,0);
  const totalBudget  = PRODUCTION_LINES.reduce((s,l)=>s+l.budget,0);
  const totalRev     = PRODUCTION_LINES.reduce((s,l)=>s+calcDailyRevenue(l),0);
  const totalWages   = totalWorkers * 400;
  const net          = totalRev - totalWages - economy.dailyRD;

  bodyEl.innerHTML = `
    <div class="t-section">
      <div class="t-section-title">FACILITY OVERVIEW</div>
      <div class="t-row"><span class="t-key">CASH ON HAND</span><span class="t-val ${economy.money<0?'bad':economy.money>1000000?'good':'warn'}">${fmtMoney(Math.floor(economy.money))}</span></div>
      <div class="t-row"><span class="t-key">DAILY REVENUE</span><span class="t-val good">${fmtMoney(totalRev)}</span></div>
      <div class="t-row"><span class="t-key">DAILY WAGES</span><span class="t-val bad">-${fmtMoney(totalWages)}</span></div>
      <div class="t-row"><span class="t-key">DAILY R&D SPEND</span><span class="t-val warn">-${fmtMoney(economy.dailyRD)}</span></div>
      <div class="t-row"><span class="t-key">NET PER DAY</span><span class="t-val ${net>=0?'good':'bad'}">${net>=0?'+':''}${fmtMoney(net)}</span></div>
      <div class="t-row"><span class="t-key">TOTAL WORKERS</span><span class="t-val">${totalWorkers}</span></div>
      <div class="t-row"><span class="t-key">DAILY R&D BUDGET</span>
        <span class="t-val">
          <input type="number" id="rnd-input" value="${economy.dailyRD}" min="0" max="100000" step="5000" style="width:110px">
          <button class="tbtn tbtn-amber" style="margin-left:8px" onclick="window._setRD()">SET</button>
        </span>
      </div>
    </div>
    <div class="t-section">
      <div class="t-section-title">PRODUCTION LINES SUMMARY</div>
      ${PRODUCTION_LINES.map(l=>`
        <div class="t-row">
          <span class="t-key">${l.name.toUpperCase()}</span>
          <span class="t-val ${l.active?'good':'dim'}">${l.active ? 'ACTIVE' : 'OFFLINE'}</span>
          <span class="t-key">${l.workers}W</span>
          <span class="t-key">T${l.tier}</span>
          <span class="t-val good">${fmtMoney(calcDailyRevenue(l))}/day</span>
        </div>
      `).join('')}
    </div>
    <div class="t-section">
      <div class="t-section-title">ACTIVE CONTRACTS</div>
      ${activeContracts.length === 0
        ? '<div style="color:rgba(255,255,255,0.35);font-size:13px">No active contracts. Visit Arms Market.</div>'
        : activeContracts.map(c=>{
            const n = getNation(c.nationId);
            return `<div class="t-row">
              <span class="t-key">${n?n.name:'UNKNOWN'}</span>
              <span class="t-val">${c.lineId.replace(/_/g,' ').toUpperCase()}</span>
              <span class="t-val good">${fmtMoney(c.type==='recurring'?c.dailyValue*c.daysLeft:c.value)}</span>
              <span class="t-key">${c.daysLeft}d left</span>
              ${c.isCovert?'<span class="embargo-badge">COVERT</span>':''}
            </div>`;
          }).join('')}
    </div>
  `;
  window._setRD = () => {
    const v = parseInt(document.getElementById('rnd-input').value) || 0;
    economy.dailyRD = Math.max(0, v);
    pushEvent(`R&D BUDGET SET TO ${fmtMoney(economy.dailyRD)}/DAY`);
    renderControlPanel();
  };
}

// ── FACTORY: Individual Machine ────────────────────────────────────────────────
function renderMachine(lineId) {
  const line = getLine(lineId);
  if (!line) { bodyEl.innerHTML='<div class="t-err">LINE NOT FOUND</div>'; return; }

  const rev = calcDailyRevenue(line);
  const canAffordWorker = economy.money >= 10000;

  bodyEl.innerHTML = `
    <div class="t-section">
      <div class="t-section-title">${line.name.toUpperCase()} — PRODUCTION LINE</div>
      <div class="t-row"><span class="t-key">STATUS</span><span class="t-val ${line.active?'good':'bad'}">${line.active?'ONLINE':'OFFLINE'}</span></div>
      <div class="t-row"><span class="t-key">TIER</span><span class="t-val warn">T${line.tier} (${['','1x','2x','4x'][line.tier]} OUTPUT)</span></div>
      <div class="t-row"><span class="t-key">WORKERS</span><span class="t-val">${line.workers}</span></div>
      <div class="t-row"><span class="t-key">DAILY BUDGET</span><span class="t-val">${fmtMoney(line.budget)}</span></div>
      <div class="t-row"><span class="t-key">DAILY REVENUE</span><span class="t-val good">${fmtMoney(rev)}</span></div>
      <div class="t-row"><span class="t-key">DAILY WAGES</span><span class="t-val bad">-${fmtMoney(line.workers*400)}</span></div>
    </div>
    <div class="t-section">
      <div class="t-section-title">CONTROLS</div>
      <div style="margin-bottom:16px">
        <button class="tbtn ${line.active?'tbtn-red':'tbtn-green'}" onclick="window._toggleLine('${lineId}')">
          ${line.active ? 'SHUT DOWN LINE' : 'ACTIVATE LINE'}
        </button>
      </div>
      <div class="t-row">
        <span class="t-key">WORKERS (${line.workers})</span>
        <span>
          <button class="tbtn tbtn-red" onclick="window._workerAdj('${lineId}',-5)" ${line.workers<5?'disabled':''}>-5</button>
          <button class="tbtn tbtn-red" onclick="window._workerAdj('${lineId}',-1)" ${line.workers<1?'disabled':''}>-1</button>
          <button class="tbtn tbtn-green" onclick="window._workerAdj('${lineId}',1)" ${!canAffordWorker?'disabled':''}>+1</button>
          <button class="tbtn tbtn-green" onclick="window._workerAdj('${lineId}',5)" ${!canAffordWorker?'disabled':''}>+5</button>
        </span>
      </div>
      <div class="t-row" style="margin-top:12px">
        <span class="t-key">DAILY BUDGET ($)</span>
        <span>
          <input type="number" id="budget-input-${lineId}" value="${line.budget}" min="0" step="5000">
          <button class="tbtn tbtn-amber" onclick="window._setBudget('${lineId}')">SET</button>
        </span>
      </div>
      ${line.tier < 3 ? `
      <div style="margin-top:16px">
        <button class="tbtn tbtn-amber" onclick="window._upgradeLine('${lineId}')"
          ${economy.money < line.upgradeCost ? 'disabled' : ''}>
          UPGRADE TO T${line.tier+1} — COST ${fmtMoney(line.upgradeCost)}
        </button>
      </div>` : '<div class="t-msg">MAX TIER REACHED</div>'}
    </div>
    <div class="t-section">
      <div class="t-section-title">EFFICIENCY NOTES</div>
      <div style="font-size:13px;color:rgba(255,255,255,0.55);line-height:2">
        • Optimal budget ratio: $2,000/worker/day for max efficiency<br>
        • Underfunding reduces output proportionally<br>
        • More workers = more output (scales linearly)<br>
        • Upgrade factory tier via R&D Lab to multiply output
      </div>
    </div>
  `;

  window._toggleLine = (id) => {
    const l = getLine(id);
    l.active = !l.active;
    if (l.active && l.workers === 0) {
      l.workers = 5; // default staffing
      economy.money -= 50000; // startup cost
      pushEvent(`PRODUCTION LINE ONLINE — ${l.name.toUpperCase()} STARTUP COST $50,000`);
    } else if (!l.active) {
      pushEvent(`PRODUCTION LINE OFFLINE — ${l.name.toUpperCase()}`);
    }
    renderMachine(id);
  };
  window._workerAdj = (id, delta) => {
    const l = getLine(id);
    const cost = delta > 0 ? delta * 10000 : 0; // hiring cost
    if (cost > 0 && economy.money < cost) return;
    l.workers = Math.max(0, l.workers + delta);
    if (delta > 0) economy.money -= cost;
    if (l.workers === 0) l.active = false;
    renderMachine(id);
  };
  window._setBudget = (id) => {
    const l = getLine(id);
    const v = parseInt(document.getElementById(`budget-input-${id}`).value) || 0;
    const cost = Math.max(0, v - l.budget);
    if (cost > economy.money) { alert('INSUFFICIENT FUNDS'); return; }
    economy.money -= cost;
    l.budget = v;
    renderMachine(id);
  };
  window._upgradeLine = (id) => {
    const l = getLine(id);
    if (economy.money < l.upgradeCost) return;
    economy.money -= l.upgradeCost;
    l.tier++;
    l.upgradeCost = Math.floor(l.upgradeCost * 2.5);
    pushEvent(`UPGRADE COMPLETE — ${l.name.toUpperCase()} IS NOW TIER ${l.tier}`);
    renderMachine(id);
  };
}

// ── FACTORY STATUS BOARD ──────────────────────────────────────────────────────
function renderFactoryStatus() {
  bodyEl.innerHTML = `
    <div class="t-section">
      <div class="t-section-title">PRODUCTION STATUS BOARD</div>
      <div class="tgrid">
        ${PRODUCTION_LINES.map(l => {
          const rev = calcDailyRevenue(l);
          return `<div class="tcard ${l.active?'active':''}">
            <div class="tcard-name">${l.name.toUpperCase()}</div>
            <div class="tcard-stat">WORKERS: ${l.workers}</div>
            <div class="tcard-stat">TIER: T${l.tier}</div>
            <div class="tcard-stat">BUDGET: ${fmtMoney(l.budget)}/day</div>
            <div class="tcard-stat">OUTPUT: ${fmtMoney(rev)}/day</div>
            <div class="tcard-status" style="color:${l.active?'var(--green)':'var(--red)'}">${l.active?'■ ONLINE':'■ OFFLINE'}</div>
          </div>`;
        }).join('')}
      </div>
    </div>
    <div class="t-section">
      <div class="t-section-title">ECONOMY SNAPSHOT — DAY ${economy.day}</div>
      <div class="t-row"><span class="t-key">NET WORTH</span><span class="t-val ${economy.money>=0?'good':'bad'}">${fmtMoney(Math.floor(economy.money))}</span></div>
      <div class="t-row"><span class="t-key">PUBLIC REPUTATION</span>
        <span class="t-val"><div class="progress-bar" style="width:200px"><div class="progress-fill ${reputation.public>60?'green':reputation.public>30?'amber':'red'}" style="width:${reputation.public}%"></div></div></span>
        <span class="t-val">${Math.round(reputation.public)}</span>
      </div>
      <div class="t-row"><span class="t-key">COVERT REPUTATION</span>
        <span class="t-val"><div class="progress-bar" style="width:200px"><div class="progress-fill amber" style="width:${reputation.covert}%"></div></div></span>
        <span class="t-val">${Math.round(reputation.covert)}</span>
      </div>
      <div class="t-row"><span class="t-key">NATION SANCTIONS</span><span class="t-val ${reputation.sanctions>=4?'bad':reputation.sanctions>=2?'warn':''}">${reputation.sanctions} / 5</span></div>
    </div>
  `;
}

// ── ARMS MARKET: Deal Terminal ─────────────────────────────────────────────────
function renderDealTerminal() {
  bodyEl.innerHTML = `
    <div class="t-section">
      <div class="t-section-title">ARMS MARKET — SELECT CLIENT NATION</div>
      <div class="tgrid">
        ${NATIONS.map(n => {
          const accessible = n.embargo ? reputation.covert >= 60 : reputation.public >= 20 || reputation.covert >= 40;
          return `<div class="tcard ${accessible?'':'locked'}" onclick="window._selectNation('${n.id}')">
            <div class="tcard-name">
              <span class="nation-flag" style="background:${n.color}"></span>
              ${n.name.toUpperCase()}
              ${n.embargo ? '<span class="embargo-badge">EMBARGO</span>' : ''}
              ${n.sanctioned ? '<span class="embargo-badge" style="color:#aaa;border-color:#aaa">SANCTIONED</span>' : ''}
            </div>
            <div class="tcard-stat">REGION: ${n.region}</div>
            <div class="tcard-stat">BUDGET: ${fmtMoney(n.budget)}</div>
            <div class="tcard-stat">IDEOLOGY: ${n.ideology.join(', ')}</div>
            <div class="tcard-stat">RELATIONS: ${n.relations}/100</div>
            <div class="tcard-status" style="color:${accessible?'var(--green)':'var(--red)'}">${accessible?'■ ACCESSIBLE':'■ ACCESS DENIED'}</div>
          </div>`;
        }).join('')}
      </div>
    </div>
    <div id="deal-panel"></div>
  `;

  window._selectNation = (nid) => {
    const n = getNation(nid);
    if (!n) return;
    const accessible = n.embargo ? reputation.covert >= 60 : reputation.public >= 20 || reputation.covert >= 40;
    if (!accessible) { document.getElementById('deal-panel').innerHTML = '<div class="t-err">ACCESS DENIED — INSUFFICIENT REPUTATION</div>'; return; }
    renderDealOptions(nid);
  };
}

function renderDealOptions(nid) {
  const n = getNation(nid);
  const activeLines = PRODUCTION_LINES.filter(l => l.active);
  const panel = document.getElementById('deal-panel');

  if (activeLines.length === 0) {
    panel.innerHTML = '<div class="t-err">NO ACTIVE PRODUCTION LINES — ACTIVATE PRODUCTION FIRST</div>';
    return;
  }

  const existingContract = activeContracts.find(c => c.nationId === nid);

  panel.innerHTML = `
    <div class="t-section">
      <div class="t-section-title">DEAL DESK — ${n.name.toUpperCase()}</div>
      <div class="t-row"><span class="t-key">CLIENT BUDGET</span><span class="t-val">${fmtMoney(n.budget)}</span></div>
      <div class="t-row"><span class="t-key">RELATIONS</span><span class="t-val ${n.relations>60?'good':n.relations<30?'bad':'warn'}">${n.relations}/100</span></div>
      ${existingContract ? '<div class="t-warn">EXISTING CONTRACT ACTIVE WITH THIS NATION</div>' : ''}
      <div class="t-section-title" style="margin-top:16px">AVAILABLE CONTRACTS</div>
      ${activeLines.map(l => {
        const baseValue = Math.floor(n.budget * 0.04 * (n.relations/100));
        const blackPrem = n.embargo ? 1.8 : 1.0;
        const risk = n.embargo ? 25 : (n.relations < 30 ? 15 : 5);
        const repPub = n.embargo ? -10 : Math.floor(n.relations / 20) - 1;
        const repCov = n.embargo ? 15 : 0;
        const val1 = Math.floor(baseValue * blackPrem * 1.2);       // one-off
        const valRecur = Math.floor(baseValue * blackPrem * 0.06);   // per day for 30 days

        return `<div class="tcard">
          <div class="tcard-name">${l.name.toUpperCase()}</div>
          <div class="tcard-stat">ONE-OFF SALE: ${fmtMoney(val1)} — ${l.workers>0?'':'LINE OFFLINE — '} IMMEDIATE PAYMENT</div>
          <div class="tcard-stat">30-DAY SUPPLY: ${fmtMoney(valRecur)}/day = ${fmtMoney(valRecur*30)}</div>
          <div class="tcard-stat">SANCTION RISK: ${risk}% per day &nbsp; REP: PUB ${repPub>=0?'+':''}${repPub}, COV ${repCov>=0?'+':''}${repCov}</div>
          <div style="margin-top:10px;display:flex;gap:8px">
            <button class="tbtn tbtn-green" onclick="window._signDeal('${nid}','${l.id}','onetime',${val1},${risk},${repPub},${repCov})">SIGN ONE-OFF</button>
            <button class="tbtn tbtn-amber" onclick="window._signDeal('${nid}','${l.id}','recurring',${valRecur},${risk},${repPub},${repCov})">SIGN 30-DAY</button>
          </div>
        </div>`;
      }).join('')}
    </div>
  `;

  window._signDeal = (nid, lineId, type, val, riskPct, rPub, rCov) => {
    const n = getNation(nid);
    const contract = {
      id: newContractId(),
      nationId: nid,
      lineId,
      type,
      value: val,
      dailyValue: val,
      daysLeft: type === 'recurring' ? 30 : 3,
      isCovert: !!n.embargo,
      sanctionRisk: riskPct,
      repPublic: rPub,
      repCovert: rCov,
      proxyWarId: null,
      warBenefit: 5,
    };
    activeContracts.push(contract);
    // Immediate income for one-off
    if (type === 'onetime') {
      economy.money += val;
      pushEvent(`CONTRACT SIGNED — ONE-OFF ${lineId.replace(/_/g,' ').toUpperCase()} SALE TO ${n.name.toUpperCase()} — ${fmtMoney(val)}`);
    } else {
      pushEvent(`CONTRACT SIGNED — 30-DAY ${lineId.replace(/_/g,' ').toUpperCase()} SUPPLY TO ${n.name.toUpperCase()} — ${fmtMoney(val)}/DAY`);
    }
    n.relations = Math.min(100, n.relations + 5);
    renderDealTerminal();
  };
}

// ── NATION INTEL ───────────────────────────────────────────────────────────────
function renderNationIntel(nid) {
  const n = getNation(nid);
  if (!n) { bodyEl.innerHTML='<div class="t-err">NATION NOT FOUND</div>'; return; }
  const conflict = CONFLICTS.find(c => c.attackerId === nid || c.defenderId === nid);
  const myContracts = activeContracts.filter(c => c.nationId === nid);

  bodyEl.innerHTML = `
    <div class="t-section">
      <div class="t-section-title">
        <span class="nation-flag" style="background:${n.color};width:18px;height:18px"></span>
        ${n.name.toUpperCase()} — INTELLIGENCE BRIEF
      </div>
      <div class="t-row"><span class="t-key">REGION</span><span class="t-val">${n.region}</span></div>
      <div class="t-row"><span class="t-key">IDEOLOGY</span><span class="t-val">${n.ideology.map(i=>i.toUpperCase()).join(', ')}</span></div>
      <div class="t-row"><span class="t-key">DEFENSE BUDGET</span><span class="t-val">${fmtMoney(n.budget)}</span></div>
      <div class="t-row"><span class="t-key">ARMY STRENGTH</span>
        <span class="t-val"><div class="progress-bar" style="width:180px"><div class="progress-fill ${n.armyStr>70?'red':n.armyStr>40?'amber':'green'}" style="width:${n.armyStr}%"></div></div> ${n.armyStr}/100</span>
      </div>
      <div class="t-row"><span class="t-key">RELATIONS WITH ARMSCORP</span>
        <span class="t-val ${n.relations>60?'good':n.relations<30?'bad':'warn'}">${n.relations}/100</span>
      </div>
      <div class="t-row"><span class="t-key">UN EMBARGO</span><span class="t-val ${n.embargo?'bad':'good'}">${n.embargo?'YES — COVERT ACCESS ONLY':'NO'}</span></div>
      <div class="t-row"><span class="t-key">SANCTIONED US</span><span class="t-val ${n.sanctioned?'bad':'good'}">${n.sanctioned?'YES':'NO'}</span></div>
    </div>
    ${conflict ? `<div class="t-section">
      <div class="t-section-title">ACTIVE CONFLICT: ${conflict.name.toUpperCase()}</div>
      <div class="t-row"><span class="t-key">ROLE</span><span class="t-val ${conflict.attackerId===nid?'bad':'good'}">${conflict.attackerId===nid?'ATTACKER':'DEFENDER'}</span></div>
      <div class="t-row"><span class="t-key">FRONT PROGRESS</span>
        <span class="t-val">
          <div class="progress-bar" style="width:200px"><div class="progress-fill ${conflict.progress>65?'red':conflict.progress<35?'green':'amber'}" style="width:${conflict.progress}%"></div></div>
          ${Math.round(conflict.progress)}% (ATK)
        </span>
      </div>
      <div class="t-row"><span class="t-key">OPPONENT</span><span class="t-val">${getNation(conflict.attackerId===nid?conflict.defenderId:conflict.attackerId)?.name||'?'}</span></div>
    </div>` : ''}
    ${myContracts.length > 0 ? `<div class="t-section">
      <div class="t-section-title">OUR CONTRACTS</div>
      ${myContracts.map(c=>`<div class="t-row">
        <span class="t-key">${c.lineId.replace(/_/g,' ').toUpperCase()}</span>
        <span class="t-val">${c.type.toUpperCase()}</span>
        <span class="t-val good">${fmtMoney(c.type==='recurring'?c.dailyValue:c.value)}</span>
        <span class="t-key">${c.daysLeft}d left</span>
      </div>`).join('')}
    </div>` : ''}
    <div class="t-section">
      <div class="t-section-title">DIPLOMATIC ACTION</div>
      <button class="tbtn tbtn-amber" onclick="window._bribeNation('${nid}')" ${economy.money<100000?'disabled':''}>
        PAY BRIBE +10 RELATIONS — COST $100,000
      </button>
      ${n.sanctioned ? `<button class="tbtn tbtn-green" style="margin-left:8px" onclick="window._liftSanction('${nid}')" ${economy.money<500000?'disabled':''}>
        LOBBY TO LIFT SANCTION — COST $500,000
      </button>` : ''}
    </div>
  `;

  window._bribeNation = (id) => {
    if (economy.money < 100000) return;
    economy.money -= 100000;
    const nation = getNation(id);
    nation.relations = Math.min(100, nation.relations + 10);
    pushEvent(`BRIBE PAID — ${nation.name.toUpperCase()} RELATIONS +10`);
    renderNationIntel(id);
  };
  window._liftSanction = (id) => {
    if (economy.money < 500000) return;
    economy.money -= 500000;
    const nation = getNation(id);
    nation.sanctioned = false;
    reputation.sanctions = Math.max(0, reputation.sanctions - 1);
    reputation.public = Math.min(100, reputation.public + 5);
    pushEvent(`SANCTION LIFTED — ${nation.name.toUpperCase()} REMOVED ARMSCORP FROM SANCTIONS LIST`);
    renderNationIntel(id);
  };
}

// ── RESEARCH ───────────────────────────────────────────────────────────────────
function renderResearch(branch) {
  const tree = RESEARCH_TREES[branch];
  const current = researchQueue[0];

  bodyEl.innerHTML = `
    <div class="t-section">
      <div class="t-section-title">${tree.label.toUpperCase()} — RESEARCH TERMINAL</div>
      ${current
        ? `<div class="t-msg">ACTIVE: ${current.label} — ${current.daysRemaining} DAYS REMAINING</div>`
        : economy.dailyRD === 0
          ? '<div class="t-warn">R&D BUDGET IS $0 — SET DAILY R&D SPEND AT CONTROL PANEL TO FUND RESEARCH</div>'
          : '<div style="color:rgba(255,255,255,0.4);font-size:13px;margin-bottom:12px">No active research. Queue an item below.</div>'}
      ${researchQueue.slice(1).length > 0
        ? `<div class="t-warn">QUEUED: ${researchQueue.slice(1).map(q=>q.label).join(' → ')}</div>`
        : ''}
    </div>
    <div class="t-section">
      <div class="t-section-title">AVAILABLE RESEARCH</div>
      <div class="tgrid">
        ${tree.items.map(item => {
          const reqDone = !item.req || isResearchDone(item.req);
          const inQueue = researchQueue.some(q => q.itemId === item.id);
          const locked = !reqDone;
          const canAfford = economy.money >= item.cost;

          return `<div class="tcard ${item.done?'active':locked?'locked':''}">
            <div class="tcard-name">${item.name.toUpperCase()}</div>
            <div class="tcard-stat">${item.desc}</div>
            <div class="tcard-stat">COST: ${fmtMoney(item.cost)} + TIME: ${item.days} DAYS</div>
            ${item.req ? `<div class="tcard-stat" style="color:${reqDone?'var(--green)':'var(--red)'}">REQ: ${item.req.toUpperCase()} ${reqDone?'✓':'✗'}</div>` : ''}
            <div class="tcard-status" style="color:${item.done?'var(--green)':inQueue?'var(--amber)':locked?'var(--red)':'#fff'}">
              ${item.done?'■ COMPLETE':inQueue?'■ QUEUED':locked?'■ LOCKED':'■ AVAILABLE'}
            </div>
            ${!item.done && !locked && !inQueue
              ? `<button class="tbtn tbtn-amber" style="margin-top:8px" onclick="window._queueResearch('${item.id}','${branch}','${item.name}',${item.cost},${item.days})"
                  ${!canAfford?'disabled':''}>
                  ${canAfford?'QUEUE RESEARCH':'INSUFFICIENT FUNDS'}
                </button>`
              : ''}
          </div>`;
        }).join('')}
      </div>
    </div>
  `;

  window._queueResearch = (id, branchKey, name, cost, days) => {
    if (economy.money < cost) return;
    economy.money -= cost;
    researchQueue.push({ itemId: id, branch: branchKey, label: name, daysRemaining: days, totalDays: days });
    pushEvent(`RESEARCH QUEUED — ${name.toUpperCase()} (${days} DAYS)`);
    renderResearch(branchKey);
  };
}

function isResearchDone(reqId) {
  for (const branch of Object.values(RESEARCH_TREES)) {
    const item = branch.items.find(i => i.id === reqId);
    if (item) return item.done;
  }
  // Also check if it's a production line id (for division unlocks)
  const line = getLine(reqId);
  if (line) return line.active;
  return false;
}

// ── R&D STATUS BOARD ───────────────────────────────────────────────────────────
function renderRDStatus() {
  const allItems = Object.values(RESEARCH_TREES).flatMap(t => t.items);
  const done  = allItems.filter(i => i.done).length;
  const total = allItems.length;

  bodyEl.innerHTML = `
    <div class="t-section">
      <div class="t-section-title">R&D STATUS — DAY ${economy.day}</div>
      <div class="t-row"><span class="t-key">DAILY R&D BUDGET</span><span class="t-val">${fmtMoney(economy.dailyRD)}</span></div>
      <div class="t-row"><span class="t-key">RESEARCH PROGRESS</span><span class="t-val">${done} / ${total} COMPLETE</span></div>
      <div class="t-row"><span class="t-key">QUEUE LENGTH</span><span class="t-val">${researchQueue.length}</span></div>
    </div>
    ${Object.entries(RESEARCH_TREES).map(([key, tree]) => `
      <div class="t-section">
        <div class="t-section-title">${tree.label.toUpperCase()}</div>
        ${tree.items.map(item => {
          const inQueue = researchQueue.find(q => q.itemId === item.id);
          return `<div class="t-row">
            <span class="t-key">${item.name}</span>
            <span class="t-val ${item.done?'good':inQueue?'warn':'dim'}">
              ${item.done ? '■ DONE' : inQueue ? `■ ${inQueue.daysRemaining}d left` : '■ PENDING'}
            </span>
          </div>`;
        }).join('')}
      </div>
    `).join('')}
  `;
}

// ── WAR ROOM: Map ──────────────────────────────────────────────────────────────
function renderWarMap() {
  const allEscalated = CONFLICTS.every(c => c.escalated);

  bodyEl.innerHTML = `
    <div class="t-section">
      <div class="t-section-title">WORLD WAR STATUS — DAY ${economy.day}</div>
      ${allEscalated ? '<div class="t-msg">!! ALL FRONTS ESCALATED — WORLD WAR IN PROGRESS !!</div>' : ''}
      ${CONFLICTS.map(c => {
        const atk = getNation(c.attackerId), def = getNation(c.defenderId);
        const atkSupplied = activeContracts.some(ct => ct.nationId === c.attackerId && ct.proxyWarId === c.id);
        const defSupplied = activeContracts.some(ct => ct.nationId === c.defenderId && ct.proxyWarId === c.id);
        return `<div class="t-section">
          <div class="t-section-title">${c.name.toUpperCase()} ${c.escalated?'<span style="color:var(--red)">■ HOT WAR</span>':'<span style="color:var(--amber)">■ ACTIVE</span>'}</div>
          <div class="t-row">
            <span class="t-key"><span class="nation-flag" style="background:${atk?.color}"></span>${atk?.name||'?'} (ATK)</span>
            <div class="progress-bar" style="width:180px"><div class="progress-fill red" style="width:${c.progress}%"></div></div>
            <span class="t-key">${def?.name||'?'} (DEF) <span class="nation-flag" style="background:${def?.color}"></span></span>
          </div>
          <div class="t-row">
            <span class="t-key">ARMSCORP SUPPLY</span>
            <span class="t-val ${atkSupplied?'warn':'dim'}">ATK: ${atkSupplied?'ACTIVE':'NONE'}</span>
            <span class="t-val ${defSupplied?'warn':'dim'}">DEF: ${defSupplied?'ACTIVE':'NONE'}</span>
            ${atkSupplied&&defSupplied?'<span class="embargo-badge" style="color:var(--amber);border-color:var(--amber)">PROXY WAR</span>':''}
          </div>
          <div class="t-row"><span class="t-key">CONFLICT DAY</span><span class="t-val">${c.days}</span></div>
        </div>`;
      }).join('')}
    </div>
    <div class="t-section">
      <div class="t-section-title">WORLD POWER STATUS</div>
      ${NATIONS.map(n => `
        <div class="t-row">
          <span><span class="nation-flag" style="background:${n.color}"></span>${n.name}</span>
          <div class="progress-bar" style="width:100px"><div class="progress-fill red" style="width:${n.armyStr}%"></div></div>
          <span class="t-val" style="font-size:12px">${n.armyStr}</span>
          ${n.sanctioned?'<span class="embargo-badge">SAN</span>':''}
          ${n.embargo?'<span class="embargo-badge">EMB</span>':''}
        </div>
      `).join('')}
    </div>
  `;
}

// ── WAR ROOM: Territory Map (fullscreen intel view) ───────────────────────────
function renderTerritoryMap() {
  bodyEl.innerHTML = `
    <div class="t-section">
      <div class="t-section-title">LIVE TERRITORY MAP — DAY ${economy.day}</div>
      ${CONFLICTS.map(c => {
        const atk = getNation(c.attackerId), def = getNation(c.defenderId);
        return `<div class="t-row">
          <span class="t-key" style="color:${atk?.color||'#fff'}">${atk?.name||'?'}</span>
          <div class="progress-bar" style="width:200px">
            <div class="progress-fill red" style="width:${c.progress}%;background:${atk?.color||'#f00'}"></div>
          </div>
          <span class="t-key" style="color:${def?.color||'#fff'}">vs ${def?.name||'?'}</span>
          <span class="t-val">${c.escalated?'⚔ HOT WAR':'● ACTIVE'}</span>
        </div>`;
      }).join('')}
    </div>
    <div class="t-section">
      <div class="t-section-title">NATION STRENGTH RANKINGS</div>
      ${[...NATIONS].sort((a,b)=>b.armyStr-a.armyStr).map((n,i) => `
        <div class="t-row">
          <span class="t-val" style="width:20px;color:rgba(255,255,255,0.4)">#${i+1}</span>
          <span><span class="nation-flag" style="background:${n.color}"></span>${n.name}</span>
          <div class="progress-bar" style="width:140px"><div class="progress-fill red" style="width:${n.armyStr}%;background:${n.color}"></div></div>
          <span class="t-val">${n.armyStr} STR</span>
          <span class="t-val" style="font-size:11px;color:rgba(255,255,255,0.5)">${n.ideology}</span>
          ${n.sanctioned?'<span class="embargo-badge">SAN</span>':''}
        </div>
      `).join('')}
    </div>
  `;
}

// ── WAR ROOM: Active Conflicts Screen ─────────────────────────────────────────
function renderWarConflicts() {
  bodyEl.innerHTML = `
    <div class="t-section">
      <div class="t-section-title">ACTIVE CONFLICT ZONES — DAY ${economy.day}</div>
      ${CONFLICTS.map(c => {
        const atk = getNation(c.attackerId), def = getNation(c.defenderId);
        const atkSupplied = activeContracts.some(ct => ct.nationId === c.attackerId && ct.proxyWarId === c.id);
        const defSupplied = activeContracts.some(ct => ct.nationId === c.defenderId && ct.proxyWarId === c.id);
        return `<div class="tcard" style="margin-bottom:12px">
          <div class="t-section-title">${c.name.toUpperCase()}${c.escalated?' <span style="color:var(--red)">■ ESCALATED</span>':''}</div>
          <div class="t-row"><span class="t-key">ATTACKER</span><span class="t-val" style="color:${atk?.color}">${atk?.name}</span><span class="t-key">ARMY</span><span class="t-val">${atk?.armyStr}</span></div>
          <div class="t-row"><span class="t-key">DEFENDER</span><span class="t-val" style="color:${def?.color}">${def?.name}</span><span class="t-key">ARMY</span><span class="t-val">${def?.armyStr}</span></div>
          <div class="t-row"><span class="t-key">FRONT LINE</span>
            <div class="progress-bar" style="width:200px"><div class="progress-fill red" style="width:${c.progress}%"></div></div>
            <span class="t-val">${Math.round(c.progress)}%</span></div>
          <div class="t-row"><span class="t-key">ARMSCORP ATK SUPPLY</span><span class="t-val ${atkSupplied?'warn':'dim'}">${atkSupplied?'ACTIVE':'NONE'}</span></div>
          <div class="t-row"><span class="t-key">ARMSCORP DEF SUPPLY</span><span class="t-val ${defSupplied?'warn':'dim'}">${defSupplied?'ACTIVE':'NONE'}</span></div>
          <div class="t-row"><span class="t-key">DURATION</span><span class="t-val">${c.days} DAYS</span></div>
        </div>`;
      }).join('')}
    </div>
  `;
}

// ── WAR ROOM: Proxy Terminal ───────────────────────────────────────────────────
function renderProxyTerminal() {
  bodyEl.innerHTML = `
    <div class="t-section">
      <div class="t-section-title">PROXY WAR OPERATIONS</div>
      <div style="font-size:13px;color:rgba(255,255,255,0.55);margin-bottom:16px;line-height:2">
        Supply arms to both sides of a conflict for maximum profit.<br>
        Requires active production lines and a deal with the target nation.<br>
        Proxy war bonus: +$100,000 per conflict day while supplying both sides.<br>
        <span style="color:var(--red)">WARNING: High sanction and reputation risk.</span>
      </div>
    </div>
    ${CONFLICTS.map(c => {
      const atk = getNation(c.attackerId), def = getNation(c.defenderId);
      const atkContract = activeContracts.find(ct => ct.nationId === c.attackerId);
      const defContract = activeContracts.find(ct => ct.nationId === c.defenderId);
      const atkProxy = activeContracts.find(ct => ct.nationId === c.attackerId && ct.proxyWarId === c.id);
      const defProxy = activeContracts.find(ct => ct.nationId === c.defenderId && ct.proxyWarId === c.id);
      const canProxy = PRODUCTION_LINES.some(l => l.active);

      return `<div class="t-section">
        <div class="t-section-title">${c.name.toUpperCase()}</div>
        <div class="t-row"><span class="t-key">ATTACKER</span><span><span class="nation-flag" style="background:${atk?.color}"></span>${atk?.name||'?'}</span></div>
        <div class="t-row"><span class="t-key">DEFENDER</span><span><span class="nation-flag" style="background:${def?.color}"></span>${def?.name||'?'}</span></div>
        <div style="display:flex;gap:10px;margin-top:12px">
          <button class="tbtn ${atkProxy?'tbtn-red':'tbtn-amber'}" ${!canProxy||(!atkContract&&!atkProxy)?'disabled':''}
            onclick="window._toggleProxy('${c.id}','${c.attackerId}','${c.id}')">
            ${atkProxy?'STOP ATK SUPPLY':'COVERT SUPPLY ATK'}
          </button>
          <button class="tbtn ${defProxy?'tbtn-red':'tbtn-amber'}" ${!canProxy||(!defContract&&!defProxy)?'disabled':''}
            onclick="window._toggleProxy('${c.id}','${c.defenderId}','${c.id}')">
            ${defProxy?'STOP DEF SUPPLY':'COVERT SUPPLY DEF'}
          </button>
        </div>
        ${!atkContract && !atkProxy ? `<div class="t-warn" style="font-size:12px">Sign deal with ${atk?.name} first in Arms Market</div>` : ''}
        ${!defContract && !defProxy ? `<div class="t-warn" style="font-size:12px">Sign deal with ${def?.name} first in Arms Market</div>` : ''}
      </div>`;
    }).join('')}
  `;

  window._toggleProxy = (conflictId, nationId, proxyWarId) => {
    const existing = activeContracts.findIndex(c => c.nationId === nationId && c.proxyWarId === conflictId);
    if (existing >= 0) {
      activeContracts.splice(existing, 1);
      pushEvent(`PROXY SUPPLY HALTED — ${getNation(nationId)?.name?.toUpperCase()}`);
    } else {
      const line = PRODUCTION_LINES.find(l => l.active);
      if (!line) return;
      activeContracts.push({
        id: newContractId(),
        nationId,
        lineId: line.id,
        type: 'recurring',
        value: 0,
        dailyValue: 50000,
        daysLeft: 30,
        isCovert: true,
        sanctionRisk: 20,
        repPublic: -5,
        repCovert: 8,
        proxyWarId: conflictId,
        warBenefit: 10,
      });
      pushEvent(`PROXY SUPPLY INITIATED — COVERT ARMS FLOWING TO ${getNation(nationId)?.name?.toUpperCase()}`);
    }
    renderProxyTerminal();
  };
}

// ── WAR INTEL SCREENS ──────────────────────────────────────────────────────────
function renderWarIntel(id) {
  const idx = parseInt(id.replace('war_intel_','')) - 1;
  const conflict = CONFLICTS[idx] || CONFLICTS[0];
  const atk = getNation(conflict.attackerId);
  const def = getNation(conflict.defenderId);

  bodyEl.innerHTML = `
    <div class="t-section">
      <div class="t-section-title">FRONT INTELLIGENCE — ${conflict.name.toUpperCase()}</div>
      <div class="t-row"><span class="t-key">STATUS</span><span class="t-val ${conflict.escalated?'bad':'warn'}">${conflict.escalated?'HOT WAR':'ACTIVE CONFLICT'}</span></div>
      <div class="t-row"><span class="t-key">DURATION</span><span class="t-val">${conflict.days} DAYS</span></div>
      <div class="t-row"><span class="t-key">FRONT LINE</span>
        <div class="progress-bar" style="width:300px;margin-top:4px">
          <div class="progress-fill red" style="width:${conflict.progress}%"></div>
        </div>
      </div>
      <div class="t-row"><span class="t-key">ATTACKER WIN PROB</span><span class="t-val bad">${Math.round(conflict.progress)}%</span></div>
      <div class="t-row"><span class="t-key">DEFENDER WIN PROB</span><span class="t-val good">${Math.round(100-conflict.progress)}%</span></div>
    </div>
    <div class="t-section">
      <div class="t-section-title">COMBATANT PROFILES</div>
      <div class="t-row"><span><span class="nation-flag" style="background:${atk?.color}"></span>${atk?.name||'?'} (ATTACKER)</span>
        <span class="t-val">STR: ${atk?.armyStr}/100</span>
        <span class="t-val">${fmtMoney(atk?.budget||0)}</span>
      </div>
      <div class="t-row"><span><span class="nation-flag" style="background:${def?.color}"></span>${def?.name||'?'} (DEFENDER)</span>
        <span class="t-val">STR: ${def?.armyStr}/100</span>
        <span class="t-val">${fmtMoney(def?.budget||0)}</span>
      </div>
    </div>
  `;
}

// ── WORLD EVENTS ───────────────────────────────────────────────────────────────
function renderWorldEvents() {
  bodyEl.innerHTML = `
    <div class="t-section">
      <div class="t-section-title">WORLD EVENTS FEED — DAY ${economy.day}</div>
      ${worldEvents.length === 0
        ? '<div style="color:rgba(255,255,255,0.35)">No events yet.</div>'
        : [...worldEvents].reverse().map(e =>
            `<div class="t-row"><span class="t-key">[DAY ${e.day}]</span><span style="font-size:13px;color:#ddd">${e.msg}</span></div>`
          ).join('')}
    </div>
  `;
}

// ── CANVAS TEXTURE UPDATER ─────────────────────────────────────────────────────
// Called periodically from main loop to keep 3D screens fresh

export function updateScreenTextures() {
  drawMachineScreens();
  drawHoloMap();
  drawNationScreens();
  drawStatusBoards();
  drawWorldTickerScreen();
}

function ctxSetup(id, bg = '#050401') {
  const s = screenTextures[id];
  if (!s) return null;
  const { ctx, canvas } = s;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  s.tex.needsUpdate = true;
  return s;
}

function drawMachineScreens() {
  for (const line of PRODUCTION_LINES) {
    const s = ctxSetup('machine_' + line.id, '#030201');
    if (!s) continue;
    const { ctx } = s;
    ctx.font = 'bold 18px Courier New';
    ctx.fillStyle = line.active ? '#00ff88' : '#ff2244';
    ctx.fillText(line.active ? '■ ONLINE' : '■ OFFLINE', 10, 30);
    ctx.font = '14px Courier New';
    ctx.fillStyle = '#ff9500';
    ctx.fillText(line.name.toUpperCase(), 10, 55);
    ctx.fillStyle = '#aaa';
    ctx.fillText(`T${line.tier}  W:${line.workers}  $${(calcDailyRevenue(line)/1000).toFixed(1)}K/day`, 10, 80);
    ctx.fillText(`BUDGET: $${(line.budget/1000).toFixed(0)}K`, 10, 100);
    s.tex.needsUpdate = true;
  }
}

function drawHoloMap() {
  const s = ctxSetup('holo_map', '#000a14');
  if (!s) return;
  const { ctx, canvas } = s;
  const W = canvas.width, H = canvas.height;

  // Grid lines
  ctx.strokeStyle = 'rgba(0,80,200,0.3)';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,H); ctx.stroke(); }
  for (let y = 0; y < H; y += 40) { ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(W,y); ctx.stroke(); }

  // Nations as colored dots/territories
  for (const n of NATIONS) {
    const nx = n.mapX * W, ny = n.mapY * H;
    const conflict = CONFLICTS.find(c => c.attackerId === n.id || c.defenderId === n.id);
    const supplied = activeContracts.some(c => c.nationId === n.id);

    // Territory blob
    const r = 18 + n.armyStr / 8;
    const grad = ctx.createRadialGradient(nx, ny, 0, nx, ny, r);
    grad.addColorStop(0, n.color + 'cc');
    grad.addColorStop(1, n.color + '11');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(nx, ny, r, 0, Math.PI*2); ctx.fill();

    // Glow ring if supplied
    if (supplied) {
      ctx.strokeStyle = '#ffcc00';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(nx, ny, r + 4, 0, Math.PI*2); ctx.stroke();
    }
    // War flicker
    if (conflict && conflict.active) {
      ctx.strokeStyle = 'rgba(255,50,50,0.8)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4,4]);
      ctx.beginPath(); ctx.arc(nx, ny, r + 8, 0, Math.PI*2); ctx.stroke();
      ctx.setLineDash([]);
    }

    // Label
    ctx.font = 'bold 11px Courier New';
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.fillText(n.name.substring(0,3).toUpperCase(), nx, ny + r + 14);
  }

  // Conflict lines
  for (const c of CONFLICTS) {
    if (!c.active) continue;
    const a = NATIONS.find(n=>n.id===c.attackerId), d = NATIONS.find(n=>n.id===c.defenderId);
    if (!a||!d) continue;
    ctx.strokeStyle = `rgba(255,${c.escalated?0:100},0,0.6)`;
    ctx.lineWidth = c.escalated ? 2.5 : 1.5;
    ctx.setLineDash([6,4]);
    ctx.beginPath();
    ctx.moveTo(a.mapX*W, a.mapY*H);
    ctx.lineTo(d.mapX*W, d.mapY*H);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Day counter
  ctx.font = 'bold 14px Courier New';
  ctx.fillStyle = '#4499ff';
  ctx.textAlign = 'left';
  ctx.fillText(`DAY ${economy.day}`, 8, 20);
  s.tex.needsUpdate = true;
}

function drawNationScreens() {
  for (const n of NATIONS) {
    const s = ctxSetup('nation_' + n.id, '#030203');
    if (!s) continue;
    const { ctx } = s;
    const W = s.canvas.width, H = s.canvas.height;

    // Flag color background strip
    ctx.fillStyle = n.color + '44';
    ctx.fillRect(0, 0, W, 50);
    ctx.fillStyle = n.color;
    ctx.fillRect(0, 0, W, 6);

    ctx.font = 'bold 22px Courier New';
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.fillText(n.name.toUpperCase(), W/2, 38);

    ctx.font = '14px Courier New';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ff9500';
    ctx.fillText(`REL: ${n.relations}  STR: ${n.armyStr}`, 12, 75);

    ctx.fillStyle = n.embargo ? '#ff2244' : '#00ff88';
    ctx.fillText(n.embargo ? '■ EMBARGO' : '■ OPEN', 12, 100);

    const c = CONFLICTS.find(c=>c.attackerId===n.id||c.defenderId===n.id);
    if (c) {
      ctx.fillStyle = '#ff5500';
      ctx.fillText(`⚔ ${c.name.substring(0,12)}`, 12, 125);
    }

    const contract = activeContracts.find(ct=>ct.nationId===n.id);
    if (contract) {
      ctx.fillStyle = '#00ff88';
      ctx.fillText('◆ CONTRACT ACTIVE', 12, 150);
    }
    s.tex.needsUpdate = true;
  }
}

function drawStatusBoards() {
  // Factory status board
  const fs = ctxSetup('factory_status', '#030201');
  if (fs) {
    const { ctx } = fs;
    ctx.font = 'bold 18px Courier New';
    ctx.fillStyle = '#ff9500';
    ctx.fillText('PRODUCTION STATUS', 12, 30);
    ctx.font = '13px Courier New';
    let y = 55;
    for (const l of PRODUCTION_LINES) {
      ctx.fillStyle = l.active ? '#00ff88' : '#444';
      ctx.fillText(`${l.name.substring(0,12).padEnd(12)} T${l.tier} ${l.active?'ONLINE':'OFFLINE'}`, 12, y);
      y += 22;
    }
    fs.tex.needsUpdate = true;
  }

  // R&D whiteboard
  const rd = ctxSetup('rd_status', '#020204');
  if (rd) {
    const { ctx } = rd;
    ctx.font = 'bold 16px Courier New';
    ctx.fillStyle = '#4488ff';
    ctx.fillText('R&D STATUS', 12, 28);
    ctx.font = '12px Courier New';
    let y = 52;
    const current = researchQueue[0];
    if (current) {
      ctx.fillStyle = '#ffcc00';
      ctx.fillText(`ACTIVE: ${current.label.substring(0,22)}`, 12, y); y+=20;
      ctx.fillText(`TIME LEFT: ${current.daysRemaining} DAYS`, 12, y); y+=24;
    }
    for (const branch of Object.values(RESEARCH_TREES)) {
      const done = branch.items.filter(i=>i.done).length;
      ctx.fillStyle = '#aaa';
      ctx.fillText(`${branch.label.substring(0,24)}: ${done}/${branch.items.length}`, 12, y);
      y += 20;
    }
    rd.tex.needsUpdate = true;
  }

  // Control panel
  const cp = ctxSetup('control_panel', '#020100');
  if (cp) {
    const { ctx } = cp;
    ctx.font = 'bold 16px Courier New';
    ctx.fillStyle = '#ff9500';
    ctx.fillText('ARMSCORP CONTROL', 12, 30);
    ctx.font = '13px Courier New';
    ctx.fillStyle = economy.money < 0 ? '#ff2244' : '#00ff88';
    ctx.fillText(fmtMoney(Math.floor(economy.money)), 12, 58);
    ctx.fillStyle = '#aaa';
    ctx.fillText(`DAY: ${economy.day}  SANCTIONS: ${reputation.sanctions}/5`, 12, 80);
    ctx.fillText(`PUB REP: ${Math.round(reputation.public)}  COV: ${Math.round(reputation.covert)}`, 12, 100);
    cp.tex.needsUpdate = true;
  }
}

function drawWorldTickerScreen() {
  const s = ctxSetup('world_events', '#000');
  if (!s) return;
  const { ctx } = s;
  ctx.font = 'bold 14px Courier New';
  ctx.fillStyle = '#ff2244';
  ctx.fillText('■ WORLD NEWS', 12, 32);
  ctx.font = '12px Courier New';
  ctx.fillStyle = '#ff9500';
  const recent = worldEvents.slice(-3).reverse();
  let y = 60;
  for (const ev of recent) {
    ctx.fillText(ev.msg.substring(0, 80), 12, y);
    y += 24;
  }
  s.tex.needsUpdate = true;
}

// Also update proxy/war terminal screens
function drawWarIntelScreens() {
  for (let i = 0; i < CONFLICTS.length; i++) {
    const key = `war_intel_${i+1}`;
    const s = ctxSetup(key, '#010108');
    if (!s) continue;
    const c = CONFLICTS[i];
    const { ctx } = s;
    ctx.font = 'bold 15px Courier New';
    ctx.fillStyle = '#4488ff';
    ctx.fillText(c.name.toUpperCase(), 12, 28);
    ctx.font = '13px Courier New';
    ctx.fillStyle = c.escalated ? '#ff2244' : '#ff9500';
    ctx.fillText(c.escalated ? '■ HOT WAR' : '■ ACTIVE', 12, 55);
    ctx.fillStyle = '#aaa';
    ctx.fillText(`ATK ${Math.round(c.progress)}%  DAY ${c.days}`, 12, 80);
    const a = getNation(c.attackerId), d = getNation(c.defenderId);
    if (a && d) {
      ctx.fillStyle = '#fff';
      ctx.fillText(`${a.name} vs ${d.name}`, 12, 108);
    }
    s.tex.needsUpdate = true;
  }

  // Proxy terminal screen
  const ps = ctxSetup('proxy_terminal', '#080002');
  if (ps) {
    const { ctx } = ps;
    ctx.font = 'bold 14px Courier New';
    ctx.fillStyle = '#ff0044';
    ctx.fillText('PROXY OPS', 12, 28);
    ctx.font = '12px Courier New';
    const proxyCount = activeContracts.filter(c=>c.proxyWarId).length;
    ctx.fillStyle = proxyCount > 0 ? '#ff9500' : '#555';
    ctx.fillText(`ACTIVE: ${proxyCount}`, 12, 55);
    ps.tex.needsUpdate = true;
  }
}

// Call draw functions that work without async
export function updateScreenTexturesFull() {
  drawMachineScreens();
  drawHoloMap();
  drawNationScreens();
  drawStatusBoards();
  drawWarIntelScreens();
  // ticker is async, call separately
  drawWorldTickerScreen();
}

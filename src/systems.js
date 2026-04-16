import {
  economy, reputation, gState, PRODUCTION_LINES, RESEARCH_TREES,
  CONFLICTS, NATIONS, activeContracts, researchQueue,
  calcDailyRevenue, pushEvent, fmtMoney, getNation, newContractId
} from './data.js';

// ── Day tick ─────────────────────────────────────────────────────────────────
export function tickDay() {
  economy.day++;
  tickProduction();
  tickContracts();
  tickResearch();
  tickWar();
  tickReputation();
  updateHUD();
  checkWinLose();
  generateWorldEvent();
}

// ── Production ───────────────────────────────────────────────────────────────
function tickProduction() {
  let totalRev = 0;
  let totalWages = 0;

  for (const line of PRODUCTION_LINES) {
    if (!line.active) continue;
    const rev = calcDailyRevenue(line);
    totalRev += rev;
    totalWages += line.workers * 400; // $400/worker/day wage
  }

  economy.dailyRevenue = totalRev;
  economy.dailyWages   = totalWages;
  const net = totalRev - totalWages - economy.dailyRD;
  economy.money += net;
  economy.totalEarned += Math.max(0, net);
  if (net < 0) economy.totalSpent += Math.abs(net);
}

// ── Contracts ────────────────────────────────────────────────────────────────
function tickContracts() {
  for (let i = activeContracts.length - 1; i >= 0; i--) {
    const c = activeContracts[i];
    c.daysLeft--;

    // Daily payment from recurring contracts
    if (c.type === 'recurring') {
      economy.money += c.dailyValue;
      economy.totalEarned += c.dailyValue;
    }

    // Check sanction risk daily
    if (c.sanctionRisk > 0 && Math.random() < c.sanctionRisk / 100) {
      const nation = getNation(c.nationId);
      if (nation && !nation.sanctioned) {
        nation.sanctioned = true;
        nation.relations -= 30;
        reputation.sanctions++;
        reputation.public = Math.max(0, reputation.public - 15);
        pushEvent(`NATION SANCTION — ${nation.name.toUpperCase()} HAS SANCTIONED ARMSCORP OVER ILLEGAL ARMS DEAL`);
      }
    }

    if (c.daysLeft <= 0) {
      const n = getNation(c.nationId);
      if (c.type === 'onetime') {
        economy.money += c.value;
        economy.totalEarned += c.value;
        pushEvent(`CONTRACT FULFILLED — ${(n?.name||'CLIENT').toUpperCase()} PAID ${fmtMoney(c.value)}`);
      }
      // Reputation effect on completion
      reputation.public  = Math.max(0, Math.min(100, reputation.public  + (c.repPublic  || 0)));
      reputation.covert  = Math.max(0, Math.min(100, reputation.covert  + (c.repCovert  || 0)));
      activeContracts.splice(i, 1);
    }
  }
}

// ── Research ─────────────────────────────────────────────────────────────────
function tickResearch() {
  if (researchQueue.length === 0) return;
  const current = researchQueue[0];
  economy.money -= economy.dailyRD;  // R&D spend already deducted in production; dailyRD is included

  current.daysRemaining--;
  if (current.daysRemaining <= 0) {
    researchQueue.shift();
    // Mark done in the research tree
    for (const branch of Object.values(RESEARCH_TREES)) {
      const item = branch.items.find(it => it.id === current.itemId);
      if (item) {
        item.done = true;
        applyResearchEffect(item);
        pushEvent(`BREAKTHROUGH — ${item.name.toUpperCase()} RESEARCH COMPLETE`);
      }
    }
  }
}

function applyResearchEffect(item) {
  // Tier upgrades
  if (item.id === 'r_sa2')  upgradeTier('small_arms', 2);
  if (item.id === 'r_sa3')  upgradeTier('small_arms', 3);
  if (item.id === 'r_art2') upgradeTier('artillery', 2);
  if (item.id === 'r_art3') upgradeTier('artillery', 3);
  if (item.id === 'r_av2')  upgradeTier('armoured_veh', 2);
  // Divisions
  if (item.id === 'd_drones') { reputation.covert = Math.min(100, reputation.covert + 15); }
  if (item.id === 'd_air2')   { upgradeTier('aircraft', 2); }
  // Superweapons
  if (item.id === 'x_nuke')   { triggerWorldWar(); }
}

function upgradeTier(lineId, tier) {
  const line = PRODUCTION_LINES.find(l => l.id === lineId);
  if (line) line.tier = tier;
}

// ── War Simulation ────────────────────────────────────────────────────────────
function tickWar() {
  for (const conflict of CONFLICTS) {
    if (!conflict.active) continue;
    conflict.days++;

    const attacker = getNation(conflict.attackerId);
    const defender = getNation(conflict.defenderId);
    if (!attacker || !defender) continue;

    // Supply bonuses from active contracts
    let atkBonus = 0, defBonus = 0;
    for (const c of activeContracts) {
      if (c.proxyWarId === conflict.id) {
        if (c.nationId === conflict.attackerId) atkBonus += c.warBenefit || 5;
        if (c.nationId === conflict.defenderId) defBonus += c.warBenefit || 5;
      }
    }

    const atkStr = attacker.armyStr + atkBonus + (Math.random() * 10 - 5);
    const defStr = defender.armyStr + defBonus + (Math.random() * 10 - 5);
    const delta = (atkStr - defStr) * 0.05;
    conflict.progress = Math.max(0, Math.min(100, conflict.progress + delta));

    // War outcome events
    if (conflict.progress >= 90 && !conflict.escalated) {
      conflict.escalated = true;
      attacker.armyStr = Math.min(100, attacker.armyStr + 5);
      pushEvent(`WAR UPDATE — ${attacker.name.toUpperCase()} GAINING DECISIVE ADVANTAGE IN ${conflict.name.toUpperCase()}`);
      // Bonus for supplying winning side
      if (activeContracts.some(c => c.nationId === conflict.attackerId && c.proxyWarId === conflict.id)) {
        economy.money += 500000;
        pushEvent(`PROXY BONUS — +$500,000 — ARMSCORP BACKED THE WINNING SIDE IN ${conflict.name.toUpperCase()}`);
      }
    }
    if (conflict.progress <= 10 && !conflict.escalated) {
      conflict.escalated = true;
      defender.armyStr = Math.min(100, defender.armyStr + 5);
      pushEvent(`WAR UPDATE — ${defender.name.toUpperCase()} REPELLING ATTACK IN ${conflict.name.toUpperCase()}`);
    }

    // Proxy war bonus — supplying both sides
    const supBoth = activeContracts.some(c => c.nationId === conflict.attackerId && c.proxyWarId === conflict.id)
                 && activeContracts.some(c => c.nationId === conflict.defenderId  && c.proxyWarId === conflict.id);
    if (supBoth && Math.random() < 0.1) {
      economy.money += 100000;
      reputation.covert = Math.min(100, reputation.covert + 1);
    }
  }
}

// ── Reputation decay ──────────────────────────────────────────────────────────
function tickReputation() {
  // High covert rep slowly erodes public rep
  if (reputation.covert > 70 && reputation.public > 20) {
    reputation.public = Math.max(0, reputation.public - 0.5);
  }
  // Low public rep gains covert access
  if (reputation.public < 30 && reputation.covert < 100) {
    reputation.covert = Math.min(100, reputation.covert + 0.3);
  }
  // Nation relations drift toward neutral
  for (const n of NATIONS) {
    if (n.relations > 50) n.relations = Math.max(50, n.relations - 0.1);
    if (n.relations < 50) n.relations = Math.min(50, n.relations + 0.05);
  }
}

// ── World events ───────────────────────────────────────────────────────────────
const EVENT_POOL = [
  'GLOBAL ARMS SPENDING UP 8% — DEMAND SURGING ACROSS ALL SECTORS',
  'UN SECURITY COUNCIL DEBATES NEW EXPORT RESTRICTIONS ON HEAVY ARMS',
  'VALDORIA MOBILIZES RESERVES ALONG BORDER — TENSIONS SPIKE',
  'KHAZSTAN ACCUSED OF HOSTING COVERT WEAPONS CACHE BY INTERNATIONAL MONITORS',
  'MERCIA FINANCE MINISTRY APPROVES EMERGENCY DEFENSE APPROPRIATION',
  'ARCTURIA UNVEILS NEW HYPERSONIC MISSILE PROGRAM — RIVALS ALARMED',
  'SUNDAVAR OIL REVENUES AT 40-YEAR HIGH — DEFENSE PROCUREMENT ACCELERATING',
  'SOLENTIA CIVIL WAR ENTERS THIRD YEAR — HUMANITARIAN CRISIS DEEPENS',
  'PYRELIA INSURGENTS CAPTURE STRATEGIC CROSSROADS — GOVERNMENT RETREATS',
  'ANONYMOUS DEFENSE ANALYST: "WHOEVER CONTROLS ARMS PIPELINE CONTROLS THE WAR"',
  'ARMSCORP DELIVERIES ARRIVE ON TIME — CLIENT SATISFACTION HIGH',
  'BLACK MARKET ARMS PRICES SURGE 22% FOLLOWING NOVARIAN ARMS EMBARGO',
  'DRONE WARFARE RESHAPING BATTLEFIELD — NEW DIVISION DEMAND RISING',
  'CYBER ATTACKS ATTRIBUTED TO STATE ACTORS TARGET RIVAL ARMS MANUFACTURERS',
  'NOVARIA DEFENSE MINISTER: "WE WILL NOT NEGOTIATE WITH SANCTIONED SUPPLIERS"',
];

function generateWorldEvent() {
  if (Math.random() < 0.4) { // 40% chance each day
    const msg = EVENT_POOL[Math.floor(Math.random() * EVENT_POOL.length)];
    pushEvent(msg);
  }
}

// ── Win/Lose ──────────────────────────────────────────────────────────────────
function checkWinLose() {
  if (gState.ended) return;

  // Lose: bankrupt
  if (economy.money < -100000) {
    endGame(false, 'ARMSCORP BANKRUPT', 'CREDITORS SEIZED THE FACILITY — GAME OVER');
    return;
  }
  // Lose: 5 sanctions
  if (reputation.sanctions >= 5) {
    endGame(false, 'INTERNATIONAL EMBARGO', 'SANCTIONED BY 5+ NATIONS — ARMSCORP DISSOLVED');
    return;
  }
  // Win: $10M + all 3 wars escalated
  const allWarsHot = CONFLICTS.every(c => c.escalated);
  if (economy.money >= 10000000 && allWarsHot) {
    endGame(true, 'WORLD WAR ACHIEVED', `ARMSCORP WORTH ${fmtMoney(economy.money)} — YOU FUNDED BOTH SIDES OF THREE WARS`);
  }
}

function triggerWorldWar() {
  for (const c of CONFLICTS) {
    c.escalated = true;
    c.progress = 70;
  }
  pushEvent('!! TACTICAL NUKE DEPLOYED — WORLD WAR ERUPTS ACROSS ALL FRONTS — ARMSCORP HAS WON !!');
}

function endGame(win, headline, sub) {
  gState.ended = true;
  document.getElementById('end-headline').textContent = headline;
  document.getElementById('end-headline').style.color = win ? '#00ff88' : '#ff2244';
  document.getElementById('end-sub').textContent = sub;
  document.getElementById('endgame-overlay').classList.remove('hidden');
}

// ── HUD update ────────────────────────────────────────────────────────────────
export function updateHUD() {
  const m = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  m('h-money', fmtMoney(Math.floor(economy.money)));
  m('h-pub',   Math.round(reputation.public));
  m('h-cov',   Math.round(reputation.covert));
  m('h-day',   economy.day);
  m('h-sanc',  reputation.sanctions + ' / 5');

  // Color warnings
  const monEl = document.getElementById('h-money');
  if (monEl) monEl.style.color = economy.money < 50000 ? '#ff2244' : economy.money > 5000000 ? '#00ff88' : '#fff';
  const sEl = document.getElementById('h-sanc');
  if (sEl) sEl.style.color = reputation.sanctions >= 4 ? '#ff2244' : reputation.sanctions >= 2 ? '#ff9500' : '#fff';
}


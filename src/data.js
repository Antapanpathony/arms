// ── NATIONS ─────────────────────────────────────────────────────────────────
export const NATIONS = [
  { id:'novaria',  name:'Novaria',  region:'Western',  budget:8000000,  ideology:['democratic','capitalist'],   relations:70, embargo:false, armyStr:75, color:'#4488ff', mapX:0.18, mapY:0.30, sanctioned:false },
  { id:'valdoria', name:'Valdoria', region:'Eastern',  budget:6000000,  ideology:['authoritarian','militarist'],relations:40, embargo:false, armyStr:82, color:'#ff4444', mapX:0.60, mapY:0.25, sanctioned:false },
  { id:'khazstan', name:'Khazstan', region:'Central',  budget:2000000,  ideology:['theocratic','rogue'],        relations:20, embargo:true,  armyStr:45, color:'#ff8800', mapX:0.55, mapY:0.48, sanctioned:false },
  { id:'solentia', name:'Solentia', region:'Southern', budget:1500000,  ideology:['fractured','civil-war'],     relations:30, embargo:false, armyStr:32, color:'#aa6600', mapX:0.35, mapY:0.65, sanctioned:false },
  { id:'arcturia', name:'Arcturia', region:'Northern', budget:12000000, ideology:['superpower','expansionist'], relations:25, embargo:false, armyStr:95, color:'#8844ff', mapX:0.50, mapY:0.10, sanctioned:false },
  { id:'mercia',   name:'Mercia',   region:'Western',  budget:4000000,  ideology:['neutral','trading'],         relations:60, embargo:false, armyStr:55, color:'#44bb44', mapX:0.15, mapY:0.40, sanctioned:false },
  { id:'sundavar', name:'Sundavar', region:'Gulf',     budget:9000000,  ideology:['monarchy','oil-rich'],       relations:50, embargo:false, armyStr:62, color:'#ffdd00', mapX:0.68, mapY:0.60, sanctioned:false },
  { id:'pyrelia',  name:'Pyrelia',  region:'Fringe',   budget:800000,   ideology:['insurgent','sanctioned'],    relations:10, embargo:true,  armyStr:28, color:'#ff0044', mapX:0.82, mapY:0.75, sanctioned:false },
];

// ── PRODUCTION LINES ─────────────────────────────────────────────────────────
export const PRODUCTION_LINES = [
  { id:'small_arms',   name:'Small Arms',        workers:0, budget:0, active:false, progress:0, dailyOutput:0, tier:1, upgradeCost:50000  },
  { id:'artillery',    name:'Artillery',          workers:0, budget:0, active:false, progress:0, dailyOutput:0, tier:1, upgradeCost:80000  },
  { id:'armoured_veh', name:'Armoured Vehicles',  workers:0, budget:0, active:false, progress:0, dailyOutput:0, tier:1, upgradeCost:120000 },
  { id:'aircraft',     name:'Aircraft',           workers:0, budget:0, active:false, progress:0, dailyOutput:0, tier:1, upgradeCost:200000 },
  { id:'naval',        name:'Naval Systems',      workers:0, budget:0, active:false, progress:0, dailyOutput:0, tier:1, upgradeCost:180000 },
  { id:'missiles',     name:'Missiles',           workers:0, budget:0, active:false, progress:0, dailyOutput:0, tier:1, upgradeCost:250000 },
];

// Output multiplier per tier: tier1=1x, tier2=2x, tier3=4x
export const TIER_MULT = [0, 1, 2, 4];

// Base revenue per worker-day, scaled by budget ratio
export function calcDailyRevenue(line) {
  if (!line.active || line.workers === 0) return 0;
  const basePerWorker = 3000; // base $/worker/day at full budget
  const budgetRatio = Math.min(1, line.budget / (line.workers * 2000));
  return Math.floor(line.workers * basePerWorker * budgetRatio * TIER_MULT[line.tier]);
}

// ── RESEARCH ─────────────────────────────────────────────────────────────────
export const RESEARCH_TREES = {
  conventional: {
    label: 'Conventional Upgrades',
    items: [
      { id:'r_sa2',    name:'Small Arms Tier 2',        cost:80000,  days:5,  done:false, req:null,      desc:'Doubles small arms output' },
      { id:'r_art2',   name:'Artillery Tier 2',         cost:110000, days:7,  done:false, req:null,      desc:'Doubles artillery output' },
      { id:'r_av2',    name:'Armoured Vehicle Tier 2',  cost:150000, days:9,  done:false, req:null,      desc:'Doubles AV output' },
      { id:'r_sa3',    name:'Small Arms Tier 3',        cost:200000, days:10, done:false, req:'r_sa2',   desc:'Quadruples small arms output' },
      { id:'r_art3',   name:'Artillery Tier 3',         cost:280000, days:12, done:false, req:'r_art2',  desc:'Quadruples artillery output' },
    ]
  },
  divisions: {
    label: 'New Divisions',
    items: [
      { id:'d_drones', name:'Combat Drone Division',    cost:300000, days:14, done:false, req:null,      desc:'Unlocks drone contracts (+40% covert rep)' },
      { id:'d_sub',    name:'Submarine Systems',        cost:400000, days:18, done:false, req:'naval',   desc:'Unlocks submarine contracts (+naval tier)' },
      { id:'d_cyber',  name:'Cyber Warfare Tools',      cost:350000, days:15, done:false, req:null,      desc:'Enables sabotage operations on enemies' },
      { id:'d_air2',   name:'Advanced Aviation Div.',   cost:500000, days:20, done:false, req:'aircraft',desc:'Unlocks stealth aircraft contracts' },
    ]
  },
  experimental: {
    label: 'Experimental Superweapons',
    items: [
      { id:'x_emp',    name:'EMP Satellite',            cost:1500000,days:45, done:false, req:null,      desc:'Can disable a nation\'s military for 7 days' },
      { id:'x_swarm',  name:'Autonomous Drone Swarm',   cost:2000000,days:60, done:false, req:'d_drones',desc:'Decisive advantage in proxy conflicts' },
      { id:'x_nuke',   name:'Tactical Nuke (Miniature)',cost:3000000,days:90, done:false, req:'x_emp',   desc:'Triggers immediate war in target region' },
    ]
  }
};

// ── ACTIVE RESEARCH QUEUE ─────────────────────────────────────────────────────
// { itemId, branch, started, daysRemaining, totalDays }
export let researchQueue = [];

// ── CONTRACTS ────────────────────────────────────────────────────────────────
// { id, nationId, lineId, value, daysLeft, isCovert, proxyWarId, repEffect, sanctionRisk }
export let activeContracts = [];
let _contractIdCounter = 1;
export function newContractId() { return _contractIdCounter++; }

// ── WAR SIMULATION ───────────────────────────────────────────────────────────
// progress: 0=defender winning, 50=stalemate, 100=attacker wins
export const CONFLICTS = [
  { id:'c1', attackerId:'valdoria', defenderId:'novaria',  name:'Eastern Front',    progress:50, active:true,  days:0, supplyAttacker:[], supplyDefender:[], escalated:false },
  { id:'c2', attackerId:'khazstan', defenderId:'solentia', name:'Central Conflict', progress:55, active:true,  days:0, supplyAttacker:[], supplyDefender:[], escalated:false },
  { id:'c3', attackerId:'arcturia', defenderId:'mercia',   name:'Northern Standoff',progress:45, active:true,  days:0, supplyAttacker:[], supplyDefender:[], escalated:false },
];

// ── ECONOMY ──────────────────────────────────────────────────────────────────
export const economy = {
  money:     500000,
  day:       1,
  totalWorkers: 0,
  dailyWages: 0,   // auto-computed
  dailyRevenue: 0, // auto-computed
  dailyRD: 0,      // manual R&D budget per day
  totalEarned: 0,
  totalSpent: 0,
};

// ── REPUTATION ────────────────────────────────────────────────────────────────
export const reputation = {
  public:  50,   // 0-100. High = legit contracts. Low = lose UN support
  covert:  50,   // 0-100. High = rogue/black-market access. High public kills this
  sanctions: 0,  // number of sanctioning nations
};

// ── WORLD EVENTS QUEUE ────────────────────────────────────────────────────────
export const worldEvents = [];
export function pushEvent(msg) {
  worldEvents.push({ msg, day: economy.day });
  // Keep ticker in sync
  const el = document.getElementById('news-ticker');
  if (el) {
    const all = worldEvents.slice(-10).map(e=>`[DAY ${e.day}] ${e.msg}`).join('  ——  ');
    el.textContent = all;
    // reset animation
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
  }
}

// ── GAME STATE ────────────────────────────────────────────────────────────────
export const gState = {
  started:  false,
  paused:   false,
  ended:    false,
  dayTimer: 0,       // seconds accumulated toward next day
  DAY_DURATION: 20,  // real seconds per in-game day
};

// ── HELPERS ──────────────────────────────────────────────────────────────────
export function getNation(id) { return NATIONS.find(n => n.id === id); }
export function getLine(id)   { return PRODUCTION_LINES.find(l => l.id === id); }
export function fmtMoney(n)   { return '$' + n.toLocaleString(); }

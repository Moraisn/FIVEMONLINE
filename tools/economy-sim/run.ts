// Simulateur économique (ECONOMY.md §7) — granularité horaire, déterministe (graine fixe).
// Usage : npm run sim            (120 jours par défaut)
//         node --experimental-strip-types tools/economy-sim/run.ts 180
// Modèle volontairement simple : sert à comparer des configurations, pas à prédire des valeurs absolues.

import { readFileSync } from 'node:fs';
import { InMemoryLedger } from '../../packages/domain/src/ledger/ledger.ts';

const cfg = JSON.parse(readFileSync(new URL('../../packages/shared-config/economy.json', import.meta.url), 'utf8'));
const DAYS = Number(process.argv[2] ?? 120);
const SIZES = [1, 5, 15, 30];

// PRNG déterministe (mulberry32)
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Biz { type: string; stock: number; suppliedHours: number; value: number }

function simulateCrew(size: number, seed: number) {
  const rand = rng(seed);
  const L = new InMemoryLedger({ now: () => 0 });
  const crewAcc = L.openAccount('CREW', 1, 'bank').id;
  const members = Array.from({ length: size }, (_, i) => L.openAccount('PLAYER', i + 1, 'bank').id);
  const biz: Biz[] = [];
  let k = 0;
  const key = () => `sim:${seed}:${++k}`.padEnd(8, '_');
  let firstBusinessDay: number | null = null;
  let crewActiveHours = 0;
  const snapshots: Record<number, number> = {};

  for (let day = 0; day < DAYS; day++) {
    // Sessions : chaque membre joue avec p=0,6, 1–3 h, début entre 16 h et 23 h
    const online: boolean[][] = Array.from({ length: 24 }, () => Array(size).fill(false));
    for (let m = 0; m < size; m++) {
      if (rand() > 0.6) continue;
      const start = 16 + Math.floor(rand() * 8);
      const len = 1 + Math.floor(rand() * 3);
      for (let h = start; h < Math.min(24, start + len); h++) online[h][m] = true;
    }
    for (let h = 0; h < 24; h++) {
      const present = online[h].map((o, i) => (o ? i : -1)).filter((i) => i >= 0);
      if (present.length === 0) continue; // D-008 : pas de production sans membre connecté
      crewActiveHours++;
      // Production (non multipliée par le nombre de membres)
      for (const b of biz) {
        const t = cfg.businesses[b.type];
        const cap = t.capacityUnits;
        if (b.suppliedHours > 0 && b.stock < cap) {
          b.stock = Math.min(cap, b.stock + t.ratePerHour);
          b.suppliedHours--;
          L.burn(crewAcc, Math.min(L.balance(crewAcc), t.upkeepPerActiveHour), 'business.upkeep', key());
        }
      }
      // Allocation du temps des membres : approvisionner > vendre > missions
      for (const m of present) {
        const needSupply = biz.find((b) => b.suppliedHours < 2);
        const needSell = biz.find((b) => b.stock >= cfg.businesses[b.type].capacityUnits * 0.5);
        if (needSupply) {
          needSupply.suppliedHours += cfg.businesses[needSupply.type].supplyHoursPerRun;
        } else if (needSell) {
          const units = Math.min(needSell.stock, cfg.sellUnitsPerMemberHour);
          needSell.stock -= units;
          L.mint(crewAcc, units * cfg.businesses[needSell.type].unitPrice, 'business.sale', key());
        } else {
          const reward = cfg.missions.rewardPerHour;
          const crewPart = size > 1 ? Math.floor(reward * cfg.missions.crewShare) : 0;
          L.mint(members[m], reward - crewPart, 'mission.reward', key());
          if (crewPart > 0) L.mint(crewAcc, crewPart, 'mission.reward', key());
        }
      }
    }
    // Solo : le joueur verse son argent sur le compte de son crew d'une personne pour investir
    if (size === 1) {
      const bal = L.balance(members[0]);
      if (bal > 0) L.transfer(members[0], crewAcc, bal, 'crew.deposit', key());
    }
    // Entretien hebdomadaire
    if (day % 7 === 6) for (const b of biz) {
      const fee = Math.floor(b.value * cfg.businesses[b.type].weeklyUpkeepRatio);
      L.burn(crewAcc, Math.min(fee, L.balance(crewAcc)), 'business.weekly_upkeep', key());
    }
    // Investissement : acheter la prochaine entreprise abordable (réserve de 20 %)
    for (const type of ['lab_alpha', 'warehouse', 'nightclub']) {
      const t = cfg.businesses[type];
      const owned = biz.filter((b) => b.type === type).length;
      if (owned >= t.maxPerCrew) continue;
      const price = Math.floor(t.price * Math.pow(1 + cfg.duplicatePriceIncrease, owned));
      if (L.balance(crewAcc) >= price * 1.2) {
        L.burn(crewAcc, price, 'business.purchase', key());
        biz.push({ type, stock: 0, suppliedHours: 0, value: price });
        firstBusinessDay ??= day + 1;
      }
    }
    if ([7, 30, 60, 90, 120, 180].includes(day + 1)) {
      const personal = members.reduce((s, a) => s + L.balance(a), 0);
      snapshots[day + 1] = Math.floor((personal + L.balance(crewAcc) + biz.reduce((s, b) => s + b.value, 0)) / size);
    }
  }
  const m = L.metrics();
  return { size, firstBusinessDay, businesses: biz.length, crewActiveHours, snapshots, created: m.created, destroyed: m.destroyed, sinkRatio: m.destroyed / Math.max(1, m.created) };
}

const fmt = (n: number) => n.toLocaleString('fr-FR');
console.log(`Simulation ${DAYS} jours — patrimoine par membre (cash + banque crew + valeur d'achat des entreprises) / membre`);
for (const size of SIZES) {
  const r = simulateCrew(size, 1000 + size);
  console.log(`\nCrew de ${size} membre(s)`);
  console.log(`  1re entreprise : jour ${r.firstBusinessDay ?? 'jamais'} · entreprises : ${r.businesses} · heures actives crew : ${r.crewActiveHours}`);
  console.log(`  patrimoine/membre : ${Object.entries(r.snapshots).map(([d, v]) => `J${d} ${fmt(v)} $`).join(' · ')}`);
  console.log(`  créé ${fmt(r.created)} $ · détruit ${fmt(r.destroyed)} $ · ratio puits/sources ${(r.sinkRatio * 100).toFixed(1)} %`);
}

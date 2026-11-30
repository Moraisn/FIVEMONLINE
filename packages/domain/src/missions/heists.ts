// Gros braquages v2 (D-120, D-124) — logique pure, sans IO. Déroulé façon « grand braquage » :
//   1. Mise en place : le meneur paie le coût de planification (puits d'argent) depuis le tableau de sa planque.
//   2. Repérage (mission) : révèle la cible principale (tirage pondéré, côté serveur) et débloque la suite.
//   3. Préparations : obligatoires (toutes approches ou certaines) et facultatives (bonus pour la finale).
//   4. Approche : discrète, ruse ou force — chacune a SA finale (mission) et ses préparations requises.
//   5. Finale : cible principale + butin secondaire ramassé, frais d'organisation, bonus « élite » si rapide,
//      répartition selon les parts fixées par le meneur (minimum du meneur, total 100 %). Puis recharge.
// fw-core/services/heists.ts persiste (heist_progress.setup) et branche le moteur de missions.

export type Approach = 'stealth' | 'subterfuge' | 'aggressive';
export const APPROACHES: readonly { value: Approach; label: string }[] = [
  { value: 'stealth', label: 'Discrète' }, { value: 'subterfuge', label: 'Ruse' }, { value: 'aggressive', label: 'Force' },
];

/** Effet d'une préparation facultative sur la finale. */
export type BonusKind = 'none' | 'fewerEnemies' | 'moreTime' | 'lessWanted' | 'moreLoot' | 'armour';
export const BONUS_KINDS: readonly { value: BonusKind; label: string }[] = [
  { value: 'none', label: 'Aucun' }, { value: 'fewerEnemies', label: 'Moins d’ennemis (%)' }, { value: 'moreTime', label: 'Temps en plus (min)' },
  { value: 'lessWanted', label: 'Moins d’étoiles de recherche' }, { value: 'moreLoot', label: 'Butin secondaire en plus (%)' },
  { value: 'armour', label: 'Gilet pare-balles au départ (%)' },
];

export interface HeistPrep {
  missionId: string;
  required: boolean;
  approaches: Approach[];      // vide = concerne toutes les approches
  bonus: BonusKind;            // pour une préparation facultative
  bonusValue: number;
  description: string;
}
export interface HeistApproachDef { id: Approach; enabled: boolean; finale: string; description: string }
export interface HeistTarget { id: string; label: string; value: number; weight: number }

export interface HeistDef {
  id: string;
  label: string;
  description: string;
  enabled: boolean;
  location: string;            // lieu affiché sur le tableau
  setupCost: number;           // $ payé par le meneur pour lancer la planification (puits)
  scope: string;               // mission de repérage ('' = pas de repérage)
  preps: HeistPrep[];
  approaches: HeistApproachDef[];
  targets: HeistTarget[];      // cible principale tirée au repérage (une seule par planification)
  minPlayers: number;
  minLevel?: number;
  leaderMinCut: number;        // % minimum du meneur
  feesPercent: number;         // frais d'organisation retirés du total (contacts, receleur)
  eliteMinutes: number;        // finale terminée en moins de… (0 = pas de défi)
  eliteBonus: number;          // $ par participant
  cooldownMinutes: number;
}

export interface HeistProgress {
  started: boolean;            // coût de planification payé
  scoped: boolean;
  target: string | null;       // cible principale révélée
  approach: Approach | null;
  prepsDone: string[];
  cooldownUntil: number;
}
export const EMPTY_PROGRESS: HeistProgress = { started: false, scoped: false, target: null, approach: null, prepsDone: [], cooldownUntil: 0 };

export type HeistError =
  | 'HEIST_DISABLED' | 'ON_COOLDOWN' | 'NOT_IN_HEIST' | 'PREP_DONE' | 'PREPS_INCOMPLETE' | 'NOT_ENOUGH_PLAYERS'
  | 'NOT_STARTED' | 'ALREADY_STARTED' | 'SCOPE_FIRST' | 'SCOPE_DONE' | 'NO_APPROACH' | 'APPROACH_UNAVAILABLE' | 'PREP_NOT_FOR_APPROACH';

// ── Lecture tolérante (anciens braquages D-120 : preps = identifiants, finale unique) ──────────────────────
type RawPrep = Partial<HeistPrep> & { approach?: string };
type Legacy = Omit<Partial<HeistDef>, 'preps'> & { preps?: (string | RawPrep)[]; finale?: string };
export function normalizeHeist(raw: Legacy): HeistDef {
  const preps: HeistPrep[] = (Array.isArray(raw.preps) ? raw.preps : []).map((p) => typeof p === 'string'
    ? { missionId: p, required: true, approaches: [], bonus: 'none' as BonusKind, bonusValue: 0, description: '' }
    : { missionId: String(p.missionId), required: p.required !== false,
        approaches: Array.isArray(p.approaches) ? p.approaches as Approach[] : (typeof p.approach === 'string' && p.approach !== 'all' && p.approach !== '' ? [p.approach as Approach] : []),
        bonus: (p.bonus ?? 'none') as BonusKind, bonusValue: Number(p.bonusValue) || 0, description: String(p.description ?? '') });
  const approaches = Array.isArray(raw.approaches) && raw.approaches.length > 0
    ? raw.approaches
    : raw.finale ? [{ id: 'aggressive' as Approach, enabled: true, finale: raw.finale, description: '' }] : [];
  return {
    id: String(raw.id), label: String(raw.label ?? raw.id), description: String(raw.description ?? ''), enabled: raw.enabled !== false,
    location: String(raw.location ?? ''), setupCost: Math.max(0, Math.floor(raw.setupCost ?? 0)), scope: String(raw.scope ?? ''),
    preps, approaches, targets: Array.isArray(raw.targets) ? raw.targets : [],
    minPlayers: Math.max(1, raw.minPlayers ?? 1), minLevel: raw.minLevel ?? 0, leaderMinCut: Math.min(100, Math.max(0, raw.leaderMinCut ?? 15)),
    feesPercent: Math.min(90, Math.max(0, raw.feesPercent ?? 0)), eliteMinutes: Math.max(0, raw.eliteMinutes ?? 0), eliteBonus: Math.max(0, raw.eliteBonus ?? 0),
    cooldownMinutes: Math.max(0, raw.cooldownMinutes ?? 0),
  };
}

export function readProgress(raw: unknown): HeistProgress {
  if (Array.isArray(raw)) return { ...EMPTY_PROGRESS, started: true, scoped: true, prepsDone: raw.map(String) }; // D-120 : preps_done seul
  const o = (raw && typeof raw === 'object' ? raw : {}) as Partial<HeistProgress>;
  return {
    started: o.started === true, scoped: o.scoped === true, target: typeof o.target === 'string' ? o.target : null,
    approach: (APPROACHES.some((a) => a.value === o.approach) ? o.approach : null) as Approach | null,
    prepsDone: Array.isArray(o.prepsDone) ? o.prepsDone.map(String) : [], cooldownUntil: Number(o.cooldownUntil) || 0,
  };
}

// ── Règles ───────────────────────────────────────────────────────────────────────────────────────────────

const forApproach = (p: HeistPrep, a: Approach | null) => p.approaches.length === 0 || (a !== null && p.approaches.includes(a));
export const approachOf = (def: HeistDef, a: Approach | null) => def.approaches.find((x) => x.id === a && x.enabled) ?? null;
export const needsScope = (def: HeistDef) => def.scope !== '';

/** Préparations obligatoires restantes pour l'approche choisie (sans approche : celles communes à toutes). */
export function remainingPreps(def: HeistDef, p: HeistProgress): string[] {
  return def.preps.filter((x) => x.required && forApproach(x, p.approach) && !p.prepsDone.includes(x.missionId)).map((x) => x.missionId);
}

/** Missions du braquage (repérage, préparations, finales) : pour relier une réussite au braquage. */
export function missionsOf(def: HeistDef): string[] {
  return [def.scope, ...def.preps.map((p) => p.missionId), ...def.approaches.map((a) => a.finale)].filter((x) => x !== '');
}
export function heistsOfMission(defs: readonly HeistDef[], missionId: string): HeistDef[] {
  return defs.filter((h) => missionsOf(h).includes(missionId));
}
export const isFinale = (def: HeistDef, missionId: string) => def.approaches.some((a) => a.finale === missionId);

/** Mise en place (paiement) possible ? */
export function canStart(def: HeistDef, p: HeistProgress, now: number): HeistError | null {
  if (!def.enabled) return 'HEIST_DISABLED';
  if (p.cooldownUntil > now) return 'ON_COOLDOWN';
  if (p.started) return 'ALREADY_STARTED';
  return null;
}

/** Choix (ou changement) d'approche : après le repérage, approche active, jamais une fois la finale lancée. */
export function canChooseApproach(def: HeistDef, p: HeistProgress, a: Approach): HeistError | null {
  if (!p.started) return 'NOT_STARTED';
  if (needsScope(def) && !p.scoped) return 'SCOPE_FIRST';
  if (!approachOf(def, a)) return 'APPROACH_UNAVAILABLE';
  return null;
}

/** Le meneur peut-il lancer cette mission du braquage maintenant ? */
export function canLaunch(def: HeistDef, p: HeistProgress, missionId: string, players: number, now: number): HeistError | null {
  if (!def.enabled) return 'HEIST_DISABLED';
  if (p.cooldownUntil > now) return 'ON_COOLDOWN';
  if (!p.started) return 'NOT_STARTED';
  if (missionId === def.scope && def.scope !== '') return p.scoped ? 'SCOPE_DONE' : null;
  if (needsScope(def) && !p.scoped) return 'SCOPE_FIRST';
  if (isFinale(def, missionId)) {
    const a = approachOf(def, p.approach);
    if (!a) return 'NO_APPROACH';
    if (a.finale !== missionId) return 'APPROACH_UNAVAILABLE';
    if (remainingPreps(def, p).length > 0) return 'PREPS_INCOMPLETE';
    if (players < def.minPlayers) return 'NOT_ENOUGH_PLAYERS';
    return null;
  }
  const prep = def.preps.find((x) => x.missionId === missionId);
  if (!prep) return 'NOT_IN_HEIST';
  if (p.prepsDone.includes(missionId)) return 'PREP_DONE';
  if (prep.approaches.length > 0 && p.approach !== null && !prep.approaches.includes(p.approach)) return 'PREP_NOT_FOR_APPROACH';
  return null;
}

/** Tirage pondéré de la cible principale (rng ∈ [0, 1[ fourni par le serveur). */
export function drawTarget(def: HeistDef, rng: number): string | null {
  const pool = def.targets.filter((t) => t.weight > 0 && t.value > 0);
  const total = pool.reduce((a, t) => a + t.weight, 0);
  if (total <= 0) return null;
  let x = Math.min(Math.max(rng, 0), 0.999999) * total;
  for (const t of pool) { if (x < t.weight) return t.id; x -= t.weight; }
  return pool[pool.length - 1].id;
}

/** Réussite d'une mission du braquage. Finale → remise à zéro et recharge. */
export function recordSuccess(def: HeistDef, p: HeistProgress, missionId: string, now: number, rng: number): HeistProgress {
  if (isFinale(def, missionId)) return { ...EMPTY_PROGRESS, cooldownUntil: now + def.cooldownMinutes * 60_000 };
  if (missionId === def.scope && def.scope !== '' && !p.scoped) return { ...p, scoped: true, target: p.target ?? drawTarget(def, rng) };
  if (def.preps.some((x) => x.missionId === missionId) && !p.prepsDone.includes(missionId)) return { ...p, prepsDone: [...p.prepsDone, missionId] };
  return p;
}

// ── Effets des préparations facultatives sur la finale ───────────────────────────────────────────────────
export interface FinaleModifiers { enemyFactor: number; extraMinutes: number; wantedReduction: number; lootBonusPercent: number; armour: number }
export const NO_MODIFIERS: FinaleModifiers = { enemyFactor: 1, extraMinutes: 0, wantedReduction: 0, lootBonusPercent: 0, armour: 0 };

export function finaleModifiers(def: HeistDef, p: HeistProgress): FinaleModifiers {
  const m = { ...NO_MODIFIERS };
  for (const prep of def.preps) {
    if (prep.required || !p.prepsDone.includes(prep.missionId) || !forApproach(prep, p.approach)) continue;
    const v = Math.max(0, prep.bonusValue);
    if (prep.bonus === 'fewerEnemies') m.enemyFactor *= Math.max(0, 1 - Math.min(v, 90) / 100);
    else if (prep.bonus === 'moreTime') m.extraMinutes += Math.min(v, 60);
    else if (prep.bonus === 'lessWanted') m.wantedReduction += Math.min(v, 5);
    else if (prep.bonus === 'moreLoot') m.lootBonusPercent += Math.min(v, 200);
    else if (prep.bonus === 'armour') m.armour = Math.max(m.armour, Math.min(v, 100));
  }
  m.enemyFactor = Math.max(0.1, Math.round(m.enemyFactor * 100) / 100);
  return m;
}

// ── Parts et paiement de la finale ───────────────────────────────────────────────────────────────────────

/** Parts par défaut : le meneur prend le reste après des parts égales arrondies à 5 %. */
export function defaultCuts(participants: number[], leader: number, leaderMin: number): Record<number, number> {
  const others = participants.filter((c) => c !== leader);
  const each = others.length === 0 ? 0 : Math.floor((100 - Math.max(leaderMin, 100 / participants.length)) / others.length / 5) * 5;
  const cuts: Record<number, number> = {};
  for (const c of others) cuts[c] = each;
  cuts[leader] = 100 - each * others.length;
  return cuts;
}

/** Parts proposées par le meneur : uniquement les participants, multiples de 5, total 100, minimum du meneur. */
export function validateCuts(cuts: Record<string, number>, participants: number[], leader: number, leaderMin: number): Record<number, number> | null {
  const out: Record<number, number> = {};
  let sum = 0;
  for (const c of participants) {
    const v = Number(cuts[String(c)] ?? 0);
    if (!Number.isInteger(v) || v < 0 || v > 100 || v % 5 !== 0) return null;
    out[c] = v;
    sum += v;
  }
  for (const k of Object.keys(cuts)) if (!participants.includes(Number(k))) return null;
  if (sum !== 100 || out[leader] < leaderMin) return null;
  return out;
}

export interface FinalePayout { gross: number; fees: number; net: number; elite: boolean; players: Map<number, number> }

/**
 * Total = cible principale + butin secondaire (bonus « butin » inclus) ; frais retirés ; net réparti selon les parts
 * (entiers, le reste au meneur) ; bonus élite fixe par participant si la finale a été bouclée à temps.
 */
export function finalePayout(def: HeistDef, targetValue: number, loot: number, cuts: Record<number, number>, participants: number[], leader: number, durationMs: number): FinalePayout {
  const gross = Math.max(0, Math.floor(targetValue)) + Math.max(0, Math.floor(loot));
  const fees = Math.floor(gross * def.feesPercent / 100);
  const net = gross - fees;
  const elite = def.eliteMinutes > 0 && durationMs <= def.eliteMinutes * 60_000;
  const players = new Map<number, number>();
  let given = 0;
  for (const c of participants) {
    const share = Math.floor(net * (cuts[c] ?? 0) / 100);
    players.set(c, share);
    given += share;
  }
  players.set(leader, (players.get(leader) ?? 0) + (net - given));
  if (elite) for (const c of participants) players.set(c, (players.get(c) ?? 0) + def.eliteBonus);
  return { gross, fees, net, elite, players };
}

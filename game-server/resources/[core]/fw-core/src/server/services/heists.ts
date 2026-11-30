// Gros braquages v2 (D-120, D-124) : tableau de planification dans une planque possédée.
// Mise en place payante → repérage (cible principale tirée côté serveur) → préparations (obligatoires selon
// l'approche, facultatives = bonus) → choix de l'approche → finale avec parts fixées par le meneur.
// La finale est payée ici (crochet du moteur de missions) : cible + butin ramassé − frais, réparti selon les parts,
// prime élite ; chaque versement passe par le registre avec une clé par run et bénéficiaire.
// STATUT : compilé, non exécuté avec un client.
import { db, sqlTime } from '../core/db.ts';
import { RpcError } from '../core/rpc.ts';
import { logger } from '../core/log.ts';
import * as ledger from '../repo/ledger.ts';
import * as sessions from './sessions.ts';
import * as cfg from './config.ts';
import * as properties from './properties.ts';
import * as missions from './missions.ts';
import * as money from './money.ts';
import { audit } from './audit.ts';
import * as progression from './progression.ts';
import * as staff from './staff.ts';
import * as surveillance from './surveillance.ts';
import { loadMemberContext } from './crews.ts';
import {
  APPROACHES, EMPTY_PROGRESS, approachOf, canChooseApproach, canLaunch, canStart, defaultCuts, finaleModifiers, finalePayout, heistsOfMission,
  isFinale, needsScope, normalizeHeist, readProgress, recordSuccess, remainingPreps, validateCuts,
  type Approach, type HeistDef, type HeistProgress,
} from '@domain/missions/heists.ts';

const log = logger('heists');
export const heists = (): HeistDef[] => (cfg.get<{ list: Parameters<typeof normalizeHeist>[0][] }>('heists').list ?? []).map(normalizeHeist);
interface MissionInfo { id: string; label: string; description: string; reward: number; timeLimitMinutes: number; maxPlayers: number; steps: { type: string; label: string; position: { x: number; y: number; z: number }; vehicleSpawn?: { x: number; y: number; z: number } | null }[] }
const missionDefs = () => (cfg.get<{ list: MissionInfo[] }>('missions').list ?? []);

// ── Persistance (heist_progress : préparations historiques + état de planification JSON, migration 0011) ──
async function load(leader: number, heistId: string): Promise<HeistProgress> {
  const r = await db.single<{ preps_done: string; setup: string | object | null; cooldown_until: string | Date | null }>(
    'SELECT preps_done, setup, cooldown_until FROM heist_progress WHERE leader_character = ? AND heist_id = ?', [leader, heistId]);
  if (!r) return EMPTY_PROGRESS;
  const until = r.cooldown_until ? (r.cooldown_until instanceof Date ? r.cooldown_until.getTime() : Date.parse(`${String(r.cooldown_until).replace(' ', 'T')}Z`)) : 0;
  const raw = r.setup !== null && r.setup !== undefined ? (typeof r.setup === 'string' ? JSON.parse(r.setup) : r.setup) : JSON.parse(String(r.preps_done));
  return { ...readProgress(raw), cooldownUntil: until };
}

async function save(leader: number, heistId: string, p: HeistProgress) {
  await db.update(`INSERT INTO heist_progress (leader_character, heist_id, preps_done, setup, cooldown_until) VALUES (?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE preps_done = VALUES(preps_done), setup = VALUES(setup), cooldown_until = VALUES(cooldown_until), updated_at = UTC_TIMESTAMP(3)`,
  [leader, heistId, JSON.stringify(p.prepsDone), JSON.stringify({ ...p, cooldownUntil: undefined }), p.cooldownUntil > 0 ? sqlTime(p.cooldownUntil) : null]);
}

function requireHideout(src: number) {
  const i = properties.insideOf(src);
  if (!i || i.def?.type !== 'hideout') throw new RpcError('NOT_IN_HIDEOUT');
  return i;
}

function heistOf(id: string): HeistDef {
  const h = heists().find((x) => x.id === id && x.enabled);
  if (!h) throw new RpcError('NOT_FOUND');
  return h;
}

async function names(ids: number[]): Promise<Map<number, string>> {
  if (ids.length === 0) return new Map();
  const rows = await db.query<{ id: number; first_name: string; last_name: string }>(
    `SELECT id, first_name, last_name FROM characters WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
  return new Map(rows.map((r) => [Number(r.id), `${r.first_name} ${r.last_name}`]));
}

// ── Téléphone (application « Braquages », D-125) : état de chaque braquage, sans être dans la planque ──
export async function phoneStatus(src: number, characterId: number, now: number) {
  const mdefs = new Map(missionDefs().map((m) => [m.id, m]));
  const out = [];
  for (const h of heists()) {
    const p = await load(characterId, h.id);
    const target = h.targets.find((t) => t.id === p.target) ?? null;
    const relevant = h.preps.filter((x) => x.approaches.length === 0 || (p.approach !== null && x.approaches.includes(p.approach)));
    const approach = approachOf(h, p.approach);
    const remaining = remainingPreps(h, p);
    const cooldown = Math.max(0, Math.ceil((p.cooldownUntil - now) / 1000));
    const next = cooldown > 0 ? 'En recharge' : !p.started ? 'Mise en place à payer au tableau de la planque'
      : needsScope(h) && !p.scoped ? `Repérage : ${mdefs.get(h.scope)?.label ?? h.scope}` : !approach ? 'Choisir une approche au tableau'
      : remaining.length > 0 ? `Préparation : ${mdefs.get(remaining[0])?.label ?? remaining[0]}` : 'Prêt pour la finale';
    out.push({ id: h.id, label: h.label, location: h.location, started: p.started, scoped: p.scoped || !needsScope(h),
      approach: p.approach, target: target ? { label: target.label, value: target.value } : null, cooldownSeconds: cooldown, next,
      preps: relevant.map((x) => ({ label: mdefs.get(x.missionId)?.label ?? x.missionId, required: x.required, done: p.prepsDone.includes(x.missionId) })),
      ready: !!approach && remaining.length === 0 && (p.scoped || !needsScope(h)) && cooldown === 0 });
  }
  const hideouts = (await properties.mine(characterId)).filter((o) => o.type === 'hideout' && o.entrance).map((o) => ({ label: o.label, entrance: o.entrance }));
  void src;
  const ctx = await loadMemberContext(characterId);
  return { heists: out, hideouts, surveillance: { me: await surveillance.heatOf('PLAYER', characterId), crew: ctx ? await surveillance.heatOf('CREW', ctx.crewId) : null } };
}

// ── Mode test staff (/braquagesolo, permission tools.heistbypass) ──────────────
// Ignore le nombre de joueurs minimum, le niveau requis et la recharge pour CE joueur (préparations toujours exigées).
// Mémorisé par COMPTE dans le stockage clé-valeur du serveur (survit aux reconnexions et aux redémarrages).
const kvpKey = (src: number) => { const acc = sessions.get(src)?.accountId; return acc ? `fw:heistbypass:${acc}` : null; };
export function toggleBypass(src: number): boolean {
  const k = kvpKey(src);
  if (!k) return false;
  const on = GetResourceKvpInt(k) !== 1;
  SetResourceKvpInt(k, on ? 1 : 0);
  audit({ actorType: 'ADMIN', actorId: sessions.get(src)?.accountId ?? null, action: 'heist.bypass', targetType: 'PLAYER', targetId: src, details: { on } });
  return on;
}
const bypassing = (src: number) => { const k = kvpKey(src); return !!k && GetResourceKvpInt(k) === 1 && staff.has(src, 'tools.heistbypass'); };

// ── Tableau ──────────────────────────────────────────────────────────────────

export async function board(src: number, characterId: number, now: number) {
  requireHideout(src);
  const mdefs = new Map(missionDefs().map((m) => [m.id, m]));
  const mission = (id: string) => {
    const m = mdefs.get(id);
    return { id, label: m?.label ?? id, description: m?.description ?? '', reward: m?.reward ?? 0, minutes: m?.timeLimitMinutes ?? 0, steps: m?.steps?.length ?? 0, exists: !!m,
      hostile: (m?.steps ?? []).some((s) => s.type === 'eliminate'),
      // Pour la photo du tableau : lieu de la première étape (ou du véhicule à voler) ; objectifs du dossier.
      position: (() => { const f = m?.steps?.[0]; const p = f?.type === 'vehicle' && f.vehicleSpawn ? f.vehicleSpawn : f?.position; return p ? { x: p.x, y: p.y } : null; })(),
      objectives: (m?.steps ?? []).map((s) => s.label).slice(0, 10) };
  };
  const crew = missions.nearbyCrew(src, sessions.get(src)?.crewId ?? null);
  const crewNames = await names(crew);
  const level = await progression.levelOf(characterId);
  const out = [];
  for (const h of heists()) {
    const p = await load(characterId, h.id);
    const target = h.targets.find((t) => t.id === p.target) ?? null;
    out.push({
      id: h.id, label: h.label, location: h.location, description: h.description, minPlayers: h.minPlayers, minLevel: h.minLevel ?? 0,
      setupCost: h.setupCost, leaderMinCut: h.leaderMinCut, feesPercent: h.feesPercent, eliteMinutes: h.eliteMinutes, eliteBonus: h.eliteBonus,
      cooldownSeconds: Math.max(0, Math.ceil((p.cooldownUntil - now) / 1000)),
      started: p.started, scoped: p.scoped || !needsScope(h), approach: p.approach,
      target: target ? { label: target.label, value: target.value } : null,
      targets: h.targets.map((t) => ({ label: t.label })),
      scope: h.scope ? { ...mission(h.scope), done: p.scoped } : null,
      preps: h.preps.map((x) => ({ ...mission(x.missionId), required: x.required, approaches: x.approaches, bonus: x.bonus, bonusValue: x.bonusValue,
        note: x.description, done: p.prepsDone.includes(x.missionId) })),
      approaches: APPROACHES.map((a) => {
        const d = h.approaches.find((x) => x.id === a.value);
        return { id: a.value, label: a.label, available: !!d?.enabled, description: d?.description ?? '', finale: d ? mission(d.finale) : null };
      }),
      remaining: remainingPreps(h, p),
      modifiers: finaleModifiers(h, p),
    });
  }
  return { heists: out.map((x) => bypassing(src) ? { ...x, cooldownSeconds: 0, minPlayers: 1, minLevel: 0 } : x), level, bypass: bypassing(src), crew: crew.map((id) => ({ id, name: crewNames.get(id) ?? `#${id}`, leader: id === characterId })),
    defaultCuts: defaultCuts(crew, characterId, 15) };
}

/** Mise en place : coût payé sur la banque du meneur (puits), une fois par planification. */
export async function setup(src: number, characterId: number, heistId: string, requestId: string, now: number) {
  requireHideout(src);
  const h = heistOf(heistId);
  const free = bypassing(src);
  if (!free && (h.minLevel ?? 0) > 0 && (await progression.levelOf(characterId)) < (h.minLevel ?? 0)) throw new RpcError('LEVEL_TOO_LOW');
  const stored = await load(characterId, h.id);
  const p = free ? { ...stored, cooldownUntil: 0 } : stored;
  const err = canStart(h, p, now);
  if (err) throw new RpcError(err);
  if (h.setupCost > 0) {
    const acc = await ledger.ensureAccount('PLAYER', characterId, 'bank');
    const r = await ledger.post({ idempotencyKey: `heist.setup:${characterId}:${requestId}`, reason: 'heist.setup', origin: 'fw-core:heists', actorCharacterId: characterId,
      postings: [{ accountId: acc, amount: -h.setupCost }, { accountId: await ledger.systemAccount('SINK'), amount: h.setupCost }], metadata: { heistId } });
    if (!r.ok) throw new RpcError(r.error === 'DB_ERROR' ? 'INTERNAL_ERROR' : r.error);
    money.pushBalances(characterId);
  }
  await save(characterId, h.id, { ...p, started: true });
  audit({ actorType: 'PLAYER', actorId: characterId, action: 'heist.setup', targetType: 'HEIST', targetId: h.id, details: { cost: h.setupCost } });
  return { ok: true };
}

/** Choix de l'approche (modifiable tant que la finale n'est pas faite). */
export async function chooseApproach(src: number, characterId: number, heistId: string, approach: Approach) {
  requireHideout(src);
  const h = heistOf(heistId);
  const p = await load(characterId, h.id);
  const err = canChooseApproach(h, p, approach);
  if (err) throw new RpcError(err);
  await save(characterId, h.id, { ...p, approach });
  return { approach, remaining: remainingPreps(h, { ...p, approach }) };
}

// Finales en cours : parts et valeur de la cible figées au lancement.
const finales = new Map<string, { heistId: string; leader: number; cuts: Record<string, number>; targetValue: number; targetLabel: string }>();

/** Lancer le repérage, une préparation ou la finale : le groupe présent dans la planque sort, puis la mission démarre. */
export async function launch(src: number, characterId: number, heistId: string, missionId: string, now: number, cuts?: Record<string, number>) {
  const i = requireHideout(src);
  const h = heistOf(heistId);
  const free = bypassing(src);
  if (!free && (h.minLevel ?? 0) > 0 && (await progression.levelOf(characterId)) < (h.minLevel ?? 0)) throw new RpcError('LEVEL_TOO_LOW');
  const crew = missions.nearbyCrew(src, sessions.get(src)?.crewId ?? null);
  const stored = await load(characterId, h.id);
  const p = free ? { ...stored, cooldownUntil: 0 } : stored;
  const err = canLaunch(h, p, missionId, free ? Math.max(crew.length, h.minPlayers) : crew.length, now);
  if (free) audit({ actorType: 'ADMIN', actorId: sessions.get(src)?.accountId ?? null, action: 'heist.bypass.launch', targetType: 'HEIST', targetId: h.id, details: { missionId, players: crew.length } });
  if (err) throw new RpcError(err);
  const finale = isFinale(h, missionId);
  if (finale && cuts && !validateCuts(cuts, crew, characterId, h.leaderMinCut)) throw new RpcError('INVALID_CUTS');
  // Tout le monde dans la planque ressort devant la porte (même instance → monde partagé), meneur compris.
  for (const o of properties.occupants(i.ownedId)) properties.exit(o, true);
  const r = await missions.startMission(src, characterId, missionId, now, true, finale ? finaleModifiers(h, p) : undefined);
  if (finale) {
    const t = h.targets.find((x) => x.id === p.target) ?? h.targets[0];
    finales.set(r.runId, { heistId: h.id, leader: characterId, cuts: cuts ?? {}, targetValue: t?.value ?? 0, targetLabel: t?.label ?? '' });
  }
  audit({ actorType: 'PLAYER', actorId: characterId, action: 'heist.launch', targetType: 'HEIST', targetId: h.id, details: { missionId, runId: r.runId, approach: p.approach, cuts } });
  return r;
}

// ── Branchements ─────────────────────────────────────────────────────────────

export function start() {
  // Paiement des finales : cible + butin − frais, parts du meneur (sinon parts par défaut), prime élite.
  missions.setPayoutHandler(async (run, _d, now) => {
    const f = finales.get(run.runId);
    if (!f) return null;
    finales.delete(run.runId);
    const h = heists().find((x) => x.id === f.heistId);
    if (!h) return null;
    const cuts = validateCuts(f.cuts, run.participants, run.leader, h.leaderMinCut) ?? defaultCuts(run.participants, run.leader, h.leaderMinCut);
    const r = finalePayout(h, f.targetValue, run.loot, cuts, run.participants, run.leader, now - run.startedAt);
    const payouts: Record<string, number> = {};
    for (const [c, amount] of r.players) {
      if (amount <= 0) continue;
      const res = await money.reward(c, amount, 'heist_finale', `mission:${run.runId}:${c}`, 'fw-core:heists');
      if (res.ok) payouts[c] = amount; else log.error('heist payout failed', { runId: run.runId, character: c, error: res.error });
    }
    const n = await names(run.participants);
    const summary = { label: h.label, target: f.targetLabel, targetValue: f.targetValue, loot: run.loot, gross: r.gross, fees: r.fees, feesPercent: h.feesPercent,
      elite: r.elite, eliteBonus: h.eliteBonus, minutes: Math.round((now - run.startedAt) / 60_000),
      players: run.participants.map((c) => ({ name: n.get(c) ?? `#${c}`, cut: cuts[c] ?? 0, amount: payouts[c] ?? 0, leader: c === run.leader })) };
    for (const c of run.participants) { const s = sessions.srcOf(c); if (s !== null) emitNet('fw:heist:summary', s, summary); }
    audit({ actorType: 'SYSTEM', action: 'heist.payout', targetType: 'HEIST', targetId: h.id, details: { runId: run.runId, gross: r.gross, fees: r.fees, elite: r.elite, payouts } });
    return { total: r.gross, payouts };
  });
  missions.onFinish(async (run, status) => {
    if (status !== 'success') { finales.delete(run.runId); return; }
    for (const h of heistsOfMission(heists(), run.missionId)) {
      const before = await load(run.leader, h.id);
      const next = recordSuccess(h, before, run.missionId, Date.now(), Math.random());
      if (next === before) continue;
      await save(run.leader, h.id, next);
      const src = sessions.srcOf(run.leader);
      const finale = isFinale(h, run.missionId);
      const scoped = !before.scoped && next.scoped;
      const target = h.targets.find((t) => t.id === next.target);
      if (src !== null) emitNet('fw:notify', src, { kind: 'crew', key: finale ? 'heist.done' : scoped ? 'heist.scoped' : 'heist.prep', label: h.label,
        left: finale ? 0 : remainingPreps(h, next).length, target: target?.label ?? '', value: target?.value ?? 0, needApproach: !approachOf(h, next.approach) });
      audit({ actorType: 'SYSTEM', action: finale ? 'heist.finale' : scoped ? 'heist.scope' : 'heist.prep', targetType: 'HEIST', targetId: h.id, details: { leader: run.leader, missionId: run.missionId, target: next.target } });
      log.info('heist progress', { heist: h.id, leader: run.leader, mission: run.missionId });
    }
  });
}

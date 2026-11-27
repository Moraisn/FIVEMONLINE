// Missions de contact (Phase 4, moteur v0). Définitions : module de config « missions » (Gestion).
// Serveur autoritatif : positions serveur, horloge serveur, mort détectée côté serveur (santé de l'entité),
// récompense calculée à la fin (décroissance de répétition), payée via le registre avec une clé par bénéficiaire.
// Instance privée optionnelle (routing bucket dédié). Historique : table mission_runs.
// STATUT : compilé, non exécuté sur FXServer.
import { db, sqlTime } from '../core/db.ts';
import { RpcError } from '../core/rpc.ts';
import { logger } from '../core/log.ts';
import { ulid } from '@domain/util/ulid.ts';
import {
  MISSION_RULES, arrive, distance, eliminateProgress, enemyCountOf, failureReason, interactBegin, interactFinish, rewardBase, splitMissionReward, start,
  type MissionDef, type MissionRun, type Vec3,
} from '@domain/missions/missions.ts';
import * as sessions from './sessions.ts';
import * as money from './money.ts';
import * as cfg from './config.ts';
import * as wanted from './wanted.ts';
import { audit } from './audit.ts';

const log = logger('missions');
const runs = new Map<string, MissionRun>();          // runId → run
const byCharacter = new Map<number, string>();       // personnage → runId
const MISSION_BUCKET_BASE = 200_000;
let bucketSeq = 0;
const buckets = new Map<string, number>();

// ── PNJ hostiles (étapes « eliminate ») : créés par le serveur (OneSync), suivis par le serveur ──
const ENEMY_SPAWN_DISTANCE = 160;   // m : création quand un participant approche
interface Enemies { step: number; ents: number[] }
const enemies = new Map<string, Enemies>(); // runId → ennemis de l'étape en cours

function clearEnemies(runId: string) {
  const e = enemies.get(runId);
  enemies.delete(runId);
  for (const ent of e?.ents ?? []) if (DoesEntityExist(ent)) DeleteEntity(ent);
}

function spawnEnemies(run: MissionRun, s: MissionDef['steps'][number]) {
  const n = enemyCountOf(s);
  const model = GetHashKey(s.enemyModel || 'g_m_y_mexgoon_01');
  const weapon = GetHashKey(s.enemyWeapon || 'WEAPON_PISTOL');
  const ents: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.6;
    const r = Math.max(2, Math.min(s.radius, 25) * (0.35 + Math.random() * 0.55));
    const ent = CreatePed(4, model, s.position.x + Math.cos(a) * r, s.position.y + Math.sin(a) * r, s.position.z, Math.random() * 360, true, true);
    if (!ent) continue;
    SetEntityOrphanMode(ent, 2); // conservé même sans joueur propriétaire proche
    GiveWeaponToPed(ent, weapon, 250, false, true);
    if (s.enemyArmour) SetPedArmour(ent, Math.max(0, Math.min(100, s.enemyArmour)));
    // L'IA (groupe hostile, combat) est appliquée par le client propriétaire de l'entité (fw-missions).
    Entity(ent).state.set('fw:hostile', { runId: run.runId, accuracy: Math.max(0, Math.min(100, s.enemyAccuracy ?? 30)) }, true);
    ents.push(ent);
  }
  enemies.set(run.runId, { step: run.step, ents });
  log.info('mission enemies spawned', { runId: run.runId, count: ents.length });
}

/** Vivants = entités existantes avec de la vie (une entité disparue compte comme éliminée). */
function aliveEnemies(e: Enemies) {
  return e.ents.filter((ent) => DoesEntityExist(ent) && GetEntityHealth(ent) > 0).length;
}

async function tickEnemies(run: MissionRun, d: MissionDef, now: number) {
  const s = d.steps[run.step];
  const cur = enemies.get(run.runId);
  if (cur && cur.step !== run.step) clearEnemies(run.runId);
  if (!s || s.type !== 'eliminate') return;
  let e = enemies.get(run.runId);
  if (!e) {
    const near = run.participants.some((c) => {
      const src = sessions.srcOf(c);
      const p = src !== null ? sessions.serverPosition(src) : null;
      return !!p && distance(p, s.position) <= ENEMY_SPAWN_DISTANCE;
    });
    if (!near) return;
    spawnEnemies(run, s);
    e = enemies.get(run.runId)!;
    push(run);
    return;
  }
  const alive = aliveEnemies(e);
  if (alive !== (e as Enemies & { lastAlive?: number }).lastAlive) { (e as Enemies & { lastAlive?: number }).lastAlive = alive; push(run); }
  const r = eliminateProgress(run, d, e.ents.length, alive);
  if (r.ok && r.value.step !== run.step) {
    clearEnemies(run.runId);
    const leaderSrc = sessions.srcOf(run.leader);
    if (leaderSrc !== null) await afterStep(leaderSrc, run, r.value, d, now);
    else { runs.set(r.value.runId, r.value); if (r.value.status === 'success') await finish(r.value, 'success', null, now); else push(r.value); }
  }
}

function defs(): MissionDef[] {
  return cfg.get<{ list: MissionDef[] }>('missions').list ?? [];
}
function def(id: string): MissionDef {
  const d = defs().find((x) => x.id === id);
  if (!d) throw new RpcError('NOT_FOUND');
  return d;
}
function posOf(src: number): Vec3 {
  const p = sessions.serverPosition(src);
  if (!p) throw new RpcError('NO_POSITION');
  return p;
}

/** État envoyé aux participants (objectif courant, échéance). */
function push(run: MissionRun) {
  const d = defs().find((x) => x.id === run.missionId);
  if (!d) return;
  const step = d.steps[run.step];
  const payload = {
    runId: run.runId, missionId: run.missionId, label: d.label, stepIndex: run.step, stepCount: d.steps.length,
    step: step ? { type: step.type, label: step.label, position: step.position, radius: step.radius, interactSeconds: step.interactSeconds } : null,
    endsAt: run.startedAt + d.timeLimitMinutes * 60_000, carrier: run.carrier !== null ? sessions.srcOf(run.carrier) : null,
    enemies: (() => {
      const e = enemies.get(run.runId);
      if (!e || e.step !== run.step) return null;
      return { total: e.ents.length, alive: aliveEnemies(e), netIds: e.ents.filter((x) => DoesEntityExist(x)).map((x) => NetworkGetNetworkIdFromEntity(x)) };
    })(),
  };
  for (const c of run.participants) {
    const src = sessions.srcOf(c);
    if (src !== null) emitNet('fw:mission:update', src, payload);
  }
}

async function finish(run: MissionRun, status: 'success' | 'failed' | 'abandoned', reason: string | null, now: number) {
  runs.delete(run.runId);
  clearEnemies(run.runId);
  const d = defs().find((x) => x.id === run.missionId);
  let total = 0;
  const payouts: Record<string, number> = {};
  if (status === 'success' && d) {
    const recent = await db.scalar<number>(
      "SELECT COUNT(*) FROM mission_runs WHERE leader_character = ? AND mission_id = ? AND status = 'success' AND ended_at > ?",
      [run.leader, run.missionId, sqlTime(now - MISSION_RULES.repeatWindowMs)]);
    total = rewardBase(d, recent ?? 0);
    const split = splitMissionReward(total, d.crewShare, run.crewId !== null, run.participants, run.leader);
    // Paiements idempotents : rejouer la fin d'un run ne crédite jamais deux fois (clé = run + bénéficiaire).
    for (const [character, amount] of split.players) {
      if (amount <= 0) continue;
      const r = await money.reward(character, amount, 'mission_reward', `mission:${run.runId}:${character}`, 'fw-core:missions');
      if (r.ok) payouts[character] = amount; else log.error('mission payout failed', { runId: run.runId, character, error: r.error });
    }
    if (split.crew > 0 && run.crewId !== null) {
      const r = await money.rewardCrew(run.crewId, split.crew, 'mission_crew_share', `mission:${run.runId}:crew`, 'fw-core:missions');
      if (r.ok) payouts.crew = split.crew; else log.error('mission crew payout failed', { runId: run.runId, error: r.ok ? '' : r.error });
    }
  }
  await db.update('UPDATE mission_runs SET status = ?, fail_reason = ?, reward_total = ?, ended_at = ? WHERE id = ?',
    [status, reason, status === 'success' ? total : null, sqlTime(now), run.runId]);
  for (const fn of finishListeners) {
    try { await fn(run, status); } catch (e) { log.error('finish listener failed', { runId: run.runId, err: String(e) }); }
  }
  audit({ actorType: 'SYSTEM', action: `mission.${status}`, targetType: 'MISSION_RUN', targetId: run.runId, details: { missionId: run.missionId, reason, total, payouts } });
  const bucket = buckets.get(run.runId);
  buckets.delete(run.runId);
  for (const c of run.participants) {
    byCharacter.delete(c);
    const src = sessions.srcOf(c);
    if (src === null) continue;
    if (bucket !== undefined) SetPlayerRoutingBucket(String(src), 0);
    emitNet('fw:mission:end', src, { runId: run.runId, status, reason, reward: payouts[c] ?? 0, crewShare: payouts.crew ?? 0 });
  }
}

// ── Routes ───────────────────────────────────────────────────────────────────

type FinishListener = (run: MissionRun, status: 'success' | 'failed' | 'abandoned') => void | Promise<void>;
const finishListeners: FinishListener[] = [];
/** Fin d'un run (gros braquages : progression des préparations). */
export function onFinish(fn: FinishListener) { finishListeners.push(fn); }

/** Participants potentiels autour du meneur (meneur + crew proche sans mission). */
export function countNearbyCrew(src: number, crewId: number | null): number {
  const p = sessions.serverPosition(src);
  if (!p || crewId === null) return 1;
  let n = 1;
  for (const s of sessions.all()) {
    if (s.src === src || s.crewId !== crewId || !s.characterId || byCharacter.has(s.characterId)) continue;
    const q = sessions.serverPosition(s.src);
    if (q && distance(p, q) <= MISSION_RULES.joinRadius) n++;
  }
  return n;
}

export async function startMission(src: number, characterId: number, missionId: string, now: number, fromBoard = false) {
  const base = def(missionId);
  // Missions de braquage : jamais depuis un contact ; depuis le tableau, le meneur n'a pas à être au contact.
  if (base.heistOnly && !fromBoard) throw new RpcError('HEIST_ONLY');
  if (base.board && base.board !== 'contact' && !fromBoard) throw new RpcError('BOARD_ONLY');
  const d = fromBoard ? { ...base, contact: posOf(src) } : base;
  const session = sessions.get(src);
  const crewId = session?.crewId ?? null;
  const leaderPos = posOf(src);
  // Recharge : dernière fin (réussie ou non) de cette mission par ce meneur.
  const last = await db.single<{ ended_at: string }>(
    'SELECT ended_at FROM mission_runs WHERE leader_character = ? AND mission_id = ? AND ended_at IS NOT NULL ORDER BY ended_at DESC LIMIT 1', [characterId, missionId]);
  const cooldownUntil = last ? Date.parse(`${last.ended_at}Z`) + d.cooldownMinutes * 60_000 : 0;
  const mates: number[] = [];
  if (crewId !== null) {
    for (const s of sessions.all()) {
      if (s.crewId !== crewId || !s.characterId || byCharacter.has(s.characterId)) continue;
      const p = sessions.serverPosition(s.src);
      if (p && distance(p, leaderPos) <= MISSION_RULES.joinRadius) mates.push(s.characterId);
    }
  }
  const r = start({ def: d, runId: ulid(now), leader: characterId, leaderPos, crewId, nearbyCrewMates: mates, leaderBusy: byCharacter.has(characterId), cooldownUntil, now });
  if (!r.ok) throw new RpcError(r.error);
  const run = r.value;
  await db.insert('INSERT INTO mission_runs (id, mission_id, leader_character, crew_id, participants, started_at) VALUES (?, ?, ?, ?, ?, ?)',
    [run.runId, run.missionId, run.leader, run.crewId, JSON.stringify(run.participants), sqlTime(now)]);
  runs.set(run.runId, run);
  for (const c of run.participants) byCharacter.set(c, run.runId);
  if (d.instanced) {
    const bucket = MISSION_BUCKET_BASE + (++bucketSeq % 50_000);
    buckets.set(run.runId, bucket);
    for (const c of run.participants) {
      const s = sessions.srcOf(c);
      if (s !== null) SetPlayerRoutingBucket(String(s), bucket);
    }
  }
  audit({ actorType: 'PLAYER', actorId: characterId, action: 'mission.started', targetType: 'MISSION_RUN', targetId: run.runId, details: { missionId, participants: run.participants } });
  push(run);
  return { runId: run.runId, participants: run.participants.length };
}

function runOf(characterId: number, runId: string): { run: MissionRun; d: MissionDef } {
  const run = runs.get(runId);
  if (!run || byCharacter.get(characterId) !== runId) throw new RpcError('NOT_ACTIVE');
  return { run, d: def(run.missionId) };
}

async function afterStep(src: number, prev: MissionRun, next: MissionRun, d: MissionDef, now: number) {
  runs.set(next.runId, next);
  const done = d.steps[prev.step];
  if (done) wanted.raise(src, done.wantedLevel);
  if (next.status === 'success') await finish(next, 'success', null, now);
  else push(next);
}

export async function stepArrive(src: number, characterId: number, runId: string, now: number) {
  const { run, d } = runOf(characterId, runId);
  const r = arrive(run, d, characterId, posOf(src));
  if (!r.ok) throw new RpcError(r.error);
  await afterStep(src, run, r.value, d, now);
  return { step: r.value.step };
}

export function stepInteractBegin(src: number, characterId: number, runId: string, now: number) {
  const { run, d } = runOf(characterId, runId);
  const r = interactBegin(run, d, characterId, posOf(src), now);
  if (!r.ok) throw new RpcError(r.error);
  runs.set(runId, r.value);
  return { seconds: d.steps[run.step].interactSeconds };
}

export async function stepInteractFinish(src: number, characterId: number, runId: string, now: number) {
  const { run, d } = runOf(characterId, runId);
  const r = interactFinish(run, d, characterId, posOf(src), now);
  if (!r.ok) throw new RpcError(r.error);
  await afterStep(src, run, r.value, d, now);
  return { step: r.value.step };
}

export async function abandon(characterId: number, runId: string, now: number) {
  const { run } = runOf(characterId, runId);
  if (run.leader !== characterId) throw new RpcError('NOT_LEADER');
  await finish(run, 'abandoned', 'LEADER_ABANDONED', now);
  return { ok: true };
}

/** Surveillance (planificateur) : délai, porteur mort (marchandise perdue), participants partis. */
export async function tick(now: number) {
  for (const run of [...runs.values()]) {
    const d = defs().find((x) => x.id === run.missionId);
    if (!d) { await finish(run, 'failed', 'MISSION_REMOVED', now); continue; }
    const online: number[] = [];
    const dead: number[] = [];
    for (const c of run.participants) {
      const src = sessions.srcOf(c);
      if (src === null) continue;
      online.push(c);
      const ped = GetPlayerPed(String(src));
      if (ped && GetEntityHealth(ped) <= 0) dead.push(c);
    }
    const reason = failureReason(run, d, now, dead, online);
    if (reason) { await finish(run, 'failed', reason, now).catch((e) => log.error('finish failed', String(e))); continue; }
    await tickEnemies(run, d, now).catch((e) => log.error('enemies tick failed', String(e)));
  }
}

/** Arrestation : la mission du joueur échoue (marchandise saisie, D-013). */
export async function failForArrest(characterId: number, now: number) {
  const runId = byCharacter.get(characterId);
  const run = runId ? runs.get(runId) : undefined;
  if (run) await finish(run, 'failed', 'ARRESTED', now);
}

/** Déconnexion : le joueur quitte sa mission (les autres continuent ; échec si plus personne). */
export function forgetCharacter(characterId: number) {
  byCharacter.delete(characterId);
}

/** Au démarrage : les runs restés « active » (crash) sont clos en échec, sans paiement. */
export async function recoverAfterBoot() {
  await db.update("UPDATE mission_runs SET status = 'failed', fail_reason = 'SERVER_RESTART', ended_at = UTC_TIMESTAMP(3) WHERE status = 'active'");
}

export function myRun(characterId: number) {
  const runId = byCharacter.get(characterId);
  const run = runId ? runs.get(runId) : undefined;
  if (run) push(run);
  return run ? { runId: run.runId } : null;
}

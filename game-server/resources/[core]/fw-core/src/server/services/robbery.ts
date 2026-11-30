// Braquages en jeu (Phase 4, premier contenu). Lieux = module de config « robberies » (Gestion).
// Serveur autoritatif : positions lues côté serveur (OneSync), durées mesurées par l'horloge serveur,
// butin tiré au démarrage, payé en liquide via le registre (clé d'idempotence par point fouillé).
// État diffusé aux clients : GlobalState `fw:robbery:<lieu>` = { active, cooldownUntil, looted[] } (affichage seulement).
// STATUT : compilé, non exécuté sur FXServer.
import { randomInt } from 'node:crypto';
import { RpcError } from '../core/rpc.ts';
import { logger } from '../core/log.ts';
import * as progression from './progression.ts';
import * as surveillance from './surveillance.ts';
import { ulid } from '@domain/util/ulid.ts';
import {
  RULES, beginLoot, cooldownAfter, distance, finishLoot, shouldAbort, start as startRun,
  type RobberyRun, type RobberySite, type Vec3,
} from '@domain/robbery/robbery.ts';
import * as sessions from './sessions.ts';
import * as money from './money.ts';
import * as cfg from './config.ts';
import { audit } from './audit.ts';
import * as wanted from './wanted.ts';

const log = logger('robbery');
const runs = new Map<string, RobberyRun>();       // lieu → braquage en cours
const cooldowns = new Map<string, number>();      // lieu → fin de recharge (ms). Perdu au redémarrage (K-030).

function sites(): RobberySite[] {
  return (cfg.get<{ sites: RobberySite[] }>('robberies').sites ?? []);
}
function site(id: string): RobberySite {
  const s = sites().find((x) => x.id === id);
  if (!s) throw new RpcError('NOT_FOUND');
  return s;
}
function pos(src: number): Vec3 {
  const p = sessions.serverPosition(src);
  if (!p) throw new RpcError('NO_POSITION');
  return p;
}
function broadcast(siteId: string) {
  const run = runs.get(siteId);
  GlobalState.set(`fw:robbery:${siteId}`, {
    active: !!run, leader: run ? sessions.srcOf(run.leader) : null,
    looted: run ? run.points.map((p) => p.looted) : [], cooldownUntil: cooldowns.get(siteId) ?? 0,
  }, true);
}

const raiseWanted = wanted.raise;

function playersNear(center: Vec3, radius: number): number[] {
  const out: number[] = [];
  for (const s of sessions.all()) {
    if (!s.characterId) continue;
    const p = sessions.serverPosition(s.src);
    if (p && distance(p, center) <= radius) out.push(s.src);
  }
  return out;
}

function end(siteId: string, reason: string, now: number) {
  const run = runs.get(siteId);
  if (!run) return;
  runs.delete(siteId);
  const s = sites().find((x) => x.id === siteId);
  if (s) cooldowns.set(siteId, cooldownAfter(s, now));
  audit({ actorType: 'SYSTEM', action: `robbery.${reason === 'DONE' ? 'completed' : 'aborted'}`, targetType: 'ROBBERY', targetId: run.runId, details: { siteId, reason, total: run.total } });
  const leader = sessions.srcOf(run.leader);
  if (leader !== null && reason !== 'DONE') emitNet('fw:notify', leader, { kind: 'police', key: 'robbery.aborted', reason });
  broadcast(siteId);
}

// ── Routes ───────────────────────────────────────────────────────────────────

export function startRobbery(src: number, characterId: number, siteId: string, now: number) {
  const s = site(siteId);
  const p = pos(src);
  const r = startRun({
    site: s, actorCharacterId: characterId, actorPos: p,
    playersNearby: playersNear(s.clerk, RULES.areaRadius).length,
    activeRun: runs.get(siteId) ?? null, cooldownUntil: cooldowns.get(siteId) ?? 0,
    now, rng: randomInt(0, 1_000_000_000) / 1_000_000_000, runId: ulid(now),
  });
  if (!r.ok) throw new RpcError(r.error);
  runs.set(siteId, r.value);
  raiseWanted(src, s.wantedLevel);
  audit({ actorType: 'PLAYER', actorId: characterId, action: 'robbery.started', targetType: 'ROBBERY', targetId: r.value.runId, details: { siteId, total: r.value.total } });
  broadcast(siteId);
  return { runId: r.value.runId, points: r.value.points.map((x) => ({ kind: x.kind, pos: x.pos })), lootSeconds: s.durationSeconds };
}

export function lootBegin(src: number, characterId: number, siteId: string, point: number, now: number) {
  const run = runs.get(siteId);
  if (!run) throw new RpcError('NOT_ACTIVE');
  const r = beginLoot(run, point, characterId, pos(src), now);
  if (!r.ok) throw new RpcError(r.error);
  runs.set(siteId, r.value);
  return { lootSeconds: site(siteId).durationSeconds };
}

export async function lootFinish(src: number, characterId: number, siteId: string, point: number, now: number) {
  const run = runs.get(siteId);
  if (!run) throw new RpcError('NOT_ACTIVE');
  const s = site(siteId);
  const r = finishLoot(run, s, point, characterId, pos(src), now);
  if (!r.ok) throw new RpcError(r.error);
  runs.set(siteId, r.value.run);
  const paid = await money.rewardCash(characterId, r.value.reward, 'robbery_loot', `robbery:${run.runId}:${point}`, 'fw-core:robbery');
  if (!paid.ok) {
    log.error('robbery payout failed', { runId: run.runId, point, error: paid.error });
    throw new RpcError('INTERNAL_ERROR');
  }
  raiseWanted(src, s.wantedLevel);
  if (r.value.done) { end(siteId, 'DONE', now); void progression.robberyDone(characterId).catch(() => undefined); void surveillance.onRobbery(characterId); } else broadcast(siteId);
  return { reward: r.value.reward, done: r.value.done };
}

/** Surveillance : abandon si plus personne n'est sur place ou délai dépassé (appelé par le planificateur). */
export function tick(now: number) {
  for (const [siteId, run] of runs) {
    const s = sites().find((x) => x.id === siteId);
    if (!s) { end(siteId, 'SITE_REMOVED', now); continue; }
    const positions: Vec3[] = [];
    for (const src of playersNear(s.clerk, RULES.areaRadius * 2)) {
      const p = sessions.serverPosition(src);
      if (p) positions.push(p);
    }
    const reason = shouldAbort(run, s, positions, now);
    if (reason) end(siteId, reason, now);
  }
}

/** Nouvelle configuration : publie l'état de chaque lieu (marqueurs côté client). */
export function publishAll() {
  for (const s of sites()) broadcast(s.id);
}

cfg.onChange('robberies', () => publishAll());

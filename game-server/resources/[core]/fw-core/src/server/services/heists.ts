// Gros braquages (D-120) : tableau dans une planque possédée → préparations puis finale (missions du moteur de
// missions, option « braquage uniquement »). Progression par meneur (heist_progress), mise à jour à la réussite
// d'une mission. La finale réussie remet à zéro et ouvre la recharge. STATUT : compilé, non exécuté avec un client.
import { db, sqlTime } from '../core/db.ts';
import { RpcError } from '../core/rpc.ts';
import { logger } from '../core/log.ts';
import * as sessions from './sessions.ts';
import * as cfg from './config.ts';
import * as properties from './properties.ts';
import * as missions from './missions.ts';
import { audit } from './audit.ts';
import * as progression from './progression.ts';
import { EMPTY_PROGRESS, canLaunch, heistsOfMission, recordSuccess, remainingPreps, type HeistDef, type HeistProgress } from '@domain/missions/heists.ts';

const log = logger('heists');
const heists = () => (cfg.get<{ list: HeistDef[] }>('heists').list ?? []);
const missionDefs = () => (cfg.get<{ list: { id: string; label: string; description: string; reward: number }[] }>('missions').list ?? []);

async function load(leader: number, heistId: string): Promise<HeistProgress> {
  const r = await db.single<{ preps_done: string; cooldown_until: string | Date | null }>(
    'SELECT preps_done, cooldown_until FROM heist_progress WHERE leader_character = ? AND heist_id = ?', [leader, heistId]);
  if (!r) return EMPTY_PROGRESS;
  const until = r.cooldown_until ? (r.cooldown_until instanceof Date ? r.cooldown_until.getTime() : Date.parse(`${String(r.cooldown_until).replace(' ', 'T')}Z`)) : 0;
  return { prepsDone: JSON.parse(r.preps_done) as string[], cooldownUntil: until };
}

async function save(leader: number, heistId: string, p: HeistProgress) {
  await db.update(`INSERT INTO heist_progress (leader_character, heist_id, preps_done, cooldown_until) VALUES (?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE preps_done = VALUES(preps_done), cooldown_until = VALUES(cooldown_until), updated_at = UTC_TIMESTAMP(3)`,
  [leader, heistId, JSON.stringify(p.prepsDone), p.cooldownUntil > 0 ? sqlTime(p.cooldownUntil) : null]);
}

function requireHideout(src: number) {
  const i = properties.insideOf(src);
  if (!i || i.def?.type !== 'hideout') throw new RpcError('NOT_IN_HIDEOUT');
  return i;
}

/** Tableau : braquages, préparations faites / restantes, finale disponible, recharge. */
export async function board(src: number, characterId: number, now: number) {
  requireHideout(src);
  const mdefs = new Map(missionDefs().map((m) => [m.id, m]));
  const out = [];
  for (const h of heists().filter((x) => x.enabled)) {
    const p = await load(characterId, h.id);
    const remaining = remainingPreps(h, p);
    out.push({
      id: h.id, label: h.label, description: h.description, minPlayers: h.minPlayers, minLevel: h.minLevel ?? 0,
      cooldownSeconds: Math.max(0, Math.ceil((p.cooldownUntil - now) / 1000)),
      preps: h.preps.map((m) => ({ id: m, label: mdefs.get(m)?.label ?? m, done: p.prepsDone.includes(m), exists: mdefs.has(m) })),
      finale: { id: h.finale, label: mdefs.get(h.finale)?.label ?? h.finale, reward: mdefs.get(h.finale)?.reward ?? 0, ready: remaining.length === 0, exists: mdefs.has(h.finale) },
    });
  }
  return { heists: out, players: missions.countNearbyCrew(src, sessions.get(src)?.crewId ?? null) };
}

/** Lancer une préparation ou la finale : le groupe présent dans la planque sort, puis la mission démarre. */
export async function launch(src: number, characterId: number, heistId: string, missionId: string, now: number) {
  const i = requireHideout(src);
  const h = heists().find((x) => x.id === heistId);
  if (!h) throw new RpcError('NOT_FOUND');
  if ((h.minLevel ?? 0) > 0 && (await progression.levelOf(characterId)) < (h.minLevel ?? 0)) throw new RpcError('LEVEL_TOO_LOW');
  const players = missions.countNearbyCrew(src, sessions.get(src)?.crewId ?? null);
  const err = canLaunch(h, await load(characterId, h.id), missionId, players, now);
  if (err) throw new RpcError(err);
  // Tout le monde dans la planque ressort devant la porte (même instance → monde partagé), meneur compris.
  for (const o of properties.occupants(i.ownedId)) properties.exit(o, true);
  const r = await missions.startMission(src, characterId, missionId, now, true);
  audit({ actorType: 'PLAYER', actorId: characterId, action: 'heist.launch', targetType: 'HEIST', targetId: h.id, details: { missionId, runId: r.runId } });
  return r;
}

/** Réussite d'une mission : préparation cochée / finale → remise à zéro et recharge (pour le meneur). */
export function start() {
  missions.onFinish(async (run, status) => {
    if (status !== 'success') return;
    for (const h of heistsOfMission(heists(), run.missionId)) {
      const before = await load(run.leader, h.id);
      const next = recordSuccess(h, before, run.missionId, Date.now());
      if (next === before) continue;
      await save(run.leader, h.id, next);
      const src = sessions.srcOf(run.leader);
      const finale = run.missionId === h.finale;
      if (src !== null) emitNet('fw:notify', src, { kind: 'crew', key: finale ? 'heist.done' : 'heist.prep', label: h.label, left: finale ? 0 : remainingPreps(h, next).length });
      audit({ actorType: 'SYSTEM', action: finale ? 'heist.finale' : 'heist.prep', targetType: 'HEIST', targetId: h.id, details: { leader: run.leader, missionId: run.missionId } });
      log.info('heist progress', { heist: h.id, leader: run.leader, mission: run.missionId });
    }
  });
}

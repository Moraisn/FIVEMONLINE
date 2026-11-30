// Surveillance policière et descentes (GAME_DESIGN §6, D-129). Serveur autoritatif.
// - Surveillance 0–1000 par joueur et par crew (table police_heat), décroissance exponentielle calculée à la lecture.
//   Gains : étoiles reçues, policier tué, arrestation, braquage de magasin, préparation / finale de gros braquage ;
//   une part revient au crew du joueur.
// - Descentes : à intervalle régulier, chaque bien possédé dont le propriétaire (joueur ou crew) dépasse le seuil
//   peut subir une descente (chance réglable). Saisie de la CONTREBANDE du coffre, jamais plus de 30 % d'un stock,
//   jamais deux descentes sur le même bien en moins de 48 h. Occupants expulsés et recherchés ; surveillance réduite.
// STATUT : compilé, non exécuté avec un client.
import { db, sqlTime } from '../core/db.ts';
import { logger } from '../core/log.ts';
import * as sessions from './sessions.ts';
import * as cfg from './config.ts';
import * as police from './police.ts';
import * as properties from './properties.ts';
import * as inventory from './inventory.ts';
import * as missions from './missions.ts';
import { audit } from './audit.ts';
import { loadMemberContext } from './crews.ts';
import { addHeat, currentHeat, tierOf, type HeatConfig, type HeatTier } from '@domain/police/heat.ts';
import { raidRoll } from '@domain/police/raid.ts';
import { heistsOfMission, isFinale, normalizeHeist } from '@domain/missions/heists.ts';

const log = logger('surveillance');
type Subject = 'PLAYER' | 'CREW';
interface S {
  enabled: boolean; halfLifeHours: number; checks: number; investigation: number; interception: number; raid: number;
  perStar: number; killPolice: number; arrest: number; robbery: number; heistPrep: number; heistFinale: number; crewSharePercent: number;
  raidsEnabled: boolean; raidCheckMinutes: number; raidChancePercent: number; raidCooldownHours: number; seizePercent: number;
  seizeDrugs: boolean; seizeWeapons: boolean; seizeAmmo: boolean; raidRelief: number; raidWantedLevel: number;
}
const settings = () => cfg.get<S>('surveillance');
const heatCfg = (s: S): HeatConfig => ({ max: 1000, halfLifeMs: Math.max(1, Number(s.halfLifeHours) || 72) * 3_600_000, thresholds: { checks: s.checks, investigation: s.investigation, interception: s.interception, raid: s.raid } });

const TIER_LABEL: Record<HeatTier, string> = { none: 'Aucune', checks: 'Contrôles', investigation: 'Enquête', interception: 'Interceptions', raid: 'Descente possible' };

async function read(type: Subject, id: number) {
  const r = await db.single<{ heat: number; updated_at: string | Date }>('SELECT heat, updated_at FROM police_heat WHERE subject_type = ? AND subject_id = ?', [type, id]);
  if (!r) return { heat: 0, updatedAt: Date.now() };
  const at = r.updated_at instanceof Date ? r.updated_at.getTime() : Date.parse(`${String(r.updated_at).replace(' ', 'T')}Z`);
  return { heat: Number(r.heat), updatedAt: at };
}

/** Surveillance actuelle (décroissance appliquée) et palier. */
export async function heatOf(type: Subject, id: number) {
  const s = settings();
  const h = currentHeat(await read(type, id), Date.now(), heatCfg(s));
  return { heat: h, tier: tierOf(h, heatCfg(s)), label: TIER_LABEL[tierOf(h, heatCfg(s))] };
}

/** Ajoute (ou retire) de la surveillance ; journalise les changements de palier. */
export async function add(type: Subject, id: number, delta: number, reason: string) {
  const s = settings();
  if (!s.enabled || !delta) return;
  if (!Number.isFinite(delta)) { log.warn('invalid heat delta ignored', { type, id, delta: String(delta), reason }); return; }
  const hc = heatCfg(s);
  const now = Date.now();
  const before = await read(type, id);
  const next = addHeat(before, delta, now, hc);
  if (!Number.isFinite(next.heat)) { log.warn('invalid heat value ignored', { type, id, delta, before: before.heat, halfLifeMs: hc.halfLifeMs, reason }); return; }
  await db.update(`INSERT INTO police_heat (subject_type, subject_id, heat, updated_at) VALUES (?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE heat = VALUES(heat), updated_at = VALUES(updated_at)`, [type, id, next.heat, sqlTime(now)]);
  const t0 = tierOf(currentHeat(before, now, hc), hc), t1 = tierOf(next.heat, hc);
  if (t0 !== t1) audit({ actorType: 'SYSTEM', action: 'police.surveillance', targetType: type, targetId: id, details: { reason, from: t0, to: t1, heat: next.heat } });
}

/** Gain pour un personnage, avec la part de son crew. */
export async function addForCharacter(characterId: number, delta: number, reason: string) {
  const s = settings();
  if (!s.enabled || delta <= 0) return;
  await add('PLAYER', characterId, delta, reason);
  const ctx = await loadMemberContext(characterId);
  if (ctx) await add('CREW', ctx.crewId, Math.round(delta * s.crewSharePercent / 100), reason);
}

const bySrc = (src: number, delta: number, reason: string) => {
  const c = sessions.characterOf(src);
  if (c) addForCharacter(c, delta, reason).catch((e) => log.warn('heat failed', String(e)));
};
export const onArrest = (characterId: number) => addForCharacter(characterId, settings().arrest, 'arrest').catch(() => undefined);
export const onRobbery = (characterId: number) => addForCharacter(characterId, settings().robbery, 'robbery').catch(() => undefined);

// ── Descentes ────────────────────────────────────────────────────────────────

async function lastRaid(ownedId: number): Promise<number | null> {
  const r = await db.single<{ at: string | Date }>('SELECT at FROM police_raids WHERE property_id = ? ORDER BY at DESC LIMIT 1', [ownedId]);
  if (!r) return null;
  return r.at instanceof Date ? r.at.getTime() : Date.parse(`${String(r.at).replace(' ', 'T')}Z`);
}

function notifyOwners(type: Subject, ownerId: number, payload: Record<string, unknown>) {
  for (const sess of sessions.all()) {
    if (!sess.characterId) continue;
    if ((type === 'PLAYER' && sess.characterId === ownerId) || (type === 'CREW' && sess.crewId === ownerId)) emitNet('fw:notify', sess.src, payload);
  }
}

/** Exécute une descente sur un bien (aussi utilisable par le staff pour test). */
export async function raid(ownedId: number, reason = 'heat') {
  const s = settings();
  const info = await properties.stashInfo(ownedId);
  if (!info) return null;
  const types = new Set<string>([...(s.seizeDrugs ? ['drugs'] : []), ...(s.seizeWeapons ? ['weapon'] : []), ...(s.seizeAmmo ? ['ammo'] : [])]);
  const seized = await inventory.seizeStash(ownedId, info.maxWeight, types, s.seizePercent / 100);
  await db.insert('INSERT INTO police_raids (property_id, owner_type, owner_id, at, seized, reason) VALUES (?, ?, ?, UTC_TIMESTAMP(3), ?, ?)',
    [ownedId, info.ownerType, info.ownerId, JSON.stringify(seized), reason]);
  for (const src of properties.occupants(ownedId)) {
    properties.exit(src, true);
    police.raise(src, s.raidWantedLevel);
  }
  await add(info.ownerType, info.ownerId, -Math.abs(s.raidRelief), 'raid');
  const summary = seized.length ? seized.map((x) => `${x.count} × ${x.label}`).join(', ') : 'rien de compromettant';
  notifyOwners(info.ownerType, info.ownerId, { kind: 'police', key: 'police.raid', label: info.label, seized: summary });
  audit({ actorType: 'SYSTEM', action: 'police.raid', targetType: 'PROPERTY', targetId: ownedId, details: { owner: `${info.ownerType}:${info.ownerId}`, seized, reason } });
  log.info('raid', { ownedId, seized: seized.length });
  return { label: info.label, seized };
}

let lastCheck = 0;
async function raidCheck(now: number) {
  const s = settings();
  if (!s.enabled || !s.raidsEnabled || now - lastCheck < s.raidCheckMinutes * 60_000) return;
  lastCheck = now;
  const owned = await db.query<{ id: number; owner_type: Subject; owner_id: number }>('SELECT id, owner_type, owner_id FROM owned_properties');
  for (const o of owned) {
    const h = (await heatOf(o.owner_type, Number(o.owner_id))).heat;
    if (raidRoll(h, s.raid, s.raidChancePercent, await lastRaid(Number(o.id)), now, Math.random(), s.raidCooldownHours * 3_600_000)) {
      await raid(Number(o.id)).catch((e) => log.error('raid failed', { ownedId: o.id, err: String(e) }));
    }
  }
}

// ── Branchements ─────────────────────────────────────────────────────────────
export function start() {
  // Étoiles reçues (montée de niveau) et policier tué.
  police.onWantedRaised((src, from, to) => { const s = settings(); bySrc(src, s.perStar * Math.max(0, to - from), 'wanted'); });
  police.onOffense((src, key) => { if (key === 'kill_police') bySrc(src, settings().killPolice, 'kill_police'); });
  // Gros braquages : chaque participant.
  missions.onFinish(async (run, status) => {
    if (status !== 'success') return;
    const s = settings();
    const hs = heistsOfMission((cfg.get<{ list: Parameters<typeof normalizeHeist>[0][] }>('heists').list ?? []).map(normalizeHeist), run.missionId);
    if (hs.length === 0) return;
    const delta = hs.some((h) => isFinale(h, run.missionId)) ? s.heistFinale : s.heistPrep;
    for (const c of run.participants) await addForCharacter(c, delta, 'heist');
  });
  setInterval(() => { void raidCheck(Date.now()).catch((e) => log.error('raid check failed', String(e))); }, 60_000);
}

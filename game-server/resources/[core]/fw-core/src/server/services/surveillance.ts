// Surveillance policière et descentes (GAME_DESIGN §6, D-129). Serveur autoritatif.
// - Surveillance 0–1000 par joueur et par crew (table police_heat), décroissance exponentielle calculée à la lecture.
//   Gains : étoiles reçues, policier tué, arrestation, braquage de magasin, préparation / finale de gros braquage ;
//   une part revient au crew du joueur.
// - Descentes : à intervalle régulier, chaque bien possédé dont le propriétaire (joueur ou crew) dépasse le seuil
//   peut subir une descente (chance réglable). Saisie de la CONTREBANDE du coffre, jamais plus de 30 % d'un stock,
//   jamais deux descentes sur le même bien en moins de 48 h. Occupants expulsés et recherchés ; surveillance réduite.
// STATUT : compilé, non exécuté avec un client.
import { db, sqlTime, toMs } from '../core/db.ts';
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
import { assaultStep, raidRoll, shouldPostpone } from '@domain/police/raid.ts';
import { heistsOfMission, isFinale, normalizeHeist } from '@domain/missions/heists.ts';

const log = logger('surveillance');
type Subject = 'PLAYER' | 'CREW';
interface S {
  enabled: boolean; halfLifeHours: number; checks: number; investigation: number; interception: number; raid: number;
  perStar: number; killPolice: number; arrest: number; robbery: number; heistPrep: number; heistFinale: number; crewSharePercent: number;
  raidsEnabled: boolean; raidCheckMinutes: number; raidChancePercent: number; raidCooldownHours: number; seizePercent: number;
  assaultSeconds: number; wave2AtSeconds: number; wave1Count: number; wave2Count: number; copAccuracy: number; retryMinutes: number; cordon: boolean;
  seizeDrugs: boolean; seizeWeapons: boolean; seizeAmmo: boolean; raidRelief: number; raidWantedLevel: number;
}
const settings = () => cfg.get<S>('surveillance');
const heatCfg = (s: S): HeatConfig => ({ max: 1000, halfLifeMs: Math.max(1, Number(s.halfLifeHours) || 72) * 3_600_000, thresholds: { checks: s.checks, investigation: s.investigation, interception: s.interception, raid: s.raid } });

const TIER_LABEL: Record<HeatTier, string> = { none: 'Aucune', checks: 'Contrôles', investigation: 'Enquête', interception: 'Interceptions', raid: 'Descente possible' };

async function read(type: Subject, id: number) {
  const r = await db.single<{ heat: number; updated_at: string | Date }>('SELECT heat, updated_at FROM police_heat WHERE subject_type = ? AND subject_id = ?', [type, id]);
  if (!r) return { heat: 0, updatedAt: Date.now() };
  const at = toMs(r.updated_at) || Date.now();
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

/** Joueurs dont la montée d'étoiles en cours ne rapporte pas de surveillance (étoiles « enquête »). */
export const starGainSuppressed = new Set<number>();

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
  return toMs(r.at) || null;
}

function notifyOwners(type: Subject, ownerId: number, payload: Record<string, unknown>) {
  for (const sess of sessions.all()) {
    if (!sess.characterId) continue;
    if ((type === 'PLAYER' && sess.characterId === ownerId) || (type === 'CREW' && sess.crewId === ownerId)) emitNet('fw:notify', sess.src, payload);
  }
}

/** Saisie (issue d'un assaut perdu par les défenseurs). */
export async function seize(ownedId: number, reason = 'heat') {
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

// ── Assaut (D-130) : les policiers arrivent au bien, 2 vagues, temps limité ────────────
interface Assault {
  ownedId: number; label: string; reason: string; ownerType: Subject; ownerId: number; entrance: { x: number; y: number; z: number };
  startedAt: number; wave2Spawned: boolean; cops: number[]; cars: number[]; host: number | null;
}
const assaults = new Map<number, Assault>();                 // bien → assaut en cours
const pending = new Map<number, { reason: string; at: number }>(); // bien → descente reportée (personne pour défendre)
const retryAfter = new Map<number, number>();                 // bien → pas de nouvelle descente avant (assaut repoussé)

/** Défenseurs possibles en ligne : le propriétaire, ou les membres du crew propriétaire. */
function defendersOf(type: Subject, ownerId: number): number[] {
  const out: number[] = [];
  for (const sess of sessions.all()) {
    if (!sess.characterId) continue;
    if ((type === 'PLAYER' && sess.characterId === ownerId) || (type === 'CREW' && sess.crewId === ownerId)) out.push(sess.src);
  }
  return out;
}

const COP_WAVES = {
  1: { model: 's_m_y_cop_01', weapons: ['WEAPON_PISTOL', 'WEAPON_PUMPSHOTGUN'], armour: 30 },
  2: { model: 's_m_y_swat_01', weapons: ['WEAPON_CARBINERIFLE', 'WEAPON_SMG'], armour: 100 },
} as const;

function spawnWave(a: Assault, wave: 1 | 2, count: number) {
  const s = settings();
  const w = COP_WAVES[wave];
  const model = GetHashKey(w.model);
  const n = Math.max(1, Math.min(12, Math.floor(count)));
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + Math.random() * 0.5;
    const r = 22 + Math.random() * 18;
    const ent = CreatePed(4, model, a.entrance.x + Math.cos(ang) * r, a.entrance.y + Math.sin(ang) * r, a.entrance.z, (ang * 180 / Math.PI + 180) % 360, true, true);
    if (!ent) continue;
    SetEntityOrphanMode(ent, 2);
    GiveWeaponToPed(ent, GetHashKey(w.weapons[i % w.weapons.length]), 250, false, true);
    SetPedArmour(ent, w.armour);
    // IA de combat : appliquée par le client propriétaire (fw-missions/client/hostiles.lua, même marqueur que les ennemis de mission).
    Entity(ent).state.set('fw:hostile', { runId: `raid-${a.ownedId}`, accuracy: s.copAccuracy }, true);
    Entity(ent).state.set('fw:raidcop', { raid: a.ownedId, wave }, true);
    a.cops.push(ent);
  }
  // Voitures de police garées autour (décor de l'assaut).
  if (wave === 1) for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2 + 0.4;
    const car = CreateVehicleServerSetter(GetHashKey(i === 2 ? 'police3' : 'police'), 'automobile', a.entrance.x + Math.cos(ang) * 30, a.entrance.y + Math.sin(ang) * 30, a.entrance.z, ang * 180 / Math.PI);
    if (car) { SetEntityOrphanMode(car, 2); a.cars.push(car); }
  }
}

/** Le joueur défend-il un bien pendant un assaut ? (pas de contrôle routier ni d'interception en même temps) */
export function isDefending(src: number): boolean {
  for (const a of assaults.values()) if (defendersOf(a.ownerType, a.ownerId).includes(src)) return true;
  return false;
}

const aliveCops = (a: Assault) => a.cops.filter((e) => DoesEntityExist(e) && GetEntityHealth(e) > 0).length;

function pushAssault(a: Assault, now: number) {
  const s = settings();
  const payload = { id: a.ownedId, label: a.label, entrance: a.entrance, left: Math.max(0, Math.ceil((a.startedAt + s.assaultSeconds * 1000 - now) / 1000)),
    total: s.assaultSeconds, alive: aliveCops(a), wave: a.wave2Spawned ? 2 : 1, cordon: s.cordon };
  for (const src of defendersOf(a.ownerType, a.ownerId)) emitNet('fw:raid:update', src, { ...payload, host: src === a.host });
}

function endAssault(a: Assault, result: 'repelled' | 'seized' | 'cancelled', extra: Record<string, unknown> = {}) {
  assaults.delete(a.ownedId);
  for (const src of defendersOf(a.ownerType, a.ownerId)) emitNet('fw:raid:end', src, { id: a.ownedId, label: a.label, result, ...extra });
  if (a.host !== null) emitNet('fw:raid:end', a.host, { id: a.ownedId, label: a.label, result, ...extra });
  // Laisser quelques secondes (corps, voitures) puis nettoyer.
  setTimeout(() => {
    for (const e of [...a.cops, ...a.cars]) if (DoesEntityExist(e)) DeleteEntity(e);
  }, result === 'repelled' ? 20_000 : 8_000);
}

/** Déclenche une descente : assaut si quelqu'un peut défendre, sinon reportée. */
export async function startRaid(ownedId: number, reason = 'heat'): Promise<{ label: string; status: 'started' | 'postponed' | 'active' } | null> {
  const s = settings();
  const info = await properties.stashInfo(ownedId);
  if (!info || !info.entrance) return null;
  if (assaults.has(ownedId)) return { label: info.label, status: 'active' };
  const defenders = defendersOf(info.ownerType, info.ownerId);
  if (shouldPostpone(defenders.length)) {
    pending.set(ownedId, { reason, at: Date.now() });
    audit({ actorType: 'SYSTEM', action: 'police.raid.postponed', targetType: 'PROPERTY', targetId: ownedId, details: { reason } });
    return { label: info.label, status: 'postponed' };
  }
  pending.delete(ownedId);
  const a: Assault = { ownedId, label: info.label, reason, ownerType: info.ownerType, ownerId: info.ownerId, entrance: info.entrance,
    startedAt: Date.now(), wave2Spawned: false, cops: [], cars: [], host: defenders[0] };
  assaults.set(ownedId, a);
  // Les occupants sortent : on ne défend pas une planque depuis l'intérieur instancié.
  for (const src of properties.occupants(ownedId)) properties.exit(src, true);
  spawnWave(a, 1, s.wave1Count);
  audit({ actorType: 'SYSTEM', action: 'police.raid.assault', targetType: 'PROPERTY', targetId: ownedId, details: { reason, defenders: defenders.length } });
  for (const src of defenders) emitNet('fw:raid:start', src, { id: ownedId, label: info.label, entrance: info.entrance, seconds: s.assaultSeconds, host: src === a.host, cordon: s.cordon });
  pushAssault(a, Date.now());
  return { label: info.label, status: 'started' };
}

async function tickAssaults(now: number) {
  const s = settings();
  for (const a of [...assaults.values()]) {
    if (a.host !== null && !sessions.get(a.host)) a.host = defendersOf(a.ownerType, a.ownerId)[0] ?? null;
    const step = assaultStep(a, now, aliveCops(a), { durationMs: s.assaultSeconds * 1000, wave2AtMs: s.wave2AtSeconds * 1000 });
    if (step === 'spawn_wave2') { a.wave2Spawned = true; spawnWave(a, 2, s.wave2Count); pushAssault(a, now); continue; }
    if (step === 'repelled') {
      retryAfter.set(a.ownedId, now + s.retryMinutes * 60_000);
      audit({ actorType: 'SYSTEM', action: 'police.raid.repelled', targetType: 'PROPERTY', targetId: a.ownedId, details: {} });
      endAssault(a, 'repelled');
      continue;
    }
    if (step === 'seize') {
      endAssault(a, 'seized');
      await seize(a.ownedId, a.reason).catch((e) => log.error('seize failed', { ownedId: a.ownedId, err: String(e) }));
      continue;
    }
    pushAssault(a, now);
  }
  // Descentes reportées : dès qu'un défenseur est en ligne.
  for (const [ownedId, p] of [...pending]) {
    const info = await properties.stashInfo(ownedId).catch(() => null);
    if (!info) { pending.delete(ownedId); continue; }
    if (defendersOf(info.ownerType, info.ownerId).length > 0) await startRaid(ownedId, p.reason).catch((e) => log.error('raid start failed', String(e)));
  }
}

let lastCheck = 0;
async function raidCheck(now: number) {
  const s = settings();
  if (!s.enabled || !s.raidsEnabled || now - lastCheck < s.raidCheckMinutes * 60_000) return;
  lastCheck = now;
  const owned = await db.query<{ id: number; owner_type: Subject; owner_id: number }>('SELECT id, owner_type, owner_id FROM owned_properties');
  for (const o of owned) {
    const h = (await heatOf(o.owner_type, Number(o.owner_id))).heat;
    const id = Number(o.id);
    if (assaults.has(id) || pending.has(id) || (retryAfter.get(id) ?? 0) > now) continue;
    if (raidRoll(h, s.raid, s.raidChancePercent, await lastRaid(id), now, Math.random(), s.raidCooldownHours * 3_600_000)) {
      await startRaid(id).catch((e) => log.error('raid failed', { ownedId: o.id, err: String(e) }));
    }
  }
}

// ── Branchements ─────────────────────────────────────────────────────────────
export function start() {
  // Étoiles reçues (montée de niveau) et policier tué.
  police.onWantedRaised((src, from, to) => { if (starGainSuppressed.has(src)) return; const s = settings(); bySrc(src, s.perStar * Math.max(0, to - from), 'wanted'); });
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
  setInterval(() => { void tickAssaults(Date.now()).catch((e) => log.error('assault tick failed', String(e))); }, 2_000);
}

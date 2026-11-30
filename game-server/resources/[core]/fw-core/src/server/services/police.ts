// Police PNJ — directeur serveur v0 (Phase 5, D-107). Remplace le niveau de recherche provisoire.
// - État de recherche par joueur (packages/domain/src/police/wanted.ts), publié dans le State Bag `fw:wanted`.
// - Infractions : activités du serveur (braquages, missions) et dégâts détectés côté serveur (weaponDamageEvent).
// - Incidents : suspects proches regroupés, budget global d'agents (dispatch.ts). Un client « hôte » par incident fait
//   apparaître et pilote les unités (entités réseau) ; le serveur les connaît par leur netId, mesure lui-même leur
//   distance aux suspects (repérage) et les supprime à la fin de l'incident.
// STATUT : compilé, non exécuté avec un client.
import { RpcError } from '../core/rpc.ts';
import { logger } from '../core/log.ts';
import { CLEAR, OFFENSES, evaluate, reportOffense, sighted, type Offense, type OffenseKey, type WantedLevel, type WantedState } from '@domain/police/wanted.ts';
import { planDispatch } from '@domain/police/dispatch.ts';
import { DEFAULT_POLICE, dispatchConfigOf, isSighted, wantedConfigOf, type PoliceSettings } from '@domain/police/director.ts';
import * as sessions from './sessions.ts';
import * as cfg from './config.ts';
import { audit } from './audit.ts';

const log = logger('police');
const states = new Map<number, WantedState>();                       // src → recherche
interface Live { level: WantedLevel; host: number; suspects: number[]; allocated: number; units: Set<number> }
const incidents = new Map<string, Live>();                           // id → incident en cours
const crimeCooldowns = new Map<number, Map<string, number>>();
const unitOwner = new Map<number, string>();                         // netId → incident
// Suspects tombés pendant une recherche : niveau au moment de la mort et tué par la police ? (consommé à la réapparition).
const downed = new Map<number, { level: number; byPolice: boolean; at: number }>();
const POLICE_KILL_RADIUS = 60;
const extraCops = new Map<number, number>();                         // netId → expiration (agents de contrôle / interception)
const isCop = (netId: number) => unitOwner.has(netId) || (extraCops.get(netId) ?? 0) > Date.now();

/** Agents d'un contrôle routier ou d'une interception (créés par le client du joueur concerné), vérifiés serveur. */
export function registerPatrolUnits(src: number, netIds: number[]) {
  const p = sessions.serverPosition(src);
  if (!p) return { units: 0 };
  const now = Date.now();
  for (const [id, until] of extraCops) if (until <= now) extraCops.delete(id);
  let n = 0;
  for (const netId of netIds) {
    const ent = NetworkGetEntityFromNetworkId(netId);
    if (!ent || !DoesEntityExist(ent) || (GetEntityType(ent) === 1 && IsPedAPlayer(ent))) continue;
    const [x, y, z] = GetEntityCoords(ent);
    if (Math.hypot(x - p.x, y - p.y, z - p.z) > 200) continue;
    extraCops.set(netId, now + 15 * 60_000);
    n++;
  }
  return { units: n };
}

/** Mort d'un suspect recherché : tué par une unité de police (tueur = unité, ou unité à moins de 60 m). */
function recordDown(src: number, level: number) {
  if (level <= 0 || downed.has(src)) return;
  const ped = GetPlayerPed(String(src));
  let byPolice = false;
  const killer = ped ? GetPedSourceOfDeath(ped) : 0;
  if (killer && DoesEntityExist(killer)) {
    const owner = GetEntityType(killer) === 2 ? GetPedInVehicleSeat(killer, -1) : killer;
    byPolice = isCop(NetworkGetNetworkIdFromEntity(killer)) || (!!owner && isCop(NetworkGetNetworkIdFromEntity(owner)));
  }
  if (!byPolice) { const d = nearestUnitDistance(src); byPolice = d !== null && d <= POLICE_KILL_RADIUS; }
  downed.set(src, { level, byPolice, at: Date.now() });
  if (byPolice) emitNet('fw:police:downed', src, { level });
  audit({ actorType: 'SYSTEM', action: 'police.downed', targetType: 'PLAYER', targetId: sessions.get(src)?.accountId, details: { level, byPolice } });
}

/** Réapparition : la mort était-elle due à la police (→ prison) ? Consommé une seule fois. */
export function consumeDown(src: number): { level: number; byPolice: boolean } | null {
  const d = downed.get(src);
  downed.delete(src);
  return d && Date.now() - d.at < 30 * 60_000 ? d : null;
}

// Envois serveur → client seulement si le contenu change (ou toutes les 10 s, au cas où le client a redémarré).
const lastSent = new Map<string, { key: string; at: number }>();
function sendIfChanged(channel: string, target: number, event: string, payload: unknown, key: string, now = Date.now()) {
  const id = `${channel}:${target}`;
  const prev = lastSent.get(id);
  if (prev && prev.key === key && now - prev.at < 10_000) return;
  lastSent.set(id, { key, at: now });
  emitNet(event, target, payload);
}

function settings(): PoliceSettings {
  const v = cfg.get<Record<string, number | boolean>>('police');
  return {
    enabled: v.enabled as boolean, sightRadius: v.sightRadius as number, globalBudget: v.globalBudget as number,
    clearOnDeath: v.clearOnDeath as boolean,
    unitsPerLevel: [0, v.units1, v.units2, v.units3, v.units4, v.units5] as number[],
    escapeSeconds: [0, v.escape1, v.escape2, v.escape3, v.escape4, v.escape5] as number[],
  };
}

function publishLevel(src: number, s: WantedState) {
  const state = Player(src).state;
  if (Number(state['fw:wanted'] ?? 0) !== s.level) state.set('fw:wanted', s.level, true);
}

function pos2(src: number) {
  const p = sessions.serverPosition(src);
  return p ? { x: p.x, y: p.y } : null;
}

type WantedListener = (src: number, from: number, to: number) => void;
type OffenseListener = (src: number, key: OffenseKey) => void;
const wantedListeners: WantedListener[] = [];
const offenseListeners: OffenseListener[] = [];
/** Montée du niveau de recherche (surveillance). */
export function onWantedRaised(fn: WantedListener) { wantedListeners.push(fn); }
/** Infraction enregistrée (surveillance : policier tué…). */
export function onOffense(fn: OffenseListener) { offenseListeners.push(fn); }

/** Infraction constatée par le serveur. */
export function report(src: number, offense: Offense, reason: string) {
  const s = settings();
  if (!s.enabled) return;
  const p = pos2(src);
  if (!p) return;
  const before = states.get(src) ?? CLEAR;
  const next = reportOffense(before, offense, Date.now(), p, wantedConfigOf(s));
  states.set(src, next);
  publishLevel(src, next);
  if (next.level > before.level) for (const fn of wantedListeners) { try { fn(src, before.level, next.level); } catch (e) { log.error('wanted listener failed', String(e)); } }
  if (next.level !== before.level) audit({ actorType: 'SYSTEM', action: 'police.wanted', targetType: 'PLAYER', targetId: sessions.get(src)?.accountId, details: { reason, from: before.level, to: next.level } });
}

/** Activités du serveur (braquage, mission) : niveau minimal imposé. */
export function raise(src: number, level: number) {
  if (level <= 0) return;
  report(src, { minLevel: Math.min(5, level) as WantedLevel, points: 0 }, 'activity');
}

export function offense(src: number, key: OffenseKey) {
  report(src, OFFENSES[key], key);
  for (const fn of offenseListeners) { try { fn(src, key); } catch (e) { log.error('offense listener failed', String(e)); } }
}

export function clear(src: number, reason: string) {
  if (!states.has(src)) return;
  states.delete(src);
  lastSent.delete(`radar:${src}`);
  Player(src).state.set('fw:wanted', 0, true);
  emitNet('fw:police:radar', src, null);
  log.info('wanted cleared', { src, reason });
}

/** Niveau de recherche actuel (0 si aucun). */
export function levelOf(src: number): number {
  return states.get(src)?.level ?? 0;
}

/** Distance (m, 3D) de l'agent PNJ le plus proche parmi les unités des incidents de ce suspect ; null si aucune. */
export function nearestUnitDistance(src: number): number | null {
  const p = sessions.serverPosition(src);
  if (!p) return null;
  let best: number | null = null;
  for (const inc of incidents.values()) {
    if (!inc.suspects.includes(src)) continue;
    for (const netId of inc.units) {
      const ent = NetworkGetEntityFromNetworkId(netId);
      if (!ent || !DoesEntityExist(ent) || GetEntityType(ent) !== 1 || GetEntityHealth(ent) <= 0) continue; // agents à pied vivants
      const [x, y, z] = GetEntityCoords(ent);
      const d = Math.hypot(x - p.x, y - p.y, z - p.z);
      if (best === null || d < best) best = d;
    }
  }
  return best;
}

export function forget(src: number) {
  states.delete(src);
  downed.delete(src);
  lastSent.delete(`radar:${src}`);
  crimeCooldowns.delete(src);
}

// ── Unités ──────────────────────────────────────────────────────────────────

function unitPositions(inc: Live) {
  const out: { x: number; y: number }[] = [];
  for (const netId of inc.units) {
    const ent = NetworkGetEntityFromNetworkId(netId);
    if (!ent || !DoesEntityExist(ent)) { inc.units.delete(netId); unitOwner.delete(netId); continue; }
    if (GetEntityType(ent) !== 1 || GetEntityHealth(ent) <= 0) continue;
    const [x, y] = GetEntityCoords(ent);
    out.push({ x, y });
  }
  return out;
}

function release(id: string) {
  const inc = incidents.get(id);
  if (!inc) return;
  for (const netId of inc.units) {
    const ent = NetworkGetEntityFromNetworkId(netId);
    if (ent && DoesEntityExist(ent)) DeleteEntity(ent);
    unitOwner.delete(netId);
  }
  incidents.delete(id);
  lastSent.delete(`assign:${inc.host}`);
  for (const src of inc.suspects) emitNet('fw:police:release', src, id);
  emitNet('fw:police:release', inc.host, id);
}

/** L'hôte d'un incident déclare les unités qu'il a créées (entités réseau). */
export function registerUnits(src: number, incidentId: string, netIds: number[]) {
  const inc = incidents.get(incidentId);
  if (!inc || inc.host !== src) throw new RpcError('NOT_HOST');
  // Remplacer le relevé : les anciennes unités détruites ne doivent pas saturer le budget.
  for (const old of inc.units) if (!netIds.includes(old)) { inc.units.delete(old); unitOwner.delete(old); }
  for (const netId of netIds) {
    if (inc.units.size >= inc.allocated + Math.ceil(inc.allocated / 2)) break; // agents + véhicules, avec une marge
    const ent = NetworkGetEntityFromNetworkId(netId);
    if (!ent || !DoesEntityExist(ent)) continue;
    inc.units.add(netId);
    unitOwner.set(netId, incidentId);
  }
  return { units: inc.units.size };
}

// ── Boucle du directeur ─────────────────────────────────────────────────────

export function tick(now: number) {
  const s = settings();
  if (!s.enabled) {
    for (const id of [...incidents.keys()]) release(id);
    for (const src of [...states.keys()]) clear(src, 'disabled');
    return;
  }
  const wcfg = wantedConfigOf(s);
  // 1. Repérage par proximité des unités (calculé serveur) puis perte de la recherche.
  for (const [src, st] of states) {
    if (!sessions.get(src)) { states.delete(src); continue; }
    const p = pos2(src);
    if (!p) continue;
    const ped = GetPlayerPed(String(src));
    if (ped && GetEntityHealth(ped) <= 0) {
      recordDown(src, st.level);           // avant d'effacer : la prison dépend du niveau au moment de la mort
      if (s.clearOnDeath) { clear(src, 'death'); continue; }
    }
    const inc = [...incidents.values()].find((i) => i.suspects.includes(src));
    let next = st;
    if (inc && isSighted(p, unitPositions(inc), s.sightRadius)) next = sighted(next, now, p);
    next = evaluate(next, now, wcfg);
    if (next.level === 0) { clear(src, 'escaped'); continue; }
    states.set(src, next);
    publishLevel(src, next);
    const radar = { center: next.lastKnown, radius: wcfg.searchRadius[next.level], searching: next.lastSeenAt !== now, units: inc ? [...inc.units] : [] };
    const c = radar.center;
    sendIfChanged('radar', src, 'fw:police:radar', radar, `${c ? Math.round(c.x / 10) : ''}:${c ? Math.round(c.y / 10) : ''}:${radar.radius}:${radar.searching}:${radar.units.join(',')}`, now);
  }
  // 2. Incidents : regroupement et budget.
  const suspects = [...states].map(([src, st]) => ({ playerId: src, level: st.level, ...(st.lastKnown ?? pos2(src) ?? { x: 0, y: 0 }) }));
  const plan = planDispatch(suspects, dispatchConfigOf(s));
  const wanted = new Set<string>();
  for (const i of plan.incidents) {
    const host = i.suspects[0];
    // Identifiant stable : rattaché à l'hôte (le suspect le plus recherché du groupe).
    const id = `inc-${host}`;
    wanted.add(id);
    const prev = incidents.get(id);
    const live: Live = { level: i.level, host, suspects: i.suspects, allocated: i.allocatedUnits, units: prev?.units ?? new Set() };
    incidents.set(id, live);
    const assign = {
      id, level: i.level, agents: i.allocatedUnits, allowHeli: i.allowHeli, allowRoadblocks: i.allowRoadblocks, suspects: i.suspects, suspectLevels: Object.fromEntries(i.suspects.map((src) => [src, levelOf(src)])),
      center: { x: Math.round(i.center.x / 25) * 25, y: Math.round(i.center.y / 25) * 25 }, units: [...live.units],
    };
    sendIfChanged('assign', host, 'fw:police:assign', assign, JSON.stringify(assign), now);
  }
  for (const id of [...incidents.keys()]) if (!wanted.has(id)) release(id);
}

// Déduplication commune aux dégâts réseau et au rapport du client propriétaire.
function recordCrime(src: number, key: OffenseKey, target: number, now = Date.now()) {
  let recent = crimeCooldowns.get(src);
  if (!recent) { recent = new Map(); crimeCooldowns.set(src, recent); }
  for (const [id, until] of recent) if (until <= now) recent.delete(id);
  const id = `${key}:${target}`;
  if ((recent.get(id) ?? 0) > now) return;
  recent.set(id, now + (key.startsWith('kill_') || key === 'vehicle_theft' ? 60_000 : 5_000));
  offense(src, key);
}

function damageCrime(src: number, netId: number, killed: boolean) {
  const ent = NetworkGetEntityFromNetworkId(netId);
  if (!ent || !DoesEntityExist(ent) || GetEntityType(ent) !== 1 || IsPedAPlayer(ent)) return;
  const cop = isCop(netId);
  recordCrime(src, cop ? (killed ? 'kill_police' : 'attack_police') : (killed ? 'kill_civilian' : 'assault_civilian'), netId);
}

/** Rapports du joueur concerné, recoupés avec les entités et positions serveur. */
export function reportCrime(src: number, kind: string, netId: number) {
  const ped = GetPlayerPed(src);
  const pos = sessions.serverPosition(src);
  if (!ped || !pos || !sessions.get(src)?.characterId) return { accepted: false };
  if (kind === 'shots_fired') {
    recordCrime(src, 'shots_fired', 0);
    return { accepted: true };
  }
  const ent = NetworkGetEntityFromNetworkId(netId);
  if (!ent || !DoesEntityExist(ent)) return { accepted: false };
  const [x, y, z] = GetEntityCoords(ent);
  if (Math.hypot(x - pos.x, y - pos.y, z - pos.z) > (kind === 'vehicle_theft' ? 12 : 300)) return { accepted: false };
  if (kind === 'vehicle_theft') {
    if (GetEntityType(ent) !== 2 || GetVehiclePedIsIn(ped, false) !== ent || GetPedInVehicleSeat(ent, -1) !== ped || Entity(ent).state['fw:veh']) return { accepted: false };
    recordCrime(src, 'vehicle_theft', netId);
  } else if (kind === 'damage') {
    damageCrime(src, netId, GetEntityHealth(ent) <= 0);
  } else return { accepted: false };
  return { accepted: true };
}

on('weaponDamageEvent', (sender: number, data: { hitGlobalId?: number; hitGlobalIds?: number[]; willKill?: boolean }) => {
  const src = Number(sender);
  if (!sessions.get(src)?.characterId) return;
  const targets = data.hitGlobalIds?.length ? data.hitGlobalIds : data.hitGlobalId ? [data.hitGlobalId] : [];
  for (const netId of targets) damageCrime(src, netId, data.willKill === true);
});

export const POLICE_DEFAULTS = DEFAULT_POLICE;

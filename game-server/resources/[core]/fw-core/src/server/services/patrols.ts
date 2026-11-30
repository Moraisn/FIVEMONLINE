// Effets des paliers de surveillance (D-131). Serveur autoritatif : tirages, chronos, vitesse et position mesurés
// ici ; le client ne fait que mettre en scène (voiture de patrouille, agents devant la porte).
// - « enquête » : au premier signalement, la police démarre avec des étoiles en plus.
// - « contrôles » : en conduisant, une patrouille peut faire signe de s'arrêter. S'arrêter → inspection (fouille :
//   contrebande trouvée → recherché) ; ne pas s'arrêter / repartir → recherché.
// - « interceptions » : à la sortie d'un bien, des agents peuvent attendre devant. Rentrer à temps évite d'être
//   repéré (l'interception reste en attente quelques minutes) ; sinon → recherché.
// STATUT : compilé, non exécuté avec un client.
import { logger } from '../core/log.ts';
import * as sessions from './sessions.ts';
import * as cfg from './config.ts';
import * as police from './police.ts';
import * as properties from './properties.ts';
import * as inventory from './inventory.ts';
import * as missions from './missions.ts';
import * as jail from './jail.ts';
import * as surveillance from './surveillance.ts';
import { audit } from './audit.ts';
import { loadMemberContext } from './crews.ts';
import { effectiveTier, investigationStart, newStop, rollWithCooldown, searchFinds, stopStep, tierAtLeast, type StopState } from '@domain/police/patrol.ts';
import type { HeatTier } from '@domain/police/heat.ts';

const log = logger('patrols');
interface S {
  enabled: boolean; checks: number; investigation: number; interception: number; raid: number; halfLifeHours: number;
  seizeDrugs: boolean; seizeWeapons: boolean; seizeAmmo: boolean;
  investigationBonus: number;
  checksEnabled: boolean; checkChancePercent: number; checkCooldownMinutes: number; checkSearchPercent: number; checkFleeLevel: number; checkFoundLevel: number;
  interceptEnabled: boolean; interceptChancePercent: number; interceptCooldownMinutes: number; interceptDelaySeconds: number; interceptLevel: number;
}
const settings = () => cfg.get<S>('surveillance');

// ── Palier effectif (joueur ou crew), mis en cache 60 s ──────────────────────────────────────
const tierCache = new Map<number, { tier: HeatTier; at: number }>();
export async function tierOfCharacter(characterId: number): Promise<HeatTier> {
  const c = tierCache.get(characterId);
  if (c && Date.now() - c.at < 60_000) return c.tier;
  const s = settings();
  const p = await surveillance.heatOf('PLAYER', characterId);
  const ctx = await loadMemberContext(characterId);
  const crew = ctx ? (await surveillance.heatOf('CREW', ctx.crewId)).heat : null;
  const hc = { max: 1000, halfLifeMs: 1, thresholds: { checks: s.checks, investigation: s.investigation, interception: s.interception, raid: s.raid } };
  const tier = effectiveTier(p.heat, crew, hc);
  tierCache.set(characterId, { tier, at: Date.now() });
  return tier;
}

const contrabandTypes = (s: S) => new Set<string>([...(s.seizeDrugs ? ['drugs'] : []), ...(s.seizeWeapons ? ['weapon'] : []), ...(s.seizeAmmo ? ['ammo'] : [])]);

/** Disponible pour un contrôle / une interception : personnage chargé, vivant, pas recherché, pas en prison ni en mission. */
function available(src: number): number | null {
  const c = sessions.characterOf(src);
  if (!c || police.levelOf(src) > 0 || jail.isJailed(src) || missions.inRun(c) || surveillance.isDefending(src)) return null;
  const ped = GetPlayerPed(String(src));
  if (!ped || GetEntityHealth(ped) <= 0) return null;
  return c;
}

// ── Enquête ───────────────────────────────────────────────────────────────────────────────────
function onWanted(src: number, from: number, to: number) {
  const s = settings();
  if (!s.enabled || from !== 0 || s.investigationBonus <= 0) return;
  const c = sessions.characterOf(src);
  if (!c) return;
  void tierOfCharacter(c).then((tier) => {
    const level = investigationStart(0, to, tier, s.investigationBonus);
    if (level <= police.levelOf(src) || police.levelOf(src) === 0) return; // déjà plus haut, ou recherche déjà perdue
    surveillance.starGainSuppressed.add(src);   // ces étoiles-là ne rapportent pas de surveillance
    try { police.raise(src, level); } finally { surveillance.starGainSuppressed.delete(src); }
    emitNet('fw:police:investigation', src, { level });
    audit({ actorType: 'SYSTEM', action: 'police.investigation', targetType: 'PLAYER', targetId: sessions.get(src)?.accountId, details: { from: to, to: level, tier } });
  }).catch((e) => log.warn('investigation failed', String(e)));
}

// ── Contrôles routiers ────────────────────────────────────────────────────────────────────────
interface Stop { characterId: number; state: StopState }
const stops = new Map<number, Stop>();            // src → contrôle en cours
const lastCheckAt = new Map<number, number>();    // personnage → dernier contrôle
const lastRollAt = new Map<number, number>();     // src → dernier tirage (une chance par minute de conduite)

function drivenVehicle(src: number): number | null {
  const ped = GetPlayerPed(String(src));
  const veh = ped ? GetVehiclePedIsIn(ped, false) : 0;
  if (!veh || GetPedInVehicleSeat(veh, -1) !== ped) return null;
  return veh;
}
const speedOf = (ent: number) => { const [x, y] = GetEntityVelocity(ent); return Math.hypot(x, y); };

function endStop(src: number, result: 'clear' | 'fled' | 'found' | 'aborted', extra: Record<string, unknown> = {}) {
  const st = stops.get(src);
  stops.delete(src);
  emitNet('fw:police:stopEnd', src, { result, ...extra });
  if (st) audit({ actorType: 'SYSTEM', action: 'police.stop', targetType: 'PLAYER', targetId: sessions.get(src)?.accountId, details: { result, ...extra } });
}

async function rollChecks(now: number) {
  const s = settings();
  if (!s.enabled || !s.checksEnabled) return;
  for (const sess of sessions.all()) {
    const src = sess.src;
    if (stops.has(src) || now - (lastRollAt.get(src) ?? 0) < 60_000) continue;
    const c = available(src);
    const veh = c ? drivenVehicle(src) : null;
    if (!c || !veh || speedOf(veh) < 6 || properties.insideOf(src)) continue;
    lastRollAt.set(src, now);
    if (!tierAtLeast(await tierOfCharacter(c), 'checks')) continue;
    if (!rollWithCooldown(lastCheckAt.get(c) ?? null, now, s.checkCooldownMinutes * 60_000, s.checkChancePercent, Math.random())) continue;
    lastCheckAt.set(c, now);
    stops.set(src, { characterId: c, state: newStop(now) });
    emitNet('fw:police:stop', src, { seconds: 30 });
    log.info('traffic stop', { src });
  }
}

async function tickStops(now: number) {
  const s = settings();
  for (const [src, st] of [...stops]) {
    if (!sessions.get(src) || sessions.characterOf(src) !== st.characterId) { stops.delete(src); continue; }
    if (police.levelOf(src) > 0 || jail.isJailed(src)) { endStop(src, 'aborted'); continue; } // autre infraction : la poursuite prend le relais
    const ped = GetPlayerPed(String(src));
    const p = sessions.serverPosition(src);
    if (!ped || !p) continue;
    const veh = GetVehiclePedIsIn(ped, false);
    const speed = veh ? speedOf(veh) : 0;
    const r = stopStep(st.state, now, speed, { x: p.x, y: p.y });
    st.state = r.state;
    if (r.event === 'stopped') emitNet('fw:police:stopUpdate', src, { phase: 'inspection' });
    else if (r.event === 'fled') { endStop(src, 'fled'); police.raise(src, s.checkFleeLevel); }
    else if (r.event === 'done') {
      const found = await inventory.contrabandOf(st.characterId, contrabandTypes(s)).catch(() => []);
      const count = found.reduce((a, x) => a + x.count, 0);
      if (searchFinds(count, s.checkSearchPercent, Math.random())) {
        endStop(src, 'found', { items: found.slice(0, 4).map((x) => x.label) });
        police.raise(src, s.checkFoundLevel);
      } else endStop(src, 'clear');
    }
  }
}

// ── Interceptions ─────────────────────────────────────────────────────────────────────────────
interface Intercept { characterId: number; ownedId: number; entrance: { x: number; y: number; z: number }; armedAt: number | null; until: number }
const intercepts = new Map<number, Intercept>();  // src → interception en attente
const lastInterceptAt = new Map<number, number>(); // personnage → dernière interception
const INTERCEPT_HOLD_MS = 10 * 60_000;              // durée pendant laquelle les agents attendent si on rentre

function arm(src: number, it: Intercept, now: number) {
  const s = settings();
  it.armedAt = now;
  emitNet('fw:police:intercept', src, { entrance: it.entrance, seconds: s.interceptDelaySeconds });
}

function onExit(src: number, ownedId: number, forced: boolean) {
  if (forced) return;                              // descente, lancement de braquage : pas d'interception en plus
  const s = settings();
  if (!s.enabled || !s.interceptEnabled) return;
  const now = Date.now();
  const pending = intercepts.get(src);
  if (pending && pending.ownedId === ownedId && pending.until > now) { arm(src, pending, now); return; }
  const c = available(src);
  if (!c) return;
  void (async () => {
    if (!tierAtLeast(await tierOfCharacter(c), 'interception')) return;
    if (!rollWithCooldown(lastInterceptAt.get(c) ?? null, now, s.interceptCooldownMinutes * 60_000, s.interceptChancePercent, Math.random())) return;
    const info = await properties.stashInfo(ownedId);
    if (!info?.entrance) return;
    lastInterceptAt.set(c, now);
    const it: Intercept = { characterId: c, ownedId, entrance: info.entrance, armedAt: null, until: now + INTERCEPT_HOLD_MS };
    intercepts.set(src, it);
    arm(src, it, Date.now());
    audit({ actorType: 'SYSTEM', action: 'police.intercept', targetType: 'PROPERTY', targetId: ownedId, details: { characterId: c } });
  })().catch((e) => log.warn('intercept failed', String(e)));
}

function tickIntercepts(now: number) {
  const s = settings();
  for (const [src, it] of [...intercepts]) {
    if (!sessions.get(src) || sessions.characterOf(src) !== it.characterId || now > it.until) {
      intercepts.delete(src);
      if (sessions.get(src)) emitNet('fw:police:interceptEnd', src, { result: 'gone' });
      continue;
    }
    if (it.armedAt === null) continue;
    if (properties.insideOf(src)) { it.armedAt = null; emitNet('fw:police:interceptEnd', src, { result: 'hidden' }); continue; } // rentré à temps
    if (now - it.armedAt < s.interceptDelaySeconds * 1000) continue;
    const p = sessions.serverPosition(src);
    intercepts.delete(src);
    if (p && police.levelOf(src) === 0 && Math.hypot(p.x - it.entrance.x, p.y - it.entrance.y) <= 150) {
      police.raise(src, s.interceptLevel);
      emitNet('fw:police:interceptEnd', src, { result: 'spotted' });
    } else emitNet('fw:police:interceptEnd', src, { result: police.levelOf(src) > 0 ? 'spotted' : 'gone' });
  }
}

export function forget(src: number) {
  stops.delete(src);
  intercepts.delete(src);
  lastRollAt.delete(src);
}

export function start() {
  police.onWantedRaised(onWanted);
  properties.onExit(onExit);
  setInterval(() => { void rollChecks(Date.now()).catch((e) => log.error('check roll failed', String(e))); }, 10_000);
  setInterval(() => {
    const now = Date.now();
    void tickStops(now).catch((e) => log.error('stop tick failed', String(e)));
    tickIntercepts(now);
  }, 1_000);
}

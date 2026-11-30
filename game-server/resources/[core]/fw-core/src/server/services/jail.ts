// Arrestation et prison (D-013, GAME_DESIGN §7). Tout est observé et décidé ici :
// - arrestation : agent PNJ au contact d'un suspect immobile, ou reddition (mains levées) ; amende au registre,
//   recherche effacée, mission échouée (marchandise saisie), arme rangée ;
// - peine décomptée seulement quand le joueur est connecté, persistée (jail_sentences) ;
// - périmètre : sortie sans évasion → ramené en cour ; travail → paie + réduction de peine ;
// - évasion : brèche forcée (durée sur place) puis sortie du périmètre dans le délai → libre avec 3 étoiles ;
//   délai dépassé ou mort → +50 % de la peine restante.
// STATUT : compilé, non exécuté avec un client.
import { db } from '../core/db.ts';
import { RpcError } from '../core/rpc.ts';
import { logger } from '../core/log.ts';
import * as sessions from './sessions.ts';
import * as cfg from './config.ts';
import * as money from './money.ts';
import * as police from './police.ts';
import * as missions from './missions.ts';
import * as staff from './staff.ts';
import { audit } from './audit.ts';
import * as surveillance from './surveillance.ts';
import * as properties from './properties.ts';
import { arrestProgress, escapeFailedRemaining, fine, sentenceMs, workReduce } from '@domain/police/arrest.ts';
import { splitPayment } from '@domain/character/death.ts';

const log = logger('jail');
type V3 = { x: number; y: number; z: number; w?: number };
type Prison = {
  enabled: boolean; minMinutes: number; maxMinutes: number; finePerStar: number; inside: V3 | null; release: V3 | null; center: V3 | null; radius: number;
  workPoints: V3[]; workPay: number; workReduceSeconds: number; workSeconds: number; escapePoint: V3 | null; escapeHoldSeconds: number; escapeWindowMinutes: number;
};

// Valeurs de repli (Bolingbroke) tant que la Gestion n'a pas placé les points.
const FALLBACK = {
  inside: { x: 1691.6, y: 2565.8, z: 45.56, w: 180 }, release: { x: 1847.9, y: 2585.9, z: 45.67, w: 270 }, center: { x: 1690, y: 2590, z: 45 },
  workPoints: [{ x: 1695.9, y: 2537.8, z: 45.56 }, { x: 1710.4, y: 2546.6, z: 45.56 }, { x: 1675.9, y: 2552.6, z: 45.56 }],
  escapePoint: { x: 1774.8, y: 2477.5, z: 45.8 },
};

function settings() {
  const s = cfg.get<Prison>('prison');
  return {
    ...s,
    inside: s.inside ?? FALLBACK.inside, release: s.release ?? FALLBACK.release, center: s.center ?? FALLBACK.center,
    workPoints: s.workPoints?.length ? s.workPoints : FALLBACK.workPoints, escapePoint: s.escapePoint ?? FALLBACK.escapePoint,
  };
}

interface Inmate {
  characterId: number; remainingMs: number; lastTick: number; dirty: boolean;
  work?: { point: number; at: number };
  escape?: { phase: 'forcing'; at: number } | { phase: 'breached'; deadline: number };
}
const inmates = new Map<number, Inmate>();          // src → détenu en ligne
const progress = new Map<number, number>();         // src → secondes d'arrestation accumulées
const surrender = new Map<number, number>();        // src → mains levées jusqu'à (ms)

const dist = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const posOf = (src: number) => sessions.serverPosition(src);

export function isJailed(src: number) { return inmates.has(src); }

function teleport(src: number, p: V3) {
  SetEntityCoords(GetPlayerPed(String(src)), p.x, p.y, p.z, false, false, false, false);
}

function push(src: number) {
  const m = inmates.get(src);
  const s = settings();
  if (!m) return emitNet('fw:jail:state', src, { jailed: false });
  emitNet('fw:jail:state', src, {
    jailed: true, remainingMs: m.remainingMs, center: s.center, radius: s.radius, workPoints: s.workPoints, workSeconds: s.workSeconds,
    escapePoint: s.escapePoint, escapeHoldSeconds: s.escapeHoldSeconds,
    escape: m.escape ? (m.escape.phase === 'breached' ? { phase: 'breached', secondsLeft: Math.max(0, Math.ceil((m.escape.deadline - Date.now()) / 1000)) } : { phase: 'forcing' }) : null,
  });
}

async function persist(m: Inmate) {
  await db.update('UPDATE jail_sentences SET remaining_ms = ?, updated_at = UTC_TIMESTAMP(3) WHERE character_id = ?', [Math.max(0, Math.round(m.remainingMs)), m.characterId]);
  m.dirty = false;
}

async function payFine(characterId: number, amount: number, key: string) {
  if (amount <= 0) return 0;
  const bal = await money.balances(characterId);
  const pay = splitPayment(amount, bal.cash, bal.bank);
  if (pay.cash > 0) await money.charge(characterId, 'cash', pay.cash, 'police.fine', `${key}:cash`, 'fw-core:jail');
  if (pay.bank > 0) await money.charge(characterId, 'bank', pay.bank, 'police.fine', `${key}:bank`, 'fw-core:jail');
  return pay.cash + pay.bank;
}

type WeaponGuard = (src: number) => void;
let disarm: WeaponGuard = () => undefined;
/** Branché par inventory.ts : range l'arme en main (évite un import circulaire). */
export function setDisarm(fn: WeaponGuard) { disarm = fn; }

/** Mise en cellule (arrestation ou staff). */
async function imprison(src: number, characterId: number, ms: number, reason: string, level: number, issuedBy: number | null) {
  await db.update(`INSERT INTO jail_sentences (character_id, remaining_ms, initial_ms, reason, wanted_level, issued_by) VALUES (?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE remaining_ms = VALUES(remaining_ms), initial_ms = VALUES(initial_ms), reason = VALUES(reason), wanted_level = VALUES(wanted_level),
      issued_by = VALUES(issued_by), started_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3)`,
  [characterId, ms, ms, reason.slice(0, 120), level, issuedBy]);
  inmates.set(src, { characterId, remainingMs: ms, lastTick: Date.now(), dirty: false });
  progress.delete(src);
  surrender.delete(src);
  police.clear(src, 'jail');
  disarm(src);
  if (properties.insideOf(src)) properties.exit(src, true); // sortir de l'intérieur instancié
  teleport(src, settings().inside);
  push(src);
}

async function arrest(src: number, characterId: number, level: number) {
  const s = settings();
  const ms = sentenceMs(level, s);
  const amount = fine(level, s);
  const key = `arrest:${characterId}:${Date.now()}`;
  const paid = await payFine(characterId, amount, key).catch((e) => { log.warn('fine failed', { characterId, err: String(e) }); return 0; });
  await missions.failForArrest(characterId, Date.now()).catch(() => undefined);
  await imprison(src, characterId, ms, 'arrest', level, null);
  audit({ actorType: 'SYSTEM', action: 'police.arrest', targetType: 'CHARACTER', targetId: characterId, details: { level, sentenceMs: ms, fine: amount, paid } });
  void surveillance.onArrest(characterId);
  emitNet('fw:jail:arrested', src, { level, minutes: Math.round(ms / 60_000), fine: paid });
}

/**
 * Tué par la police pendant une recherche (D-128) : au lieu de l'hôpital, prison avec la peine et l'amende de la
 * Gestion (niveau au moment de la mort), mission échouée. Appelé par death.respawn.
 */
export async function arrestAfterDeath(src: number, characterId: number, level: number) {
  const s = settings();
  const lvl = Math.max(1, Math.min(5, level));
  const ms = sentenceMs(lvl, s);
  const amount = fine(lvl, s);
  const key = `arrest-dead:${characterId}:${Date.now()}`;
  const paid = await payFine(characterId, amount, key).catch((e) => { log.warn('fine failed', { characterId, err: String(e) }); return 0; });
  await missions.failForArrest(characterId, Date.now()).catch(() => undefined);
  await imprison(src, characterId, ms, 'police.kill', lvl, null);
  void surveillance.onArrest(characterId);
  audit({ actorType: 'SYSTEM', action: 'police.arrest.dead', targetType: 'CHARACTER', targetId: characterId, details: { level: lvl, sentenceMs: ms, fine: amount, paid } });
  emitNet('fw:jail:arrested', src, { level: lvl, minutes: Math.round(ms / 60_000), fine: paid, dead: true });
  return { minutes: Math.round(ms / 60_000), fine: paid };
}

export function prisonEnabled() { return settings().enabled; }
export function insidePoint() { return settings().inside; }

async function release(src: number, reason: string, escaped = false) {
  const m = inmates.get(src);
  if (!m) return;
  inmates.delete(src);
  await db.update('DELETE FROM jail_sentences WHERE character_id = ?', [m.characterId]);
  audit({ actorType: 'SYSTEM', action: escaped ? 'jail.escape' : 'jail.release', targetType: 'CHARACTER', targetId: m.characterId, details: { reason } });
  if (escaped) police.raise(src, 3);
  else teleport(src, settings().release);
  push(src);
  emitNet('fw:jail:released', src, { escaped });
}

async function failEscape(src: number, m: Inmate, why: string) {
  m.escape = undefined;
  m.remainingMs = escapeFailedRemaining(m.remainingMs);
  m.dirty = true;
  await persist(m);
  teleport(src, settings().inside);
  audit({ actorType: 'SYSTEM', action: 'jail.escape.failed', targetType: 'CHARACTER', targetId: m.characterId, details: { why, remainingMs: m.remainingMs } });
  emitNet('fw:jail:escapeFailed', src, { remainingMs: m.remainingMs });
  push(src);
}

// ── Boucle (1 s) ─────────────────────────────────────────────────────────────
export function start() {
  let ticks = 0;
  setInterval(() => {
    ticks++;
    const now = Date.now();
    const s = settings();
    for (const sess of sessions.all()) {
      const src = sess.src;
      if (!sess.characterId) continue;
      const ped = GetPlayerPed(String(src));
      if (!ped) continue;
      const m = inmates.get(src);
      if (m) {
        m.remainingMs -= now - m.lastTick;
        m.lastTick = now;
        m.dirty = true;
        const p = posOf(src);
        const dead = GetEntityHealth(ped) <= 0;
        if (m.escape?.phase === 'breached') {
          if (p && dist(p, s.center) > s.radius) { void release(src, 'escape', true); continue; }
          if (dead || now > m.escape.deadline) { void failEscape(src, m, dead ? 'death' : 'timeout'); continue; }
        } else if (p && dist(p, s.center) > s.radius + 5) {
          teleport(src, s.inside); // sortie sans évasion (noclip, glitch) : ramené en cour
        }
        if (m.remainingMs <= 0) { void release(src, 'served'); continue; }
        if (ticks % 30 === 0) void persist(m).catch((e) => log.warn('persist failed', String(e)));
        continue;
      }
      // Arrestation par la police PNJ.
      if (!s.enabled) continue;
      const level = police.levelOf(src);
      if (level <= 0 || GetEntityHealth(ped) <= 0) { progress.delete(src); continue; }
      const veh = GetVehiclePedIsIn(ped, false);
      const [vx, vy, vz] = GetEntityVelocity(veh || ped);
      const r = arrestProgress(progress.get(src) ?? 0, {
        level, inVehicle: !!veh, speed: Math.hypot(vx, vy, vz), nearestUnit: police.nearestUnitDistance(src), handsUp: (surrender.get(src) ?? 0) > now,
      }, 1);
      if (r.arrested) { progress.delete(src); void arrest(src, sess.characterId, level).catch((e) => log.error('arrest failed', String(e))); }
      else if (r.progress > 0) { progress.set(src, r.progress); emitNet('fw:jail:arresting', src, r.progress); }
      else progress.delete(src);
    }
  }, 1000);
}

// ── Joueur ───────────────────────────────────────────────────────────────────

/** Chargement du personnage : peine en cours → retour en cellule. */
export async function onCharacterLoaded(src: number, characterId: number) {
  const row = await db.single<{ remaining_ms: number }>('SELECT remaining_ms FROM jail_sentences WHERE character_id = ?', [characterId]);
  if (!row) return;
  inmates.set(src, { characterId, remainingMs: Number(row.remaining_ms), lastTick: Date.now(), dirty: false });
  setTimeout(() => { if (inmates.has(src)) { teleport(src, settings().inside); push(src); } }, 3000);
}

export function state(src: number) { push(src); return { jailed: inmates.has(src) }; }

/** Mains levées (reddition) : ne peut que nuire au joueur, la police doit être proche. */
export function setSurrender(src: number, up: boolean) {
  if (up) surrender.set(src, Date.now() + 10_000); else surrender.delete(src);
  return { ok: true };
}

function inmate(src: number) {
  const m = inmates.get(src);
  if (!m) throw new RpcError('NOT_JAILED');
  return m;
}

export function workBegin(src: number, point: number) {
  const m = inmate(src);
  const s = settings();
  const wp = s.workPoints[point];
  const p = posOf(src);
  if (!wp || !p || dist(p, wp) > 2.5) throw new RpcError('TOO_FAR');
  m.work = { point, at: Date.now() };
  return { seconds: s.workSeconds };
}

export async function workFinish(src: number) {
  const m = inmate(src);
  const s = settings();
  const w = m.work;
  if (!w) throw new RpcError('NO_TASK');
  const p = posOf(src);
  if (Date.now() - w.at < s.workSeconds * 1000 - 300) throw new RpcError('TOO_EARLY');
  if (!p || dist(p, s.workPoints[w.point]) > 2.5) throw new RpcError('TOO_FAR');
  m.work = undefined;
  m.remainingMs = workReduce(m.remainingMs, s.workReduceSeconds);
  m.dirty = true;
  if (s.workPay > 0) await money.rewardCash(m.characterId, s.workPay, 'jail.work', `jail.work:${m.characterId}:${w.at}`, 'fw-core:jail');
  push(src);
  return { remainingMs: m.remainingMs, pay: s.workPay };
}

export function escapeBegin(src: number) {
  const m = inmate(src);
  const s = settings();
  const p = posOf(src);
  if (!p || dist(p, s.escapePoint) > 2.5) throw new RpcError('TOO_FAR');
  if (m.escape) throw new RpcError('ALREADY');
  m.escape = { phase: 'forcing', at: Date.now() };
  audit({ actorType: 'SYSTEM', action: 'jail.escape.begin', targetType: 'CHARACTER', targetId: m.characterId });
  return { seconds: s.escapeHoldSeconds };
}

export function escapeFinish(src: number) {
  const m = inmate(src);
  const s = settings();
  const p = posOf(src);
  if (!m.escape || m.escape.phase !== 'forcing') throw new RpcError('NO_TASK');
  if (Date.now() - m.escape.at < s.escapeHoldSeconds * 1000 - 300) throw new RpcError('TOO_EARLY');
  if (!p || dist(p, s.escapePoint) > 3) { m.escape = undefined; throw new RpcError('TOO_FAR'); }
  m.escape = { phase: 'breached', deadline: Date.now() + s.escapeWindowMinutes * 60_000 };
  police.raise(src, 2); // l'alarme sonne
  push(src);
  return { ok: true, minutes: s.escapeWindowMinutes };
}

export function escapeCancel(src: number) {
  const m = inmates.get(src);
  if (m?.escape?.phase === 'forcing') m.escape = undefined;
  return { ok: true };
}

// ── Staff ────────────────────────────────────────────────────────────────────

export async function staffJail(src: number, targetSrc: number, minutes: number, reason: string) {
  const acc = staff.requirePerm(src, 'players.jail');
  const t = staff.target(src, targetSrc);
  if (!t.characterId) throw new RpcError('NO_CHARACTER');
  await imprison(targetSrc, t.characterId, minutes * 60_000, `staff:${reason}`, 0, acc);
  staff.act(src, acc, 'jail', targetSrc, { minutes, reason });
  emitNet('fw:jail:arrested', targetSrc, { level: 0, minutes, fine: 0, staff: true, reason });
  return { ok: true };
}

export async function staffUnjail(src: number, targetSrc: number) {
  const acc = staff.requirePerm(src, 'players.jail');
  staff.target(src, targetSrc);
  if (!inmates.has(targetSrc)) throw new RpcError('NOT_JAILED');
  await release(targetSrc, 'staff');
  staff.act(src, acc, 'unjail', targetSrc);
  return { ok: true };
}

/** Déconnexion : le temps restant est enregistré. */
export async function forget(src: number) {
  const m = inmates.get(src);
  progress.delete(src);
  surrender.delete(src);
  if (!m) return;
  inmates.delete(src);
  m.remainingMs -= Date.now() - m.lastTick;
  if (m.escape?.phase === 'breached') m.remainingMs = escapeFailedRemaining(m.remainingMs); // fuite par déconnexion = échec
  await persist(m).catch((e) => log.warn('persist on drop failed', String(e)));
}

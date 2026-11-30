// Présence de crew → périodes d'activité persistées (D-103), battement serveur, récupération après crash.
import { db, sqlTime, toMs } from '../core/db.ts';
import { publish } from '../core/bus.ts';
import { CrewPresenceTracker, isAfk, type PresenceEvent } from '@domain/production/production.ts';
import { ulid } from '@domain/util/ulid.ts';

const tracker = new CrewPresenceTracker();
const lastInput = new Map<number, number>(); // characterId → ms
const crewOf = new Map<number, number>();    // characterId → crewId (cache de session, invalidé à chaque changement)
export const HEARTBEAT_MS = 60_000;

async function persist(events: PresenceEvent[]): Promise<void> {
  for (const e of events) {
    if (e.type === 'open') {
      // La contrainte uq_one_open_period empêche deux périodes ouvertes (course entre deux connexions).
      await db.query('INSERT IGNORE INTO crew_activity_periods (crew_id, started_at) VALUES (?, ?)', [e.crewId, sqlTime(e.at)]);
    } else {
      await db.query('UPDATE crew_activity_periods SET ended_at = ?, end_reason = ? WHERE crew_id = ? AND ended_at IS NULL', [sqlTime(e.at), e.reason, e.crewId]);
    }
    publish('crew:presenceChanged', { crewId: e.crewId, activeCount: tracker.activeCount(e.crewId) });
  }
}

export async function onCharacterLoaded(characterId: number, crewId: number | null, now: number): Promise<void> {
  lastInput.set(characterId, now);
  if (crewId !== null) {
    crewOf.set(characterId, crewId);
    await persist(tracker.markActive(crewId, characterId, now));
  }
}

export async function onCharacterUnloaded(characterId: number, now: number): Promise<void> {
  const crewId = crewOf.get(characterId);
  lastInput.delete(characterId);
  crewOf.delete(characterId);
  if (crewId !== undefined) await persist(tracker.markInactive(crewId, characterId, now));
}

export async function onCrewChanged(characterId: number, newCrewId: number | null, now: number): Promise<void> {
  const old = crewOf.get(characterId) ?? null;
  if (newCrewId === null) crewOf.delete(characterId);
  else crewOf.set(characterId, newCrewId);
  await persist(tracker.moveMember(old, newCrewId, characterId, now));
}

/** Rapport d'activité client : simple indice, recoupé côté serveur. */
export async function onActivity(characterId: number, idleMs: number, moved: boolean, now: number): Promise<void> {
  const crewId = crewOf.get(characterId);
  const safeIdle = Math.max(0, Math.min(Number(idleMs) || 0, 24 * 3_600_000));
  if (moved || safeIdle < 60_000) lastInput.set(characterId, now - safeIdle);
  const afk = isAfk(lastInput.get(characterId) ?? 0, now);
  if (crewId === undefined) return;
  await persist(afk ? tracker.markInactive(crewId, characterId, now) : tracker.markActive(crewId, characterId, now));
}

/** Au démarrage : ferme les périodes restées ouvertes au dernier battement connu. */
export async function recoverAfterBoot(): Promise<void> {
  const hb = await db.single<{ last_beat_at: string }>('SELECT last_beat_at FROM server_heartbeat WHERE id = 1');
  if (hb) {
    await db.query(
      "UPDATE crew_activity_periods SET ended_at = GREATEST(started_at, ?), end_reason = 'recovered_after_crash' WHERE ended_at IS NULL",
      [sqlTime(toMs(hb.last_beat_at) || Date.now())], // oxmysql renvoie un nombre : reconverti en DATETIME
    );
  }
  const bootId = ulid();
  await db.query('INSERT INTO server_heartbeat (id, boot_id, last_beat_at) VALUES (1, ?, UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE boot_id = VALUES(boot_id), last_beat_at = VALUES(last_beat_at)', [bootId]);
}

/** Battement serveur (appelé par le planificateur toutes les HEARTBEAT_MS). */
export async function heartbeat(): Promise<void> {
  await db.query('UPDATE server_heartbeat SET last_beat_at = UTC_TIMESTAMP(3) WHERE id = 1');
}

export function activeCount(crewId: number): number {
  return tracker.activeCount(crewId);
}

export async function onShutdown(now: number): Promise<void> {
  await persist(tracker.shutdown(now));
}

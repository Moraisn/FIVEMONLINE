// Registre des sessions en mémoire (source réseau → compte / personnage). Source de vérité runtime.
// La persistance (game_sessions) est faite par main.ts / characters.ts.
import { isInWorld } from '@domain/util/world.ts';

export interface Position { x: number; y: number; z: number; heading: number }

export interface Session {
  src: number;
  accountId: number;
  sessionId: number;
  characterId: number | null;
  crewId: number | null;
  lastPosition: Position | null;
  positionDirty: boolean;
}

const bySrc = new Map<number, Session>();
const srcByCharacter = new Map<number, number>();

export function open(src: number, accountId: number, sessionId: number): Session {
  const s: Session = { src, accountId, sessionId, characterId: null, crewId: null, lastPosition: null, positionDirty: false };
  bySrc.set(src, s);
  return s;
}

export function get(src: number): Session | undefined {
  return bySrc.get(src);
}

export function attachCharacter(src: number, characterId: number, crewId: number | null): void {
  const s = bySrc.get(src);
  if (!s) throw new Error('no session');
  s.characterId = characterId;
  s.crewId = crewId;
  srcByCharacter.set(characterId, src);
}

export function close(src: number): Session | undefined {
  const s = bySrc.get(src);
  bySrc.delete(src);
  if (s?.characterId != null) srcByCharacter.delete(s.characterId);
  return s;
}

export function characterOf(src: number): number | null {
  return bySrc.get(src)?.characterId ?? null;
}

/** Source réseau d'un personnage en ligne, sinon null. */
export function srcOf(characterId: number): number | null {
  return srcByCharacter.get(characterId) ?? null;
}

export function setCrew(characterId: number, crewId: number | null): void {
  const src = srcByCharacter.get(characterId);
  const s = src === undefined ? undefined : bySrc.get(src);
  if (s) s.crewId = crewId;
}

export function all(): IterableIterator<Session> {
  return bySrc.values();
}

/** Position lue côté serveur (OneSync) — jamais déclarée par le client. */
export function serverPosition(src: number): Position | null {
  const ped = GetPlayerPed(src);
  if (!ped || !DoesEntityExist(ped)) return null;
  const [x, y, z] = GetEntityCoords(ped);
  if (![x, y, z].every(Number.isFinite) || (x === 0 && y === 0 && z === 0)) return null;
  // Hors de la carte (ped pas encore synchronisé, chargement) : jamais retenu ni enregistré (K-049).
  if (!isInWorld({ x, y, z })) return null;
  return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, z: Math.round(z * 100) / 100, heading: Math.round(GetEntityHeading(ped)) };
}

export function distance(a: Position, b: Position): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

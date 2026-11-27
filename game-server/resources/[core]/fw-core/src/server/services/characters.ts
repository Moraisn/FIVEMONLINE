// Personnages : liste, création, sélection, persistance de la position (lue côté serveur).
import { db, isDuplicate } from '../core/db.ts';
import { config } from '../core/config.ts';
import { publish } from '../core/bus.ts';
import { RpcError } from '../core/rpc.ts';
import * as ledger from '../repo/ledger.ts';
import * as sessions from './sessions.ts';
import { audit } from './audit.ts';
import { loadPublicCrew } from './crews.ts';
import * as presence from './presence.ts';
import type { Appearance } from '@domain/character/appearance.ts';
import { isInWorld } from '@domain/util/world.ts';
import { logger } from '../core/log.ts';

const log = logger('characters');

export interface CharacterSummary { id: number; slot: number; firstName: string; lastName: string; level: number }

export async function list(accountId: number): Promise<CharacterSummary[]> {
  return db.query(
    'SELECT id, slot, first_name AS firstName, last_name AS lastName, level FROM characters WHERE account_id = ? AND deleted_at IS NULL ORDER BY slot',
    [accountId],
  );
}

export async function create(src: number, input: { firstName: string; lastName: string; appearance: Appearance }): Promise<{ id: number }> {
  const s = sessions.get(src);
  if (!s || s.characterId !== null) throw new RpcError('INVALID_STATE');
  const existing = await list(s.accountId);
  if (existing.length >= config.characterSlots) throw new RpcError('SLOT_LIMIT');
  const usedSlots = new Set(existing.map((c) => c.slot));
  let slot = 0;
  while (usedSlots.has(slot)) slot++;

  let id: number;
  try {
    id = await db.insert('INSERT INTO characters (account_id, slot, first_name, last_name, appearance) VALUES (?, ?, ?, ?, ?)', [
      s.accountId, slot, input.firstName, input.lastName, JSON.stringify(input.appearance),
    ]);
  } catch (e) {
    if (isDuplicate(e, 'uq_name')) throw new RpcError('NAME_TAKEN');
    if (isDuplicate(e, 'uq_slot')) throw new RpcError('SLOT_LIMIT'); // double création simultanée
    throw e;
  }
  const cash = await ledger.ensureAccount('PLAYER', id, 'cash');
  const bank = await ledger.ensureAccount('PLAYER', id, 'bank');
  const mint = await ledger.systemAccount('MINT');
  // Dotation initiale : clé déterministe → jamais versée deux fois au même personnage.
  await ledger.post({
    idempotencyKey: `character.starter:${id}`,
    reason: 'character.starter',
    origin: 'fw-core:characters',
    actorCharacterId: id,
    postings: [
      { accountId: mint, amount: -(config.money.startingCash + config.money.startingBank) },
      { accountId: cash, amount: config.money.startingCash },
      { accountId: bank, amount: config.money.startingBank },
    ].filter((p) => p.amount !== 0),
  });
  audit({ actorType: 'PLAYER', actorId: s.accountId, action: 'character.create', targetType: 'character', targetId: id });
  return { id };
}

export async function select(src: number, characterId: number, now: number) {
  const s = sessions.get(src);
  if (!s || s.characterId !== null) throw new RpcError('INVALID_STATE');
  const ch = await db.single<{ id: number; first_name: string; last_name: string; appearance: string; position: string | null; tutorial_step: string }>(
    'SELECT id, first_name, last_name, appearance, position, tutorial_step FROM characters WHERE id = ? AND account_id = ? AND deleted_at IS NULL',
    [characterId, s.accountId],
  );
  if (!ch) throw new RpcError('NOT_FOUND'); // ne révèle pas l'existence d'un personnage d'un autre compte
  if (sessions.srcOf(ch.id) !== null) throw new RpcError('ALREADY_ONLINE');

  const crew = await loadPublicCrew(ch.id);
  sessions.attachCharacter(src, ch.id, crew?.id ?? null);
  SetPlayerRoutingBucket(String(src), 0); // retour dans le monde commun
  await db.query('UPDATE game_sessions SET character_id = ? WHERE id = ?', [ch.id, s.sessionId]);

  Player(src).state.set('fw:char', { id: ch.id, name: `${ch.first_name} ${ch.last_name}` }, true);
  Player(src).state.set('fw:crew', crew, true);
  await presence.onCharacterLoaded(ch.id, crew?.id ?? null, now);
  publish('session:characterLoaded', { src, characterId: ch.id, crewId: crew?.id ?? null });

  // Position enregistrée hors de la carte (ancienne donnée corrompue) : point d'apparition par défaut (K-049).
  const stored = ch.position ? (JSON.parse(ch.position) as sessions.Position) : null;
  const position = stored && isInWorld(stored) ? stored : config.defaultSpawn;
  if (stored && !isInWorld(stored)) log.warn('stored position out of world, default spawn used', { characterId: ch.id, position: stored });
  return {
    id: ch.id,
    firstName: ch.first_name,
    lastName: ch.last_name,
    appearance: JSON.parse(ch.appearance),
    position,
    tutorialStep: ch.tutorial_step,
  };
}

/** Échantillonnage serveur des positions (planificateur), sans aucune donnée client. */
export function samplePositions(): void {
  for (const s of sessions.all()) {
    if (s.characterId === null) continue;
    const p = sessions.serverPosition(s.src);
    if (!p) continue;
    const prev = s.lastPosition;
    if (!prev || sessions.distance(prev, p) > 1) {
      s.lastPosition = p;
      s.positionDirty = true;
    }
  }
}

export async function persistPositions(): Promise<void> {
  for (const s of sessions.all()) {
    if (s.characterId === null || !s.positionDirty || !s.lastPosition) continue;
    s.positionDirty = false;
    await db.query('UPDATE characters SET position = ? WHERE id = ?', [JSON.stringify(s.lastPosition), s.characterId]);
  }
}

export async function unload(s: sessions.Session, reason: string, now: number): Promise<void> {
  if (s.characterId === null) return;
  const last = sessions.serverPosition(s.src) ?? s.lastPosition;
  if (last) await db.query('UPDATE characters SET position = ? WHERE id = ?', [JSON.stringify(last), s.characterId]);
  await presence.onCharacterUnloaded(s.characterId, now);
  publish('session:characterUnloaded', { src: s.src, characterId: s.characterId, reason });
}

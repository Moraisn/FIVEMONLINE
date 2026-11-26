// Faim et soif (repris de Vision). Valeurs tenues par le serveur, baisse chaque minute pour les personnages
// en jeu, persistées (characters.needs) toutes les 5 minutes et à la déconnexion. Réglages : Gestion → Variables de jeu.
// À 0 %, le client perd des points de vie (ordre serveur). STATUT : compilé, non exécuté avec un client.
import { db } from '../core/db.ts';
import { logger } from '../core/log.ts';
import * as sessions from './sessions.ts';
import * as cfg from './config.ts';
import { consume as applyItem, decay, FULL, isStarving, parseNeeds, type Needs } from '@domain/character/needs.ts';

const log = logger('needs');
const state = new Map<number, Needs>(); // characterId → besoins
let ticks = 0;

type Gameplay = { needsEnabled: boolean; hungerPerMinute: number; thirstPerMinute: number; needsDamage: number };
const settings = () => cfg.get<Gameplay>('gameplay');

export function get(characterId: number): Needs {
  return state.get(characterId) ?? FULL;
}

function push(characterId: number) {
  const src = sessions.srcOf(characterId);
  if (src === null) return;
  const s = settings();
  emitNet('fw:needs', src, { ...get(characterId), enabled: s.needsEnabled !== false });
}

export async function load(characterId: number) {
  const row = await db.single<{ needs: string | null }>('SELECT needs FROM characters WHERE id = ?', [characterId]);
  state.set(characterId, parseNeeds(row?.needs ? JSON.parse(row.needs) : null));
  push(characterId);
}

export async function save(characterId: number) {
  const n = state.get(characterId);
  if (!n) return;
  await db.update('UPDATE characters SET needs = ? WHERE id = ?', [JSON.stringify(n), characterId]);
}

export async function unload(characterId: number) {
  await save(characterId).catch((e) => log.warn('save failed', { characterId, err: String(e) }));
  state.delete(characterId);
}

/** Consommable (données de l'item : hunger / thirst). */
export function consume(characterId: number, data: Record<string, unknown>) {
  state.set(characterId, applyItem(get(characterId), data));
  push(characterId);
}

/** Remise à 100 % (soin staff). */
export function refill(characterId: number) {
  state.set(characterId, { ...FULL });
  push(characterId);
}

export function start() {
  setInterval(() => {
    const s = settings();
    ticks++;
    for (const sess of sessions.all()) {
      if (!sess.characterId) continue;
      if (!state.has(sess.characterId)) continue;
      if (s.needsEnabled !== false) {
        const next = decay(get(sess.characterId), s, 1);
        state.set(sess.characterId, next);
        if (isStarving(next) && s.needsDamage > 0) emitNet('fw:needs:damage', sess.src, s.needsDamage);
      }
      push(sess.characterId);
    }
    if (ticks % 5 === 0) {
      for (const id of state.keys()) save(id).catch((e) => log.warn('save failed', { id, err: String(e) }));
    }
  }, 60_000);
}

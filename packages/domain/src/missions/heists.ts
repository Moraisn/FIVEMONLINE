// Gros braquages en plusieurs temps (D-120) : préparations (missions « braquage ») puis finale, lancées depuis
// le tableau d'une planque possédée. Progression par meneur ; la finale réussie remet à zéro et ouvre une recharge.
// Logique pure : fw-core/services/heists.ts persiste (heist_progress) et branche le moteur de missions.

export interface HeistDef {
  id: string;
  label: string;
  description: string;
  preps: string[];          // identifiants de missions (module Missions, « braquage uniquement »)
  finale: string;           // identifiant de la mission finale
  minPlayers: number;       // participants minimum pour la finale (meneur + crew proche)
  minLevel?: number;        // niveau du meneur requis (progression)
  cooldownMinutes: number;  // après une finale réussie
  enabled: boolean;
}

export interface HeistProgress { prepsDone: string[]; cooldownUntil: number }
export const EMPTY_PROGRESS: HeistProgress = { prepsDone: [], cooldownUntil: 0 };

export type HeistError = 'HEIST_DISABLED' | 'ON_COOLDOWN' | 'NOT_IN_HEIST' | 'PREP_DONE' | 'PREPS_INCOMPLETE' | 'NOT_ENOUGH_PLAYERS';

export function remainingPreps(def: HeistDef, p: HeistProgress): string[] {
  return def.preps.filter((m) => !p.prepsDone.includes(m));
}

/** Le meneur peut-il lancer cette mission du braquage maintenant ? */
export function canLaunch(def: HeistDef, p: HeistProgress, missionId: string, players: number, now: number): HeistError | null {
  if (!def.enabled) return 'HEIST_DISABLED';
  if (p.cooldownUntil > now) return 'ON_COOLDOWN';
  if (missionId === def.finale) {
    if (remainingPreps(def, p).length > 0) return 'PREPS_INCOMPLETE';
    if (players < def.minPlayers) return 'NOT_ENOUGH_PLAYERS';
    return null;
  }
  if (!def.preps.includes(missionId)) return 'NOT_IN_HEIST';
  if (p.prepsDone.includes(missionId)) return 'PREP_DONE';
  return null;
}

/** Mission du braquage réussie : préparation cochée, ou finale → remise à zéro + recharge. */
export function recordSuccess(def: HeistDef, p: HeistProgress, missionId: string, now: number): HeistProgress {
  if (missionId === def.finale) return { prepsDone: [], cooldownUntil: now + def.cooldownMinutes * 60_000 };
  if (def.preps.includes(missionId) && !p.prepsDone.includes(missionId)) return { ...p, prepsDone: [...p.prepsDone, missionId] };
  return p;
}

/** Braquage(s) auquel appartient une mission (préparation ou finale). */
export function heistsOfMission(defs: readonly HeistDef[], missionId: string): HeistDef[] {
  return defs.filter((h) => h.finale === missionId || h.preps.includes(missionId));
}

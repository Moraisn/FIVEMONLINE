// Effets des paliers de surveillance (GAME_DESIGN §6, D-131) — logique pure, sans IO.
// - « contrôles » : contrôle routier (la patrouille fait signe de s'arrêter ; fuir = recherché).
// - « enquête » : la police démarre plus haut en étoiles.
// - « interceptions » : des unités attendent devant le bien à la sortie.
// Le palier retenu est le plus élevé entre celui du joueur et celui de son crew.
import { tierOf, type HeatConfig, type HeatTier } from './heat.ts';

const ORDER: readonly HeatTier[] = ['none', 'checks', 'investigation', 'interception', 'raid'];

export const tierRank = (t: HeatTier) => ORDER.indexOf(t);
export const tierAtLeast = (t: HeatTier, min: HeatTier) => tierRank(t) >= tierRank(min);

/** Palier effectif : le plus élevé du joueur et de son crew. */
export function effectiveTier(playerHeat: number, crewHeat: number | null, cfg: HeatConfig): HeatTier {
  return tierOf(Math.max(playerHeat, crewHeat ?? 0), cfg);
}

/** « Enquête » : niveau de départ quand un joueur passe de 0 à `to` étoiles (plafonné à 5). */
export function investigationStart(from: number, to: number, tier: HeatTier, bonusStars: number): number {
  if (from !== 0 || to <= 0 || !tierAtLeast(tier, 'investigation')) return to;
  return Math.max(to, Math.min(5, to + Math.max(0, Math.floor(bonusStars))));
}

/** Tirage avec délai minimum par joueur (contrôles, interceptions). */
export function rollWithCooldown(lastAt: number | null, now: number, cooldownMs: number, chancePercent: number, rng: number): boolean {
  if (lastAt !== null && now - lastAt < cooldownMs) return false;
  return rng * 100 < Math.max(0, Math.min(100, chancePercent));
}

// ── Contrôle routier ────────────────────────────────────────────────────────────────────────
// 'pullover' : le joueur doit s'arrêter (vitesse < stopSpeed pendant stillMs) avant pulloverMs.
// 'inspection' : l'agent vient à la portière ; s'éloigner de plus de leaveRadius du point d'arrêt = fuite.
export interface StopRules { pulloverMs: number; stillMs: number; inspectMs: number; stopSpeed: number; leaveRadius: number }
export const DEFAULT_STOP: StopRules = { pulloverMs: 30_000, stillMs: 3_000, inspectMs: 12_000, stopSpeed: 1.5, leaveRadius: 40 };

export interface StopState { phase: 'pullover' | 'inspection'; startedAt: number; stillSince: number | null; inspectAt: number | null; at: { x: number; y: number } | null }
export type StopEvent = 'continue' | 'stopped' | 'fled' | 'done';

export const newStop = (now: number): StopState => ({ phase: 'pullover', startedAt: now, stillSince: null, inspectAt: null, at: null });

/**
 * Avance le contrôle d'un pas. `speed` (m/s) et `pos` sont mesurés par le serveur.
 * Renvoie le nouvel état et l'événement : 'stopped' (passage en inspection), 'fled', 'done' (contrôle terminé).
 */
export function stopStep(s: StopState, now: number, speed: number, pos: { x: number; y: number }, r: StopRules = DEFAULT_STOP): { state: StopState; event: StopEvent } {
  if (s.phase === 'pullover') {
    if (speed <= r.stopSpeed) {
      const since = s.stillSince ?? now;
      if (now - since >= r.stillMs) return { state: { ...s, phase: 'inspection', stillSince: since, inspectAt: now, at: { ...pos } }, event: 'stopped' };
      return { state: { ...s, stillSince: since }, event: 'continue' };
    }
    if (now - s.startedAt >= r.pulloverMs) return { state: s, event: 'fled' };
    return { state: { ...s, stillSince: null }, event: 'continue' };
  }
  const at = s.at ?? pos;
  if (Math.hypot(pos.x - at.x, pos.y - at.y) > r.leaveRadius) return { state: s, event: 'fled' };
  if (now - (s.inspectAt ?? now) >= r.inspectMs) return { state: s, event: 'done' };
  return { state: s, event: 'continue' };
}

/** Fouille : contrebande trouvée si le joueur en porte et que le tirage réussit. */
export const searchFinds = (contrabandCount: number, searchChancePercent: number, rng: number) =>
  contrabandCount > 0 && rng * 100 < Math.max(0, Math.min(100, searchChancePercent));

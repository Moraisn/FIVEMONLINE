// Descentes de police sur les biens (GAME_DESIGN §6, D-129) — logique pure, sans IO.
// Règles non négociables du cahier des charges : jamais plus de 30 % d'un stock saisi par descente, jamais deux
// descentes sur le même bien en moins de 48 h. Seule la contrebande est saisie (types d'objets choisis en Gestion).
import type { Slot } from '../inventory/inventory.ts';
import { RAID_RULES } from './heat.ts';

export interface Seized { name: string; count: number }

/**
 * Saisie : pour chaque objet de contrebande, au plus `ratio` (plafonné à 30 %) de la quantité totale, arrondi
 * vers le bas (un stock de 3 armes ne perd rien à 30 %, un stock de 10 en perd 3). Les cases avec métadonnées
 * (armes numérotées) partent entières ; les piles sont entamées. Renvoie le nouveau contenu et le détail.
 */
export function planSeizure(slots: readonly Slot[], typeOf: (name: string) => string | undefined, seizable: ReadonlySet<string>, ratio: number): { slots: Slot[]; seized: Seized[] } {
  const r = Math.max(0, Math.min(RAID_RULES.maxSeizureRatio, ratio));
  const out = slots.map((s) => ({ ...s, meta: { ...s.meta } }));
  const totals = new Map<string, number>();
  for (const s of out) {
    const t = typeOf(s.name);
    if (t && seizable.has(t)) totals.set(s.name, (totals.get(s.name) ?? 0) + s.count);
  }
  const seized: Seized[] = [];
  for (const [name, total] of totals) {
    let left = Math.floor(total * r);
    if (left <= 0) continue;
    const taken = left;
    // Piles d'abord (les plus grosses), puis cases unitaires.
    const mine = out.filter((s) => s.name === name).sort((a, b) => b.count - a.count);
    for (const s of mine) {
      if (left === 0) break;
      const take = Math.min(s.count, left);
      s.count -= take;
      left -= take;
    }
    seized.push({ name, count: taken - left });
  }
  return { slots: out.filter((s) => s.count > 0), seized };
}

/** Chance qu'une descente ait lieu à ce contrôle (surveillance au-dessus du seuil, bien sans descente depuis 48 h). */
export function raidRoll(heat: number, threshold: number, chancePercent: number, lastRaidAt: number | null, now: number, rng: number, cooldownMs = RAID_RULES.cooldownMs): boolean {
  if (heat < threshold) return false;
  if (lastRaidAt !== null && now - lastRaidAt < Math.max(cooldownMs, RAID_RULES.cooldownMs)) return false;
  return rng * 100 < Math.max(0, Math.min(100, chancePercent));
}

// ── Assaut d'une descente (D-130) : les policiers arrivent au bien, les défenseurs ont un temps limité ──────────
// Vague 1 au début, vague 2 (renforts) à `wave2AtMs` ou dès que la vague 1 est éliminée. Tous éliminés après la
// vague 2 → descente repoussée (annulée pour le moment) ; un policier encore debout à la fin du temps → saisie.
export interface AssaultRules { durationMs: number; wave2AtMs: number }
export interface AssaultState { startedAt: number; wave2Spawned: boolean }
export type AssaultStep = 'continue' | 'spawn_wave2' | 'repelled' | 'seize';

export function assaultStep(s: AssaultState, now: number, alive: number, r: AssaultRules): AssaultStep {
  const elapsed = now - s.startedAt;
  if (!s.wave2Spawned) return alive === 0 || elapsed >= Math.min(r.wave2AtMs, r.durationMs) ? 'spawn_wave2' : 'continue';
  if (alive === 0) return 'repelled';
  if (elapsed >= r.durationMs) return 'seize';
  return 'continue';
}

/** Personne pour défendre (propriétaire / crew hors ligne) : la descente attend. */
export const shouldPostpone = (defendersOnline: number) => defendersOnline <= 0;

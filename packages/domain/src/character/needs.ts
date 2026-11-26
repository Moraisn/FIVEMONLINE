// Faim et soif (repris de Vision) : valeurs 0..100, baisse par minute, effet des consommables.
// Logique pure : le serveur (fw-core/services/needs.ts) tient l'horloge et persiste.

export interface Needs { hunger: number; thirst: number }
export interface NeedRates { hungerPerMinute: number; thirstPerMinute: number }

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n * 100) / 100));

export const FULL: Needs = { hunger: 100, thirst: 100 };

export function parseNeeds(raw: unknown): Needs {
  const r = (raw ?? {}) as Partial<Needs>;
  const h = Number(r.hunger), t = Number(r.thirst);
  return { hunger: Number.isFinite(h) ? clamp(h) : 100, thirst: Number.isFinite(t) ? clamp(t) : 100 };
}

/** Baisse après `minutes` écoulées. */
export function decay(n: Needs, rates: NeedRates, minutes: number): Needs {
  return { hunger: clamp(n.hunger - rates.hungerPerMinute * minutes), thirst: clamp(n.thirst - rates.thirstPerMinute * minutes) };
}

/** Effet d'un consommable (données d'item Vision : hunger / thirst, positifs ou négatifs). */
export function consume(n: Needs, data: Record<string, unknown>): Needs {
  const h = Number(data.hunger) || 0, t = Number(data.thirst) || 0;
  return { hunger: clamp(n.hunger + h), thirst: clamp(n.thirst + t) };
}

export const isStarving = (n: Needs) => n.hunger <= 0 || n.thirst <= 0;

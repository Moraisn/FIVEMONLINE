// Recherche immédiate 0–5 étoiles (serveur autoritatif, D-107).

export type WantedLevel = 0 | 1 | 2 | 3 | 4 | 5;

export interface WantedState {
  level: WantedLevel;
  /** Dernière fois qu'une unité a eu le suspect en vue (ms). */
  lastSeenAt: number;
  /** Dernière position connue (centre de la zone de recherche). */
  lastKnown: { x: number; y: number } | null;
  /** Points accumulés au niveau courant (escalade progressive). */
  points: number;
}

export interface WantedConfig {
  /** Temps hors de vue requis pour perdre la recherche, par niveau (index = niveau). */
  escapeMs: readonly number[];
  /** Rayon de la zone de recherche par niveau (m). */
  searchRadius: readonly number[];
  /** Points nécessaires pour monter d'un niveau, par niveau courant. */
  escalatePoints: readonly number[];
}

export const DEFAULT_WANTED: WantedConfig = {
  escapeMs: [0, 20_000, 35_000, 55_000, 80_000, 110_000],
  searchRadius: [0, 250, 400, 650, 900, 1200],
  escalatePoints: [1, 100, 120, 150, 200, Infinity],
};

export const CLEAR: WantedState = { level: 0, lastSeenAt: 0, lastKnown: null, points: 0 };

/** Gravité d'une infraction : niveau minimal imposé + points d'escalade. */
export interface Offense {
  minLevel: WantedLevel;
  points: number;
}

export const OFFENSES = {
  vehicle_theft: { minLevel: 1, points: 40 },
  assault_civilian: { minLevel: 1, points: 50 },
  shots_fired: { minLevel: 2, points: 60 },
  attack_police: { minLevel: 3, points: 120 },
  kill_civilian: { minLevel: 2, points: 90 },
  kill_police: { minLevel: 3, points: 200 },
  mission_alarm: { minLevel: 2, points: 0 },
  prison_escape: { minLevel: 3, points: 0 },
} satisfies Record<string, Offense>;

export type OffenseKey = keyof typeof OFFENSES;

export function reportOffense(s: WantedState, offense: Offense, at: number, pos: { x: number; y: number }, cfg: WantedConfig = DEFAULT_WANTED): WantedState {
  let level = Math.max(s.level, offense.minLevel) as WantedLevel;
  let points = (level === s.level ? s.points : 0) + offense.points;
  while (level < 5 && points >= cfg.escalatePoints[level]) {
    points -= cfg.escalatePoints[level];
    level = (level + 1) as WantedLevel;
  }
  if (level === 5) points = 0;
  return { level, points, lastSeenAt: at, lastKnown: pos };
}

/** Une unité confirme le contact visuel (rapport client validé par le serveur). */
export function sighted(s: WantedState, at: number, pos: { x: number; y: number }): WantedState {
  if (s.level === 0) return s;
  return { ...s, lastSeenAt: at, lastKnown: pos };
}

/** Évaluation périodique : perte de la recherche si hors de vue assez longtemps. */
export function evaluate(s: WantedState, now: number, cfg: WantedConfig = DEFAULT_WANTED): WantedState {
  if (s.level === 0) return s;
  if (now - s.lastSeenAt >= cfg.escapeMs[s.level]) return { ...CLEAR };
  return s;
}

export function secondsUntilEscape(s: WantedState, now: number, cfg: WantedConfig = DEFAULT_WANTED): number {
  if (s.level === 0) return 0;
  return Math.max(0, Math.ceil((cfg.escapeMs[s.level] - (now - s.lastSeenAt)) / 1000));
}

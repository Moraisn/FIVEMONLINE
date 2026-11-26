// Surveillance persistante (brief §24). Valeur 0–1000 stockée avec sa date ; décroissance
// exponentielle calculée à la lecture (aucune tâche périodique).

export interface HeatRecord {
  heat: number;
  updatedAt: number;
}

export interface HeatConfig {
  max: number;
  halfLifeMs: number;
  thresholds: { checks: number; investigation: number; interception: number; raid: number };
}

export const DEFAULT_HEAT: HeatConfig = {
  max: 1000,
  halfLifeMs: 72 * 3_600_000, // 72 h réelles
  thresholds: { checks: 200, investigation: 400, interception: 600, raid: 800 },
};

export function currentHeat(r: HeatRecord, now: number, cfg: HeatConfig = DEFAULT_HEAT): number {
  const dt = Math.max(0, now - r.updatedAt);
  return Math.floor(r.heat * Math.pow(0.5, dt / cfg.halfLifeMs));
}

export function addHeat(r: HeatRecord, delta: number, now: number, cfg: HeatConfig = DEFAULT_HEAT): HeatRecord {
  const base = currentHeat(r, now, cfg);
  return { heat: Math.max(0, Math.min(cfg.max, base + Math.round(delta))), updatedAt: now };
}

export type HeatTier = 'none' | 'checks' | 'investigation' | 'interception' | 'raid';

export function tierOf(heat: number, cfg: HeatConfig = DEFAULT_HEAT): HeatTier {
  const t = cfg.thresholds;
  if (heat >= t.raid) return 'raid';
  if (heat >= t.interception) return 'interception';
  if (heat >= t.investigation) return 'investigation';
  if (heat >= t.checks) return 'checks';
  return 'none';
}

/** Protection anti-blocage : saisie maximale par descente et délai entre descentes (GAME_DESIGN §6). */
export const RAID_RULES = { maxSeizureRatio: 0.3, cooldownMs: 48 * 3_600_000, heatReliefAfterRaid: -350 } as const;

export function raidAllowed(lastRaidAt: number | null, now: number): boolean {
  return lastRaidAt === null || now - lastRaidAt >= RAID_RULES.cooldownMs;
}

export function seizureAmount(stock: number): number {
  return Math.floor(stock * RAID_RULES.maxSeizureRatio);
}

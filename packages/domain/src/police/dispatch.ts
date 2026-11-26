// Directeur de police : regroupe les suspects en incidents partagés et alloue un budget d'unités.
// Objectif : le nombre de PNJ ne croît pas linéairement avec le nombre de joueurs recherchés.

import type { WantedLevel } from './wanted.ts';

export interface Suspect {
  playerId: number;
  level: WantedLevel;
  x: number;
  y: number;
}

export interface Incident {
  id: string;
  suspects: number[];
  level: WantedLevel;
  center: { x: number; y: number };
  desiredUnits: number;
  allocatedUnits: number;
  allowHeli: boolean;
  allowRoadblocks: boolean;
}

export interface DispatchConfig {
  clusterRadius: number;
  /** PNJ (agents) désirés par niveau. */
  unitsPerLevel: readonly number[];
  /** Agents supplémentaires par suspect additionnel dans un incident (rendement décroissant). */
  extraPerSuspect: number;
  globalBudget: number;
  /** Au-delà de cette fraction du budget : mode dégradé (pas d'hélico ni de barrage). */
  degradeAt: number;
}

export const DEFAULT_DISPATCH: DispatchConfig = {
  clusterRadius: 250,
  unitsPerLevel: [0, 4, 8, 12, 18, 24],
  extraPerSuspect: 2,
  globalBudget: 120,
  degradeAt: 0.8,
};

function dist2(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

/** Regroupement glouton par niveau décroissant (les suspects les plus recherchés « ancrent » l'incident). */
export function clusterSuspects(suspects: readonly Suspect[], cfg: DispatchConfig = DEFAULT_DISPATCH): Suspect[][] {
  const r2 = cfg.clusterRadius * cfg.clusterRadius;
  const pending = suspects.filter((s) => s.level > 0).sort((a, b) => b.level - a.level || a.playerId - b.playerId);
  const clusters: Suspect[][] = [];
  for (const s of pending) {
    const target = clusters.find((c) => dist2(c[0], s) <= r2);
    if (target) target.push(s);
    else clusters.push([s]);
  }
  return clusters;
}

export function planDispatch(suspects: readonly Suspect[], cfg: DispatchConfig = DEFAULT_DISPATCH): { incidents: Incident[]; totalAllocated: number; degraded: boolean } {
  const clusters = clusterSuspects(suspects, cfg);
  const incidents: Incident[] = clusters.map((c) => {
    const level = c[0].level;
    const cx = c.reduce((s, p) => s + p.x, 0) / c.length;
    const cy = c.reduce((s, p) => s + p.y, 0) / c.length;
    const desired = cfg.unitsPerLevel[level] + cfg.extraPerSuspect * Math.ceil(Math.log2(c.length));
    return {
      id: `inc-${c.map((p) => p.playerId).sort((a, b) => a - b).join('-')}`,
      suspects: c.map((p) => p.playerId),
      level,
      center: { x: cx, y: cy },
      desiredUnits: desired,
      allocatedUnits: 0,
      allowHeli: level >= 3,
      allowRoadblocks: level >= 3,
    };
  });

  const totalDesired = incidents.reduce((s, i) => s + i.desiredUnits, 0);
  let remaining = cfg.globalBudget;
  if (totalDesired <= remaining) {
    for (const i of incidents) i.allocatedUnits = i.desiredUnits;
    remaining -= totalDesired;
  } else {
    // Allocation proportionnelle, minimum 2 agents par incident, priorité aux niveaux élevés pour le reliquat.
    const order = [...incidents].sort((a, b) => b.level - a.level);
    for (const i of order) {
      const share = Math.max(2, Math.floor((i.desiredUnits / totalDesired) * cfg.globalBudget));
      i.allocatedUnits = Math.min(i.desiredUnits, share, remaining);
      remaining -= i.allocatedUnits;
    }
    for (const i of order) {
      if (remaining <= 0) break;
      const add = Math.min(remaining, i.desiredUnits - i.allocatedUnits);
      i.allocatedUnits += add;
      remaining -= add;
    }
  }
  const totalAllocated = cfg.globalBudget - remaining;
  const degraded = totalAllocated >= cfg.globalBudget * cfg.degradeAt;
  if (degraded) for (const i of incidents) { i.allowHeli = i.level >= 5; i.allowRoadblocks = false; }
  return { incidents, totalAllocated, degraded };
}

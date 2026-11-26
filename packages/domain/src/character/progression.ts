// Progression (XP et niveaux) des personnages et des crews. Logique pure : courbe, gains par activité.
// Le serveur (fw-core/services/progression.ts) écrit l'XP en base et annonce les montées de niveau.

export interface Curve { base: number; growth: number; maxLevel: number }

/** XP cumulée nécessaire pour ATTEINDRE le niveau `level` (niveau 1 = 0 XP). */
export function xpForLevel(level: number, c: Curve): number {
  let total = 0;
  for (let i = 1; i < Math.min(level, c.maxLevel); i++) total += Math.round(c.base * c.growth ** (i - 1));
  return total;
}

export function levelFromXp(xp: number, c: Curve): number {
  let level = 1;
  while (level < c.maxLevel && xp >= xpForLevel(level + 1, c)) level++;
  return level;
}

/** Progression vers le niveau suivant : XP dans le niveau, XP nécessaire, pourcentage (0-100). */
export function progressOf(xp: number, c: Curve) {
  const level = levelFromXp(xp, c);
  const from = xpForLevel(level, c);
  const to = level >= c.maxLevel ? from : xpForLevel(level + 1, c);
  const span = Math.max(1, to - from);
  return { level, current: xp - from, needed: to - from, percent: level >= c.maxLevel ? 100 : Math.floor(((xp - from) / span) * 100), nextAt: to };
}

export interface XpRules { mission: number; perThousand: number; heistPrep: number; heistFinale: number; robbery: number; crewSharePercent: number }

/** XP d'une mission réussie (par participant) : base + bonus selon la récompense ; bonus braquage. */
export function missionXp(reward: number, kind: 'mission' | 'prep' | 'finale', r: XpRules): number {
  const base = r.mission + Math.floor(Math.max(0, reward) / 1000) * r.perThousand;
  return base + (kind === 'prep' ? r.heistPrep : kind === 'finale' ? r.heistFinale : 0);
}

/** Part de l'XP d'un membre reversée à son crew. */
export function crewShare(xp: number, r: XpRules): number {
  return Math.floor((Math.max(0, xp) * Math.max(0, Math.min(100, r.crewSharePercent))) / 100);
}

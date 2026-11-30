// Directeur de police v0 — règles pures complétant wanted.ts / dispatch.ts.
// Vue des unités : calculée par le SERVEUR à partir des positions réseau des unités (OneSync), jamais déclarée
// par le client. v0 : proximité (pas de ligne de vue côté serveur).
import { DEFAULT_WANTED, type WantedConfig, type WantedLevel } from './wanted.ts';
import { DEFAULT_DISPATCH, type DispatchConfig } from './dispatch.ts';

export interface Vec2 { x: number; y: number }

export interface PoliceSettings {
  enabled: boolean;
  sightRadius: number;          // m : une unité à cette distance « voit » le suspect
  escapeSeconds: number[];      // index = niveau (0..5)
  unitsPerLevel: number[];      // agents désirés par niveau (0..5)
  globalBudget: number;
  clearOnDeath: boolean;        // v0 : la mort du suspect efface la recherche (arrestation à venir)
}

export const DEFAULT_POLICE: PoliceSettings = {
  enabled: true,
  sightRadius: 70,
  escapeSeconds: DEFAULT_WANTED.escapeMs.map((ms) => ms / 1000),
  unitsPerLevel: [...DEFAULT_DISPATCH.unitsPerLevel],
  globalBudget: DEFAULT_DISPATCH.globalBudget,
  clearOnDeath: true,
};

export function wantedConfigOf(s: PoliceSettings): WantedConfig {
  return { ...DEFAULT_WANTED, escapeMs: s.escapeSeconds.map((x) => x * 1000) };
}

export function dispatchConfigOf(s: PoliceSettings): DispatchConfig {
  return { ...DEFAULT_DISPATCH, unitsPerLevel: s.unitsPerLevel, globalBudget: s.globalBudget };
}

/** Une unité au moins est assez proche du suspect. */
export function isSighted(suspect: Vec2, units: readonly Vec2[], radius: number): boolean {
  const r2 = radius * radius;
  return units.some((u) => (u.x - suspect.x) ** 2 + (u.y - suspect.y) ** 2 <= r2);
}

/** Équipage : 2 agents par véhicule ; hélicoptère seulement si autorisé et niveau ≥ 3. */
export function vehiclesFor(agents: number): number {
  return Math.ceil(Math.max(0, agents) / 2);
}

/** Armement des agents selon le niveau. */
export function weaponFor(level: WantedLevel): 'WEAPON_STUNGUN' | 'WEAPON_PUMPSHOTGUN' | 'WEAPON_CARBINERIFLE' {
  return level >= 4 ? 'WEAPON_CARBINERIFLE' : level >= 2 ? 'WEAPON_PUMPSHOTGUN' : 'WEAPON_STUNGUN';
}

/** Validation des réglages (bornes et longueurs), utilisée par le module Gestion « police ». */
export function validPoliceSettings(s: PoliceSettings): string | null {
  if (s.escapeSeconds.length !== 6 || s.unitsPerLevel.length !== 6) return '6 valeurs attendues (niveaux 0 à 5)';
  if (s.escapeSeconds.some((x, i) => !Number.isInteger(x) || x < 0 || x > 900 || (i > 0 && x < 5))) return 'délais : 5 à 900 s';
  if (s.unitsPerLevel.some((x, i) => !Number.isInteger(x) || x < 0 || x > 40 || (i === 0 && x !== 0))) return 'agents : 0 à 40 (0 au niveau 0)';
  return null;
}

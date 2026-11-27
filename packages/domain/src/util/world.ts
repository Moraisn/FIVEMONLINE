// Limites de la carte GTA V (avec marge) : toute position hors de ces bornes est invalide.
// Une position aberrante enregistrée (ex. y = -27648, relevée pendant un chargement) fait planter le client
// au spawn (« <<unknown pool>> Pool Full, Size == 256 », position NaN) — voir K-049.
export const WORLD_BOUNDS = { minX: -4600, maxX: 4800, minY: -4600, maxY: 8600, minZ: -250, maxZ: 2800 } as const;

export function isInWorld(p: { x: unknown; y: unknown; z: unknown } | null | undefined): boolean {
  if (!p) return false;
  const { x, y, z } = p as { x: number; y: number; z: number };
  if (![x, y, z].every((v) => typeof v === 'number' && Number.isFinite(v))) return false;
  const b = WORLD_BOUNDS;
  return x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY && z >= b.minZ && z <= b.maxZ;
}

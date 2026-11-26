// Inventaire (grille Vision : 4 colonnes par catégorie, lignes illimitées, limite de poids) — logique pure, sans IO.
// Le serveur est seul à appliquer ces opérations ; le client ne fait que les demander.

export type Category = 'items' | 'weapons' | 'clothes' | 'keys';
export const COLUMNS = 4;

export interface ItemDef {
  name: string;
  label: string;
  weight: number;            // kg par unité
  type: 'objects' | 'consumable' | 'weapon' | 'ammo' | 'gpb' | 'drugs' | 'clothes' | 'keys';
  stackable: boolean;
  usable: boolean;
  data: Record<string, unknown>;
}

export interface Slot {
  name: string;
  count: number;
  category: Category;
  x: number;
  y: number;
  meta: Record<string, unknown>;   // numéro de série, munitions, vêtement, note…
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = <T>(error: string): Result<T> => ({ ok: false, error });

export function categoryOf(def: Pick<ItemDef, 'type'>): Category {
  if (def.type === 'weapon') return 'weapons';
  if (def.type === 'clothes') return 'clothes';
  if (def.type === 'keys') return 'keys';
  return 'items';
}

const hasMeta = (m: Record<string, unknown>) => Object.keys(m).length > 0;
const at = (slots: readonly Slot[], c: Category, x: number, y: number) => slots.findIndex((s) => s.category === c && s.x === x && s.y === y);

export function weightOf(slots: readonly Slot[], defs: ReadonlyMap<string, ItemDef>): number {
  let w = 0;
  for (const s of slots) w += (defs.get(s.name)?.weight ?? 0) * s.count;
  return Math.round(w * 1000) / 1000;
}

/** Première case libre d'une catégorie (lecture ligne par ligne). */
export function firstFree(slots: readonly Slot[], c: Category): { x: number; y: number } {
  for (let y = 0; ; y++) for (let x = 0; x < COLUMNS; x++) if (at(slots, c, x, y) === -1) return { x, y };
}

/** Ajout : empile sur une pile existante (objet empilable, sans métadonnées) sinon nouvelle case. */
export function add(slots: readonly Slot[], defs: ReadonlyMap<string, ItemDef>, name: string, count: number, maxWeight: number, meta: Record<string, unknown> = {}): Result<Slot[]> {
  const def = defs.get(name);
  if (!def) return fail('UNKNOWN_ITEM');
  if (!Number.isSafeInteger(count) || count <= 0) return fail('INVALID_COUNT');
  if (weightOf(slots, defs) + def.weight * count > maxWeight + 1e-9) return fail('TOO_HEAVY');
  const c = categoryOf(def);
  const out = slots.map((s) => ({ ...s }));
  if (def.stackable && !hasMeta(meta)) {
    const pile = out.find((s) => s.name === name && !hasMeta(s.meta));
    if (pile) { pile.count += count; return { ok: true, value: out }; }
    const p = firstFree(out, c);
    out.push({ name, count, category: c, ...p, meta: {} });
    return { ok: true, value: out };
  }
  // Non empilable ou avec métadonnées (arme numérotée…) : une case par unité.
  for (let i = 0; i < count; i++) out.push({ name, count: 1, category: c, ...firstFree(out, c), meta: { ...meta } });
  return { ok: true, value: out };
}

/** Retrait depuis une case précise (ou toutes les piles sans métadonnées si `from` est absent). */
export function remove(slots: readonly Slot[], name: string, count: number, from?: { category: Category; x: number; y: number }): Result<Slot[]> {
  if (!Number.isSafeInteger(count) || count <= 0) return fail('INVALID_COUNT');
  const out = slots.map((s) => ({ ...s }));
  if (from) {
    const i = at(out, from.category, from.x, from.y);
    if (i === -1 || out[i].name !== name) return fail('NOT_FOUND');
    if (out[i].count < count) return fail('NOT_ENOUGH');
    out[i].count -= count;
    return { ok: true, value: out.filter((s) => s.count > 0) };
  }
  let left = count;
  for (const s of out) {
    if (s.name !== name || hasMeta(s.meta) || left === 0) continue;
    const take = Math.min(s.count, left);
    s.count -= take;
    left -= take;
  }
  if (left > 0) return fail('NOT_ENOUGH');
  return { ok: true, value: out.filter((s) => s.count > 0) };
}

/** Déplacement dans la grille : case vide → déplacement ; même objet empilable → fusion ; sinon échange. */
export function move(slots: readonly Slot[], defs: ReadonlyMap<string, ItemDef>, c: Category, from: { x: number; y: number }, to: { x: number; y: number }): Result<Slot[]> {
  if (!Number.isInteger(to.x) || to.x < 0 || to.x >= COLUMNS || !Number.isInteger(to.y) || to.y < 0 || to.y > 500) return fail('INVALID_POSITION');
  const out = slots.map((s) => ({ ...s }));
  const i = at(out, c, from.x, from.y);
  if (i === -1) return fail('NOT_FOUND');
  if (from.x === to.x && from.y === to.y) return { ok: true, value: out };
  const j = at(out, c, to.x, to.y);
  if (j === -1) { out[i].x = to.x; out[i].y = to.y; return { ok: true, value: out }; }
  const a = out[i], b = out[j];
  if (a.name === b.name && defs.get(a.name)?.stackable && !hasMeta(a.meta) && !hasMeta(b.meta)) {
    b.count += a.count;
    out.splice(i, 1);
    return { ok: true, value: out };
  }
  [a.x, a.y, b.x, b.y] = [b.x, b.y, a.x, a.y];
  return { ok: true, value: out };
}

/** Séparer une pile : `count` unités vont dans la première case libre. */
export function split(slots: readonly Slot[], c: Category, from: { x: number; y: number }, count: number): Result<Slot[]> {
  const out = slots.map((s) => ({ ...s }));
  const i = at(out, c, from.x, from.y);
  if (i === -1) return fail('NOT_FOUND');
  if (!Number.isSafeInteger(count) || count <= 0 || count >= out[i].count) return fail('INVALID_COUNT');
  out[i].count -= count;
  out.push({ name: out[i].name, count, category: c, ...firstFree(out, c), meta: {} });
  return { ok: true, value: out };
}

export function slotAt(slots: readonly Slot[], c: Category, x: number, y: number): Slot | undefined {
  const i = at(slots, c, x, y);
  return i === -1 ? undefined : slots[i];
}

/** Contrôle d'intégrité (données relues de la base) : positions uniques, quantités entières positives. */
export function isConsistent(slots: readonly Slot[]): boolean {
  const seen = new Set<string>();
  for (const s of slots) {
    if (!Number.isSafeInteger(s.count) || s.count <= 0 || s.x < 0 || s.x >= COLUMNS || s.y < 0) return false;
    const k = `${s.category}:${s.x}:${s.y}`;
    if (seen.has(k)) return false;
    seen.add(k);
  }
  return true;
}

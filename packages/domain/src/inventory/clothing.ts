// Vêtements en item (repris de Vision : top, bottom, shoe, hat, accessory… + tenue complète « outfit »).
// Un item vêtement porte dans sa méta les pièces exactes (composant ou accessoire, modèle, texture) et le modèle
// de personnage (m/f). Le porter modifie l'apparence persistée ; le retirer remet la pièce « nue » du modèle.
// Logique pure : le serveur (fw-core/services/clothes.ts) valide, persiste et diffuse.
import type { Appearance } from '../character/appearance.ts';

export type PartKind = 'component' | 'prop';
export interface Part { kind: PartKind; id: number; drawable: number; texture: number }

/** Catégories de magasin (identifiants Vision) → item créé et emplacement du ped. */
export const CLOTHING_CATEGORIES = {
  torso2: { item: 'top', label: 'Haut', kind: 'component', id: 11, image: 'torso2' },
  undershirt: { item: 'top', label: 'Sous-haut', kind: 'component', id: 8, image: 'undershirt' },
  torso: { item: 'top', label: 'Bras', kind: 'component', id: 3, image: 'torso' },
  pants: { item: 'bottom', label: 'Bas', kind: 'component', id: 4, image: 'leg' },
  shoes: { item: 'shoe', label: 'Chaussures', kind: 'component', id: 6, image: 'shoes' },
  bag: { item: 'bag', label: 'Sac', kind: 'component', id: 5, image: 'bag' },
  accessory: { item: 'accessory', label: 'Cou', kind: 'component', id: 7, image: 'accessory' },
  mask: { item: 'mask', label: 'Masque', kind: 'component', id: 1, image: 'mask' },
  hat: { item: 'hat', label: 'Chapeau', kind: 'prop', id: 0, image: 'hat' },
  glasses: { item: 'glasses', label: 'Lunettes', kind: 'prop', id: 1, image: 'glasses' },
} as const satisfies Record<string, { item: string; label: string; kind: PartKind; id: number; image: string }>;

export type ClothingCategory = keyof typeof CLOTHING_CATEGORIES;
export const CLOTHING_ITEMS = ['top', 'bottom', 'shoe', 'bag', 'accessory', 'mask', 'hat', 'glasses', 'outfit'] as const;

export function isCategory(c: string): c is ClothingCategory {
  return Object.prototype.hasOwnProperty.call(CLOTHING_CATEGORIES, c);
}

/** Pièces « nues » par modèle (reprises de Vision, clothes.lua nakedSkin). Accessoires : -1 = aucun. */
const NAKED: Record<'m' | 'f', Record<number, number>> = {
  m: { 1: 0, 3: 15, 4: 61, 5: 0, 6: 34, 7: 0, 8: 15, 9: 0, 10: 0, 11: 15 },
  f: { 1: 0, 3: 15, 4: 15, 5: 0, 6: 35, 7: 0, 8: 15, 9: 0, 10: 0, 11: 15 },
};

export function nakedPart(model: 'm' | 'f', kind: PartKind, id: number): Part {
  if (kind === 'prop') return { kind, id, drawable: -1, texture: 0 };
  return { kind, id, drawable: NAKED[model][id] ?? 0, texture: 0 };
}

/** Applique des pièces sur une apparence (copie). */
export function wear(a: Appearance, parts: readonly Part[]): Appearance {
  const clothes = a.clothes.map((c) => ({ ...c }));
  const props = a.props.map((p) => ({ ...p }));
  for (const p of parts) {
    if (p.kind === 'component') {
      const i = clothes.findIndex((c) => c.component === p.id);
      const v = { component: p.id, drawable: p.drawable, texture: p.texture };
      if (i >= 0) clothes[i] = v; else clothes.push(v);
    } else {
      const i = props.findIndex((x) => x.prop === p.id);
      const v = { prop: p.id, drawable: p.drawable, texture: p.texture };
      if (i >= 0) props[i] = v; else props.push(v);
    }
  }
  return { ...a, clothes, props };
}

/** Retire des pièces : chaque emplacement repasse à la pièce nue du modèle. */
export function takeOff(a: Appearance, parts: readonly Part[]): Appearance {
  return wear(a, parts.map((p) => nakedPart(a.model, p.kind, p.id)));
}

/** Tenue complète = toutes les pièces actuelles (composants hors cheveux, accessoires). */
export function outfitOf(a: Appearance): Part[] {
  return [
    ...a.clothes.filter((c) => c.component !== 2 && c.component !== 0).map((c) => ({ kind: 'component' as const, id: c.component, drawable: c.drawable, texture: c.texture })),
    ...a.props.map((p) => ({ kind: 'prop' as const, id: p.prop, drawable: p.drawable, texture: p.texture })),
  ];
}

/** Méta d'un item vêtement valide (provient de NOTRE serveur, mais on revérifie avant de l'appliquer). */
export function partsOf(meta: Record<string, unknown>): Part[] | null {
  const raw = meta.parts;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 20) return null;
  const out: Part[] = [];
  for (const r of raw as Record<string, unknown>[]) {
    const kind = r?.kind;
    const id = Number(r?.id), drawable = Number(r?.drawable), texture = Number(r?.texture);
    if (kind !== 'component' && kind !== 'prop') return null;
    if (![id, drawable, texture].every(Number.isInteger)) return null;
    if (kind === 'component' && (id < 0 || id > 11 || id === 2 || drawable < 0 || drawable > 1023)) return null;
    if (kind === 'prop' && (id < 0 || id > 7 || drawable < -1 || drawable > 1023)) return null;
    if (texture < 0 || texture > 63) return null;
    out.push({ kind, id, drawable, texture });
  }
  return out;
}

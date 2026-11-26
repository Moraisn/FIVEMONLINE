// Format d'apparence v1 (persisté dans characters.appearance, appliqué par fw-core/client/appearance.lua).
// Uniquement des tableaux (jamais de dictionnaires à clés numériques) : une table Lua vide ou à clés
// numériques se sérialise mal en JSON/msgpack. Bornes = limites des natives freemode.
import { array, int, literal, num, obj, type Infer } from '../security/schema.ts';

export const FACE_FEATURES = 20; // SetPedFaceFeature 0..19
export const HEAD_COUNT = 46;    // SetPedHeadBlendData : visages 0..45
export const OVERLAYS = 13;      // SetPedHeadOverlay 0..12
export const COLORS = 64;        // palette cheveux / maquillage

const unit = () => num({ min: 0, max: 1 });

export const appearanceSchema = obj({
  v: literal('1'),
  model: literal('m', 'f'),
  heritage: obj({
    mother: int({ min: 0, max: HEAD_COUNT - 1 }),
    father: int({ min: 0, max: HEAD_COUNT - 1 }),
    shapeMix: unit(),
    skinMix: unit(),
  }),
  face: array(num({ min: -1, max: 1 }), { max: FACE_FEATURES }),
  eyeColor: int({ min: 0, max: 31 }),
  hair: obj({ style: int({ min: 0, max: 255 }), color: int({ min: 0, max: COLORS - 1 }), highlight: int({ min: 0, max: COLORS - 1 }) }),
  overlays: array(obj({
    id: int({ min: 0, max: OVERLAYS - 1 }),
    style: int({ min: 0, max: 255 }),
    opacity: unit(),
    color: int({ min: 0, max: COLORS - 1 }),
  }), { max: OVERLAYS }),
  clothes: array(obj({
    component: int({ min: 0, max: 11 }),
    drawable: int({ min: 0, max: 1023 }),
    texture: int({ min: 0, max: 63 }),
  }), { max: 12 }),
  props: array(obj({
    prop: int({ min: 0, max: 7 }),
    drawable: int({ min: -1, max: 1023 }), // -1 = aucun accessoire
    texture: int({ min: 0, max: 63 }),
  }), { max: 8 }),
});

export type Appearance = Infer<typeof appearanceSchema>;

/** Règles supplémentaires non exprimables par le schéma (doublons). */
export function validateAppearance(input: unknown): { ok: true; value: Appearance } | { ok: false; error: string } {
  const r = appearanceSchema.parse(input);
  if (!r.ok) return r;
  const a = r.value;
  const unique = <T>(xs: T[]) => new Set(xs).size === xs.length;
  if (!unique(a.overlays.map((o) => o.id))) return { ok: false, error: 'overlays: duplicate id' };
  if (!unique(a.clothes.map((c) => c.component))) return { ok: false, error: 'clothes: duplicate component' };
  if (!unique(a.props.map((p) => p.prop))) return { ok: false, error: 'props: duplicate prop' };
  return { ok: true, value: a };
}

export function defaultAppearance(model: 'm' | 'f' = 'm'): Appearance {
  return {
    v: '1',
    model,
    heritage: { mother: 21, father: 0, shapeMix: 0.5, skinMix: 0.5 },
    face: Array.from({ length: FACE_FEATURES }, () => 0),
    eyeColor: 0,
    hair: { style: 0, color: 0, highlight: 0 },
    overlays: [],
    clothes: [],
    props: [],
  };
}

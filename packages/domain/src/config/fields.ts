// Description des variables modifiables depuis la Gestion (D-116). Logique pure, sans IO.
// Un module = un objet de champs typés. Le MÊME descripteur sert :
//   - au serveur, pour valider toute écriture (rien n'est enregistré hors bornes) ;
//   - à l'interface Gestion, pour générer le formulaire (libellés, bornes, aides).

export type Field =
  | { type: 'text'; label: string; help?: string; min?: number; max: number; default: string; multiline?: boolean }
  | { type: 'int'; label: string; help?: string; min: number; max: number; default: number; unit?: string }
  | { type: 'number'; label: string; help?: string; min: number; max: number; step?: number; default: number; unit?: string }
  | { type: 'bool'; label: string; help?: string; default: boolean }
  | { type: 'select'; label: string; help?: string; options: readonly { value: string; label: string }[]; default: string }
  | { type: 'color'; label: string; help?: string; default: string }
  | { type: 'url'; label: string; help?: string; default: string }
  | { type: 'snowflake'; label: string; help?: string; default: string }       // identifiant Discord (17–20 chiffres) ou vide
  | { type: 'position'; label: string; help?: string; heading?: boolean; optional?: boolean }  // { x, y, z, w? } ou null
  | { type: 'textList'; label: string; help?: string; maxItems: number; maxLength: number; default: readonly string[] }
  | { type: 'urlList'; label: string; help?: string; maxItems: number; default: readonly string[] }
  | { type: 'positionList'; label: string; help?: string; maxItems: number; heading?: boolean }
  | { type: 'list'; label: string; help?: string; maxItems: number; itemLabel: string; feminine?: boolean; titleField: string; fields: Record<string, Field>; default?: readonly Record<string, unknown>[] };

export type Fields = Record<string, Field>;
export type Value = unknown;
export interface Position { x: number; y: number; z: number; w?: number }

const COORD = 20_000;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function position(v: unknown, heading: boolean | undefined): Position | null {
  if (!v || typeof v !== 'object') return null;
  const p = v as Record<string, unknown>;
  if (![p.x, p.y, p.z].every(isNum) || [p.x, p.y, p.z].some((n) => Math.abs(n as number) > COORD)) return null;
  const out: Position = { x: round(p.x as number), y: round(p.y as number), z: round(p.z as number) };
  if (heading) {
    if (!isNum(p.w) || (p.w as number) < -360 || (p.w as number) > 360) return null;
    out.w = round(p.w as number);
  }
  return out;
}
const round = (n: number) => Math.round(n * 100) / 100;

/** Valeur par défaut d'un champ (les listes et positions partent vides). */
export function defaultOf(f: Field): unknown {
  switch (f.type) {
    case 'position': return null;
    case 'positionList': return [];
    case 'list': return f.default ? f.default.map((x) => ({ ...x })) : [];
    case 'textList': case 'urlList': return [...f.default];
    default: return f.default;
  }
}

export function defaults(fields: Fields): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, f] of Object.entries(fields)) out[k] = defaultOf(f);
  return out;
}

type R = { ok: true; value: unknown } | { ok: false; error: string };

export function validateField(f: Field, v: unknown, path: string): R {
  const fail = (why: string): R => ({ ok: false, error: `${path}: ${why}` });
  switch (f.type) {
    case 'text': {
      if (typeof v !== 'string') return fail('texte attendu');
      const s = f.multiline ? v.replace(/\r/g, '') : v.replace(/[\r\n]/g, ' ');
      if (s.length > f.max || s.trim().length < (f.min ?? 0)) return fail(`longueur ${f.min ?? 0}–${f.max}`);
      return { ok: true, value: s };
    }
    case 'int':
      if (!Number.isSafeInteger(v) || (v as number) < f.min || (v as number) > f.max) return fail(`entier ${f.min}–${f.max}`);
      return { ok: true, value: v };
    case 'number':
      if (!isNum(v) || v < f.min || v > f.max) return fail(`nombre ${f.min}–${f.max}`);
      return { ok: true, value: v };
    case 'bool':
      if (typeof v !== 'boolean') return fail('booléen attendu');
      return { ok: true, value: v };
    case 'select':
      if (typeof v !== 'string' || !f.options.some((o) => o.value === v)) return fail('option inconnue');
      return { ok: true, value: v };
    case 'color':
      if (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v)) return fail('couleur #RRGGBB');
      return { ok: true, value: v.toUpperCase() };
    case 'url':
      if (typeof v !== 'string' || (v !== '' && !/^https:\/\/[^\s"'<>]{3,500}$/.test(v))) return fail('URL https:// ou vide');
      return { ok: true, value: v };
    case 'snowflake':
      if (typeof v !== 'string' || (v !== '' && !/^\d{17,20}$/.test(v))) return fail('identifiant Discord (17 à 20 chiffres) ou vide');
      return { ok: true, value: v };
    case 'position': {
      if (v === null && f.optional) return { ok: true, value: null };
      const p = position(v, f.heading);
      return p ? { ok: true, value: p } : fail('position invalide');
    }
    case 'textList': case 'urlList': {
      if (!Array.isArray(v) || v.length > f.maxItems) return fail(`liste ≤ ${f.maxItems}`);
      const item: Field = f.type === 'urlList' ? { type: 'url', label: '', default: '' } : { type: 'text', label: '', max: f.maxLength, min: 1, default: '' };
      const out: unknown[] = [];
      for (let i = 0; i < v.length; i++) {
        const r = validateField(item, v[i], `${path}[${i}]`);
        if (!r.ok) return r;
        if (r.value !== '') out.push(r.value);
      }
      return { ok: true, value: out };
    }
    case 'positionList': {
      if (!Array.isArray(v) || v.length > f.maxItems) return fail(`liste ≤ ${f.maxItems}`);
      const out: Position[] = [];
      for (let i = 0; i < v.length; i++) {
        const p = position(v[i], f.heading);
        if (!p) return fail(`[${i}] position invalide`);
        out.push(p);
      }
      return { ok: true, value: out };
    }
    case 'list': {
      if (!Array.isArray(v) || v.length > f.maxItems) return fail(`liste ≤ ${f.maxItems}`);
      const out: unknown[] = [];
      const ids = new Set<string>();
      for (let i = 0; i < v.length; i++) {
        const r = validateObject(f.fields, v[i], `${path}[${i}]`);
        if (!r.ok) return r;
        const id = (r.value as Record<string, unknown>).id;
        if (typeof id === 'string') {
          if (ids.has(id)) return fail(`identifiant en double : ${id}`);
          ids.add(id);
        }
        out.push(r.value);
      }
      return { ok: true, value: out };
    }
  }
}

/** Objet strict : clés inconnues refusées, clés absentes remplacées par la valeur par défaut. */
export function validateObject(fields: Fields, v: unknown, path = 'config'): R {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, error: `${path}: objet attendu` };
  const input = v as Record<string, unknown>;
  for (const k of Object.keys(input)) if (!(k in fields)) return { ok: false, error: `${path}.${k}: champ inconnu` };
  const out: Record<string, unknown> = {};
  for (const [k, f] of Object.entries(fields)) {
    const r = validateField(f, k in input ? input[k] : defaultOf(f), `${path}.${k}`);
    if (!r.ok) return r;
    out[k] = r.value;
  }
  return { ok: true, value: out };
}

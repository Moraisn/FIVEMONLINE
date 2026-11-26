// Validation stricte des charges utiles réseau (client → serveur). Pur, sans dépendance.
// Toute clé inattendue est refusée : un client modifié ne peut pas injecter de champs.

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };
export interface Schema<T> {
  parse(input: unknown, path?: string): Parsed<T>;
}
export type Infer<S> = S extends Schema<infer T> ? T : never;

const fail = (path: string, msg: string): { ok: false; error: string } => ({ ok: false, error: `${path || 'payload'}: ${msg}` });

export function str(opts: { min?: number; max: number; pattern?: RegExp; trim?: boolean }): Schema<string> {
  return {
    parse(v, path = '') {
      if (typeof v !== 'string') return fail(path, 'string expected');
      const s = opts.trim ? v.trim() : v;
      if (s.length < (opts.min ?? 0) || s.length > opts.max) return fail(path, `length must be ${opts.min ?? 0}..${opts.max}`);
      if (opts.pattern && !opts.pattern.test(s)) return fail(path, 'invalid format');
      return { ok: true, value: s };
    },
  };
}

export function int(opts: { min: number; max: number }): Schema<number> {
  return {
    parse(v, path = '') {
      if (typeof v !== 'number' || !Number.isSafeInteger(v)) return fail(path, 'integer expected');
      if (v < opts.min || v > opts.max) return fail(path, `must be ${opts.min}..${opts.max}`);
      return { ok: true, value: v };
    },
  };
}

export function num(opts: { min: number; max: number }): Schema<number> {
  return {
    parse(v, path = '') {
      if (typeof v !== 'number' || !Number.isFinite(v)) return fail(path, 'number expected');
      if (v < opts.min || v > opts.max) return fail(path, `must be ${opts.min}..${opts.max}`);
      return { ok: true, value: v };
    },
  };
}

export function bool(): Schema<boolean> {
  return { parse: (v, path = '') => (typeof v === 'boolean' ? { ok: true, value: v } : fail(path, 'boolean expected')) };
}

export function literal<const T extends string>(...values: T[]): Schema<T> {
  return {
    parse: (v, path = '') => (typeof v === 'string' && (values as string[]).includes(v) ? { ok: true, value: v as T } : fail(path, `one of ${values.join('|')} expected`)),
  };
}

export function optional<T>(s: Schema<T>): Schema<T | undefined> {
  return { parse: (v, path = '') => (v === undefined || v === null ? { ok: true, value: undefined } : s.parse(v, path)) };
}

export function array<T>(item: Schema<T>, opts: { max: number }): Schema<T[]> {
  return {
    parse(v, path = '') {
      if (!Array.isArray(v)) return fail(path, 'array expected');
      if (v.length > opts.max) return fail(path, `at most ${opts.max} items`);
      const out: T[] = [];
      for (let i = 0; i < v.length; i++) {
        const r = item.parse(v[i], `${path}[${i}]`);
        if (!r.ok) return r;
        out.push(r.value);
      }
      return { ok: true, value: out };
    },
  };
}

/** Objet JSON libre mais borné en taille (ex. apparence du personnage). */
export function json(opts: { maxBytes: number }): Schema<Record<string, unknown>> {
  return {
    parse(v, path = '') {
      if (v === null || typeof v !== 'object' || Array.isArray(v)) return fail(path, 'object expected');
      let size: number;
      try {
        size = JSON.stringify(v).length;
      } catch {
        return fail(path, 'not serializable');
      }
      if (size > opts.maxBytes) return fail(path, `larger than ${opts.maxBytes} bytes`);
      return { ok: true, value: v as Record<string, unknown> };
    },
  };
}

export function obj<S extends Record<string, Schema<any>>>(shape: S): Schema<{ [K in keyof S]: Infer<S[K]> }> {
  const keys = Object.keys(shape);
  return {
    parse(v, path = '') {
      if (v === null || typeof v !== 'object' || Array.isArray(v)) return fail(path, 'object expected');
      for (const k of Object.keys(v as object)) if (!keys.includes(k)) return fail(path, `unexpected key "${k}"`);
      const out: Record<string, unknown> = {};
      for (const k of keys) {
        const r = shape[k].parse((v as Record<string, unknown>)[k], path ? `${path}.${k}` : k);
        if (!r.ok) return r;
        if (r.value !== undefined) out[k] = r.value;
      }
      return { ok: true, value: out as { [K in keyof S]: Infer<S[K]> } };
    },
  };
}

/** Identifiant de requête fourni par le client pour l'idempotence (double clic, renvoi réseau). */
export const requestId = () => str({ min: 8, max: 64, pattern: /^[A-Za-z0-9_-]+$/ });
/** Montant d'argent en dollars entiers. */
export const money = (max = 1_000_000_000) => int({ min: 1, max });

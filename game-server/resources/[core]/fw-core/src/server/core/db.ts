// Accès base via oxmysql (exports). Requêtes paramétrées UNIQUEMENT — jamais de SQL concaténé.
// API supposée : query_async / single_async / scalar_async / insert_async / update_async (K-002, à vérifier).

const ox = () => exports.oxmysql;

export const db = {
  query<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
    return ox().query_async(sql, params);
  },
  single<T = any>(sql: string, params: unknown[] = []): Promise<T | null> {
    return ox().single_async(sql, params);
  },
  scalar<T = any>(sql: string, params: unknown[] = []): Promise<T | null> {
    return ox().scalar_async(sql, params);
  },
  /** Renvoie l'id inséré. */
  insert(sql: string, params: unknown[] = []): Promise<number> {
    return ox().insert_async(sql, params);
  },
  /** Renvoie le nombre de lignes affectées (utilisé pour les compare-and-set). */
  update(sql: string, params: unknown[] = []): Promise<number> {
    return ox().update_async(sql, params);
  },
};

/** Conversion ms epoch → DATETIME(3) UTC. */
/**
 * Date lue en base → ms epoch UTC. oxmysql (dans FiveM) renvoie les DATETIME en NOMBRE (ms), mysql2 (outils) en Date,
 * d'autres pilotes en texte « AAAA-MM-JJ HH:MM:SS(.mmm) » (UTC). Ne jamais supposer un seul format. null/invalide → 0.
 */
export function toMs(v: unknown): number {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (v instanceof Date) return Number.isFinite(v.getTime()) ? v.getTime() : 0;
  const s = String(v).trim();
  if (/^\d{10,}$/.test(s)) return Number(s);
  const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s.replace(' ', 'T') : `${s.replace(' ', 'T')}Z`);
  return Number.isFinite(t) ? t : 0;
}

/** Date lue en base → ISO 8601 UTC (affichage), '' si absente. */
export function toIso(v: unknown): string {
  const ms = toMs(v);
  return ms > 0 ? new Date(ms).toISOString() : '';
}

export function sqlTime(ms: number): string {
  return new Date(ms).toISOString().replace('T', ' ').replace('Z', '');
}

/** Erreur de clé dupliquée MariaDB (ER_DUP_ENTRY), éventuellement sur un index précis. */
export function isDuplicate(e: unknown, key?: string): boolean {
  const msg = String((e as any)?.sqlMessage ?? (e as any)?.message ?? e);
  return msg.includes('Duplicate entry') && (key === undefined || msg.includes(key));
}

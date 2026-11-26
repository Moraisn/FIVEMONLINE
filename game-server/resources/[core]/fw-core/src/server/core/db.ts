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
export function sqlTime(ms: number): string {
  return new Date(ms).toISOString().replace('T', ' ').replace('Z', '');
}

/** Erreur de clé dupliquée MariaDB (ER_DUP_ENTRY), éventuellement sur un index précis. */
export function isDuplicate(e: unknown, key?: string): boolean {
  const msg = String((e as any)?.sqlMessage ?? (e as any)?.message ?? e);
  return msg.includes('Duplicate entry') && (key === undefined || msg.includes(key));
}

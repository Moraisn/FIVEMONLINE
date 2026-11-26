// Accès base via oxmysql (exports). Requêtes paramétrées UNIQUEMENT.
// API oxmysql utilisée : query, single, scalar, insert, update (promesses). À vérifier sur la version installée.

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
  insert(sql: string, params: unknown[] = []): Promise<number> {
    return ox().insert_async(sql, params);
  },
  update(sql: string, params: unknown[] = []): Promise<number> {
    return ox().update_async(sql, params);
  },
};

/** Conversion ms epoch → DATETIME(3) UTC. */
export function sqlTime(ms: number): string {
  return new Date(ms).toISOString().replace('T', ' ').replace('Z', '');
}

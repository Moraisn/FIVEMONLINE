// Verrou asynchrone par clé : sérialise les opérations portant sur la même entité (ex. un crew)
// à l'intérieur d'UN processus serveur. Ne remplace pas les contraintes SQL (portée : fw-core seul).

export class KeyedMutex {
  private tails = new Map<string, Promise<void>>();

  /** Exécute `fn` après toutes les opérations déjà en attente sur `key`. */
  async run<T>(key: string, fn: () => Promise<T> | T): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((r) => (release = r));
    const tail = previous.then(() => current);
    this.tails.set(key, tail);
    await previous;
    try {
      return await fn();
    } finally {
      release();
      if (this.tails.get(key) === tail) this.tails.delete(key);
    }
  }

  /** Nombre de clés ayant des opérations en cours (supervision). */
  get size(): number {
    return this.tails.size;
  }
}

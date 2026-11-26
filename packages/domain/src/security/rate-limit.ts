// Limiteur à seau de jetons (par joueur et par RPC). Pur, horloge injectée.

export interface BucketConfig {
  capacity: number;     // rafale maximale
  refillPerSec: number; // jetons par seconde
}

export class RateLimiter {
  private buckets = new Map<string, { tokens: number; at: number }>();
  private configs: Record<string, BucketConfig>;
  private fallback: BucketConfig;

  constructor(configs: Record<string, BucketConfig>, fallback: BucketConfig = { capacity: 10, refillPerSec: 2 }) {
    this.configs = configs;
    this.fallback = fallback;
  }

  /** true si l'appel est autorisé. */
  take(subject: string | number, name: string, now: number, cost = 1): boolean {
    const cfg = this.configs[name] ?? this.fallback;
    const key = `${subject}|${name}`;
    const b = this.buckets.get(key) ?? { tokens: cfg.capacity, at: now };
    const elapsed = Math.max(0, now - b.at) / 1000;
    b.tokens = Math.min(cfg.capacity, b.tokens + elapsed * cfg.refillPerSec);
    b.at = now;
    const allowed = b.tokens >= cost;
    if (allowed) b.tokens -= cost;
    this.buckets.set(key, b);
    return allowed;
  }

  /** À appeler à la déconnexion. */
  forget(subject: string | number): void {
    const prefix = `${subject}|`;
    for (const k of this.buckets.keys()) if (k.startsWith(prefix)) this.buckets.delete(k);
  }
}

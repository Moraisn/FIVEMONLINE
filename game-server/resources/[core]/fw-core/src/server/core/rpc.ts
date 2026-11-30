// Point d'entrée unique client→serveur (`fw:rpc`). Liste blanche, session, rate-limit, schéma strict.
import { RateLimiter, type BucketConfig } from '@domain/security/rate-limit.ts';
import type { Schema } from '@domain/security/schema.ts';
import { logger } from './log.ts';

export interface RpcContext {
  src: number;
  /** Présent si la route exige un personnage chargé (par défaut). */
  characterId: number;
  now: number;
}

/** Erreur métier renvoyée au client (code stable, traduisible côté UI). */
export class RpcError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

interface Route {
  schema: Schema<any>;
  requireCharacter: boolean;
  handler: (ctx: RpcContext, payload: any) => unknown;
}

const routes = new Map<string, Route>();
const limits: Record<string, BucketConfig> = {};
const limiter = new RateLimiter(limits, { capacity: 10, refillPerSec: 2 });
// Violations (route inconnue, données refusées) : comptées sur une fenêtre glissante d'une minute. Un client
// malveillant en envoie des centaines ; un bug ponctuel ne doit plus expulser au bout d'une longue session.
const violations = new Map<number, number[]>();      // joueur → horodatages des violations récentes
const reported = new Map<number, Set<string>>();      // joueur → routes déjà signalées au journal
const log = logger('rpc');
const KICK_AFTER_VIOLATIONS = 40;
const VIOLATION_WINDOW_MS = 60_000;
let onFirstViolation: (src: number, route: string, reason: string) => void = () => {};
/** Journal (audit) de la première violation de chaque route par joueur : pour diagnostiquer sans inonder. */
export function setViolationReporter(fn: (src: number, route: string, reason: string) => void): void { onFirstViolation = fn; }

let characterOf: (src: number) => number | null = () => null;

export function setCharacterLookup(fn: (src: number) => number | null): void {
  characterOf = fn;
}

export function register<T>(
  name: string,
  opts: { schema: Schema<T>; requireCharacter?: boolean; rate?: BucketConfig },
  handler: (ctx: RpcContext, payload: T) => unknown,
): void {
  if (routes.has(name)) throw new Error(`RPC ${name} already registered`);
  if (!/^[a-z]+(\.[a-zA-Z]+)+$/.test(name)) throw new Error(`invalid RPC name ${name}`);
  routes.set(name, { schema: opts.schema, requireCharacter: opts.requireCharacter ?? true, handler });
  if (opts.rate) limits[name] = opts.rate;
}

function violation(src: number, reason: string): void {
  const now = Date.now();
  const recent = (violations.get(src) ?? []).filter((t) => now - t < VIOLATION_WINDOW_MS);
  recent.push(now);
  violations.set(src, recent);
  const route = reason.split(':').slice(0, 2).join(':');
  const seen = reported.get(src) ?? new Set<string>();
  if (!seen.has(route)) { seen.add(route); reported.set(src, seen); try { onFirstViolation(src, route, reason.slice(0, 200)); } catch { /* journal facultatif */ } }
  log.warn('violation', { src, reason, count: recent.length });
  if (recent.length >= KICK_AFTER_VIOLATIONS) DropPlayer(String(src), 'Trop de requêtes invalides.');
}

export function forget(src: number): void {
  limiter.forget(src);
  violations.delete(src);
  reported.delete(src);
}

export function install(): void {
  onNet('fw:rpc', async (id: unknown, name: unknown, payload: unknown) => {
    const src = Number(source);
    const reply = (ok: boolean, data: unknown) => {
      if (typeof id === 'number' && Number.isSafeInteger(id) && id > 0) emitNet('fw:rpc:reply', src, id, ok, data);
    };
    if (typeof name !== 'string' || name.length > 64) return violation(src, 'bad_name');
    const route = routes.get(name);
    if (!route) return violation(src, `unknown:${name.slice(0, 32)}`);
    const now = Date.now();
    if (!limiter.take(src, name, now)) return reply(false, 'RATE_LIMITED');
    const characterId = characterOf(src);
    if (route.requireCharacter && characterId === null) return reply(false, 'NO_CHARACTER');
    // Lua sérialise une table vide `{}` en tableau `[]` (msgpack, K-019) : on la traite comme un objet vide.
    const input = payload == null || (Array.isArray(payload) && payload.length === 0) ? {} : payload;
    const parsed = route.schema.parse(input);
    if (!parsed.ok) {
      violation(src, `invalid:${name}:${parsed.error}`);
      return reply(false, 'INVALID_PAYLOAD');
    }
    try {
      const result = await route.handler({ src, characterId: characterId ?? 0, now }, parsed.value);
      reply(true, result ?? null);
    } catch (e) {
      if (e instanceof RpcError) return reply(false, e.code);
      log.error(`${name} failed`, e);
      reply(false, 'INTERNAL_ERROR');
    }
  });
}

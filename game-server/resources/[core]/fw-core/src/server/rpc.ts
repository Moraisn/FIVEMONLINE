// Point d'entrée unique client→serveur. Liste blanche, session, rate-limit, validation.
import { RateLimiter } from '../../../../../../packages/domain/src/security/rate-limit.ts';

export interface RpcContext {
  src: number;
  characterId: number | null;
  now: number;
}

type Validator = (payload: unknown) => boolean;
type Handler = (ctx: RpcContext, payload: any) => Promise<unknown> | unknown;

interface Route {
  handler: Handler;
  validate: Validator;
  requireCharacter: boolean;
}

const routes = new Map<string, Route>();
const limiter = new RateLimiter({
  'presence.activity': { capacity: 3, refillPerSec: 0.05 },
});
const violations = new Map<number, number>();

let sessionLookup: (src: number) => number | null = () => null;

export function setSessionLookup(fn: (src: number) => number | null): void {
  sessionLookup = fn;
}

export function register(name: string, handler: Handler, opts: { validate?: Validator; requireCharacter?: boolean } = {}): void {
  if (routes.has(name)) throw new Error(`RPC ${name} already registered`);
  routes.set(name, { handler, validate: opts.validate ?? (() => true), requireCharacter: opts.requireCharacter ?? true });
}

function flag(src: number, reason: string): void {
  const n = (violations.get(src) ?? 0) + 1;
  violations.set(src, n);
  console.warn(`[fw-core] RPC violation src=${src} reason=${reason} count=${n}`);
  if (n >= 50) DropPlayer(String(src), 'Trop de requêtes invalides.');
}

export function forget(src: number): void {
  limiter.forget(src);
  violations.delete(src);
}

export function install(): void {
  onNet('fw:rpc', async (id: unknown, name: unknown, payload: unknown) => {
    const src = Number(source);
    const reply = (ok: boolean, data: unknown) => {
      if (typeof id === 'number' && id > 0) emitNet('fw:rpc:reply', src, id, ok, data);
    };
    if (typeof name !== 'string' || name.length > 64) return flag(src, 'bad_name');
    const route = routes.get(name);
    if (!route) return flag(src, `unknown:${name}`);
    const now = Date.now();
    if (!limiter.take(src, name, now)) return reply(false, 'RATE_LIMITED');
    const characterId = sessionLookup(src);
    if (route.requireCharacter && characterId === null) return reply(false, 'NO_SESSION');
    if (payload === null || typeof payload !== 'object' || !route.validate(payload)) {
      flag(src, `invalid:${name}`);
      return reply(false, 'INVALID_PAYLOAD');
    }
    try {
      reply(true, await route.handler({ src, characterId, now }, payload));
    } catch (e) {
      console.error(`[fw-core] RPC ${name} failed`, e);
      reply(false, 'INTERNAL_ERROR');
    }
  });
}

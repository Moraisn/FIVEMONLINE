// fw-core — point d'entrée serveur : câblage uniquement (connexion, routes RPC, exports, tâches).
// STATUT : compilé, non exécuté sur FXServer (K-001).
import { db } from './core/db.ts';
import { config } from './core/config.ts';
import { logger } from './core/log.ts';
import * as rpc from './core/rpc.ts';
import * as scheduler from './core/scheduler.ts';
import * as ledger from './repo/ledger.ts';
import * as sessions from './services/sessions.ts';
import * as characters from './services/characters.ts';
import * as presence from './services/presence.ts';
import * as money from './services/money.ts';
import * as crews from './services/crews.ts';
import { readIdentifiers, resolveAccount, activeBan, ipHash } from './services/identity.ts';
import { audit } from './services/audit.ts';
import { obj, str, int, bool, num, json, literal, money as amount, requestId } from '@domain/security/schema.ts';
import type { TransactionRequest } from '@domain/ledger/ledger.ts';
import type { Schema } from '@domain/security/schema.ts';
import { validateAppearance, type Appearance } from '@domain/character/appearance.ts';

const log = logger('main');
const pendingByLicense = new Map<string, { accountId: number; at: number }>(); // entre connecting et joining
const PENDING_TTL_MS = 5 * 60_000;
const PRIVATE_BUCKET_BASE = 100_000; // buckets 100000+src : avant chargement du personnage

// ── Connexion ────────────────────────────────────────────────────────────────
on('playerConnecting', (_name: string, _setKick: unknown, deferrals: any) => {
  const src = String(source);
  deferrals.defer();
  (async () => {
    deferrals.update('Vérification du compte…');
    const ids = readIdentifiers(src);
    const res = await resolveAccount(ids);
    if ('error' in res) {
      return deferrals.done(res.error === 'NO_LICENSE' ? 'Identifiant Rockstar introuvable. Relancez FiveM.' : 'Conflit de compte détecté, contactez le support.');
    }
    const ban = await activeBan(res.accountId);
    if (ban) return deferrals.done(`Accès suspendu : ${ban.reason}${ban.expires_at ? ` (jusqu'au ${ban.expires_at} UTC)` : ''}`);
    pendingByLicense.set((ids.license2 ?? ids.license)!, { accountId: res.accountId, at: Date.now() });
    deferrals.done();
  })().catch((e) => {
    log.error('connecting failed', e);
    deferrals.done('Erreur serveur temporaire, réessayez.');
  });
});

on('playerJoining', async () => {
  const src = Number(source);
  const ids = readIdentifiers(String(src));
  const lic = ids.license2 ?? ids.license;
  const pending = lic ? pendingByLicense.get(lic) : undefined;
  if (!lic || !pending) return DropPlayer(String(src), 'Session invalide, reconnectez-vous.');
  pendingByLicense.delete(lic);
  // Une seule session par compte : la plus ancienne est fermée.
  for (const s of sessions.all()) if (s.accountId === pending.accountId && s.src !== src) DropPlayer(String(s.src), 'Connexion depuis un autre client.');
  const sessionId = await db.insert('INSERT INTO game_sessions (account_id, ip_hash) VALUES (?, ?)', [pending.accountId, config.ipSalt ? ipHash(String(src), config.ipSalt) : null]);
  await db.query('UPDATE user_accounts SET last_seen_at = UTC_TIMESTAMP(3) WHERE id = ?', [pending.accountId]);
  sessions.open(src, pending.accountId, sessionId);
  // Instance privée tant qu'aucun personnage n'est chargé (création, sélection) : invisible des autres joueurs.
  SetPlayerRoutingBucket(String(src), PRIVATE_BUCKET_BASE + src);
});

on('playerDropped', async (reason: string) => {
  const src = Number(source);
  const s = sessions.close(src);
  rpc.forget(src);
  if (!s) return;
  try {
    await characters.unload(s, 'drop', Date.now());
  } finally {
    await db.query('UPDATE game_sessions SET ended_at = UTC_TIMESTAMP(3), end_reason = ? WHERE id = ?', [String(reason ?? 'drop').slice(0, 64), s.sessionId]);
  }
});

// ── Routes RPC ───────────────────────────────────────────────────────────────
const NAME = str({ min: 2, max: 32, trim: true, pattern: /^[A-Za-zÀ-ÖØ-öø-ÿ' -]+$/ });
const id = () => int({ min: 1, max: Number.MAX_SAFE_INTEGER });
const serverId = () => int({ min: 1, max: 65535 });
const empty = obj({});
const slow = { capacity: 3, refillPerSec: 0.2 };   // opérations coûteuses / sensibles
const money_ = { capacity: 5, refillPerSec: 0.5 }; // mouvements d'argent

rpc.register('character.list', { schema: empty, requireCharacter: false }, (ctx) => {
  const s = sessions.get(ctx.src);
  return s ? characters.list(s.accountId) : [];
});
const appearance: Schema<Appearance> = { parse: (v) => validateAppearance(v) };
rpc.register('character.create', { schema: obj({ firstName: NAME, lastName: NAME, appearance }), requireCharacter: false, rate: slow },
  (ctx, p) => characters.create(ctx.src, p));
rpc.register('character.select', { schema: obj({ id: id() }), requireCharacter: false, rate: slow },
  (ctx, p) => characters.select(ctx.src, p.id, ctx.now));

rpc.register('presence.activity', { schema: obj({ idleMs: num({ min: 0, max: 86_400_000 }), moved: bool() }), rate: { capacity: 3, refillPerSec: 0.05 } },
  (ctx, p) => presence.onActivity(ctx.characterId, p.idleMs, p.moved, ctx.now));

rpc.register('bank.balances', { schema: empty }, (ctx) => money.balances(ctx.characterId));
rpc.register('bank.history', { schema: empty, rate: slow }, (ctx) => money.history(ctx.characterId));
rpc.register('bank.deposit', { schema: obj({ amount: amount(), requestId: requestId() }), rate: money_ },
  (ctx, p) => money.deposit(ctx.src, ctx.characterId, p.amount, p.requestId));
rpc.register('bank.withdraw', { schema: obj({ amount: amount(), requestId: requestId() }), rate: money_ },
  (ctx, p) => money.withdraw(ctx.src, ctx.characterId, p.amount, p.requestId));
rpc.register('bank.transfer', { schema: obj({ target: serverId(), amount: amount(), requestId: requestId() }), rate: money_ },
  (ctx, p) => money.transfer(ctx.characterId, p.target, p.amount, p.requestId));
rpc.register('cash.give', { schema: obj({ target: serverId(), amount: amount(), requestId: requestId() }), rate: money_ },
  (ctx, p) => money.giveCash(ctx.src, ctx.characterId, p.target, p.amount, p.requestId));

rpc.register('crew.info', { schema: empty }, (ctx) => crews.info(ctx.characterId));
rpc.register('crew.create', { schema: obj({ name: str({ min: 3, max: 40 }), tag: str({ min: 2, max: 5 }), requestId: requestId() }), rate: slow },
  (ctx, p) => crews.create(ctx.characterId, p.name, p.tag, p.requestId, ctx.now));
rpc.register('crew.invite', { schema: obj({ target: serverId() }), rate: slow }, (ctx, p) => crews.invite(ctx.characterId, p.target, ctx.now));
rpc.register('crew.invitations', { schema: empty }, (ctx) => crews.myInvitations(ctx.characterId));
rpc.register('crew.respond', { schema: obj({ invitationId: id(), accept: bool() }), rate: slow },
  (ctx, p) => crews.respond(ctx.characterId, p.invitationId, p.accept, ctx.now));
rpc.register('crew.leave', { schema: empty, rate: slow }, (ctx) => crews.leave(ctx.characterId, ctx.now));
rpc.register('crew.kick', { schema: obj({ characterId: id() }), rate: slow }, (ctx, p) => crews.kick(ctx.characterId, p.characterId, ctx.now));
rpc.register('crew.setRole', { schema: obj({ characterId: id(), roleId: id() }), rate: slow }, (ctx, p) => crews.setRole(ctx.characterId, p.characterId, p.roleId));
rpc.register('crew.transferLeadership', { schema: obj({ characterId: id() }), rate: slow }, (ctx, p) => crews.transferLeadership(ctx.characterId, p.characterId));
rpc.register('crew.bank', { schema: empty }, (ctx) => money.crewBalance(ctx.characterId));
rpc.register('crew.deposit', { schema: obj({ amount: amount(), requestId: requestId() }), rate: money_ },
  (ctx, p) => money.crewDeposit(ctx.characterId, p.amount, p.requestId));
rpc.register('crew.withdraw', { schema: obj({ amount: amount(), requestId: requestId() }), rate: money_ },
  (ctx, p) => money.crewWithdraw(ctx.characterId, p.amount, p.requestId, ctx.now));
rpc.register('crew.approvals', { schema: empty }, (ctx) => money.pendingApprovals(ctx.characterId));
rpc.register('crew.vote', { schema: obj({ approvalId: id(), vote: literal('approve', 'reject') }), rate: slow },
  (ctx, p) => money.voteApproval(ctx.characterId, p.approvalId, p.vote));

// ── Exports serveur (ressources Lua de confiance uniquement) ─────────────────
const caller = () => GetInvokingResource() ?? 'unknown';

exports('GetCharacterId', (src: number) => sessions.characterOf(Number(src)));
exports('GetCrewId', (src: number) => sessions.get(Number(src))?.crewId ?? null);
exports('GetSourceOfCharacter', (characterId: number) => sessions.srcOf(Number(characterId)));
exports('HasCrewPermission', async (characterId: number, perm: string) => {
  const ctx = await crews.loadMemberContext(Number(characterId));
  return !!ctx && ctx.can(perm as any);
});
exports('EnsureAccount', (ownerType: 'PLAYER' | 'CREW', ownerId: number, kind: string) => ledger.ensureAccount(ownerType, ownerId, kind));
exports('GetBalance', (accountId: number) => ledger.balance(accountId));
exports('SystemAccount', (kind: 'MINT' | 'SINK' | 'NPC_MARKET') => ledger.systemAccount(kind));
exports('Post', (req: TransactionRequest) => ledger.post({ ...req, origin: `${caller()}:${req.origin ?? 'unknown'}` }));
exports('Reward', (characterId: number, value: number, reason: string, key: string) => money.reward(characterId, value, reason, key, caller()));
exports('Charge', (characterId: number, from: 'cash' | 'bank', value: number, reason: string, key: string) => money.charge(characterId, from, value, reason, key, caller()));
exports('Audit', (action: string, details: Record<string, unknown>) => audit({ actorType: 'SERVICE', actorId: caller(), action, details }));
exports('RegisterRpc', (name: string, handler: (ctx: unknown, payload: unknown) => unknown) => {
  // Les ressources Lua enregistrent des routes sans schéma TS : elles doivent valider leurs données elles-mêmes.
  rpc.register(`${caller().replace(/^fw-/, '').replace(/[^a-z]/g, '')}.${name}`, { schema: json({ maxBytes: 4000 }) }, handler);
});

// ── Cycle de vie ─────────────────────────────────────────────────────────────
rpc.setCharacterLookup(sessions.characterOf);
rpc.install();

scheduler.every('heartbeat', presence.HEARTBEAT_MS, presence.heartbeat);
scheduler.every('positions.sample', config.positionSampleMs, characters.samplePositions);
scheduler.every('positions.persist', config.positionPersistMs, characters.persistPositions);
scheduler.every('pending.cleanup', 60_000, () => {
  const now = Date.now();
  for (const [k, v] of pendingByLicense) if (now - v.at > PENDING_TTL_MS) pendingByLicense.delete(k);
});

on('onResourceStart', async (name: string) => {
  if (name !== GetCurrentResourceName()) return;
  await presence.recoverAfterBoot();
  scheduler.start();
  log.info(`démarré (env=${config.env})`);
});

on('onResourceStop', async (name: string) => {
  if (name !== GetCurrentResourceName()) return;
  scheduler.stop();
  await characters.persistPositions();
  await presence.onShutdown(Date.now());
});

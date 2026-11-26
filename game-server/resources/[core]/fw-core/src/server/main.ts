// fw-core — point d'entrée serveur. STATUT : écrit, non compilé, non testé sur FXServer (K-002).
import { db } from './db.ts';
import * as rpc from './rpc.ts';
import * as presence from './presence.ts';
import * as ledger from './ledger-repo.ts';
import { readIdentifiers, resolveAccount, activeBan, ipHash } from './identity.ts';
import type { TransactionRequest } from '../../../../../../packages/domain/src/ledger/ledger.ts';

interface Session {
  accountId: number;
  sessionId: number;
  characterId: number | null;
  crewId: number | null;
}

const sessions = new Map<number, Session>();           // src (net id) → session
const pendingByLicense = new Map<string, number>();     // license → accountId (entre connecting et joining)
const ENV = GetConvar('fw_env', 'development');
const IP_SALT = GetConvar('fw_ip_salt', '');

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
    pendingByLicense.set(ids.license2 ?? ids.license!, res.accountId);
    deferrals.done();
  })().catch((e) => {
    console.error('[fw-core] connecting failed', e);
    deferrals.done('Erreur serveur temporaire, réessayez.');
  });
});

on('playerJoining', async () => {
  const src = Number(source);
  const ids = readIdentifiers(String(src));
  const lic = ids.license2 ?? ids.license;
  const accountId = lic ? pendingByLicense.get(lic) : undefined;
  if (!lic || accountId === undefined) return DropPlayer(String(src), 'Session invalide.');
  pendingByLicense.delete(lic);
  const sessionId = await db.insert('INSERT INTO game_sessions (account_id, ip_hash) VALUES (?, ?)', [accountId, IP_SALT ? ipHash(String(src), IP_SALT) : null]);
  await db.query('UPDATE user_accounts SET last_seen_at = UTC_TIMESTAMP(3) WHERE id = ?', [accountId]);
  sessions.set(src, { accountId, sessionId, characterId: null, crewId: null });
});

on('playerDropped', async (reason: string) => {
  const src = Number(source);
  const s = sessions.get(src);
  sessions.delete(src);
  rpc.forget(src);
  if (!s) return;
  if (s.characterId !== null) {
    await presence.onCharacterUnloaded(s.characterId, Date.now());
    emit('fw:session:characterUnloaded', src, s.characterId, 'drop');
  }
  await db.query('UPDATE game_sessions SET ended_at = UTC_TIMESTAMP(3), end_reason = ? WHERE id = ?', [String(reason).slice(0, 64), s.sessionId]);
});

// ── Personnages ──────────────────────────────────────────────────────────────
const NAME = /^[A-Za-zÀ-ÖØ-öø-ÿ' -]{2,32}$/;

rpc.register('character.list', async (ctx) => {
  const s = sessions.get(ctx.src)!;
  return db.query('SELECT id, slot, first_name, last_name, level FROM characters WHERE account_id = ? AND deleted_at IS NULL ORDER BY slot', [s.accountId]);
}, { requireCharacter: false });

rpc.register('character.create', async (ctx, p: { firstName: string; lastName: string; appearance: Record<string, unknown> }) => {
  const s = sessions.get(ctx.src);
  if (!s || s.characterId !== null) return { error: 'INVALID_STATE' };
  const count = Number(await db.scalar('SELECT COUNT(*) FROM characters WHERE account_id = ? AND deleted_at IS NULL', [s.accountId]));
  if (count >= 1) return { error: 'SLOT_LIMIT' }; // 1 personnage au lancement (configurable plus tard)
  try {
    const id = await db.insert('INSERT INTO characters (account_id, slot, first_name, last_name, appearance) VALUES (?, ?, ?, ?, ?)', [s.accountId, count, p.firstName.trim(), p.lastName.trim(), JSON.stringify(p.appearance)]);
    await ledger.ensureAccount('PLAYER', id, 'cash');
    await ledger.ensureAccount('PLAYER', id, 'bank');
    return { id };
  } catch (e: any) {
    if (String(e?.message).includes('uq_name')) return { error: 'NAME_TAKEN' };
    throw e;
  }
}, {
  requireCharacter: false,
  validate: (p: any) => typeof p.firstName === 'string' && typeof p.lastName === 'string' && NAME.test(p.firstName) && NAME.test(p.lastName)
    && typeof p.appearance === 'object' && p.appearance !== null && JSON.stringify(p.appearance).length < 8_000,
});

rpc.register('character.select', async (ctx, p: { id: number }) => {
  const s = sessions.get(ctx.src);
  if (!s || s.characterId !== null) return { error: 'INVALID_STATE' };
  const ch = await db.single<{ id: number; first_name: string; last_name: string; appearance: string; position: string | null }>(
    'SELECT id, first_name, last_name, appearance, position FROM characters WHERE id = ? AND account_id = ? AND deleted_at IS NULL', [p.id, s.accountId]);
  if (!ch) return { error: 'NOT_FOUND' }; // ne révèle pas l'existence d'un personnage d'un autre compte
  const crew = await db.single<{ crew_id: number; tag: string; color_primary: string }>(
    'SELECT cm.crew_id, c.tag, c.color_primary FROM crew_members cm JOIN crews c ON c.id = cm.crew_id WHERE cm.character_id = ?', [ch.id]);
  s.characterId = ch.id;
  s.crewId = crew?.crew_id ?? null;
  await db.query('UPDATE game_sessions SET character_id = ? WHERE id = ?', [ch.id, s.sessionId]);
  Player(ctx.src).state.set('fw:char', { id: ch.id, name: `${ch.first_name} ${ch.last_name}` }, true);
  Player(ctx.src).state.set('fw:crew', crew ? { id: crew.crew_id, tag: crew.tag, color: crew.color_primary } : null, true);
  await presence.onCharacterLoaded(ch.id, s.crewId, ctx.now);
  emit('fw:session:characterLoaded', ctx.src, ch.id);
  return { id: ch.id, appearance: JSON.parse(ch.appearance), position: ch.position ? JSON.parse(ch.position) : null };
}, { requireCharacter: false, validate: (p: any) => Number.isSafeInteger(p.id) && p.id > 0 });

rpc.register('presence.activity', async (ctx, p: { idleMs: number; moved: boolean }) => {
  await presence.onActivity(ctx.characterId!, p.idleMs, p.moved, ctx.now);
  return null;
}, { validate: (p: any) => typeof p.idleMs === 'number' && typeof p.moved === 'boolean' });

rpc.register('bank.balances', async (ctx) => {
  const cash = await ledger.ensureAccount('PLAYER', ctx.characterId!, 'cash');
  const bank = await ledger.ensureAccount('PLAYER', ctx.characterId!, 'bank');
  return { cash: await ledger.balance(cash), bank: await ledger.balance(bank) };
});

// ── Exports (consommés par les ressources Lua) ───────────────────────────────
exports('GetCharacterId', (src: number) => sessions.get(Number(src))?.characterId ?? null);
exports('GetCrewId', (src: number) => sessions.get(Number(src))?.crewId ?? null);
exports('EnsureAccount', (ownerType: 'PLAYER' | 'CREW', ownerId: number, kind: string) => ledger.ensureAccount(ownerType, ownerId, kind));
// Seules les ressources serveur peuvent appeler un export serveur ; l'origine enregistrée est la ressource appelante.
exports('Post', (req: TransactionRequest) => ledger.post({ ...req, origin: `${GetInvokingResource() ?? 'unknown'}:${req.origin ?? 'unknown'}` }));
exports('GetBalance', (accountId: number) => ledger.balance(accountId));
exports('SystemAccount', (kind: 'MINT' | 'SINK' | 'NPC_MARKET') => ledger.systemAccount(kind));
exports('RegisterRpc', (name: string, handler: (ctx: unknown, payload: unknown) => unknown) => rpc.register(name, handler));
exports('NotifyCrewChanged', (characterId: number, crewId: number | null) => {
  for (const [src, s] of sessions) if (s.characterId === characterId) s.crewId = crewId;
  return presence.onCrewChanged(characterId, crewId, Date.now());
});

// ── Cycle de vie ─────────────────────────────────────────────────────────────
rpc.setSessionLookup((src) => sessions.get(src)?.characterId ?? null);
rpc.install();

on('onResourceStart', async (name: string) => {
  if (name !== GetCurrentResourceName()) return;
  await presence.recoverAfterBoot();
  console.log(`[fw-core] démarré (env=${ENV})`);
});

on('onResourceStop', async (name: string) => {
  if (name !== GetCurrentResourceName()) return;
  await presence.onShutdown(Date.now());
});

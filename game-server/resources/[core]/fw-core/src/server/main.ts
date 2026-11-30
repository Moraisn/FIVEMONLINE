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
import * as staff from './services/staff.ts';
import * as liveConfig from './services/config.ts';
import * as discord from './services/discord.ts';
import * as server from './services/server.ts';
import * as robbery from './services/robbery.ts';
import * as missions from './services/missions.ts';
import * as police from './services/police.ts';
import * as vehicles from './services/vehicles.ts';
import * as items from './services/items.ts';
import * as inventory from './services/inventory.ts';
import * as clothes from './services/clothes.ts';
import * as bank from './services/bank.ts';
import * as staffTools from './services/staffTools.ts';
import * as needs from './services/needs.ts';
import * as auditLogs from './services/logs.ts';
import * as crewUi from './services/crewUi.ts';
import * as gPlayers from './services/gestionPlayers.ts';
import * as gCrews from './services/gestionCrews.ts';
import * as death from './services/death.ts';
import * as jail from './services/jail.ts';
import * as properties from './services/properties.ts';
import * as heists from './services/heists.ts';
import * as progression from './services/progression.ts';
import * as boards from './services/boards.ts';
import * as customs from './services/customs.ts';
import * as phone from './services/phone.ts';
import * as surveillance from './services/surveillance.ts';
import * as patrols from './services/patrols.ts';
import * as staffCommands from './services/staffCommands.ts';
import { readIdentifiers, resolveAccount, activeBan, ipHash } from './services/identity.ts';
import { audit } from './services/audit.ts';
import { obj, str, int, bool, num, json, literal, optional, array, money as amount, requestId } from '@domain/security/schema.ts';
import type { TransactionRequest } from '@domain/ledger/ledger.ts';
import type { Schema } from '@domain/security/schema.ts';
import { validateAppearance, type Appearance } from '@domain/character/appearance.ts';
import identity from '@shared/identity.json';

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
    // Option « membres du Discord uniquement » (module discord). Désactivée par défaut : D-020 = accès public.
    if (discord.isActive() && liveConfig.get<{ requireMember: boolean }>('discord').requireMember) {
      deferrals.update('Vérification Discord…');
      const roles = await discord.memberRoles(discord.discordIdOf(Number(src)), true);
      if (roles === null) return deferrals.done('Rejoignez notre serveur Discord (et liez Discord à FiveM) pour vous connecter.');
    }
    pendingByLicense.set((ids.license2 ?? ids.license)!, { accountId: res.accountId, at: Date.now() });
    // Identité affichée par fw-loadscreen (window.nuiHandoverData.fw) : source unique = identity.json.
    // + personnalisation de l'écran (Gestion → Écran de chargement).
    const screen = liveConfig.get<{ tagline: string }>('loadingScreen');
    deferrals.handover({ fw: { displayName: identity.displayName, tagline: screen.tagline || identity.tagline, shortName: identity.shortName, screen } });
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
  await staff.load(src).catch((e) => log.warn('staff load failed', String(e)));
  // Instance privée tant qu'aucun personnage n'est chargé (création, sélection) : invisible des autres joueurs.
  SetPlayerRoutingBucket(String(src), PRIVATE_BUCKET_BASE + src);
});

on('playerDropped', async (reason: string) => {
  const src = Number(source);
  const s = sessions.close(src);
  rpc.forget(src);
  staff.forget(src);
  police.forget(src);
  patrols.forget(src);
  inventory.forget(src);
  death.forget(src);
  void jail.forget(src);
  if (s?.characterId) missions.forgetCharacter(s.characterId);
  if (!s) return;
  try {
    if (s.characterId) await needs.unload(s.characterId);
    await characters.unload(s, 'drop', Date.now());
    await properties.onDrop(src, s.characterId);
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
  async (ctx, p) => { const r = await characters.select(ctx.src, p.id, ctx.now); await needs.load(p.id); await jail.onCharacterLoaded(ctx.src, p.id); await progression.publish(p.id); return r; });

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
rpc.register('bank.screen', { schema: empty, rate: { capacity: 6, refillPerSec: 1 } }, (ctx) => bank.screen(ctx.characterId, ctx.now));
rpc.register('bank.locations', { schema: empty, rate: slow }, () => bank.locations);
rpc.register('bank.transferIban', { schema: obj({ iban: str({ min: 8, max: 20 }), amount: amount(), requestId: requestId() }), rate: money_ },
  (ctx, p) => bank.transferIban(ctx.characterId, p.iban, p.amount, p.requestId));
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
// Écrans crew Vision (radial F1, gestion, création)
rpc.register('crew.radial', { schema: empty }, (ctx) => crewUi.radial(ctx.characterId));
rpc.register('crew.screen', { schema: empty, rate: slow }, (ctx) => crewUi.screen(ctx.characterId));
rpc.register('crew.settings', { schema: obj({ color: int({ min: 0, max: 50 }), devise: str({ min: 0, max: 200, trim: true }) }), rate: slow },
  (ctx, p) => crewUi.updateSettings(ctx.characterId, p.color, p.devise));
rpc.register('crew.rolePermissions', { schema: obj({ role: str({ min: 1, max: 32 }), permissions: json({ maxBytes: 2000 }), rename: optional(str({ min: 2, max: 32, trim: true })) }), rate: slow },
  (ctx, p) => crewUi.saveRolePermissions(ctx.characterId, p.role, p.permissions as Record<string, boolean>, p.rename ?? null));
rpc.register('crew.moveMember', { schema: obj({ characterId: id(), up: bool() }), rate: slow }, (ctx, p) => crewUi.moveMember(ctx.characterId, p.characterId, p.up));
rpc.register('crew.createScreen', { schema: obj({ name: str({ min: 2, max: 40, trim: true }), label: str({ min: 0, max: 40, trim: true }), color: str({ min: 4, max: 7 }), devise: str({ min: 0, max: 200, trim: true }), requestId: requestId() }), requireCharacter: true, rate: slow },
  (ctx, p) => crewUi.createFromScreen(ctx.characterId, p.name, p.label, p.color, p.devise, p.requestId, ctx.now));
rpc.register('crew.inviteNearest', { schema: obj({ target: serverId() }), rate: slow }, (ctx, p) => crewUi.inviteNearest(ctx.src, ctx.characterId, p.target, ctx.now));
rpc.register('crew.phone', { schema: empty, rate: { capacity: 4, refillPerSec: 0.5 } }, (ctx) => phone.crewPhone(ctx.characterId));
rpc.register('crew.bank', { schema: empty }, (ctx) => money.crewBalance(ctx.characterId));
rpc.register('crew.deposit', { schema: obj({ amount: amount(), requestId: requestId() }), rate: money_ },
  (ctx, p) => money.crewDeposit(ctx.characterId, p.amount, p.requestId));
rpc.register('crew.withdraw', { schema: obj({ amount: amount(), requestId: requestId() }), rate: money_ },
  (ctx, p) => money.crewWithdraw(ctx.characterId, p.amount, p.requestId, ctx.now));
rpc.register('crew.approvals', { schema: empty }, (ctx) => money.pendingApprovals(ctx.characterId));
rpc.register('crew.vote', { schema: obj({ approvalId: id(), vote: literal('approve', 'reject') }), rate: slow },
  (ctx, p) => money.voteApproval(ctx.characterId, p.approvalId, p.vote));

// ── Staff (D-114) : chaque route vérifie la permission côté serveur (services/staff.ts) ──
const REASON = str({ min: 3, max: 200, trim: true });
const staffRate = { capacity: 10, refillPerSec: 1 };
const target = obj({ target: serverId() });
rpc.register('staff.me', { schema: empty, requireCharacter: false }, (ctx) => staff.me(ctx.src));
rpc.register('staff.players', { schema: empty, requireCharacter: false, rate: staffRate }, (ctx) => staff.players(ctx.src));
rpc.register('staff.sanctions', { schema: obj({ accountId: id() }), requireCharacter: false, rate: staffRate }, (ctx, p) => staff.sanctionsOf(ctx.src, p.accountId));
rpc.register('staff.goto', { schema: target, requireCharacter: false, rate: staffRate }, (ctx, p) => staff.goto(ctx.src, p.target));
rpc.register('staff.bring', { schema: target, requireCharacter: false, rate: staffRate }, (ctx, p) => staff.bring(ctx.src, p.target));
rpc.register('staff.freeze', { schema: obj({ target: serverId(), frozen: bool() }), requireCharacter: false, rate: staffRate }, (ctx, p) => staff.freeze(ctx.src, p.target, p.frozen));
rpc.register('staff.heal', { schema: target, requireCharacter: false, rate: staffRate }, (ctx, p) => staff.heal(ctx.src, p.target));
rpc.register('staff.spectate', { schema: target, requireCharacter: false, rate: staffRate }, (ctx, p) => staff.spectate(ctx.src, p.target));
rpc.register('staff.stopSpectate', { schema: empty, requireCharacter: false, rate: staffRate }, (ctx) => staff.stopSpectate(ctx.src));
rpc.register('staff.kick', { schema: obj({ target: serverId(), reason: REASON }), requireCharacter: false, rate: staffRate }, (ctx, p) => staff.kick(ctx.src, p.target, p.reason));
rpc.register('staff.warn', { schema: obj({ target: serverId(), reason: REASON }), requireCharacter: false, rate: staffRate }, (ctx, p) => staff.warn(ctx.src, p.target, p.reason));
rpc.register('staff.ban', { schema: obj({ accountId: id(), reason: REASON, hours: optional(int({ min: 1, max: 87_600 })) }), requireCharacter: false, rate: staffRate },
  (ctx, p) => staff.ban(ctx.src, p.accountId, p.reason, p.hours ?? null, ctx.now));
rpc.register('staff.unban', { schema: obj({ sanctionId: id() }), requireCharacter: false, rate: staffRate }, (ctx, p) => staff.unban(ctx.src, p.sanctionId));
rpc.register('staff.money', { schema: obj({ target: serverId(), account: literal('cash', 'bank'), amount: int({ min: -10_000_000, max: 10_000_000 }), requestId: requestId() }), requireCharacter: false, rate: staffRate },
  (ctx, p) => staff.adjustMoney(ctx.src, p.target, p.account, p.amount, p.requestId));
rpc.register('staff.announce', { schema: obj({ message: str({ min: 3, max: 300, trim: true }) }), requireCharacter: false, rate: { capacity: 2, refillPerSec: 0.05 } }, (ctx, p) => staff.announce(ctx.src, p.message));
rpc.register('staff.reports', { schema: empty, requireCharacter: false, rate: staffRate }, (ctx) => staff.reports(ctx.src));
rpc.register('staff.reportClaim', { schema: obj({ id: id() }), requireCharacter: false, rate: staffRate }, (ctx, p) => staff.claimReport(ctx.src, p.id));
rpc.register('staff.reportClose', { schema: obj({ id: id() }), requireCharacter: false, rate: staffRate }, (ctx, p) => staff.closeReport(ctx.src, p.id));
rpc.register('staff.roles', { schema: empty, requireCharacter: false, rate: staffRate }, (ctx) => staff.roles(ctx.src));
rpc.register('staff.setRole', { schema: obj({ accountId: id(), roleId: optional(id()) }), requireCharacter: false, rate: staffRate }, (ctx, p) => staff.setRole(ctx.src, p.accountId, p.roleId ?? null));
// ── Gestion (touche G, D-116) ─────────────────────────────────────────────────
const gRate = { capacity: 20, refillPerSec: 2 };
const KEY = str({ min: 2, max: 40, pattern: /^[a-zA-Z]+$/ });
rpc.register('gestion.modules', { schema: empty, requireCharacter: false, rate: gRate }, (ctx) => liveConfig.forStaff(ctx.src));
rpc.register('gestion.save', { schema: obj({ key: KEY, value: json({ maxBytes: 200_000 }), version: int({ min: 0, max: 1_000_000_000 }) }), requireCharacter: false, rate: { capacity: 5, refillPerSec: 0.5 } },
  (ctx, p) => liveConfig.save(ctx.src, p.key, p.value, p.version));
rpc.register('gestion.history', { schema: obj({ key: KEY }), requireCharacter: false, rate: gRate }, (ctx, p) => liveConfig.history(ctx.src, p.key));
rpc.register('gestion.permissions', { schema: empty, requireCharacter: false, rate: gRate }, (ctx) => staff.permissionsPage(ctx.src));
rpc.register('gestion.roleSave', {
  schema: obj({
    id: optional(id()), name: str({ min: 2, max: 32, trim: true }), rank: int({ min: 1, max: 999 }),
    color: str({ min: 7, max: 7, pattern: /^#[0-9a-fA-F]{6}$/ }), discordRoleId: optional(str({ min: 17, max: 20, pattern: /^\d+$/ })),
    permissions: array(str({ min: 1, max: 40 }), { max: 64 }),
  }), requireCharacter: false, rate: { capacity: 5, refillPerSec: 0.5 },
}, (ctx, p) => staff.saveRole(ctx.src, { ...p, discordRoleId: p.discordRoleId ?? null, permissions: p.permissions }));
rpc.register('gestion.roleDelete', { schema: obj({ id: id() }), requireCharacter: false, rate: { capacity: 5, refillPerSec: 0.5 } }, (ctx, p) => staff.deleteRole(ctx.src, p.id));
rpc.register('gestion.resources', { schema: empty, requireCharacter: false, rate: gRate }, (ctx) => server.resources(ctx.src));
rpc.register('gestion.resourceAction', { schema: obj({ name: str({ min: 1, max: 64, pattern: /^[\w\-.\[\]]+$/ }), action: literal('start', 'stop', 'restart') }), requireCharacter: false, rate: { capacity: 5, refillPerSec: 0.2 } },
  (ctx, p) => server.resourceAction(ctx.src, p.name, p.action));
rpc.register('gestion.scheduleRestart', { schema: obj({ minutes: optional(int({ min: 1, max: 120 })) }), requireCharacter: false, rate: { capacity: 2, refillPerSec: 0.05 } },
  (ctx, p) => server.scheduleRestart(ctx.src, p.minutes ?? null));

// ── Braquages (lieux : Gestion → Braquages) ────────────────────────────────
const SITE = str({ min: 3, max: 40, pattern: /^[a-z0-9-]+$/ });
const robRate = { capacity: 6, refillPerSec: 0.5 };
rpc.register('robbery.start', { schema: obj({ siteId: SITE }), rate: robRate }, (ctx, p) => robbery.startRobbery(ctx.src, ctx.characterId, p.siteId, ctx.now));
rpc.register('robbery.lootBegin', { schema: obj({ siteId: SITE, point: int({ min: 0, max: 8 }) }), rate: robRate },
  (ctx, p) => robbery.lootBegin(ctx.src, ctx.characterId, p.siteId, p.point, ctx.now));
rpc.register('robbery.lootFinish', { schema: obj({ siteId: SITE, point: int({ min: 0, max: 8 }) }), rate: robRate },
  (ctx, p) => robbery.lootFinish(ctx.src, ctx.characterId, p.siteId, p.point, ctx.now));

// ── Missions (définitions : Gestion → Missions) ───────────────────────────────
const RUN = str({ min: 26, max: 26, pattern: /^[0-9A-HJKMNP-TV-Z]{26}$/ });
const misRate = { capacity: 8, refillPerSec: 0.5 };
rpc.register('mission.start', { schema: obj({ missionId: SITE }), rate: misRate }, (ctx, p) => missions.startMission(ctx.src, ctx.characterId, p.missionId, ctx.now));
rpc.register('mission.arrive', { schema: obj({ runId: RUN }), rate: misRate }, (ctx, p) => missions.stepArrive(ctx.src, ctx.characterId, p.runId, ctx.now));
rpc.register('mission.interactBegin', { schema: obj({ runId: RUN }), rate: misRate }, (ctx, p) => missions.stepInteractBegin(ctx.src, ctx.characterId, p.runId, ctx.now));
rpc.register('mission.interactFinish', { schema: obj({ runId: RUN }), rate: misRate }, (ctx, p) => missions.stepInteractFinish(ctx.src, ctx.characterId, p.runId, ctx.now));
rpc.register('mission.lootBegin', { schema: obj({ runId: RUN, point: int({ min: 0, max: 29 }) }), rate: misRate }, (ctx, p) => missions.stepLootBegin(ctx.src, ctx.characterId, p.runId, p.point, ctx.now));
rpc.register('mission.lootFinish', { schema: obj({ runId: RUN, point: int({ min: 0, max: 29 }) }), rate: misRate }, (ctx, p) => missions.stepLootFinish(ctx.src, ctx.characterId, p.runId, p.point, ctx.now));
rpc.register('mission.alarm', { schema: obj({ runId: RUN }), rate: { capacity: 2, refillPerSec: 0.1 } }, (ctx, p) => missions.stepAlarm(ctx.src, ctx.characterId, p.runId));
rpc.register('mission.abandon', { schema: obj({ runId: RUN }), rate: misRate }, (ctx, p) => missions.abandon(ctx.characterId, p.runId, ctx.now));
rpc.register('mission.current', { schema: empty, rate: misRate }, (ctx) => missions.myRun(ctx.characterId));

// ── Véhicules (Gestion → Véhicules) ─────────────────────────────────────────────
const vehRate = { capacity: 8, refillPerSec: 0.5 };
rpc.register('vehicle.list', { schema: empty, rate: vehRate }, (ctx) => vehicles.list(ctx.characterId));
rpc.register('vehicle.catalogue', { schema: empty, rate: vehRate }, () => vehicles.catalogue());
rpc.register('vehicle.buy', { schema: obj({ model: str({ min: 2, max: 30, pattern: /^[a-z0-9_]+$/ }), payWith: literal('bank', 'crew'), requestId: requestId(), deliver: optional(bool()) }), rate: { capacity: 3, refillPerSec: 0.1 } },
  (ctx, p) => vehicles.buy(ctx.src, ctx.characterId, p.model, p.payWith, p.requestId, ctx.now, p.deliver === true));
rpc.register('vehicle.tryCheck', { schema: empty, rate: vehRate },
  (ctx) => vehicles.tryCheck(ctx.src, police.levelOf(ctx.src), missions.myRun(ctx.characterId) !== null));
rpc.register('vehicle.takeOut', { schema: obj({ vehicleId: id(), garageId: str({ min: 2, max: 30, pattern: /^[a-z0-9-]+$/ }) }), rate: vehRate },
  (ctx, p) => vehicles.takeOut(ctx.src, ctx.characterId, p.vehicleId, p.garageId));
rpc.register('vehicle.store', { schema: empty, rate: vehRate }, (ctx) => vehicles.store(ctx.src, ctx.characterId));
rpc.register('vehicle.lock', { schema: obj({ netId: int({ min: 1, max: 65535 }) }), rate: { capacity: 6, refillPerSec: 1 } },
  (ctx, p) => vehicles.toggleLock(ctx.src, ctx.characterId, p.netId));
const V3 = obj({ x: num({ min: -10_000, max: 10_000 }), y: num({ min: -10_000, max: 10_000 }), z: num({ min: -500, max: 3000 }), w: optional(num({ min: -720, max: 720 })) });
rpc.register('vehicle.deliver', { schema: obj({ vehicleId: id(), at: V3, requestId: requestId() }), rate: { capacity: 2, refillPerSec: 0.1 } },
  (ctx, p) => vehicles.deliver(ctx.src, ctx.characterId, p.vehicleId, p.at, p.requestId, ctx.now));
rpc.register('vehicle.locate', { schema: obj({ vehicleId: id() }), rate: vehRate }, (ctx, p) => vehicles.locate(ctx.characterId, p.vehicleId));
rpc.register('vehicle.insurance', { schema: obj({ vehicleId: id(), requestId: requestId() }), rate: { capacity: 3, refillPerSec: 0.2 } },
  (ctx, p) => vehicles.claimInsurance(ctx.characterId, p.vehicleId, p.requestId));

// ── Atelier (Gestion → Atelier et assurance) ────────────────────────────────────
rpc.register('customs.open', { schema: empty, rate: vehRate }, (ctx) => customs.open(ctx.src, ctx.characterId));
rpc.register('customs.buy', { schema: obj({ props: json({ maxBytes: 2000 }), requestId: requestId() }), rate: { capacity: 4, refillPerSec: 0.3 } },
  (ctx, p) => customs.buy(ctx.src, ctx.characterId, p.props, p.requestId));
rpc.register('customs.repair', { schema: obj({ requestId: requestId() }), rate: { capacity: 3, refillPerSec: 0.2 } },
  (ctx, p) => customs.repair(ctx.src, ctx.characterId, p.requestId));

// ── Inventaire (écran Vision) et items (Gestion → Items) ───────────────────────
const CAT = literal('items', 'weapons', 'clothes', 'keys');
const POS = obj({ x: int({ min: 0, max: 3 }), y: int({ min: 0, max: 500 }) });
const invRate = { capacity: 20, refillPerSec: 4 };
rpc.register('inventory.get', { schema: empty, rate: invRate }, (ctx) => inventory.view(ctx.characterId));
rpc.register('inventory.move', { schema: obj({ category: CAT, from: POS, to: POS }), rate: invRate }, (ctx, p) => inventory.moveItem(ctx.characterId, p.category, p.from, p.to));
rpc.register('inventory.split', { schema: obj({ category: CAT, from: POS, count: int({ min: 1, max: 100_000 }) }), rate: invRate },
  (ctx, p) => inventory.splitItem(ctx.characterId, p.category, p.from, p.count));
rpc.register('inventory.use', { schema: obj({ category: CAT, at: POS }), rate: { capacity: 4, refillPerSec: 1 } }, (ctx, p) => inventory.useItem(ctx.src, ctx.characterId, p.category, p.at));
rpc.register('inventory.give', { schema: obj({ target: serverId(), category: CAT, at: POS, count: int({ min: 1, max: 100_000 }) }), rate: { capacity: 4, refillPerSec: 0.5 } },
  (ctx, p) => inventory.give(ctx.src, ctx.characterId, p.target, p.category, p.at, p.count));
rpc.register('inventory.syncAmmo', { schema: obj({ ammo: int({ min: 0, max: 9999 }) }), rate: { capacity: 4, refillPerSec: 1 } }, (ctx, p) => inventory.syncAmmo(ctx.src, ctx.characterId, p.ammo));
rpc.register('inventory.trunk', { schema: obj({ netId: int({ min: 1, max: 2_000_000_000 }) }), rate: invRate }, (ctx, p) => inventory.openTrunk(ctx.src, ctx.characterId, p.netId));
rpc.register('inventory.closeTarget', { schema: empty, rate: invRate }, (ctx) => inventory.closeTarget(ctx.src));
rpc.register('inventory.transfer', { schema: obj({ from: literal('inventory', 'target'), category: CAT, at: POS, count: int({ min: 1, max: 100_000 }) }), rate: invRate },
  (ctx, p) => inventory.transfer(ctx.src, ctx.characterId, p.from, p.category, p.at, p.count));
rpc.register('inventory.moveTarget', { schema: obj({ category: CAT, from: POS, to: POS }), rate: invRate }, (ctx, p) => inventory.moveInTarget(ctx.src, ctx.characterId, p.category, p.from, p.to));
rpc.register('inventory.reload', { schema: empty, rate: { capacity: 3, refillPerSec: 1 } }, (ctx) => inventory.reload(ctx.src, ctx.characterId));
rpc.register('jail.state', { schema: empty, rate: { capacity: 5, refillPerSec: 1 } }, (ctx) => jail.state(ctx.src));
rpc.register('jail.surrender', { schema: obj({ up: bool() }), rate: { capacity: 6, refillPerSec: 1 } }, (ctx, p) => jail.setSurrender(ctx.src, p.up));
rpc.register('jail.workBegin', { schema: obj({ point: int({ min: 0, max: 20 }) }), rate: { capacity: 4, refillPerSec: 0.5 } }, (ctx, p) => jail.workBegin(ctx.src, p.point));
rpc.register('jail.workFinish', { schema: empty, rate: { capacity: 4, refillPerSec: 0.5 } }, (ctx) => jail.workFinish(ctx.src));
rpc.register('jail.escapeBegin', { schema: empty, rate: { capacity: 3, refillPerSec: 0.2 } }, (ctx) => jail.escapeBegin(ctx.src));
rpc.register('jail.escapeFinish', { schema: empty, rate: { capacity: 3, refillPerSec: 0.2 } }, (ctx) => jail.escapeFinish(ctx.src));
rpc.register('jail.escapeCancel', { schema: empty, rate: { capacity: 3, refillPerSec: 0.5 } }, (ctx) => jail.escapeCancel(ctx.src));
rpc.register('staff.jail', { schema: obj({ target: serverId(), minutes: int({ min: 1, max: 600 }), reason: REASON }), requireCharacter: false, rate: staffRate },
  (ctx, p) => jail.staffJail(ctx.src, p.target, p.minutes, p.reason));
rpc.register('staff.unjail', { schema: target, requireCharacter: false, rate: staffRate }, (ctx, p) => jail.staffUnjail(ctx.src, p.target));
// Propriétés et gros braquages (D-120)
const OWNED = obj({ ownedId: id() });
rpc.register('property.mine', { schema: empty, rate: { capacity: 6, refillPerSec: 1 } }, (ctx) => properties.mine(ctx.characterId));
const CUSTOM = obj({ style: optional(str({ min: 2, max: 30 })), upgrades: array(str({ min: 2, max: 30 }), { max: 8 }) });
rpc.register('property.agency', { schema: empty, rate: { capacity: 6, refillPerSec: 1 } }, (ctx) => properties.agency(ctx.characterId));
rpc.register('property.buy', { schema: obj({ catalogKey: str({ min: 3, max: 64, pattern: /^[a-z0-9-]+$/ }), payWith: literal('bank', 'crew'), requestId: requestId(), custom: optional(CUSTOM) }), rate: { capacity: 3, refillPerSec: 0.1 } },
  (ctx, p) => properties.buy(ctx.src, ctx.characterId, p.catalogKey, p.payWith, p.requestId, ctx.now, p.custom ? { style: p.custom.style ?? null, upgrades: p.custom.upgrades } : undefined));
rpc.register('property.customize', { schema: obj({ ownedId: id(), custom: CUSTOM, requestId: requestId() }), rate: { capacity: 3, refillPerSec: 0.1 } },
  (ctx, p) => properties.customize(ctx.characterId, p.ownedId, { style: p.custom.style ?? null, upgrades: p.custom.upgrades }, p.requestId, ctx.now));
rpc.register('property.sell', { schema: OWNED, rate: { capacity: 3, refillPerSec: 0.1 } }, (ctx, p) => properties.sell(ctx.characterId, p.ownedId));
rpc.register('property.enter', { schema: OWNED, rate: { capacity: 4, refillPerSec: 0.5 } }, (ctx, p) => properties.enter(ctx.src, ctx.characterId, p.ownedId));
rpc.register('property.exit', { schema: empty, rate: { capacity: 4, refillPerSec: 0.5 } }, (ctx) => properties.exit(ctx.src));
rpc.register('property.stash', { schema: OWNED, rate: { capacity: 4, refillPerSec: 0.5 } }, (ctx, p) => inventory.openStash(ctx.src, ctx.characterId, p.ownedId));
rpc.register('board.view', { schema: empty, rate: { capacity: 4, refillPerSec: 0.5 } }, (ctx) => boards.view(ctx.src, ctx.characterId, ctx.now));
rpc.register('board.launch', { schema: obj({ missionId: str({ min: 3, max: 40 }) }), rate: { capacity: 3, refillPerSec: 0.2 } }, (ctx, p) => boards.launch(ctx.src, ctx.characterId, p.missionId, ctx.now));
rpc.register('heist.board', { schema: empty, rate: { capacity: 4, refillPerSec: 0.5 } }, (ctx) => heists.board(ctx.src, ctx.characterId, ctx.now));
rpc.register('heist.launch', { schema: obj({ heistId: str({ min: 3, max: 40 }), missionId: str({ min: 3, max: 40 }), cuts: optional(json({ maxBytes: 400 })) }), rate: { capacity: 3, refillPerSec: 0.2 } },
  (ctx, p) => heists.launch(ctx.src, ctx.characterId, p.heistId, p.missionId, ctx.now, p.cuts as Record<string, number> | undefined));
rpc.register('heist.phone', { schema: empty, rate: { capacity: 4, refillPerSec: 0.5 } }, (ctx) => heists.phoneStatus(ctx.src, ctx.characterId, ctx.now));
rpc.register('heist.setup', { schema: obj({ heistId: str({ min: 3, max: 40 }), requestId: requestId() }), rate: { capacity: 3, refillPerSec: 0.2 } },
  (ctx, p) => heists.setup(ctx.src, ctx.characterId, p.heistId, p.requestId, ctx.now));
rpc.register('heist.approach', { schema: obj({ heistId: str({ min: 3, max: 40 }), approach: literal('stealth', 'subterfuge', 'aggressive') }), rate: { capacity: 6, refillPerSec: 1 } },
  (ctx, p) => heists.chooseApproach(ctx.src, ctx.characterId, p.heistId, p.approach));
rpc.register('death.respawn', { schema: empty, rate: { capacity: 3, refillPerSec: 0.2 } }, (ctx) => death.respawn(ctx.src, ctx.characterId));
rpc.register('death.state', { schema: empty, rate: { capacity: 5, refillPerSec: 1 } }, (ctx) => death.state(ctx.src));
rpc.register('inventory.bind', { schema: obj({ at: POS, slot: int({ min: 0, max: 5 }) }), rate: invRate },
  (ctx, p) => inventory.bind(ctx.characterId, p.at, p.slot === 0 ? null : p.slot));
rpc.register('inventory.shortcut', { schema: obj({ slot: int({ min: 1, max: 5 }) }), rate: { capacity: 4, refillPerSec: 2 } }, (ctx, p) => inventory.useShortcut(ctx.src, ctx.characterId, p.slot));
rpc.register('inventory.label', { schema: obj({ category: CAT, at: POS, field: literal('renamed', 'note'), value: str({ min: 0, max: 120, trim: true }) }), rate: invRate },
  (ctx, p) => inventory.label(ctx.characterId, p.category, p.at, p.field, p.value));
rpc.register('inventory.drop', { schema: obj({ category: CAT, at: POS, count: int({ min: 1, max: 100_000 }) }), rate: { capacity: 4, refillPerSec: 0.5 } },
  (ctx, p) => inventory.drop(ctx.src, ctx.characterId, p.category, p.at, p.count));
rpc.register('inventory.drops', { schema: empty, rate: { capacity: 3, refillPerSec: 0.2 } }, () => inventory.listDrops());
rpc.register('inventory.pickup', { schema: obj({ id: int({ min: 1, max: 2_000_000_000 }) }), rate: { capacity: 4, refillPerSec: 1 } }, (ctx, p) => inventory.pickup(ctx.src, ctx.characterId, p.id));
rpc.register('clothes.buy', { schema: obj({ category: str({ min: 2, max: 20 }), drawable: int({ min: -1, max: 1023 }), texture: int({ min: 0, max: 63 }), requestId: requestId() }), rate: { capacity: 6, refillPerSec: 0.5 } },
  (ctx, p) => clothes.buy(ctx.src, ctx.characterId, p.category, p.drawable, p.texture, p.requestId));
rpc.register('clothes.outfit', { schema: obj({ name: str({ min: 0, max: 40, trim: true }), requestId: requestId() }), rate: { capacity: 3, refillPerSec: 0.2 } },
  (ctx, p) => clothes.buyOutfit(ctx.src, ctx.characterId, p.name, p.requestId));
rpc.register('clothes.current', { schema: empty, rate: { capacity: 6, refillPerSec: 1 } }, (ctx) => clothes.current(ctx.characterId));
// ── Menu staff F10 (fiche joueur complète, hors ligne, outils) — repris de Vision ──
const CHAR = obj({ characterId: id() });
rpc.register('staff.details', { schema: target, requireCharacter: false, rate: staffRate }, (ctx, p) => staffTools.playerDetails(ctx.src, p.target));
rpc.register('staff.message', { schema: obj({ target: serverId(), text: str({ min: 2, max: 300, trim: true }) }), requireCharacter: false, rate: staffRate }, (ctx, p) => staffTools.message(ctx.src, p.target, p.text));
rpc.register('staff.return', { schema: target, requireCharacter: false, rate: staffRate }, (ctx, p) => staffTools.returnPlayer(ctx.src, p.target));
rpc.register('staff.slay', { schema: target, requireCharacter: false, rate: staffRate }, (ctx, p) => staffTools.slay(ctx.src, p.target));
rpc.register('staff.positions', { schema: empty, requireCharacter: false, rate: { capacity: 4, refillPerSec: 1 } }, (ctx) => staffTools.positions(ctx.src));
rpc.register('staff.list', { schema: empty, requireCharacter: false, rate: staffRate }, (ctx) => staffTools.staffList(ctx.src));
rpc.register('staff.inventory', { schema: CHAR, requireCharacter: false, rate: staffRate }, (ctx, p) => staffTools.inventoryOf(ctx.src, p.characterId));
rpc.register('staff.removeItem', { schema: obj({ characterId: id(), category: CAT, at: POS, count: int({ min: 1, max: 100_000 }) }), requireCharacter: false, rate: staffRate },
  (ctx, p) => staffTools.removeItem(ctx.src, p.characterId, p.category, p.at, p.count));
rpc.register('staff.clearInventory', { schema: CHAR, requireCharacter: false, rate: staffRate }, (ctx, p) => staffTools.clearInventory(ctx.src, p.characterId));
rpc.register('staff.giveItemTo', { schema: obj({ characterId: id(), item: str({ min: 1, max: 50 }), count: int({ min: 1, max: 1000 }) }), requireCharacter: false, rate: staffRate },
  (ctx, p) => staffTools.giveItemTo(ctx.src, p.characterId, p.item, p.count));
rpc.register('staff.itemCatalogue', { schema: empty, requireCharacter: false, rate: staffRate }, (ctx) => staffTools.itemCatalogue(ctx.src));
rpc.register('staff.propertiesOf', { schema: CHAR, requireCharacter: false, rate: staffRate }, (ctx, p) => staffTools.propertiesOf(ctx.src, p.characterId));
rpc.register('staff.raid', { schema: obj({ ownedId: id() }), requireCharacter: false, rate: staffRate }, (ctx, p) => staffTools.raidProperty(ctx.src, p.ownedId));
rpc.register('staff.vehiclesOf', { schema: CHAR, requireCharacter: false, rate: staffRate }, (ctx, p) => staffTools.vehiclesOf(ctx.src, p.characterId));
rpc.register('staff.giveVehicle', { schema: obj({ characterId: id(), model: str({ min: 2, max: 30, pattern: /^[a-z0-9_]+$/ }) }), requireCharacter: false, rate: staffRate },
  (ctx, p) => staffTools.giveVehicle(ctx.src, p.characterId, p.model));
rpc.register('staff.car', { schema: obj({ model: str({ min: 2, max: 30, pattern: /^[a-z0-9_]+$/ }) }), requireCharacter: false, rate: staffRate }, (ctx, p) => staffTools.spawnCar(ctx.src, p.model));
rpc.register('staff.dv', { schema: obj({ radius: num({ min: 1, max: 50 }) }), requireCharacter: false, rate: staffRate }, (ctx, p) => staffTools.deleteVehicles(ctx.src, p.radius));
rpc.register('staff.deleteVehicle', { schema: obj({ netId: int({ min: 1, max: 65535 }) }), requireCharacter: false, rate: staffRate }, (ctx, p) => staffTools.deleteVehicle(ctx.src, p.netId));
rpc.register('staff.tp', { schema: obj({ x: num({ min: -10000, max: 10000 }), y: num({ min: -10000, max: 10000 }), z: num({ min: -500, max: 3000 }) }), requireCharacter: false, rate: staffRate },
  (ctx, p) => staffTools.teleportTo(ctx.src, p.x, p.y, p.z));
rpc.register('staff.repair', { schema: empty, requireCharacter: false, rate: staffRate }, (ctx) => staffTools.repair(ctx.src));
rpc.register('staff.weather', { schema: obj({ weather: str({ min: 3, max: 20 }) }), requireCharacter: false, rate: staffRate }, (ctx, p) => staffTools.setWeather(ctx.src, p.weather));
rpc.register('staff.time', { schema: obj({ hour: int({ min: 0, max: 23 }), minute: int({ min: 0, max: 59 }) }), requireCharacter: false, rate: staffRate }, (ctx, p) => staffTools.setTime(ctx.src, p.hour, p.minute));
rpc.register('staff.worldToggle', { schema: obj({ field: literal('freezeTime', 'blackout') }), requireCharacter: false, rate: staffRate }, (ctx, p) => staffTools.toggleWorld(ctx.src, p.field));
rpc.register('staff.offline', { schema: obj({ query: str({ min: 1, max: 40, trim: true }) }), requireCharacter: false, rate: staffRate }, (ctx, p) => staffTools.searchOffline(ctx.src, p.query));
rpc.register('staff.commands', { schema: empty, requireCharacter: false, rate: staffRate }, (ctx) => staffCommands.available(ctx.src));
rpc.register('staff.giveItem', { schema: obj({ target: serverId(), item: str({ min: 1, max: 50 }), count: int({ min: 1, max: 1000 }) }), requireCharacter: false, rate: staffRate },
  (ctx, p) => inventory.staffGive(ctx.src, p.target, p.item, p.count));
rpc.register('gestion.itemGiveSelf', { schema: obj({ item: str({ min: 1, max: 50 }), count: int({ min: 1, max: 1000 }) }), requireCharacter: false, rate: staffRate },
  (ctx, p) => inventory.staffGive(ctx.src, ctx.src, p.item, p.count));
rpc.register('gestion.logs', { schema: empty, requireCharacter: false, rate: gRate }, (ctx) => auditLogs.list(ctx.src));
// Gestion → Joueurs (écran Vision)
const CHARID = obj({ characterId: id() });
rpc.register('gestion.players', { schema: empty, requireCharacter: false, rate: gRate }, (ctx) => gPlayers.list(ctx.src));
rpc.register('gestion.player', { schema: CHARID, requireCharacter: false, rate: gRate }, (ctx, p) => gPlayers.detail(ctx.src, p.characterId));
rpc.register('gestion.playerItemSet', { schema: obj({ characterId: id(), slot: int({ min: 0, max: 1_000_000 }), count: int({ min: 0, max: 100_000 }) }), requireCharacter: false, rate: gRate },
  (ctx, p) => gPlayers.setItemAmount(ctx.src, p.characterId, p.slot, p.count));
rpc.register('gestion.playerBan', { schema: obj({ characterId: id(), reason: REASON, hours: int({ min: 0, max: 87_600 }) }), requireCharacter: false, rate: gRate },
  (ctx, p) => gPlayers.ban(ctx.src, p.characterId, p.reason, p.hours === 0 ? null : p.hours, ctx.now));
rpc.register('gestion.playerUnban', { schema: CHARID, requireCharacter: false, rate: gRate }, (ctx, p) => gPlayers.unban(ctx.src, p.characterId));
rpc.register('gestion.playerWarn', { schema: obj({ characterId: id(), reason: REASON }), requireCharacter: false, rate: gRate }, (ctx, p) => gPlayers.warn(ctx.src, p.characterId, p.reason));
// Gestion → Crews
const CREWID = obj({ crewId: id() });
const CREW_MEMBER = obj({ crewId: id(), characterId: id() });
rpc.register('gestion.crews', { schema: empty, requireCharacter: false, rate: gRate }, (ctx) => gCrews.list(ctx.src));
rpc.register('gestion.crew', { schema: CREWID, requireCharacter: false, rate: gRate }, (ctx, p) => gCrews.detail(ctx.src, p.crewId));
rpc.register('gestion.crewSave', {
  schema: obj({ id: id(), name: str({ min: 3, max: 40, trim: true }), tag: str({ min: 2, max: 5, trim: true }), color: str({ min: 7, max: 7 }),
    description: str({ min: 0, max: 1000, trim: true }), logo: str({ min: 0, max: 255, trim: true }), level: int({ min: 1, max: 1000 }),
    xp: int({ min: 0, max: 1_000_000_000 }), reputation: int({ min: -1_000_000, max: 1_000_000 }) }),
  requireCharacter: false, rate: gRate,
}, (ctx, p) => gCrews.save(ctx.src, p));
rpc.register('gestion.crewSetRole', { schema: obj({ crewId: id(), characterId: id(), roleId: id() }), requireCharacter: false, rate: gRate }, (ctx, p) => gCrews.setRole(ctx.src, p.crewId, p.characterId, p.roleId));
rpc.register('gestion.crewKick', { schema: CREW_MEMBER, requireCharacter: false, rate: gRate }, (ctx, p) => gCrews.kick(ctx.src, p.crewId, p.characterId, ctx.now));
rpc.register('gestion.crewAddMember', { schema: CREW_MEMBER, requireCharacter: false, rate: gRate }, (ctx, p) => gCrews.addMember(ctx.src, p.crewId, p.characterId, ctx.now));
rpc.register('gestion.crewDissolve', { schema: CREWID, requireCharacter: false, rate: gRate }, (ctx, p) => gCrews.dissolve(ctx.src, p.crewId, ctx.now));
rpc.register('gestion.items', { schema: empty, requireCharacter: false, rate: gRate }, (ctx) => items.listForStaff(ctx.src));
rpc.register('gestion.itemSave', {
  schema: obj({ name: str({ min: 1, max: 50 }), label: str({ min: 1, max: 60, trim: true }), weight: num({ min: 0, max: 1000 }), type: str({ min: 3, max: 12 }),
    data: json({ maxBytes: 4000 }), image: str({ min: 0, max: 512 }), stackable: bool(), usable: bool(), enabled: bool() }),
  requireCharacter: false, rate: { capacity: 10, refillPerSec: 1 },
}, (ctx, p) => items.save(ctx.src, p));
rpc.register('gestion.itemDisable', { schema: obj({ name: str({ min: 1, max: 50 }) }), requireCharacter: false, rate: { capacity: 10, refillPerSec: 1 } }, (ctx, p) => items.disable(ctx.src, p.name));

// Rapports d'infractions locaux : validation d'entité et déduplication par le directeur.
rpc.register('police.crime', { schema: obj({ kind: str({ min: 6, max: 20, pattern: /^(vehicle_theft|damage|shots_fired)$/ }), netId: int({ min: 0, max: 65535 }) }), rate: { capacity: 20, refillPerSec: 5 } },
  (ctx, p) => police.reportCrime(ctx.src, p.kind, p.netId));

// ── Police (hôte d'incident : déclaration des unités créées) ─────────────────
rpc.register('police.units', { schema: obj({ incidentId: str({ min: 5, max: 20, pattern: /^inc-\d+$/ }), netIds: array(int({ min: 1, max: 65535 }), { max: 60 }) }), rate: { capacity: 10, refillPerSec: 1 } },
  (ctx, p) => police.registerUnits(ctx.src, p.incidentId, p.netIds));
// Agents d'un contrôle routier / d'une interception (créés par le client concerné) : reconnus comme policiers.
rpc.register('police.patrolUnits', { schema: obj({ netIds: array(int({ min: 1, max: 65535 }), { max: 8 }) }), rate: { capacity: 4, refillPerSec: 0.2 } },
  (ctx, p) => police.registerPatrolUnits(ctx.src, p.netIds));

// Report : ouvert à tout joueur connecté (1 report ouvert à la fois).
rpc.register('report.create', { schema: obj({ message: str({ min: 5, max: 500, trim: true }) }), requireCharacter: false, rate: { capacity: 2, refillPerSec: 0.01 } },
  (ctx, p) => staff.createReport(ctx.src, p.message));

// ── Exports serveur (ressources Lua de confiance uniquement) ─────────────────
const caller = () => GetInvokingResource() ?? 'unknown';

exports('HasStaffPermission', (src: number, perm: string) => staff.has(Number(src), perm as any));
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
rpc.setViolationReporter((src, route, reason) => audit({ actorType: 'PLAYER', actorId: sessions.get(src)?.accountId ?? null, action: 'rpc.violation',
  targetType: 'PLAYER', targetId: src, details: { route, reason } }));
rpc.install();

// Rafraîchit les grades issus de Discord (rôles retirés / ajoutés côté Discord).
scheduler.every('discord.roles', 5 * 60_000, async () => { if (discord.isActive()) await staff.reloadAll(); });
scheduler.every('police.director', 2_000, () => police.tick(Date.now()));
scheduler.every('missions.watch', 3_000, () => missions.tick(Date.now()));
scheduler.every('robbery.watch', 5_000, () => robbery.tick(Date.now()));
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
  await liveConfig.loadAll();
  await items.load();
  staffTools.startWorldClock();
  needs.start();
  death.start();
  jail.start();
  heists.start();
  surveillance.start();
  patrols.start();
  progression.start();
  staffCommands.register();
  await staff.bootstrapDiscordAdmin();
  await missions.recoverAfterBoot();
  await vehicles.recoverAfterBoot();
  scheduler.start();
  log.info(`démarré (env=${config.env})`);
});

on('onResourceStop', async (name: string) => {
  if (name !== GetCurrentResourceName()) return;
  scheduler.stop();
  await characters.persistPositions();
  await presence.onShutdown(Date.now());
});

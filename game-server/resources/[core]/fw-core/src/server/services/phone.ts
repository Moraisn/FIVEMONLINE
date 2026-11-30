// Téléphone LB Phone (D-125, D-126) : services appelés par l'adaptateur `fw` (fw-phone-bridge, Lua serveur) via
// l'événement LOCAL `fw:phone:op` (jamais réseau : un client ne peut pas le déclencher) avec une fonction de rappel.
//
// Argent : LB Phone ne sait que « retirer » (RemoveMoney) et « ajouter » (AddMoney) séparément. Pour qu'il ne puisse
// jamais créer d'argent, un retrait part sur un compte de transit (ESCROW phone_transfer) et n'est versé au
// destinataire que si un ajout du MÊME montant arrive dans les 20 s ; sinon il est remboursé. Un ajout sans retrait
// correspondant est refusé. Tout passe par le registre (clés d'idempotence, audit).
// STATUT : compilé, non exécuté avec un client.
import { db } from '../core/db.ts';
import { RpcError } from '../core/rpc.ts';
import { logger } from '../core/log.ts';
import { ulid } from '@domain/util/ulid.ts';
import * as ledger from '../repo/ledger.ts';
import * as sessions from './sessions.ts';
import * as money from './money.ts';
import * as vehicles from './vehicles.ts';
import * as crews from './crews.ts';
import * as progression from './progression.ts';
import { loadMemberContext } from './crews.ts';
import { audit } from './audit.ts';
import { progressOf } from '@domain/character/progression.ts';

const log = logger('phone');
const TRANSIT_TTL = 20_000;
const MAX_TRANSFER = 50_000;          // plafond de sécurité côté serveur (LB Phone a le sien : Config.MaxTransferAmount)

interface Pending { id: string; from: number; amount: number; at: number }
const pending: Pending[] = [];
const transit = () => ledger.ensureAccount('ESCROW', 0, 'phone_transfer');

async function bankOf(characterId: number) { return ledger.ensureAccount('PLAYER', characterId, 'bank'); }

async function refund(p: Pending) {
  const i = pending.indexOf(p);
  if (i < 0) return;
  pending.splice(i, 1);
  const r = await ledger.post({ idempotencyKey: `phone.refund:${p.id}`, reason: 'phone.transfer.refund', origin: 'fw-core:phone', actorCharacterId: p.from,
    postings: [{ accountId: await transit(), amount: -p.amount }, { accountId: await bankOf(p.from), amount: p.amount }] });
  if (!r.ok) log.error('phone refund failed', { id: p.id, error: r.error });
  money.pushBalances(p.from);
}

/** RemoveMoney : débit vers le transit, en attente d'un AddMoney du même montant. */
export async function debit(src: number, amount: number): Promise<boolean> {
  const from = sessions.characterOf(src);
  if (!from || !Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_TRANSFER) return false;
  const p: Pending = { id: ulid(Date.now()), from, amount, at: Date.now() };
  const r = await ledger.post({ idempotencyKey: `phone.debit:${p.id}`, reason: 'phone.transfer.out', origin: 'fw-core:phone', actorCharacterId: from,
    postings: [{ accountId: await bankOf(from), amount: -amount }, { accountId: await transit(), amount }] });
  if (!r.ok) return false;
  pending.push(p);
  money.pushBalances(from);
  setTimeout(() => { void refund(p); }, TRANSIT_TTL);
  return true;
}

/** AddMoney / AddMoneyOffline : crédit seulement depuis un retrait en attente du même montant (autre personnage). */
export async function credit(to: number, amount: number): Promise<boolean> {
  if (!Number.isSafeInteger(amount) || amount <= 0) return false;
  const now = Date.now();
  const p = pending.find((x) => x.amount === amount && x.from !== to && now - x.at < TRANSIT_TTL);
  if (!p) { log.warn('phone credit refused (no matching debit)', { to, amount }); return false; }
  pending.splice(pending.indexOf(p), 1);
  const r = await ledger.post({ idempotencyKey: `phone.credit:${p.id}`, reason: 'phone.transfer.in', origin: 'fw-core:phone', actorCharacterId: p.from,
    postings: [{ accountId: await transit(), amount: -amount }, { accountId: await bankOf(to), amount }], metadata: { from: p.from } });
  if (!r.ok) { pending.push(p); return false; }
  money.pushBalances(to);
  audit({ actorType: 'PLAYER', actorId: p.from, action: 'phone.transfer', targetType: 'CHARACTER', targetId: to, details: { amount } });
  return true;
}

/** Véhicules pour l'application Garage intégrée de LB Phone (lecture seule ; la livraison passe par l'appli Mécano). */
const LOCATION: Record<string, string> = { stored: 'Au garage', out: 'Sorti', destroyed: 'Détruit (assurance)', impounded: 'Fourrière', delivering: 'En livraison' };
export async function garage(src: number) {
  const characterId = sessions.characterOf(src);
  if (!characterId) return [];
  const list = await vehicles.list(characterId);
  return list.map((v) => ({ plate: v.plate, type: 'car', model: v.model, location: LOCATION[v.status] ?? v.status, impounded: v.status === 'impounded' || v.status === 'destroyed' }));
}

// ── Application « Crew » (route crew.phone) ──────────────────────────────────
export async function crewPhone(characterId: number) {
  const i = await crews.info(characterId);
  if (!i) return null;
  const ctx = await loadMemberContext(characterId);
  const crew = i.crew as { id: number; name: string; tag: string; colorPrimary: string; level: number; xp?: number };
  const xpRow = await db.single<{ xp: number }>('SELECT xp FROM crews WHERE id = ?', [crew.id]);
  const prog = progressOf(Number(xpRow?.xp ?? 0), progression.crewCurve());
  const roleName = new Map(i.roles.map((r) => [r.id, r.name]));
  const canView = !!ctx?.can('bank.view');
  return {
    name: crew.name, tag: crew.tag, color: crew.colorPrimary, level: prog.level, percent: prog.percent, activeNow: i.activeNow,
    bank: canView ? await ledger.balance(await money.crewAccount(crew.id)) : null,
    canDeposit: !!ctx?.can('bank.deposit'), canWithdraw: !!ctx?.can('bank.withdraw'),
    members: i.members
      .map((m) => ({ id: m.characterId, name: `${m.firstName} ${m.lastName}`, role: roleName.get(m.roleId) ?? '', online: m.online, me: m.characterId === characterId }))
      .sort((a, b) => Number(b.online) - Number(a.online)),
  };
}

// ── Pont local avec l'adaptateur LB Phone (Lua) ──────────────────────────────
type Cb = (result: unknown) => void;
on('fw:phone:op', (op: string, a: unknown, b: unknown, cb: Cb) => {
  const reply = (v: unknown) => { try { cb(v); } catch (e) { log.error('phone callback failed', String(e)); } };
  const run = async (): Promise<unknown> => {
    switch (op) {
      case 'balance': {
        const c = sessions.characterOf(Number(a));
        return c ? ledger.balance(await bankOf(c)) : 0;
      }
      case 'debit': return debit(Number(a), Math.floor(Number(b)));
      case 'credit': { const c = sessions.characterOf(Number(a)); return c ? credit(c, Math.floor(Number(b))) : false; }
      case 'creditOffline': {
        const m = /^char:(\d+)$/.exec(String(a));
        return m ? credit(Number(m[1]), Math.floor(Number(b))) : false;
      }
      case 'vehicles': return garage(Number(a));
      default: throw new RpcError('UNKNOWN_OP');
    }
  };
  run().then(reply).catch((e) => { log.error('phone op failed', { op, err: String(e) }); reply(op === 'vehicles' ? [] : false); });
});

// Écran Banque (repris de Vision) : vue du compte personnel et du compte de crew, virement par IBAN.
// Les mouvements restent ceux de money.ts (registre en partie double, idempotence) ; ici : lecture et présentation.
// STATUT : compilé, non exécuté avec un client.
import { db } from '../core/db.ts';
import { RpcError } from '../core/rpc.ts';
import * as ledger from '../repo/ledger.ts';
import * as sessions from './sessions.ts';
import * as money from './money.ts';
import { loadMemberContext } from './crews.ts';
import { ibanOf, parseIban } from '@domain/bank/iban.ts';

const LABELS: Record<string, [string, 'deposit' | 'withdraw' | 'transfer' | 'payment']> = {
  'bank.deposit': ['Dépôt', 'deposit'], 'bank.withdraw': ['Retrait', 'withdraw'], 'p2p.transfer': ['Virement', 'transfer'],
  'crew.deposit': ['Dépôt sur le compte du crew', 'transfer'], 'crew.withdraw': ['Retrait du compte du crew', 'transfer'],
  'vehicle.buy': ['Achat de véhicule', 'payment'], 'vehicle.buy.crew': ['Achat de véhicule (crew)', 'payment'],
  'clothes.buy': ['Achat de vêtement', 'payment'], 'clothes.outfit': ['Tenue enregistrée', 'payment'],
  'mission.reward': ['Récompense de mission', 'deposit'], 'staff.adjust': ['Ajustement', 'transfer'],
};
const DAYS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
const DAY_MS = 86_400_000;

type Entry = { amount: number; reason: string; at: string | Date };

const stamp = (at: string | Date) => (at instanceof Date ? at : new Date(`${String(at).replace(' ', 'T')}Z`));

function transactions(history: Entry[]) {
  return history.map((h) => {
    const [label, status] = LABELS[h.reason] ?? [h.reason, h.amount >= 0 ? 'deposit' : 'payment'];
    const n = Number(h.amount);
    const d = stamp(h.at);
    return {
      label, status, img: '',
      date: Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 16).replace('T', ' '),
      amount: `${n >= 0 ? '~g~+' : '~r~-'}${Math.abs(n).toLocaleString('fr-FR')} $`,
    };
  });
}

/** Crédits / débits des 7 derniers jours (graphique Vision : name, deposit, withdraw). */
function weekly(history: Entry[], now: number) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const start = Math.floor((now - (6 - i) * DAY_MS) / DAY_MS) * DAY_MS;
    return { start, name: DAYS[new Date(start).getUTCDay()], deposit: 0, withdraw: 0 };
  });
  for (const h of history) {
    const t = stamp(h.at).getTime();
    const d = days.find((x) => t >= x.start && t < x.start + DAY_MS);
    if (!d) continue;
    const n = Number(h.amount);
    if (n >= 0) d.deposit += n; else d.withdraw += -n;
  }
  return days.map(({ name, deposit, withdraw }) => ({ name, deposit, withdraw }));
}

export async function screen(characterId: number, now: number) {
  const ch = await db.single<{ first_name: string; last_name: string }>('SELECT first_name, last_name FROM characters WHERE id = ?', [characterId]);
  const bal = await money.balances(characterId);
  const bankAcc = await ledger.ensureAccount('PLAYER', characterId, 'bank');
  const hist = await ledger.history(bankAcc, 50) as Entry[];
  let crew: null | { label: string; iban: string; bank: number; transactions: unknown[]; weeklyStats: unknown[]; canDeposit: boolean; canWithdraw: boolean } = null;
  const ctx = await loadMemberContext(characterId);
  if (ctx && ctx.can('bank.view')) {
    const acc = await money.crewAccount(ctx.crewId);
    const ch2 = await db.single<{ name: string }>('SELECT name FROM crews WHERE id = ?', [ctx.crewId]);
    const h = await ledger.history(acc, 50) as Entry[];
    crew = { label: ch2?.name ?? 'Crew', iban: `CREW-${ctx.crewId}`, bank: await ledger.balance(acc), transactions: transactions(h), weeklyStats: weekly(h, now),
      canDeposit: ctx.can('bank.deposit'), canWithdraw: ctx.can('bank.withdraw') };
  }
  return {
    name: `${ch?.first_name ?? ''} ${ch?.last_name ?? ''}`.trim(),
    iban: ibanOf(characterId), bank: bal.bank, cash: bal.cash,
    transactions: transactions(hist), weeklyStats: weekly(hist, now),
    crew,
  };
}

/** Virement vers un IBAN (personnage en ligne ou non). */
export async function transferIban(characterId: number, iban: string, amount: number, requestId: string) {
  const target = parseIban(iban);
  if (target === null) throw new RpcError('INVALID_IBAN');
  if (target === characterId) throw new RpcError('CANNOT_TARGET_SELF');
  const exists = await db.single<{ id: number }>('SELECT id FROM characters WHERE id = ? AND deleted_at IS NULL', [target]);
  if (!exists) throw new RpcError('UNKNOWN_IBAN');
  const from = await ledger.ensureAccount('PLAYER', characterId, 'bank');
  const to = await ledger.ensureAccount('PLAYER', target, 'bank');
  const r = await ledger.post({
    idempotencyKey: `bank.transfer:${characterId}:${requestId}`, reason: 'p2p.transfer', origin: 'fw-core:bank', actorCharacterId: characterId,
    postings: [{ accountId: from, amount: -amount }, { accountId: to, amount }], metadata: { to: target },
  });
  if (!r.ok) throw new RpcError(r.error === 'DB_ERROR' ? 'INTERNAL_ERROR' : r.error);
  if (!r.replayed) {
    const src = sessions.srcOf(target);
    if (src !== null) emitNet('fw:notify', src, { kind: 'money', key: 'bank.received', amount });
    money.pushBalances(target);
  }
  money.pushBalances(characterId);
  return { ok: true };
}

export { BANK_LOCATIONS as locations } from './money.ts';

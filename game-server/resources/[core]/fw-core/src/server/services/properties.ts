// Propriétés (D-120, modèle GTA Online) : chacun achète son exemplaire d'un bien du catalogue (Gestion → Propriétés),
// l'intérieur est instancié (routing bucket propre au bien possédé). Achat personnel (banque) ou crew (banque du
// crew, permission property.buy, plafonds du grade). Revente : part du prix (Gestion), coffre vide exigé.
// Accès : propriétaire, ou membre du crew propriétaire. Toutes les positions sont lues côté serveur.
// STATUT : compilé, non exécuté avec un client.
import { db, isDuplicate } from '../core/db.ts';
import { RpcError } from '../core/rpc.ts';
import { logger } from '../core/log.ts';
import * as ledger from '../repo/ledger.ts';
import * as sessions from './sessions.ts';
import * as money from './money.ts';
import * as cfg from './config.ts';
import { audit } from './audit.ts';
import * as progression from './progression.ts';
import { loadMemberContext, withCrewLock } from './crews.ts';
import { decideSpend } from '@domain/crews/permissions.ts';
import { boardOfProperty } from '@domain/missions/missions.ts';
import {
  PROPERTY_RULES, bucketOf, canBuy, customizationCost, interiorOf, mergeUpgrades, purchasePrice, resaleValue, stashWeightOf, validateCustomization,
  type Customization, type Owned, type PropertyDef, type Vec3,
} from '@domain/properties/properties.ts';

const log = logger('properties');
const DAY = 24 * 3_600_000;
type Settings = { resalePercent: number; maxPerOwner: number; list: PropertyDef[] };
const settings = () => cfg.get<Settings>('properties');
const defOf = (key: string) => settings().list.find((p) => p.id === key);

interface Inside { ownedId: number; catalogKey: string }
const inside = new Map<number, Inside>(); // src → bien dans lequel il se trouve
const insideExit = new Map<number, Vec3>(); // src → porte intérieure (selon le style)

interface Row { id: number; catalog_key: string; owner_type: 'PLAYER' | 'CREW'; owner_id: number; purchase_price: number; customization: string | null }

function customOf(r: Row, d: PropertyDef | undefined): Customization {
  let c: Customization = { style: null, upgrades: [] };
  try { if (r.customization) c = { style: null, upgrades: [], ...JSON.parse(r.customization) }; } catch { /* valeur invalide : base */ }
  if (c.style === null && d?.styles?.length) c.style = d.styles[0].id;
  return c;
}
const toOwned = (r: Row): Owned => ({ id: Number(r.id), catalogKey: r.catalog_key, ownerType: r.owner_type, ownerId: Number(r.owner_id) });

const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
function posOf(src: number) {
  const p = sessions.serverPosition(src);
  if (!p) throw new RpcError('NO_POSITION');
  return p;
}

async function ownedRow(id: number) {
  const r = await db.single<Row>('SELECT id, catalog_key, owner_type, owner_id, purchase_price, customization FROM owned_properties WHERE id = ?', [id]);
  if (!r) throw new RpcError('NOT_FOUND');
  return r;
}

/** Accès : le propriétaire, ou tout membre du crew propriétaire. */
async function requireAccess(characterId: number, r: Row) {
  if (r.owner_type === 'PLAYER') { if (Number(r.owner_id) !== characterId) throw new RpcError('NO_ACCESS'); return; }
  const ctx = await loadMemberContext(characterId);
  if (!ctx || ctx.crewId !== Number(r.owner_id)) throw new RpcError('NO_ACCESS');
}

// ── Lecture ──────────────────────────────────────────────────────────────────

/** Biens accessibles au personnage (les siens et ceux de son crew). */
export async function mine(characterId: number) {
  const ctx = await loadMemberContext(characterId);
  const rows = await db.query<Row>(
    "SELECT id, catalog_key, owner_type, owner_id, purchase_price, customization FROM owned_properties WHERE (owner_type = 'PLAYER' AND owner_id = ?) OR (owner_type = 'CREW' AND owner_id = ?) ORDER BY id",
    [characterId, ctx?.crewId ?? 0]);
  return rows.map((r) => {
    const d = defOf(r.catalog_key);
    return { id: Number(r.id), catalogKey: r.catalog_key, label: d?.label ?? r.catalog_key, type: d?.type ?? 'apartment', owner: r.owner_type,
      entrance: d?.entrance ?? null, minLevel: d?.minLevel ?? 0, custom: customOf(r, d), stashWeight: d ? stashWeightOf(d, customOf(r, d)) : 0, paid: Number(r.purchase_price), resale: resaleValue(Number(r.purchase_price), settings().resalePercent),
      canSell: r.owner_type === 'PLAYER' ? Number(r.owner_id) === characterId : !!ctx?.can('property.sell') };
  });
}

// ── Achat / revente ──────────────────────────────────────────────────────────

/** Débit d'un montant pour un bien : banque perso, ou banque du crew (permission property.buy, plafonds, validation). */
async function pay(characterId: number, payer: 'PLAYER' | 'CREW', amount: number, key: string, reason: string, meta: Record<string, unknown>, now: number) {
  if (amount <= 0) return;
  const sink = await ledger.systemAccount('SINK');
  if (payer === 'PLAYER') {
    const acc = await ledger.ensureAccount('PLAYER', characterId, 'bank');
    const r = await ledger.post({ idempotencyKey: key, reason, origin: 'fw-core:properties', actorCharacterId: characterId,
      postings: [{ accountId: acc, amount: -amount }, { accountId: sink, amount }], metadata: meta });
    if (!r.ok) throw new RpcError(r.error === 'DB_ERROR' ? 'INTERNAL_ERROR' : r.error);
    money.pushBalances(characterId);
    return;
  }
  const ctx = await loadMemberContext(characterId);
  if (!ctx) throw new RpcError('NOT_IN_CREW');
  const acc = await money.crewAccount(ctx.crewId);
  const spent = await ledger.debitedByActorSince(acc, characterId, now - DAY);
  const decision = decideSpend(ctx.role, 'property.buy', amount, spent, ctx.policy);
  if (!decision.allowed) throw new RpcError(decision.reason);
  if (decision.requiresApproval) throw new RpcError('NEEDS_APPROVAL');
  const r = await ledger.post({ idempotencyKey: key, reason: `${reason}.crew`, origin: 'fw-core:properties', actorCharacterId: characterId,
    postings: [{ accountId: acc, amount: -amount }, { accountId: sink, amount }], metadata: { ...meta, crewId: ctx.crewId } });
  if (!r.ok) throw new RpcError(r.error === 'DB_ERROR' ? 'INTERNAL_ERROR' : r.error);
}

/** Achat (depuis l'agence, à distance comme sur le site immobilier de GTA Online) avec style et améliorations. */
export async function buy(src: number, characterId: number, catalogKey: string, payWith: 'bank' | 'crew', requestId: string, now: number, custom: Customization = { style: null, upgrades: [] }) {
  void src;
  const d = defOf(catalogKey);
  if (!d) throw new RpcError('NOT_FOR_SALE');
  if ((d.minLevel ?? 0) > 0 && (await progression.levelOf(characterId)) < (d.minLevel ?? 0)) throw new RpcError('LEVEL_TOO_LOW');
  const cv = validateCustomization(d, custom);
  if (!cv.ok) throw new RpcError(cv.error);
  const price = purchasePrice(d, cv.value);
  const key = `property.buy:${characterId}:${requestId}`;
  const owned = async (ownerType: 'PLAYER' | 'CREW', ownerId: number) =>
    (await db.query<Row>('SELECT id, catalog_key, owner_type, owner_id, purchase_price, customization FROM owned_properties WHERE owner_type = ? AND owner_id = ?', [ownerType, ownerId])).map(toOwned);
  const insert = async (ownerType: 'PLAYER' | 'CREW', ownerId: number) => {
    try {
      return await db.insert('INSERT INTO owned_properties (catalog_key, owner_type, owner_id, purchase_price, purchase_key, purchased_by, customization) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [catalogKey, ownerType, ownerId, price, key, characterId, JSON.stringify(cv.value)]);
    } catch (e) {
      if (isDuplicate(e, 'uq_purchase_key')) return null; // rejeu de la même demande
      throw e;
    }
  };

  const run = async (ownerType: 'PLAYER' | 'CREW', ownerId: number) => {
    const err = canBuy(d, ownerType, await owned(ownerType, ownerId), settings().maxPerOwner);
    if (err) throw new RpcError(err);
    await pay(characterId, ownerType, price, key, 'property.buy', { catalogKey, custom: cv.value }, now);
    const id = await insert(ownerType, ownerId);
    audit({ actorType: 'PLAYER', actorId: characterId, action: 'property.buy', targetType: 'PROPERTY', targetId: id ?? catalogKey, details: { catalogKey, price, owner: ownerType, custom: cv.value } });
    return { id, price, replayed: id === null };
  };
  if (payWith === 'bank') return run('PLAYER', characterId);
  return withCrewLock(characterId, (ctx) => run('CREW', ctx.crewId));
}

/** Modifier un bien possédé : nouveau style payé, améliorations ajoutées payées ; rien n'est remboursé. */
export async function customize(characterId: number, ownedId: number, custom: Customization, requestId: string, now: number) {
  const r = await ownedRow(ownedId);
  const d = defOf(r.catalog_key);
  if (!d) throw new RpcError('NOT_FOUND');
  if (r.owner_type === 'PLAYER' && Number(r.owner_id) !== characterId) throw new RpcError('NO_ACCESS');
  if (r.owner_type === 'CREW') {
    const ctx = await loadMemberContext(characterId);
    if (!ctx || ctx.crewId !== Number(r.owner_id) || !ctx.can('property.buy')) throw new RpcError('NO_PERMISSION');
  }
  const from = customOf(r, d);
  const cv = validateCustomization(d, mergeUpgrades(from, custom));
  if (!cv.ok) throw new RpcError(cv.error);
  const cost = customizationCost(d, from, cv.value);
  const key = `property.custom:${ownedId}:${requestId}`;
  await pay(characterId, r.owner_type, cost, key, 'property.custom', { ownedId, custom: cv.value }, now);
  await db.update('UPDATE owned_properties SET customization = ? WHERE id = ?', [JSON.stringify(cv.value), ownedId]);
  audit({ actorType: 'PLAYER', actorId: characterId, action: 'property.customize', targetType: 'PROPERTY', targetId: ownedId, details: { cost, custom: cv.value } });
  return { ok: true, cost };
}

/** Données de l'agence : catalogue complet, biens accessibles, niveau, droits crew, soldes. */
export async function agency(characterId: number) {
  const ctx = await loadMemberContext(characterId);
  const bal = await money.balances(characterId);
  const crewBank = ctx && ctx.can('bank.view') ? await ledger.balance(await money.crewAccount(ctx.crewId)) : null;
  return {
    properties: settings().list.filter((p) => p.enabled).map((p) => ({
      id: p.id, label: p.label, type: p.type, price: p.price, entrance: p.entrance, stashWeight: p.stashWeight, crewAllowed: p.crewAllowed,
      minLevel: p.minLevel ?? 0, styles: (p.styles ?? []).map((s) => ({ id: s.id, label: s.label, price: s.price })), upgrades: p.upgrades ?? [],
    })),
    owned: await mine(characterId),
    level: await progression.levelOf(characterId),
    bank: bal.bank,
    crew: ctx ? { canBuy: ctx.can('property.buy'), bank: crewBank } : null,
    resalePercent: settings().resalePercent,
  };
}

export async function sell(characterId: number, ownedId: number) {
  const r = await ownedRow(ownedId);
  if (r.owner_type === 'PLAYER' && Number(r.owner_id) !== characterId) throw new RpcError('NO_ACCESS');
  if (r.owner_type === 'CREW') {
    const ctx = await loadMemberContext(characterId);
    if (!ctx || ctx.crewId !== Number(r.owner_id) || !ctx.can('property.sell')) throw new RpcError('NO_PERMISSION');
  }
  for (const [, i] of inside) if (i.ownedId === ownedId) throw new RpcError('OCCUPIED');
  const stash = await db.single<{ slots: string }>("SELECT slots FROM inventories WHERE owner_type = 'STASH' AND owner_id = ?", [ownedId]);
  if (stash && (JSON.parse(stash.slots) as unknown[]).length > 0) throw new RpcError('STASH_NOT_EMPTY');
  const refund = resaleValue(Number(r.purchase_price), settings().resalePercent);
  const n = await db.update('DELETE FROM owned_properties WHERE id = ?', [ownedId]);
  if (n === 0) throw new RpcError('CONFLICT_RETRY');
  const key = `property.sell:${ownedId}`;
  if (refund > 0) {
    const pr = r.owner_type === 'PLAYER'
      ? await money.reward(Number(r.owner_id), refund, 'property.sell', key, 'fw-core:properties')
      : await money.rewardCrew(Number(r.owner_id), refund, 'property.sell', key, 'fw-core:properties');
    if (!pr.ok) log.error('resale payout failed', { ownedId, refund });
  }
  audit({ actorType: 'PLAYER', actorId: characterId, action: 'property.sell', targetType: 'PROPERTY', targetId: ownedId, details: { catalogKey: r.catalog_key, refund, owner: r.owner_type } });
  return { ok: true, refund };
}

// ── Entrée / sortie (intérieur instancié) ────────────────────────────────────

function teleport(src: number, p: Vec3) {
  SetEntityCoords(GetPlayerPed(String(src)), p.x, p.y, p.z, false, false, false, false);
}

export async function enter(src: number, characterId: number, ownedId: number) {
  const r = await ownedRow(ownedId);
  await requireAccess(characterId, r);
  const d = defOf(r.catalog_key);
  if (!d) throw new RpcError('NOT_FOUND');
  if (dist(posOf(src), d.entrance) > PROPERTY_RULES.doorRadius + 1) throw new RpcError('TOO_FAR');
  if (GetVehiclePedIsIn(GetPlayerPed(String(src)), false)) throw new RpcError('IN_VEHICLE');
  SetPlayerRoutingBucket(String(src), bucketOf(ownedId));
  const custom = customOf(r, d);
  const interior = interiorOf(d, custom);
  teleport(src, interior);
  inside.set(src, { ownedId, catalogKey: r.catalog_key });
  // Porte intérieure : celle du bien si l'intérieur est celui de base, sinon l'arrivée du style choisi.
  const exit = interior === d.interior ? (d.exit ?? d.interior) : interior;
  insideExit.set(src, exit);
  emitNet('fw:property:inside', src, { ownedId, label: d.label, type: d.type, exit, stash: d.stashWeight > 0, heists: d.type === 'hideout', board: boardOfProperty(d.type) });
  return { ok: true };
}

type ExitListener = (src: number, ownedId: number, forced: boolean) => void;
const exitListeners: ExitListener[] = [];
/** Sortie d'un bien (surveillance : interceptions). */
export function onExit(fn: ExitListener) { exitListeners.push(fn); }

/** Sortie : depuis la porte intérieure (ou forcée par le serveur : lancement de braquage). */
export function exit(src: number, force = false) {
  const i = inside.get(src);
  if (!i) throw new RpcError('NOT_INSIDE');
  const d = defOf(i.catalogKey);
  const exitPos = insideExit.get(src) ?? (d ? d.exit ?? d.interior : null);
  if (!force && exitPos && dist(posOf(src), exitPos) > PROPERTY_RULES.interiorExitRadius + 1) throw new RpcError('TOO_FAR');
  inside.delete(src);
  insideExit.delete(src);
  SetPlayerRoutingBucket(String(src), 0);
  if (d) teleport(src, d.entrance);
  emitNet('fw:property:inside', src, null);
  for (const fn of exitListeners) { try { fn(src, i.ownedId, force); } catch (e) { log.error('exit listener failed', String(e)); } }
  return { ok: true };
}

export function insideOf(src: number): (Inside & { def: PropertyDef | undefined }) | null {
  const i = inside.get(src);
  return i ? { ...i, def: defOf(i.catalogKey) } : null;
}

/** Joueurs présents dans le même bien (lancement de braquage). */
/** Coffre d'un bien possédé (descentes) : capacité, nom, propriétaire. */
export async function stashInfo(ownedId: number) {
  const r = await db.single<Row>('SELECT id, catalog_key, owner_type, owner_id, purchase_price, customization FROM owned_properties WHERE id = ?', [ownedId]);
  if (!r) return null;
  const d = defOf(r.catalog_key);
  if (!d) return null;
  return { label: d.label, maxWeight: stashWeightOf(d, customOf(r, d)), ownerType: r.owner_type, ownerId: Number(r.owner_id), entrance: d.entrance };
}

export function occupants(ownedId: number): number[] {
  return [...inside].filter(([, i]) => i.ownedId === ownedId).map(([src]) => src);
}

/** Coffre : le joueur doit être dans ce bien et y avoir accès. */
export async function checkStash(src: number, characterId: number, ownedId: number) {
  const i = inside.get(src);
  if (!i || i.ownedId !== ownedId) throw new RpcError('NOT_INSIDE');
  const r = await ownedRow(ownedId);
  await requireAccess(characterId, r);
  const d = defOf(i.catalogKey);
  if (!d || d.stashWeight <= 0) throw new RpcError('NO_STASH');
  return { maxWeight: stashWeightOf(d, customOf(r, d)), label: `Coffre · ${d.label}` };
}

/** Déconnexion à l'intérieur : la position enregistrée devient la porte extérieure. */
export async function onDrop(src: number, characterId: number | null) {
  const i = inside.get(src);
  inside.delete(src);
  if (!i || !characterId) return;
  const d = defOf(i.catalogKey);
  if (d) await db.update('UPDATE characters SET position = ? WHERE id = ?', [JSON.stringify({ ...d.entrance, heading: 0 }), characterId]);
}

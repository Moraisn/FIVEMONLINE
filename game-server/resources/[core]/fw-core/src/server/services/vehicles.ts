// Véhicules (Phase 2, critère M1 n° 8). Concession, garages et catalogue : module de config « vehicles » (Gestion).
// - Achat : personnel (banque) ou crew (banque du crew, permission vehicle.buy + plafonds de dépense), via le registre.
// - Sortie : véhicule créé PAR LE SERVEUR (OneSync), plaque posée serveur, un seul exemplaire (anti-duplication).
// - Rangement / verrouillage : contrôles serveur (propriétaire ou crew avec garage.access, plaque, distance).
// STATUT : compilé, non exécuté avec un client.
import { db, isDuplicate } from '../core/db.ts';
import { RpcError } from '../core/rpc.ts';
import { logger } from '../core/log.ts';
import * as ledger from '../repo/ledger.ts';
import * as sessions from './sessions.ts';
import * as money from './money.ts';
import * as cfg from './config.ts';
import { audit } from './audit.ts';
import { loadMemberContext, withCrewLock } from './crews.ts';
import { decideSpend } from '@domain/crews/permissions.ts';
import { canUseAsset, type AssetOwner } from '@domain/ownership/ownership.ts';
import { VEHICLE_RULES, canStore, canTakeOut, dist, generatePlate, nearestGarage, type Garage, type VehicleStatus, type Vec3 } from '@domain/vehicles/vehicles.ts';

const log = logger('vehicles');
const DAY = 24 * 3_600_000;
const outEntities = new Map<number, number>();   // vehicleId → entité serveur

interface CatalogueItem { id: string; label: string; price: number; category: string; enabled: boolean }
interface VehiclesCfg { dealer: Vec3 | null; garages: Garage[]; catalogue: CatalogueItem[] }
const settings = () => cfg.get<VehiclesCfg>('vehicles');

interface Row { id: number; owner_type: 'PLAYER' | 'CREW'; owner_id: number; model: string; plate: string; status: VehicleStatus; props: string }

function posOf(src: number): Vec3 {
  const p = sessions.serverPosition(src);
  if (!p) throw new RpcError('NO_POSITION');
  return p;
}

async function actorOf(characterId: number) {
  const ctx = await loadMemberContext(characterId);
  return { characterId, can: (crewId: number, perm: Parameters<typeof canUseAsset>[2]) => !!ctx && ctx.crewId === crewId && ctx.can(perm) };
}

async function loadOwned(characterId: number, vehicleId: number): Promise<Row> {
  const v = await db.single<Row>('SELECT id, owner_type, owner_id, model, plate, status, props FROM vehicles WHERE id = ?', [vehicleId]);
  if (!v) throw new RpcError('NOT_FOUND');
  const owner: AssetOwner = { type: v.owner_type, id: Number(v.owner_id) };
  if (!canUseAsset(owner, await actorOf(characterId), 'garage.access')) throw new RpcError('NO_PERMISSION');
  return v;
}

/** Accès au véhicule (propriétaire ou crew avec garage.access), pour le coffre. */
export async function requireAccess(characterId: number, vehicleId: number) {
  await loadOwned(characterId, vehicleId);
}

function entityAlive(vehicleId: number): boolean {
  const ent = outEntities.get(vehicleId);
  return !!ent && DoesEntityExist(ent);
}

// ── Lecture ──────────────────────────────────────────────────────────────────

export async function list(characterId: number) {
  const ctx = await loadMemberContext(characterId);
  const crewVisible = ctx && ctx.can('garage.access') ? ctx.crewId : null;
  const rows = await db.query<Row>(
    "SELECT id, owner_type, owner_id, model, plate, status, props FROM vehicles WHERE status <> 'destroyed' AND ((owner_type = 'PLAYER' AND owner_id = ?) OR (owner_type = 'CREW' AND owner_id = ?)) ORDER BY owner_type, id",
    [characterId, crewVisible ?? 0]);
  const labels = new Map(settings().catalogue.map((c) => [c.id, c.label]));
  return rows.map((r) => ({ id: r.id, owner: r.owner_type, model: r.model, label: labels.get(r.model) ?? r.model, plate: r.plate, status: r.status === 'out' && !entityAlive(r.id) ? 'stored' : r.status }));
}

export function catalogue() {
  return settings().catalogue.filter((c) => c.enabled);
}

// ── Achat ────────────────────────────────────────────────────────────────────

async function insertVehicle(owner: AssetOwner, model: string, characterId: number, purchaseKey: string): Promise<{ id: number; plate: string }> {
  for (let i = 0; i < 6; i++) {
    const plate = generatePlate(Math.random);
    try {
      const id = await db.insert('INSERT INTO vehicles (owner_type, owner_id, model, plate, props, purchased_by) VALUES (?, ?, ?, ?, ?, ?)',
        [owner.type, owner.id, model, plate, JSON.stringify({ purchaseKey }), characterId]);
      return { id, plate };
    } catch (e) {
      if (!isDuplicate(e, 'plate')) throw e;
    }
  }
  throw new RpcError('PLATE_EXHAUSTED');
}

/** Staff : véhicule possédé offert (rangé au premier garage). Permission vérifiée par l'appelant. */
export async function staffGive(characterId: number, model: string, actorAccountId: number) {
  const v = await insertVehicle({ type: 'PLAYER', id: characterId }, model, characterId, `staff:${actorAccountId}:${Date.now()}`);
  audit({ actorType: 'ADMIN', actorId: actorAccountId, action: 'staff.vehicle.give', targetType: 'VEHICLE', targetId: v.id, details: { model, characterId } });
  return v;
}

async function alreadyBought(purchaseKey: string) {
  return db.single<{ id: number; plate: string }>("SELECT id, plate FROM vehicles WHERE JSON_VALUE(props, '$.purchaseKey') = ?", [purchaseKey]);
}

export async function buy(src: number, characterId: number, model: string, payWith: 'bank' | 'crew', requestId: string, now: number) {
  const s = settings();
  if (!s.dealer || dist(posOf(src), s.dealer) > VEHICLE_RULES.dealerRadius) throw new RpcError('NOT_AT_DEALER');
  const item = s.catalogue.find((c) => c.id === model && c.enabled);
  if (!item) throw new RpcError('NOT_FOR_SALE');
  const key = `vehicle.buy:${characterId}:${requestId}`;
  const existing = await alreadyBought(key);
  if (existing) return { ...existing, replayed: true };
  const sink = await ledger.systemAccount('SINK');

  if (payWith === 'bank') {
    const acc = await ledger.ensureAccount('PLAYER', characterId, 'bank');
    const r = await ledger.post({ idempotencyKey: key, reason: 'vehicle.buy', origin: 'fw-core:vehicles', actorCharacterId: characterId,
      postings: [{ accountId: acc, amount: -item.price }, { accountId: sink, amount: item.price }], metadata: { model } });
    if (!r.ok) throw new RpcError(r.error === 'DB_ERROR' ? 'INTERNAL_ERROR' : r.error);
    const v = await insertVehicle({ type: 'PLAYER', id: characterId }, model, characterId, key);
    money.pushBalances(characterId);
    audit({ actorType: 'PLAYER', actorId: characterId, action: 'vehicle.buy', targetType: 'VEHICLE', targetId: v.id, details: { model, price: item.price, owner: 'PLAYER' } });
    return v;
  }

  // Achat sur la banque du crew : sérialisé par crew, plafonds du grade, validation collective non disponible ici (v0).
  return withCrewLock(characterId, async (ctx) => {
    const acc = await money.crewAccount(ctx.crewId);
    const spent = await ledger.debitedByActorSince(acc, characterId, now - DAY);
    const d = decideSpend(ctx.role, 'vehicle.buy', item.price, spent, ctx.policy);
    if (!d.allowed) throw new RpcError(d.reason);
    if (d.requiresApproval) throw new RpcError('NEEDS_APPROVAL');
    const r = await ledger.post({ idempotencyKey: key, reason: 'vehicle.buy.crew', origin: 'fw-core:vehicles', actorCharacterId: characterId,
      postings: [{ accountId: acc, amount: -item.price }, { accountId: sink, amount: item.price }], metadata: { model, crewId: ctx.crewId } });
    if (!r.ok) throw new RpcError(r.error === 'DB_ERROR' ? 'INTERNAL_ERROR' : r.error);
    const v = await insertVehicle({ type: 'CREW', id: ctx.crewId }, model, characterId, key);
    audit({ actorType: 'PLAYER', actorId: characterId, action: 'vehicle.buy', targetType: 'VEHICLE', targetId: v.id, details: { model, price: item.price, owner: 'CREW', crewId: ctx.crewId } });
    return v;
  });
}

// ── Sortie / rangement / verrou ──────────────────────────────────────────────

export async function takeOut(src: number, characterId: number, vehicleId: number, garageId: string) {
  const v = await loadOwned(characterId, vehicleId);
  const garage = settings().garages.find((g) => g.id === garageId);
  if (!garage) throw new RpcError('NOT_FOUND');
  const d = canTakeOut(v.status, entityAlive(v.id), posOf(src), garage);
  if (!d.ok) throw new RpcError(d.error);
  const session = sessions.get(src);
  // Compare-and-set : deux sorties simultanées du même véhicule → une seule réussit.
  const n = await db.update("UPDATE vehicles SET status = 'out', out_session_id = ? WHERE id = ? AND status IN ('stored', 'out')", [session?.sessionId ?? null, v.id]);
  if (n === 0) throw new RpcError('CONFLICT_RETRY');
  const item = settings().catalogue.find((c) => c.id === v.model);
  const type = item?.category === 'moto' ? 'bike' : 'automobile';
  const sp = garage.spawn;
  const ent = CreateVehicleServerSetter(GetHashKey(v.model), type, sp.x, sp.y, sp.z, sp.w ?? 0);
  const deadline = Date.now() + 3000;
  while ((!ent || !DoesEntityExist(ent)) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
  if (!ent || !DoesEntityExist(ent)) {
    await db.update("UPDATE vehicles SET status = 'stored', out_session_id = NULL WHERE id = ?", [v.id]);
    throw new RpcError('SPAWN_FAILED');
  }
  SetVehicleNumberPlateText(ent, v.plate);
  Entity(ent).state.set('fw:veh', { id: v.id, plate: v.plate, owner: v.owner_type }, true);
  outEntities.set(v.id, ent);
  SetPedIntoVehicle(GetPlayerPed(String(src)), ent, -1);
  audit({ actorType: 'PLAYER', actorId: characterId, action: 'vehicle.out', targetType: 'VEHICLE', targetId: v.id, details: { garageId } });
  return { netId: NetworkGetNetworkIdFromEntity(ent), plate: v.plate };
}

export async function store(src: number, characterId: number) {
  const ped = GetPlayerPed(String(src));
  const ent = GetVehiclePedIsIn(ped, false);
  if (!ent) throw new RpcError('NOT_IN_VEHICLE');
  const tag = Entity(ent).state['fw:veh'] as { id?: number } | undefined;
  if (!tag?.id) throw new RpcError('NOT_OWNED');
  const v = await loadOwned(characterId, tag.id);
  const [x, y, z] = GetEntityCoords(ent);
  const garage = nearestGarage(settings().garages, { x, y, z });
  if (!garage) throw new RpcError('NOT_AT_GARAGE');
  const d = canStore(v.status, GetVehicleNumberPlateText(ent), v.plate, { x, y, z }, garage);
  if (!d.ok) throw new RpcError(d.error);
  const n = await db.update("UPDATE vehicles SET status = 'stored', out_session_id = NULL WHERE id = ? AND status = 'out'", [v.id]);
  if (n === 0) throw new RpcError('CONFLICT_RETRY');
  outEntities.delete(v.id);
  DeleteEntity(ent);
  audit({ actorType: 'PLAYER', actorId: characterId, action: 'vehicle.store', targetType: 'VEHICLE', targetId: v.id, details: { garageId: garage.id } });
  return { ok: true, garage: garage.label };
}

export async function toggleLock(src: number, characterId: number, netId: number) {
  const ent = NetworkGetEntityFromNetworkId(netId);
  if (!ent || !DoesEntityExist(ent)) throw new RpcError('NOT_FOUND');
  const tag = Entity(ent).state['fw:veh'] as { id?: number } | undefined;
  if (!tag?.id) throw new RpcError('NOT_OWNED');
  await loadOwned(characterId, tag.id);
  const [x, y, z] = GetEntityCoords(ent);
  if (dist(posOf(src), { x, y, z }) > 15) throw new RpcError('TOO_FAR');
  const locked = GetVehicleDoorLockStatus(ent) === 2;
  SetVehicleDoorsLocked(ent, locked ? 1 : 2);
  return { locked: !locked };
}

// ── Cycle de vie ─────────────────────────────────────────────────────────────

/** Au démarrage : les véhicules « sortis » n'existent plus dans le monde → au garage. */
export async function recoverAfterBoot() {
  const n = await db.update("UPDATE vehicles SET status = 'stored', out_session_id = NULL WHERE status = 'out'");
  if (n > 0) log.info('vehicles returned to garage after boot', { count: n });
}

/** Entité supprimée (nettoyage, destruction) : retour au garage (assurance détaillée : plus tard, K-035). */
on('entityRemoved', (ent: number) => {
  for (const [vehicleId, e] of outEntities) {
    if (e !== ent) continue;
    outEntities.delete(vehicleId);
    db.update("UPDATE vehicles SET status = 'stored', out_session_id = NULL WHERE id = ? AND status = 'out'", [vehicleId])
      .catch((err) => log.error('entityRemoved update failed', String(err)));
  }
});


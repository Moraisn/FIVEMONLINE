// Atelier (Los Santos Customs) et réparation (D-122). Le joueur conduit son véhicule (ou celui du crew) dans un
// atelier configuré ; le serveur vérifie la position du véhicule, l'accès, calcule le devis à partir de l'état
// enregistré (jamais du client), débite la banque via le registre puis publie le nouvel état sur l'entité.
// STATUT : compilé, non exécuté avec un client.
import { RpcError } from '../core/rpc.ts';
import * as ledger from '../repo/ledger.ts';
import * as money from './money.ts';
import * as cfg from './config.ts';
import * as vehicles from './vehicles.ts';
import { audit } from './audit.ts';
import { KeyedMutex } from '@domain/util/keyed-mutex.ts';
import { dist, type Vec3 } from '@domain/vehicles/vehicles.ts';
import { quote, repairCost, validateRequested, MOD_SLOTS, type CustomsPrices } from '@domain/vehicles/customs.ts';

interface Shop { id: string; label: string; position: Vec3; radius: number }
interface CustomsCfg extends CustomsPrices { enabled: boolean; shops: Shop[] }
const settings = () => cfg.get<CustomsCfg>('customs');
const lock = new KeyedMutex();

function shopAt(pos: Vec3): Shop {
  const s = settings();
  if (!s.enabled) throw new RpcError('CUSTOMS_CLOSED');
  const shop = s.shops.find((x) => dist(pos, x.position) <= Math.max(3, x.radius));
  if (!shop) throw new RpcError('NOT_AT_SHOP');
  return shop;
}

function pricesOf(s: CustomsCfg): CustomsPrices {
  const { performancePercent, performanceMin, bodyBase, bodyStep, turboPercent, turboMin, xenon, paint, tint, repairPerPoint, repairMin } = s;
  return { performancePercent, performanceMin, bodyBase, bodyStep, turboPercent, turboMin, xenon, paint, tint, repairPerPoint, repairMin };
}

async function pay(characterId: number, amount: number, key: string, reason: string, metadata: Record<string, unknown>) {
  if (amount <= 0) return;
  const acc = await ledger.ensureAccount('PLAYER', characterId, 'bank');
  const sink = await ledger.systemAccount('SINK');
  const r = await ledger.post({ idempotencyKey: key, reason, origin: 'fw-core:customs', actorCharacterId: characterId,
    postings: [{ accountId: acc, amount: -amount }, { accountId: sink, amount }], metadata });
  if (!r.ok) throw new RpcError(r.error === 'DB_ERROR' ? 'INTERNAL_ERROR' : r.error);
  money.pushBalances(characterId);
}

/** Ouverture : état enregistré, tarifs, coût de réparation (santé relevée par le serveur), solde. */
export async function open(src: number, characterId: number) {
  const d = await vehicles.drivenOwned(src, characterId);
  const shop = shopAt(d.pos);
  const s = settings();
  const price = vehicles.vehiclePrice(d.row.model);
  const balances = await money.balances(characterId);
  return {
    shop: shop.label, vehicleId: d.row.id, model: d.row.model, plate: d.row.plate, vehiclePrice: price,
    props: d.props, prices: pricesOf(s), slots: MOD_SLOTS, repair: repairCost(vehicles.healthOf(d.ent), pricesOf(s)), bank: balances.bank,
  };
}

/** Achat des modifications : devis serveur (différences seulement), paiement, enregistrement, publication. */
export async function buy(src: number, characterId: number, requested: Record<string, unknown>, requestId: string) {
  const w = validateRequested(requested);
  if (!w.ok) throw new RpcError(w.error);
  const first = await vehicles.drivenOwned(src, characterId);
  return lock.run(`veh:${first.row.id}`, async () => {
    const d = await vehicles.drivenOwned(src, characterId);   // relu sous verrou : état à jour
    const shop = shopAt(d.pos);
    const q = quote(d.props, w.value, vehicles.vehiclePrice(d.row.model), pricesOf(settings()));
    await pay(characterId, q.cost, `customs.buy:${characterId}:${requestId}`, 'vehicle.customs', { vehicleId: d.row.id, lines: q.lines.length });
    await vehicles.saveProps(d.row.id, q.next);
    vehicles.publishProps(d.ent, q.next);
    audit({ actorType: 'PLAYER', actorId: characterId, action: 'vehicle.customs', targetType: 'VEHICLE', targetId: d.row.id, details: { shop: shop.id, cost: q.cost, lines: q.lines.map((l) => l.key) } });
    return { cost: q.cost, lines: q.lines };
  });
}

/** Réparation complète au prix calculé depuis la santé relevée par le serveur. */
export async function repair(src: number, characterId: number, requestId: string) {
  const first = await vehicles.drivenOwned(src, characterId);
  return lock.run(`veh:${first.row.id}`, async () => {
    const d = await vehicles.drivenOwned(src, characterId);
    const shop = shopAt(d.pos);
    const cost = repairCost(vehicles.healthOf(d.ent), pricesOf(settings()));
    if (cost === 0) throw new RpcError('NOTHING_TO_REPAIR');
    await pay(characterId, cost, `customs.repair:${characterId}:${requestId}`, 'vehicle.repair', { vehicleId: d.row.id });
    const next = { ...d.props, health: null };
    await vehicles.saveProps(d.row.id, next);
    vehicles.publishProps(d.ent, next, true);
    audit({ actorType: 'PLAYER', actorId: characterId, action: 'vehicle.repair', targetType: 'VEHICLE', targetId: d.row.id, details: { shop: shop.id, cost } });
    return { cost };
  });
}

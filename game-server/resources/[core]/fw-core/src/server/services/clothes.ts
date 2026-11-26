// Vêtements en item et magasins de vêtements (repris de Vision). Règles : packages/domain/src/inventory/clothing.ts.
// - Achat : position vérifiée (magasin de la config `clothes`), prix lu côté serveur, paiement en liquide au registre
//   (clé d'idempotence = requestId), puis item créé ; si l'item ne rentre pas, le paiement est remboursé.
// - Porter / retirer : l'apparence persistée (characters.appearance) est modifiée ici puis renvoyée au client.
// STATUT : compilé, non exécuté avec un client.
import { db } from '../core/db.ts';
import { RpcError } from '../core/rpc.ts';
import { logger } from '../core/log.ts';
import * as ledger from '../repo/ledger.ts';
import * as cfg from './config.ts';
import * as sessions from './sessions.ts';
import * as money from './money.ts';
import { audit } from './audit.ts';
import { validateAppearance, type Appearance } from '@domain/character/appearance.ts';
import { CLOTHING_CATEGORIES, isCategory, outfitOf, partsOf, takeOff, wear, type ClothingCategory, type Part } from '@domain/inventory/clothing.ts';

const log = logger('clothes');

interface Shop { id: string; label: string; position: { x: number; y: number; z: number }; radius: number }
type Settings = { shops: Shop[] } & Record<string, unknown>;

const PRICE_KEY: Record<ClothingCategory | 'outfit', string> = {
  torso2: 'priceTorso2', undershirt: 'priceUndershirt', torso: 'priceTorso', pants: 'pricePants', shoes: 'priceShoes', bag: 'priceBag',
  accessory: 'priceAccessory', mask: 'priceMask', hat: 'priceHat', glasses: 'priceGlasses', outfit: 'priceOutfit',
};

function priceOf(c: ClothingCategory | 'outfit'): number {
  const v = Number(cfg.get<Settings>('clothes')[PRICE_KEY[c]]);
  return Number.isSafeInteger(v) && v >= 0 ? v : 0;
}

function requireShop(src: number): Shop {
  const pos = sessions.serverPosition(src);
  if (!pos) throw new RpcError('NOT_AT_SHOP');
  const shop = cfg.get<Settings>('clothes').shops.find((s) => s.position && sessions.distance(pos, { ...s.position, heading: 0 }) <= s.radius + 2);
  if (!shop) throw new RpcError('NOT_AT_SHOP');
  return shop;
}

// ── Apparence persistée ──────────────────────────────────────────────────────

export async function appearanceOf(characterId: number): Promise<Appearance> {
  const row = await db.single<{ appearance: string }>('SELECT appearance FROM characters WHERE id = ?', [characterId]);
  if (!row) throw new RpcError('NOT_FOUND');
  const r = validateAppearance(JSON.parse(row.appearance));
  if (!r.ok) { log.error('stored appearance invalid', { characterId, error: r.error }); throw new RpcError('APPEARANCE_INVALID'); }
  return r.value;
}

async function saveAppearance(characterId: number, a: Appearance): Promise<void> {
  const r = validateAppearance(a);
  if (!r.ok) throw new RpcError('APPEARANCE_INVALID');
  await db.update('UPDATE characters SET appearance = ? WHERE id = ?', [JSON.stringify(r.value), characterId]);
  const src = sessions.srcOf(characterId);
  if (src !== null) emitNet('fw:appearance:set', src, r.value);
}

// ── Achat ────────────────────────────────────────────────────────────────────

type GiveFn = (characterId: number, name: string, count: number, meta: Record<string, unknown>) => Promise<unknown>;
let giveItem: GiveFn = async () => { throw new RpcError('INTERNAL_ERROR'); };
/** Branché par inventory.ts (évite un import circulaire). */
export function setGiver(fn: GiveFn) { giveItem = fn; }

async function payThenGive(characterId: number, amount: number, key: string, reason: string, item: string, meta: Record<string, unknown>) {
  if (amount > 0) {
    const r = await money.charge(characterId, 'cash', amount, reason, key, 'fw-core:clothes');
    if (!r.ok) throw new RpcError(r.error === 'DB_ERROR' ? 'INTERNAL_ERROR' : r.error);
    if (r.replayed) return { ok: true, replayed: true };
  }
  try {
    await giveItem(characterId, item, 1, meta);
  } catch (e) {
    if (amount > 0) {
      // Remboursement : écriture inverse (puits → liquide), idempotente.
      const cash = await ledger.ensureAccount('PLAYER', characterId, 'cash');
      await ledger.post({ idempotencyKey: `${key}:refund`, reason: `${reason}.refund`, origin: 'fw-core:clothes', actorCharacterId: characterId,
        postings: [{ accountId: await ledger.systemAccount('SINK'), amount: -amount }, { accountId: cash, amount }] })
        .catch((err) => log.error('refund failed', { characterId, key, err: String(err) }));
      money.pushBalances(characterId);
    }
    throw e;
  }
  return { ok: true };
}

export async function buy(src: number, characterId: number, category: string, drawable: number, texture: number, requestId: string) {
  if (!isCategory(category)) throw new RpcError('INVALID_CATEGORY');
  const shop = requireShop(src);
  const c = CLOTHING_CATEGORIES[category];
  const a = await appearanceOf(characterId);
  const part: Part = { kind: c.kind, id: c.id, drawable, texture };
  const price = priceOf(category);
  const meta = { label: `${c.label} n°${drawable}${texture ? `-${texture}` : ''}`, model: a.model, category, parts: [part] };
  const r = await payThenGive(characterId, price, `clothes.buy:${characterId}:${requestId}`, 'clothes.buy', c.item, meta);
  if (!r.replayed) audit({ actorType: 'PLAYER', actorId: characterId, action: 'clothes.buy', targetType: 'ITEM', targetId: c.item, details: { shop: shop.id, category, drawable, texture, price } });
  return { ...r, price };
}

/** « Enregistrer ma tenue » : item outfit avec toutes les pièces actuelles (lues sur le serveur, jamais sur le client). */
export async function buyOutfit(src: number, characterId: number, name: string, requestId: string) {
  const shop = requireShop(src);
  const a = await appearanceOf(characterId);
  const price = priceOf('outfit');
  const meta = { label: name || 'Tenue', renamed: name || undefined, model: a.model, category: 'outfit', parts: outfitOf(a) };
  const r = await payThenGive(characterId, price, `clothes.outfit:${characterId}:${requestId}`, 'clothes.outfit', 'outfit', meta);
  if (!r.replayed) audit({ actorType: 'PLAYER', actorId: characterId, action: 'clothes.outfit', targetType: 'ITEM', targetId: 'outfit', details: { shop: shop.id, price } });
  return { ...r, price };
}

/** Essayage en magasin : le client prévisualise localement ; à la fermeture il réapplique l'apparence serveur. */
export function current(characterId: number) {
  return appearanceOf(characterId);
}

// ── Porter / retirer (appelé par inventory.useItem) ──────────────────────────

/** Bascule l'item : renvoie le nouvel état `worn`. Les autres items de la même catégorie sont marqués non portés par l'appelant. */
export async function toggle(characterId: number, meta: Record<string, unknown>): Promise<boolean> {
  const parts = partsOf(meta);
  if (!parts) throw new RpcError('INVALID_ITEM');
  const a = await appearanceOf(characterId);
  if (meta.model !== a.model) throw new RpcError('WRONG_MODEL');
  const worn = meta.worn === true;
  await saveAppearance(characterId, worn ? takeOff(a, parts) : wear(a, parts));
  return !worn;
}

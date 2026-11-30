// Inventaires (repris de Vision, serveur autoritatif). Contenu JSON + version dans `inventories`, verrou par inventaire.
// Règles : packages/domain/src/inventory/inventory.ts. Armes : données au ped PAR LE SERVEUR (GiveWeaponToPed OneSync),
// munitions portées par l'objet (méta « ammo »), le client ne peut que signaler une baisse.
// STATUT : compilé, non exécuté avec un client.
import { db } from '../core/db.ts';
import { RpcError } from '../core/rpc.ts';
import { logger } from '../core/log.ts';
import { KeyedMutex } from '@domain/util/keyed-mutex.ts';
import { planSeizure } from '@domain/police/raid.ts';
import { add, categoryOf, isConsistent, move, remove, slotAt, split, weightOf, type Category, type Slot } from '@domain/inventory/inventory.ts';
import * as sessions from './sessions.ts';
import * as items from './items.ts';
import * as staff from './staff.ts';
import * as money from './money.ts';
import { audit } from './audit.ts';
import * as clothes from './clothes.ts';
import * as needs from './needs.ts';
import * as jail from './jail.ts';
import * as vehicles from './vehicles.ts';
import * as properties from './properties.ts';
import { partsOf } from '@domain/inventory/clothing.ts';

const log = logger('inventory');
const locks = new KeyedMutex();
const CHARACTER_MAX_WEIGHT = 30;
const GIVE_DISTANCE = 3;

interface Inv { id: number; maxWeight: number; slots: Slot[]; version: number }
const equipped = new Map<number, { x: number; y: number; name: string; serial: string }>(); // src → arme en main

// ── Persistance ──────────────────────────────────────────────────────────────

type OwnerType = 'CHARACTER' | 'VEHICLE' | 'CREW' | 'STASH';
const TRUNK_MAX_WEIGHT = 60;

async function loadOwnerInv(ownerType: OwnerType, ownerId: number, maxWeight: number): Promise<Inv> {
  const q = 'SELECT id, max_weight, slots, version FROM inventories WHERE owner_type = ? AND owner_id = ?';
  let row = await db.single<{ id: number; max_weight: string; slots: string; version: number }>(q, [ownerType, ownerId]);
  if (!row) {
    await db.update("INSERT IGNORE INTO inventories (owner_type, owner_id, max_weight, slots) VALUES (?, ?, ?, '[]')", [ownerType, ownerId, maxWeight]);
    row = await db.single(q, [ownerType, ownerId]);
  }
  if (!row) throw new RpcError('INTERNAL_ERROR');
  const slots = JSON.parse(row.slots) as Slot[];
  if (!isConsistent(slots)) { log.error('inconsistent inventory', { ownerType, ownerId }); throw new RpcError('INVENTORY_CORRUPT'); }
  return { id: row.id, maxWeight: Number(row.max_weight), slots, version: row.version };
}

const loadInv = (characterId: number) => loadOwnerInv('CHARACTER', characterId, CHARACTER_MAX_WEIGHT);

async function saveInv(inv: Inv, slots: Slot[]): Promise<void> {
  const n = await db.update('UPDATE inventories SET slots = ?, version = version + 1, updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND version = ?',
    [JSON.stringify(slots), inv.id, inv.version]);
  if (n === 0) throw new RpcError('CONFLICT_RETRY');
  inv.slots = slots;
  inv.version++;
}

/** Exécute une modification d'inventaire sous verrou (un seul écrivain par personnage), puis pousse l'état au client. */
async function mutate<T>(characterId: number, fn: (inv: Inv) => Promise<T> | T): Promise<T> {
  const r = await locks.run(`char:${characterId}`, async () => fn(await loadInv(characterId)));
  push(characterId).catch(() => undefined);
  return r;
}

function ok<T>(r: { ok: true; value: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new RpcError(r.error);
  return r.value;
}

// ── Vue client (format attendu par l'écran d'inventaire Vision) ──────────────

function imageOf(name: string): string {
  const img = items.get(name)?.image;
  return img ?? `assets/items/${name}.webp`;
}

function itemsView(slots: Slot[]) {
  const defs = items.defs();
  return slots.map((s) => {
    const d = defs.get(s.name);
    return {
      id: `${s.category}:${s.x}:${s.y}`, name: s.name, label: (s.meta.renamed as string) ?? d?.label ?? s.name, url: imageOf(s.name),
      weight: d?.weight ?? 0, count: s.count, position: { x: s.x, y: s.y }, type: s.category, metadatas: s.meta,
    };
  });
}

// ── Coffres (véhicule) ouverts : src → coffre ────────────────────────────────
interface OpenTarget { type: 'VEHICLE' | 'STASH'; id: number; netId: number; label: string; maxWeight: number }
const openTargets = new Map<number, OpenTarget>();

async function targetView(t: OpenTarget) {
  const inv = await loadOwnerInv(t.type, t.id, t.maxWeight);
  return { items: itemsView(inv.slots), name: t.label, maxWeight: inv.maxWeight, currentWeight: weightOf(inv.slots, items.defs()), search: false };
}

export async function view(characterId: number) {
  const inv = await loadInv(characterId);
  const src = sessions.srcOf(characterId);
  const t = src !== null ? openTargets.get(src) : undefined;
  const n = needs.get(characterId);
  const defs = items.defs();
  const ch = await db.single<{ first_name: string; last_name: string }>('SELECT first_name, last_name FROM characters WHERE id = ?', [characterId]);
  const bal = await money.balances(characterId);
  return {
    items: inv.slots.map((s) => {
      const d = defs.get(s.name);
      return {
        id: `${s.category}:${s.x}:${s.y}`, name: s.name, label: (s.meta.renamed as string) ?? d?.label ?? s.name, url: imageOf(s.name),
        weight: d?.weight ?? 0, count: s.count, position: { x: s.x, y: s.y }, type: s.category, metadatas: s.meta,
      };
    }),
    playerInfo: { charId: characterId, firstname: ch?.first_name ?? '', lastname: ch?.last_name ?? '', mugshot: '', money: bal.cash },
    shortcuts: Object.fromEntries(inv.slots.filter((s) => typeof s.meta.bind === 'number').map((s) => [s.meta.bind as number, { name: s.name, url: imageOf(s.name), position: { x: s.x, y: s.y }, type: s.category }])),
    showShortcut: true,
    maxWeight: inv.maxWeight, currentWeight: weightOf(inv.slots, defs), thirst: Math.round(n.thirst), hunger: Math.round(n.hunger),
    ...(t ? { target: await targetView(t) } : {}),
  };
}

export async function push(characterId: number): Promise<void> {
  const src = sessions.srcOf(characterId);
  if (src === null) return;
  emitNet('fw:inventory:data', src, await view(characterId));
}

// ── Opérations joueur ────────────────────────────────────────────────────────

export function moveItem(characterId: number, category: Category, from: { x: number; y: number }, to: { x: number; y: number }) {
  return mutate(characterId, async (inv) => {
    await saveInv(inv, ok(move(inv.slots, items.defs(), category, from, to)));
    const src = sessions.srcOf(characterId);
    const eq = src !== null ? equipped.get(src) : undefined;
    if (eq && category === 'weapons' && eq.x === from.x && eq.y === from.y) { eq.x = to.x; eq.y = to.y; }
    return { ok: true };
  });
}

export function splitItem(characterId: number, category: Category, from: { x: number; y: number }, count: number) {
  return mutate(characterId, async (inv) => { await saveInv(inv, ok(split(inv.slots, category, from, count))); return { ok: true }; });
}

/** Utiliser : consommable (retiré, animation), arme (prise en main / rangement), munitions, gilet. */
export function useItem(src: number, characterId: number, category: Category, at: { x: number; y: number }) {
  return mutate(characterId, async (inv) => {
    const s = slotAt(inv.slots, category, at.x, at.y);
    if (!s) throw new RpcError('NOT_FOUND');
    const d = items.get(s.name);
    if (!d || !d.enabled) throw new RpcError('ITEM_DISABLED');
    const ped = GetPlayerPed(String(src));
    switch (d.type) {
      case 'weapon': {
        if (jail.isJailed(src)) throw new RpcError('JAILED'); // pas d'arme en prison
        const cur = equipped.get(src);
        RemoveAllPedWeapons(ped, true);
        if (cur && cur.x === at.x && cur.y === at.y) { equipped.delete(src); emitNet('fw:inventory:weapon', src, { name: null }); return { equipped: null }; }
        GiveWeaponToPed(ped, GetHashKey(s.name), Number(s.meta.ammo ?? 0), false, true);
        equipped.set(src, { x: at.x, y: at.y, name: s.name, serial: String(s.meta.serial ?? '') });
        emitNet('fw:inventory:weapon', src, { name: s.name, label: d.label, image: imageOf(s.name), ammo: Number(s.meta.ammo ?? 0) });
        return { equipped: s.name };
      }
      case 'ammo': {
        const cur = equipped.get(src);
        if (!cur) throw new RpcError('NO_WEAPON');
        const weapon = slotAt(inv.slots, 'weapons', cur.x, cur.y);
        if (!weapon) throw new RpcError('NO_WEAPON');
        const per = Number(/(\d+)/.exec(s.name)?.[1] ?? 30) || 30;
        const next = ok(remove(inv.slots, s.name, 1, { category, x: at.x, y: at.y }));
        const w = slotAt(next, 'weapons', cur.x, cur.y)!;
        w.meta = { ...w.meta, ammo: Math.min(9999, Number(w.meta.ammo ?? 0) + per) };
        await saveInv(inv, next);
        GiveWeaponToPed(ped, GetHashKey(cur.name), per, false, true); // arme déjà possédée : ajoute les munitions (native serveur OneSync)
        return { ammo: w.meta.ammo };
      }
      case 'gpb': {
        await saveInv(inv, ok(remove(inv.slots, s.name, 1, { category, x: at.x, y: at.y })));
        SetPedArmour(ped, 100);
        return { armour: 100 };
      }
      case 'consumable': case 'drugs': {
        await saveInv(inv, ok(remove(inv.slots, s.name, 1, { category, x: at.x, y: at.y })));
        needs.consume(characterId, d.data);
        emitNet('fw:inventory:consumed', src, { name: s.name, anim: d.data.anim ?? 'eat', prop: d.data.prop ?? null });
        return { consumed: s.name };
      }
      case 'clothes': {
        // Porter / retirer : apparence modifiée par clothes.ts ; un seul item porté par emplacement du ped.
        const nowWorn = await clothes.toggle(characterId, s.meta);
        const mine = new Set((partsOf(s.meta) ?? []).map((p) => `${p.kind}:${p.id}`));
        const next = inv.slots.map((x) => {
          if (x === s) return { ...x, meta: { ...x.meta, worn: nowWorn } };
          if (nowWorn && x.category === 'clothes' && x.meta.worn === true && (partsOf(x.meta) ?? []).some((p) => mine.has(`${p.kind}:${p.id}`))) {
            return { ...x, meta: { ...x.meta, worn: false } };
          }
          return x;
        });
        await saveInv(inv, next);
        return { worn: nowWorn };
      }
      default:
        throw new RpcError('NOT_USABLE');
    }
  });
}

/** Le client signale les munitions restantes de l'arme en main : on n'accepte qu'une baisse. */
export function syncAmmo(src: number, characterId: number, ammo: number) {
  const cur = equipped.get(src);
  if (!cur) return { ok: false };
  return mutate(characterId, async (inv) => {
    const w = slotAt(inv.slots, 'weapons', cur.x, cur.y);
    if (!w || w.name !== cur.name) { equipped.delete(src); return { ok: false }; }
    const before = Number(w.meta.ammo ?? 0);
    if (ammo >= before) return { ok: true };
    const next = inv.slots.map((s) => (s === w ? { ...s, meta: { ...s.meta, ammo } } : s));
    await saveInv(inv, next);
    return { ok: true };
  });
}

/** Donner à un joueur proche : ajout chez la cible d'abord (poids), puis retrait chez soi ; annulation si le retrait échoue. */
export async function give(src: number, characterId: number, targetSrc: number, category: Category, at: { x: number; y: number }, count: number) {
  const t = sessions.get(targetSrc);
  if (!t?.characterId || targetSrc === src) throw new RpcError('TARGET_OFFLINE');
  const a = sessions.serverPosition(src), b = sessions.serverPosition(targetSrc);
  if (!a || !b || sessions.distance(a, b) > GIVE_DISTANCE) throw new RpcError('TOO_FAR');
  const mine = await loadInv(characterId);
  const s = slotAt(mine.slots, category, at.x, at.y);
  if (!s || count <= 0 || count > s.count) throw new RpcError('NOT_ENOUGH');
  const eq = equipped.get(src);
  if (eq && category === 'weapons' && eq.x === at.x && eq.y === at.y) throw new RpcError('UNEQUIP_FIRST');
  if (s.meta.worn === true) throw new RpcError('UNEQUIP_FIRST');
  const { name, meta } = s;
  await mutate(t.characterId, async (inv) => { await saveInv(inv, ok(add(inv.slots, items.defs(), name, count, inv.maxWeight, meta))); });
  try {
    await mutate(characterId, async (inv) => { await saveInv(inv, ok(remove(inv.slots, name, count, { category, ...at }))); });
  } catch (e) {
    // Annulation : on retire à la cible ce qu'on vient d'ajouter.
    await mutate(t.characterId, async (inv) => {
      const r = Object.keys(meta).length ? remove(inv.slots, name, count, findMeta(inv.slots, name, meta)) : remove(inv.slots, name, count);
      if (r.ok) await saveInv(inv, r.value);
    }).catch((err) => log.error('give rollback failed', { err: String(err), characterId, target: t.characterId, name, count }));
    throw e;
  }
  audit({ actorType: 'PLAYER', actorId: characterId, action: 'inventory.give', targetType: 'CHARACTER', targetId: t.characterId, details: { name, count } });
  emitNet('fw:notify', targetSrc, { kind: 'crew', key: 'inventory.received', label: items.get(name)?.label ?? name, count });
  return { ok: true };
}

function findMeta(slots: Slot[], name: string, meta: Record<string, unknown>) {
  const s = slots.find((x) => x.name === name && JSON.stringify(x.meta) === JSON.stringify(meta));
  return s ? { category: s.category, x: s.x, y: s.y } : undefined;
}

// ── API serveur (autres services, staff) ─────────────────────────────────────

let serialSeq = Date.now() % 1_000_000;
export async function giveItem(characterId: number, name: string, count: number, meta: Record<string, unknown> = {}) {
  const d = items.get(name);
  if (!d) throw new RpcError('UNKNOWN_ITEM');
  const m = d.type === 'weapon' ? { serial: `W${(serialSeq++).toString(36).toUpperCase()}`, ammo: 0, ...meta } : meta;
  return mutate(characterId, async (inv) => { await saveInv(inv, ok(add(inv.slots, items.defs(), name, count, inv.maxWeight, m))); return { ok: true }; });
}

export function staffGive(src: number, targetSrc: number, name: string, count: number) {
  const acc = staff.requirePerm(src, 'items.give');
  const t = sessions.get(targetSrc);
  if (!t?.characterId) throw new RpcError('TARGET_OFFLINE');
  audit({ actorType: 'ADMIN', actorId: acc, action: 'staff.item.give', targetType: 'CHARACTER', targetId: t.characterId, details: { name, count } });
  return giveItem(t.characterId, name, count);
}

// ── Raccourcis d'armes (1–5), renommer, note ────────────────────────────────

export function bind(characterId: number, at: { x: number; y: number }, slot: number | null) {
  return mutate(characterId, async (inv) => {
    const w = slotAt(inv.slots, 'weapons', at.x, at.y);
    if (!w) throw new RpcError('NOT_FOUND');
    const next = inv.slots.map((s) => {
      if (s === w) { const { bind: _b, ...meta } = s.meta; return { ...s, meta: slot === null ? meta : { ...meta, bind: slot } }; }
      if (slot !== null && s.meta.bind === slot) { const { bind: _b, ...meta } = s.meta; return { ...s, meta }; }
      return s;
    });
    await saveInv(inv, next);
    return { ok: true };
  });
}

/** Touche 1–5 : prend / range l'arme liée (le serveur choisit, le client ne donne que le numéro). */
export async function useShortcut(src: number, characterId: number, slot: number) {
  const inv = await loadInv(characterId);
  const w = inv.slots.find((s) => s.category === 'weapons' && s.meta.bind === slot);
  if (!w) throw new RpcError('NOT_FOUND');
  return useItem(src, characterId, 'weapons', { x: w.x, y: w.y });
}

export function label(characterId: number, category: Category, at: { x: number; y: number }, field: 'renamed' | 'note', value: string) {
  return mutate(characterId, async (inv) => {
    const s = slotAt(inv.slots, category, at.x, at.y);
    if (!s) throw new RpcError('NOT_FOUND');
    const next = inv.slots.map((x) => {
      if (x !== s) return x;
      const meta = { ...x.meta };
      if (value === '') delete meta[field]; else meta[field] = value;
      return { ...x, meta };
    });
    await saveInv(inv, next);
    return { ok: true };
  });
}

// ── Objets au sol (mémoire serveur : perdus au redémarrage, voir KNOWN_ISSUES) ──

interface Drop { id: number; name: string; count: number; meta: Record<string, unknown>; pos: sessions.Position; expiresAt: number }
const drops = new Map<number, Drop>();
let dropSeq = 1;
const DROP_TTL_MS = 15 * 60_000;
const PICKUP_DISTANCE = 2.5;

export function listDrops() {
  const now = Date.now();
  for (const [id, d] of drops) if (d.expiresAt < now) drops.delete(id);
  return [...drops.values()].map((d) => ({ id: d.id, label: items.get(d.name)?.label ?? d.name, count: d.count, x: d.pos.x, y: d.pos.y, z: d.pos.z }));
}
function broadcastDrops() { emitNet('fw:inventory:drops', -1, listDrops()); }

export async function drop(src: number, characterId: number, category: Category, at: { x: number; y: number }, count: number) {
  const pos = sessions.serverPosition(src);
  if (!pos) throw new RpcError('NO_POSITION');
  const eq = equipped.get(src);
  if (eq && category === 'weapons' && eq.x === at.x && eq.y === at.y) throw new RpcError('UNEQUIP_FIRST');
  const taken = await mutate(characterId, async (inv) => {
    const s = slotAt(inv.slots, category, at.x, at.y);
    if (!s || count > s.count) throw new RpcError('NOT_ENOUGH');
    if (s.meta.worn === true) throw new RpcError('UNEQUIP_FIRST');
    const { bind: _b, ...meta } = s.meta;
    await saveInv(inv, ok(remove(inv.slots, s.name, count, { category, ...at })));
    return { name: s.name, meta };
  });
  const id = dropSeq++;
  drops.set(id, { id, name: taken.name, count, meta: taken.meta, pos: { ...pos, z: pos.z - 0.95 }, expiresAt: Date.now() + DROP_TTL_MS });
  audit({ actorType: 'PLAYER', actorId: characterId, action: 'inventory.drop', targetType: 'ITEM', targetId: taken.name, details: { count, dropId: id } });
  broadcastDrops();
  return { ok: true };
}

export async function pickup(src: number, characterId: number, id: number) {
  const d = drops.get(id);
  const pos = sessions.serverPosition(src);
  if (!d || d.expiresAt < Date.now()) throw new RpcError('NOT_FOUND');
  if (!pos || sessions.distance(pos, d.pos) > PICKUP_DISTANCE + 1) throw new RpcError('TOO_FAR');
  drops.delete(id); // retiré avant l'ajout : deux joueurs ne peuvent pas ramasser le même objet
  try {
    await mutate(characterId, async (inv) => { await saveInv(inv, ok(add(inv.slots, items.defs(), d.name, d.count, inv.maxWeight, d.meta))); });
  } catch (e) {
    drops.set(id, d);
    throw e;
  }
  broadcastDrops();
  return { ok: true };
}

/** Staff : retirer une quantité d'une case (permission vérifiée par l'appelant). */
export function staffRemove(characterId: number, category: Category, at: { x: number; y: number }, count: number) {
  return mutate(characterId, async (inv) => {
    const s = slotAt(inv.slots, category, at.x, at.y);
    if (!s) throw new RpcError('NOT_FOUND');
    await saveInv(inv, ok(remove(inv.slots, s.name, Math.min(count, s.count), { category, ...at })));
    return { name: s.name, count: Math.min(count, s.count) };
  });
}

/** Staff : vider l'inventaire. Renvoie l'ancien contenu (conservé dans l'audit pour pouvoir le restaurer). */
export function staffClear(characterId: number) {
  return mutate(characterId, async (inv) => {
    const before = inv.slots;
    await saveInv(inv, []);
    const src = sessions.srcOf(characterId);
    if (src !== null && equipped.has(src)) { equipped.delete(src); RemoveAllPedWeapons(GetPlayerPed(String(src)), true); emitNet('fw:inventory:weapon', src, { name: null }); }
    return before;
  });
}

// ── Coffre de véhicule (touche K, repris de Vision) ──────────────────────────
const TRUNK_DISTANCE = 4.5;

function trunkEntity(t: OpenTarget) {
  const ent = NetworkGetEntityFromNetworkId(t.netId);
  return ent && DoesEntityExist(ent) ? ent : 0;
}

/** Contrôles à CHAQUE opération : véhicule présent, déverrouillé, accès (propriétaire ou crew), distance. */
async function checkTrunk(src: number, characterId: number, t: OpenTarget) {
  if (t.type === 'STASH') { await properties.checkStash(src, characterId, t.id); return; }
  const ent = trunkEntity(t);
  if (!ent) throw new RpcError('NOT_FOUND');
  if (GetVehicleDoorLockStatus(ent) === 2) throw new RpcError('VEHICLE_LOCKED');
  await vehicles.requireAccess(characterId, t.id);
  const p = sessions.serverPosition(src);
  const [x, y, z] = GetEntityCoords(ent);
  if (!p || sessions.distance(p, { x, y, z, heading: 0 }) > TRUNK_DISTANCE) throw new RpcError('TOO_FAR');
}

export async function openTrunk(src: number, characterId: number, netId: number) {
  const ent = NetworkGetEntityFromNetworkId(netId);
  if (!ent || !DoesEntityExist(ent)) throw new RpcError('NOT_FOUND');
  const tag = Entity(ent).state['fw:veh'] as { id?: number; plate?: string } | undefined;
  if (!tag?.id) throw new RpcError('NOT_OWNED'); // véhicule PNJ ou temporaire : pas de coffre persistant
  const t: OpenTarget = { type: 'VEHICLE', id: tag.id, netId, label: `Coffre · ${tag.plate ?? ''}`.trim(), maxWeight: TRUNK_MAX_WEIGHT };
  await checkTrunk(src, characterId, t);
  openTargets.set(src, t);
  return view(characterId);
}

/** Coffre d'une propriété (le joueur doit être à l'intérieur et y avoir accès). */
export async function openStash(src: number, characterId: number, ownedId: number) {
  const info = await properties.checkStash(src, characterId, ownedId);
  openTargets.set(src, { type: 'STASH', id: ownedId, netId: 0, label: info.label, maxWeight: info.maxWeight });
  return view(characterId);
}

/** Descente de police (D-129) : saisie d'au plus 30 % de chaque objet de contrebande du coffre d'un bien. */
/** Contrebande portée par un personnage (contrôles routiers) : lecture seule. */
export async function contrabandOf(characterId: number, types: ReadonlySet<string>) {
  const inv = await loadInv(characterId);
  const defs = items.defs();
  return inv.slots.filter((s) => types.has(defs.get(s.name)?.type ?? '')).map((s) => ({ name: s.name, label: defs.get(s.name)?.label ?? s.name, count: s.count }));
}

export async function seizeStash(ownedId: number, maxWeight: number, types: ReadonlySet<string>, ratio: number) {
  const t: OpenTarget = { type: 'STASH', id: ownedId, netId: 0, label: '', maxWeight };
  const seized = await mutateTarget(t, async (inv) => {
    const defs = items.defs();
    const r = planSeizure(inv.slots, (n) => defs.get(n)?.type, types, ratio);
    if (r.seized.length > 0) await saveInv(inv, r.slots);
    return r.seized.map((x) => ({ ...x, label: defs.get(x.name)?.label ?? x.name }));
  });
  pushTargetViewers(t);
  return seized;
}

export function closeTarget(src: number) {
  openTargets.delete(src);
  return { ok: true };
}

/** Pousse l'état aux joueurs qui regardent ce coffre. */
function pushTargetViewers(t: OpenTarget) {
  for (const [src, o] of openTargets) {
    if (o.type === t.type && o.id === t.id) {
      const c = sessions.characterOf(src);
      if (c !== null) push(c).catch(() => undefined);
    }
  }
}

function mutateTarget<T>(t: OpenTarget, fn: (inv: Inv) => Promise<T> | T): Promise<T> {
  return locks.run(`${t.type}:${t.id}`, async () => fn(await loadOwnerInv(t.type, t.id, t.maxWeight)));
}

/** Glisser entre l'inventaire et le coffre : ajout côté destination d'abord, puis retrait côté source (annulé si échec). */
export async function transfer(src: number, characterId: number, from: 'inventory' | 'target', category: Category, at: { x: number; y: number }, count: number) {
  const t = openTargets.get(src);
  if (!t) throw new RpcError('NO_TARGET');
  await checkTrunk(src, characterId, t);
  const source = from === 'inventory' ? await loadInv(characterId) : await loadOwnerInv(t.type, t.id, t.maxWeight);
  const s = slotAt(source.slots, category, at.x, at.y);
  if (!s || count <= 0 || count > s.count) throw new RpcError('NOT_ENOUGH');
  if (from === 'inventory') {
    const eq = equipped.get(src);
    if ((eq && category === 'weapons' && eq.x === at.x && eq.y === at.y) || s.meta.worn === true) throw new RpcError('UNEQUIP_FIRST');
  }
  const { name } = s;
  const { bind: _b, ...meta } = s.meta;
  const toTarget = from === 'inventory';
  const addTo = (inv: Inv) => saveInv(inv, ok(add(inv.slots, items.defs(), name, count, inv.maxWeight, meta)));
  const takeFrom = (inv: Inv) => saveInv(inv, ok(remove(inv.slots, name, count, { category, ...at })));
  if (toTarget) await mutateTarget(t, addTo); else await mutate(characterId, addTo);
  try {
    if (toTarget) await mutate(characterId, takeFrom); else await mutateTarget(t, takeFrom);
  } catch (e) {
    const undo = async (inv: Inv) => { const r = remove(inv.slots, name, count, findMeta(inv.slots, name, meta)); if (r.ok) await saveInv(inv, r.value); };
    await (toTarget ? mutateTarget(t, undo) : mutate(characterId, undo)).catch((err) => log.error('transfer rollback failed', { err: String(err), characterId, name, count }));
    throw e;
  }
  audit({ actorType: 'PLAYER', actorId: characterId, action: toTarget ? 'inventory.trunk.put' : 'inventory.trunk.take', targetType: t.type, targetId: t.id, details: { name, count } });
  push(characterId).catch(() => undefined);
  pushTargetViewers(t);
  return { ok: true };
}

export async function moveInTarget(src: number, characterId: number, category: Category, from: { x: number; y: number }, to: { x: number; y: number }) {
  const t = openTargets.get(src);
  if (!t) throw new RpcError('NO_TARGET');
  await checkTrunk(src, characterId, t);
  await mutateTarget(t, async (inv) => saveInv(inv, ok(move(inv.slots, items.defs(), category, from, to))));
  pushTargetViewers(t);
  return { ok: true };
}

// ── Recharge (touche R) : boîte de munitions compatible avec l'arme en main ──
export async function reload(src: number, characterId: number) {
  const cur = equipped.get(src);
  if (!cur) throw new RpcError('NO_WEAPON');
  const inv = await loadInv(characterId);
  const wanted = String(items.get(cur.name)?.data.ammoType ?? '');
  const isAmmo = (s: Slot) => items.get(s.name)?.type === 'ammo';
  const ammo = inv.slots.find((s) => isAmmo(s) && wanted !== '' && s.name.startsWith(wanted)) ?? inv.slots.find(isAmmo);
  if (!ammo) throw new RpcError('NO_AMMO');
  return useItem(src, characterId, ammo.category, { x: ammo.x, y: ammo.y });
}

clothes.setGiver(giveItem);
jail.setDisarm((src) => {
  if (!equipped.has(src)) return;
  equipped.delete(src);
  RemoveAllPedWeapons(GetPlayerPed(String(src)), true);
  emitNet('fw:inventory:weapon', src, { name: null });
});

export function forget(src: number) {
  openTargets.delete(src);
  equipped.delete(src);
}

export const categoryFor = categoryOf;

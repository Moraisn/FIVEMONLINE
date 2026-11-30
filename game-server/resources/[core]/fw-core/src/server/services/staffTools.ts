// Outils staff complémentaires (repris du menu F10 et des commandes de Vision, adaptés à notre base).
// Chaque fonction vérifie la permission et la hiérarchie (staff.target), et écrit l'audit.
// STATUT : compilé, non exécuté avec un client.
import { db } from '../core/db.ts';
import { RpcError } from '../core/rpc.ts';
import * as sessions from './sessions.ts';
import * as staff from './staff.ts';
import * as inventory from './inventory.ts';
import * as vehicles from './vehicles.ts';
import * as cfg from './config.ts';
import * as items from './items.ts';
import * as properties from './properties.ts';
import * as surveillance from './surveillance.ts';
import { audit } from './audit.ts';
import { WEATHERS } from '@domain/config/modules.ts';
import type { Category } from '@domain/inventory/inventory.ts';

// ── Joueur en ligne ──────────────────────────────────────────────────────────

export async function playerDetails(src: number, targetSrc: number) {
  staff.requirePerm(src, 'players.view');
  const t = staff.target(src, targetSrc);
  const discord = GetPlayerIdentifierByType(String(targetSrc), 'discord');
  const p = staff.pedCoords(targetSrc);
  const ch = t.characterId ? await db.single<{ first_name: string; last_name: string; created_at: string }>('SELECT first_name, last_name, created_at FROM characters WHERE id = ?', [t.characterId]) : null;
  return { src: targetSrc, accountId: t.accountId, characterId: t.characterId, discord: discord ? discord.replace('discord:', '') : null, position: p,
    character: ch ? `${ch.first_name} ${ch.last_name}` : null, health: GetEntityHealth(GetPlayerPed(String(targetSrc))) };
}

export function message(src: number, targetSrc: number, text: string) {
  const acc = staff.requirePerm(src, 'players.message');
  staff.target(src, targetSrc);
  emitNet('fw:announce', targetSrc, { message: text, by: `Message staff (${GetPlayerName(String(src))})` });
  staff.act(src, acc, 'message', targetSrc, { text });
  return { ok: true };
}

export function returnPlayer(src: number, targetSrc: number) {
  const acc = staff.requirePerm(src, 'players.teleport');
  staff.target(src, targetSrc);
  const p = staff.lastPositions.get(targetSrc);
  if (!p) throw new RpcError('NOT_FOUND');
  SetEntityCoords(GetPlayerPed(String(targetSrc)), p.x, p.y, p.z, false, false, false, false);
  staff.lastPositions.delete(targetSrc);
  staff.act(src, acc, 'return', targetSrc);
  return { ok: true };
}

export function slay(src: number, targetSrc: number) {
  const acc = staff.requirePerm(src, 'players.slay');
  staff.target(src, targetSrc);
  emitNet('fw:staff:slay', targetSrc);
  staff.act(src, acc, 'slay', targetSrc);
  return { ok: true };
}

export function teleportTo(src: number, x: number, y: number, z: number) {
  const acc = staff.requirePerm(src, 'players.teleport');
  SetEntityCoords(GetPlayerPed(String(src)), x, y, z, false, false, false, false);
  staff.act(src, acc, 'tp', null, { x, y, z });
  return { ok: true };
}

/** Positions de tous les joueurs (blips staff ; OneSync : le client ne voit que les joueurs proches). */
export function positions(src: number) {
  staff.requirePerm(src, 'tools.blips');
  const out = [];
  for (const s of sessions.all()) {
    if (s.src === src) continue;
    const p = staff.pedCoords(s.src);
    out.push({ src: s.src, name: GetPlayerName(String(s.src)), x: p.x, y: p.y, z: p.z });
  }
  return out;
}

export function staffList(src: number) {
  staff.requirePerm(src, 'menu');
  const out = [];
  for (const s of sessions.all()) {
    const r = staff.roleOf(s.src);
    if (r) out.push({ src: s.src, name: GetPlayerName(String(s.src)), role: r.name, rank: r.rank });
  }
  return out.sort((a, b) => b.rank - a.rank);
}

// ── Inventaire d'un joueur ───────────────────────────────────────────────────

export async function inventoryOf(src: number, characterId: number) {
  staff.requirePerm(src, 'players.inventory');
  return (await inventory.view(characterId)).items;
}

export async function removeItem(src: number, characterId: number, category: Category, at: { x: number; y: number }, count: number) {
  const acc = staff.requirePerm(src, 'players.inventory');
  const r = await inventory.staffRemove(characterId, category, at, count);
  audit({ actorType: 'ADMIN', actorId: acc, action: 'staff.item.remove', targetType: 'CHARACTER', targetId: characterId, details: r });
  return r;
}

export async function clearInventory(src: number, characterId: number) {
  const acc = staff.requirePerm(src, 'players.inventory');
  const before = await inventory.staffClear(characterId);
  // Contenu conservé dans l'audit : restauration possible à la main (aucune perte définitive).
  audit({ actorType: 'ADMIN', actorId: acc, action: 'staff.inventory.clear', targetType: 'CHARACTER', targetId: characterId, details: { slots: before } });
  return { ok: true, removed: before.length };
}

export function giveItemTo(src: number, characterId: number, name: string, count: number) {
  const acc = staff.requirePerm(src, 'items.give');
  if (!items.get(name)) throw new RpcError('UNKNOWN_ITEM');
  audit({ actorType: 'ADMIN', actorId: acc, action: 'staff.item.give', targetType: 'CHARACTER', targetId: characterId, details: { name, count } });
  return inventory.giveItem(characterId, name, count);
}

export function itemCatalogue(src: number) {
  staff.requirePerm(src, 'items.give');
  return [...items.defs().values()].filter((d) => d.enabled).map((d) => ({ name: d.name, label: d.label, type: d.type })).sort((a, b) => a.label.localeCompare(b.label));
}

// ── Véhicules ────────────────────────────────────────────────────────────────

export async function vehiclesOf(src: number, characterId: number) {
  staff.requirePerm(src, 'players.view');
  return vehicles.list(characterId);
}

// ── Propriétés (F10) : numéro du bien = identifiant utilisé par /descente ─────
const TYPE_LABEL: Record<string, string> = { apartment: 'Appartement', house: 'Maison', hideout: 'Planque', bunker: 'Bunker', lab: 'Laboratoire', arcade: 'Salle d’arcade', garage: 'Garage' };
export async function propertiesOf(src: number, characterId: number) {
  staff.requirePerm(src, 'players.view');
  const list = await properties.mine(characterId);
  const me = await surveillance.heatOf('PLAYER', characterId);
  return list.map((p) => ({ id: p.id, label: p.label, type: TYPE_LABEL[p.type] ?? p.type, owner: p.owner, entrance: p.entrance, heat: me.heat, heatLabel: me.label }));
}

export async function raidProperty(src: number, ownedId: number) {
  const acc = staff.requirePerm(src, 'tools.heistbypass');
  const r = await surveillance.startRaid(ownedId, 'staff');
  if (!r) throw new RpcError('NOT_FOUND');
  audit({ actorType: 'ADMIN', actorId: acc, action: 'staff.raid', targetType: 'PROPERTY', targetId: ownedId, details: { status: r.status } });
  return r;
}

export function giveVehicle(src: number, characterId: number, model: string) {
  const acc = staff.requirePerm(src, 'vehicles.give');
  return vehicles.staffGive(characterId, model, acc);
}

/** /car : véhicule temporaire (non possédé), créé par le serveur, staff placé au volant. */
export async function spawnCar(src: number, model: string) {
  const acc = staff.requirePerm(src, 'vehicles.spawn');
  const ped = GetPlayerPed(String(src));
  const [x, y, z] = GetEntityCoords(ped);
  const old = GetVehiclePedIsIn(ped, false);
  if (old && Entity(old).state['fw:staffCar']) DeleteEntity(old);
  const ent = CreateVehicleServerSetter(GetHashKey(model), 'automobile', x, y, z + 0.5, GetEntityHeading(ped));
  const deadline = Date.now() + 3000;
  while ((!ent || !DoesEntityExist(ent)) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
  if (!ent || !DoesEntityExist(ent)) throw new RpcError('SPAWN_FAILED');
  SetVehicleNumberPlateText(ent, 'STAFF');
  Entity(ent).state.set('fw:staffCar', true, true);
  SetPedIntoVehicle(ped, ent, -1);
  staff.act(src, acc, 'car', null, { model });
  return { netId: NetworkGetNetworkIdFromEntity(ent) };
}

/** /dv : supprime le véhicule occupé ou les véhicules (non possédés et inoccupés) dans le rayon. */
export function deleteVehicles(src: number, radius: number) {
  const acc = staff.requirePerm(src, 'vehicles.delete');
  const ped = GetPlayerPed(String(src));
  const current = GetVehiclePedIsIn(ped, false);
  let n = 0;
  if (current) { DeleteEntity(current); n = 1; }
  else {
    const [x, y, z] = GetEntityCoords(ped);
    for (const v of GetAllVehicles()) {
      const [vx, vy, vz] = GetEntityCoords(v);
      if (Math.hypot(vx - x, vy - y, vz - z) > radius) continue;
      if (GetPedInVehicleSeat(v, -1)) continue; // jamais un véhicule conduit
      DeleteEntity(v);
      n++;
    }
  }
  staff.act(src, acc, 'dv', null, { radius, count: n });
  return { deleted: n };
}

/** Menu contextuel : supprimer un véhicule précis (jamais s'il est conduit par un joueur). */
export function deleteVehicle(src: number, netId: number) {
  const acc = staff.requirePerm(src, 'vehicles.delete');
  const ent = NetworkGetEntityFromNetworkId(netId);
  if (!ent || !DoesEntityExist(ent) || GetEntityType(ent) !== 2) throw new RpcError('NOT_FOUND');
  const driver = GetPedInVehicleSeat(ent, -1);
  if (driver && IsPedAPlayer(driver)) throw new RpcError('VEHICLE_OCCUPIED');
  DeleteEntity(ent);
  staff.act(src, acc, 'deleteVehicle', null, { netId });
  return { ok: true };
}

export function repair(src: number) {
  const acc = staff.requirePerm(src, 'vehicles.spawn');
  emitNet('fw:staff:repair', src);
  staff.act(src, acc, 'repair', null);
  return { ok: true };
}

// ── Monde (météo / heure) ────────────────────────────────────────────────────

const WEATHER_SET = new Set<string>(WEATHERS.map((w) => w.value));

export function setWeather(src: number, weather: string) {
  const acc = staff.requirePerm(src, 'world.control');
  const w = weather.toUpperCase();
  if (!WEATHER_SET.has(w)) throw new RpcError('INVALID_WEATHER');
  return cfg.patchAs(acc, 'world', { weather: w });
}

export function setTime(src: number, hour: number, minute: number) {
  const acc = staff.requirePerm(src, 'world.control');
  return cfg.patchAs(acc, 'world', { hour, minute });
}

export function toggleWorld(src: number, field: 'freezeTime' | 'blackout') {
  const acc = staff.requirePerm(src, 'world.control');
  return cfg.patchAs(acc, 'world', { [field]: !cfg.get<Record<string, boolean>>('world')[field] });
}

/** Horloge diffusée : les clients calculent l'heure courante à partir de la référence et de l'heure réseau (GetCloudTimeAsInt). */
export function startWorldClock() {
  cfg.onChange('world', (v) => {
    GlobalState.set('fw:world:clock', { hour: v.hour, minute: v.minute, at: Math.floor(Date.now() / 1000), rate: v.minutesPerRealMinute, frozen: v.freezeTime }, true);
  });
}

// ── Personnages hors ligne ───────────────────────────────────────────────────

export async function searchOffline(src: number, query: string) {
  staff.requirePerm(src, 'players.offline');
  const like = `%${query.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  return db.query<{ id: number; account_id: number; first_name: string; last_name: string; last_seen: string | null }>(
    `SELECT c.id, c.account_id, c.first_name, c.last_name, a.last_seen_at AS last_seen
       FROM characters c JOIN user_accounts a ON a.id = c.account_id
      WHERE c.deleted_at IS NULL AND (CONCAT(c.first_name, ' ', c.last_name) LIKE ? OR c.id = ?)
      ORDER BY c.id DESC LIMIT 30`, [like, Number(query) || 0]);
}

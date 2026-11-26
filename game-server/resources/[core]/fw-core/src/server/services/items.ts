// Catalogue des items (table `items`, importée de Vision) : cache mémoire, édition par la Gestion (permission gestion.items).
// STATUT : compilé, non exécuté avec un client.
import { db } from '../core/db.ts';
import { RpcError } from '../core/rpc.ts';
import { logger } from '../core/log.ts';
import { audit } from './audit.ts';
import * as staff from './staff.ts';
import type { ItemDef } from '@domain/inventory/inventory.ts';

const log = logger('items');
let cache = new Map<string, ItemDef & { image: string | null; enabled: boolean }>();

interface Row { name: string; label: string; weight: string | number; type: ItemDef['type']; data: string; image: string | null; stackable: number; usable: number; enabled: number }

export async function load(): Promise<void> {
  const rows = await db.query<Row>('SELECT name, label, weight, type, data, image, stackable, usable, enabled FROM items');
  const next = new Map<string, ItemDef & { image: string | null; enabled: boolean }>();
  for (const r of rows) {
    let data: Record<string, unknown> = {};
    try { data = JSON.parse(r.data); } catch { /* donnée invalide : ignorée */ }
    next.set(r.name, { name: r.name, label: r.label, weight: Number(r.weight), type: r.type, data, image: r.image, stackable: !!r.stackable, usable: !!r.usable, enabled: !!r.enabled });
  }
  cache = next;
  log.info('items loaded', { count: cache.size });
}

export function defs(): ReadonlyMap<string, ItemDef & { image: string | null; enabled: boolean }> {
  return cache;
}

export function get(name: string) {
  return cache.get(name);
}

// ── Gestion → Items ──────────────────────────────────────────────────────────
const TYPES = ['objects', 'consumable', 'weapon', 'ammo', 'gpb', 'drugs', 'clothes', 'keys'] as const;

export function listForStaff(src: number) {
  staff.requirePerm(src, 'gestion.items');
  return [...cache.values()].sort((a, b) => a.label.localeCompare(b.label));
}

export async function save(src: number, input: { name: string; label: string; weight: number; type: string; data: Record<string, unknown>; image: string; stackable: boolean; usable: boolean; enabled: boolean }) {
  const acc = staff.requirePerm(src, 'gestion.items');
  if (!(TYPES as readonly string[]).includes(input.type)) throw new RpcError('INVALID_TYPE');
  if (input.image !== '' && !/^(https:\/\/[^\s"'<>]{3,500}|[a-zA-Z0-9_\-./]{3,300})$/.test(input.image)) throw new RpcError('INVALID_IMAGE');
  await db.update(`INSERT INTO items (name, label, weight, type, data, image, stackable, usable, enabled) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE label = VALUES(label), weight = VALUES(weight), type = VALUES(type), data = VALUES(data), image = VALUES(image),
      stackable = VALUES(stackable), usable = VALUES(usable), enabled = VALUES(enabled), updated_at = UTC_TIMESTAMP(3)`,
  [input.name, input.label, input.weight, input.type, JSON.stringify(input.data), input.image || null, input.stackable ? 1 : 0, input.usable ? 1 : 0, input.enabled ? 1 : 0]);
  audit({ actorType: 'ADMIN', actorId: acc, action: 'gestion.item.save', targetType: 'ITEM', targetId: input.name, details: { label: input.label, type: input.type } });
  await load();
  return listForStaff(src);
}

/** Désactivation (jamais de suppression : des inventaires peuvent encore contenir l'item). */
export async function disable(src: number, name: string) {
  const acc = staff.requirePerm(src, 'gestion.items');
  const n = await db.update('UPDATE items SET enabled = 0, updated_at = UTC_TIMESTAMP(3) WHERE name = ?', [name]);
  if (n === 0) throw new RpcError('NOT_FOUND');
  audit({ actorType: 'ADMIN', actorId: acc, action: 'gestion.item.disable', targetType: 'ITEM', targetId: name });
  await load();
  return listForStaff(src);
}

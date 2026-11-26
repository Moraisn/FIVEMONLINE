// Configuration à chaud (Gestion, D-116) : table server_config (+ historique), schémas de packages/domain/src/config.
// - Lecture : valeurs en mémoire, chargées au démarrage (défauts si absentes).
// - Écriture : permission gestion.<module> (ou gestion.config), validation stricte, compare-and-set sur la version,
//   historique, audit, diffusion : GlobalState pour les modules publics, événement local pour les services serveur.
// STATUT : compilé, non exécuté sur FXServer.
import { db } from '../core/db.ts';
import { config as runtime } from '../core/config.ts';
import { RpcError } from '../core/rpc.ts';
import { logger } from '../core/log.ts';
import { audit } from './audit.ts';
import * as staff from './staff.ts';
import { CONFIG_MODULES, moduleByKey, moduleDefaults, validateModule, type ConfigModule } from '@domain/config/modules.ts';

const log = logger('config');
const values = new Map<string, { value: Record<string, unknown>; version: number }>();
type Listener = (value: Record<string, unknown>) => void;
const listeners = new Map<string, Listener[]>();

export function get<T = Record<string, unknown>>(key: string): T {
  const v = values.get(key);
  if (v) return v.value as T;
  const m = moduleByKey(key);
  if (!m) throw new Error(`unknown config ${key}`);
  return moduleDefaults(m) as T;
}

export function onChange(key: string, fn: Listener): void {
  listeners.set(key, [...(listeners.get(key) ?? []), fn]);
  fn(get(key));
}

function publish(m: ConfigModule, value: Record<string, unknown>) {
  if (m.public) GlobalState.set(`fw:cfg:${m.key}`, value, true);
  for (const fn of listeners.get(m.key) ?? []) {
    try { fn(value); } catch (e) { log.error('listener failed', { key: m.key, err: String(e) }); }
  }
}

export async function loadAll(): Promise<void> {
  const rows = await db.query<{ config_key: string; value: string; version: number }>('SELECT config_key, value, version FROM server_config');
  for (const m of CONFIG_MODULES) {
    const row = rows.find((r) => r.config_key === m.key);
    let value = moduleDefaults(m);
    let version = 0;
    if (row) {
      // Une valeur devenue invalide (schéma durci) n'est jamais appliquée : on garde les défauts et on le signale.
      const r = validateModule(m, JSON.parse(row.value));
      if (r.ok) { value = r.value; version = row.version; } else log.error('stored config invalid, defaults used', { key: m.key, error: r.error });
    }
    values.set(m.key, { value, version });
    publish(m, value);
  }
}

function canEdit(src: number, m: ConfigModule): number {
  if (staff.has(src, 'gestion.config') || staff.has(src, `gestion.${m.key}` as never)) return staff.requirePerm(src, 'gestion.view');
  throw new RpcError('NO_PERMISSION');
}

/** Modules visibles par ce staff, avec valeur et version (pour l'interface Gestion). */
export function forStaff(src: number) {
  staff.requirePerm(src, 'gestion.view');
  return CONFIG_MODULES.map((m) => {
    const allowed = staff.has(src, 'gestion.config') || staff.has(src, `gestion.${m.key}` as never);
    const v = values.get(m.key) ?? { value: moduleDefaults(m), version: 0 };
    return { key: m.key, allowed, value: allowed ? v.value : null, version: v.version };
  });
}

export async function save(src: number, key: string, value: unknown, expectedVersion: number) {
  const m = moduleByKey(key);
  if (!m) throw new RpcError('NOT_FOUND');
  const accountId = canEdit(src, m);
  const r = validateModule(m, value);
  if (!r.ok) throw new RpcError(`INVALID_CONFIG:${r.error}`.slice(0, 200));
  const json = JSON.stringify(r.value);
  const next = expectedVersion + 1;
  // Compare-and-set : deux éditeurs simultanés → le second est refusé (CONFLICT) au lieu d'écraser.
  const updated = expectedVersion === 0
    ? await db.update('INSERT IGNORE INTO server_config (config_key, value, version, updated_by) VALUES (?, ?, 1, ?)', [key, json, accountId])
    : await db.update('UPDATE server_config SET value = ?, version = version + 1, updated_by = ?, updated_at = UTC_TIMESTAMP(3) WHERE config_key = ? AND version = ?', [json, accountId, key, expectedVersion]);
  if (updated === 0) throw new RpcError('CONFLICT');
  await db.insert('INSERT INTO server_config_history (config_key, version, value, updated_by) VALUES (?, ?, ?, ?)', [key, next, json, accountId]);
  values.set(key, { value: r.value, version: next });
  audit({ actorType: 'ADMIN', actorId: accountId, action: 'gestion.config.save', targetType: 'CONFIG', targetId: key, details: { version: next } });
  publish(m, r.value);
  return { version: next, value: r.value };
}

/** Modification partielle par une commande staff (permission vérifiée par l'appelant), même validation et historique. */
export async function patchAs(accountId: number, key: string, partial: Record<string, unknown>) {
  const m = moduleByKey(key);
  if (!m) throw new RpcError('NOT_FOUND');
  const cur = values.get(key);
  const r = validateModule(m, { ...get<Record<string, unknown>>(key), ...partial });
  if (!r.ok) throw new RpcError(`INVALID_CONFIG:${r.error}`.slice(0, 200));
  const json = JSON.stringify(r.value);
  const version = cur?.version ?? 0;
  const updated = version === 0
    ? await db.update('INSERT IGNORE INTO server_config (config_key, value, version, updated_by) VALUES (?, ?, 1, ?)', [key, json, accountId])
    : await db.update('UPDATE server_config SET value = ?, version = version + 1, updated_by = ?, updated_at = UTC_TIMESTAMP(3) WHERE config_key = ? AND version = ?', [json, accountId, key, version]);
  if (updated === 0) throw new RpcError('CONFLICT');
  await db.insert('INSERT INTO server_config_history (config_key, version, value, updated_by) VALUES (?, ?, ?, ?)', [key, version + 1, json, accountId]);
  values.set(key, { value: r.value, version: version + 1 });
  audit({ actorType: 'ADMIN', actorId: accountId, action: 'gestion.config.patch', targetType: 'CONFIG', targetId: key, details: { partial } });
  publish(m, r.value);
  return r.value;
}

export async function history(src: number, key: string) {
  const m = moduleByKey(key);
  if (!m) throw new RpcError('NOT_FOUND');
  canEdit(src, m);
  return db.query('SELECT version, updated_by, updated_at FROM server_config_history WHERE config_key = ? ORDER BY version DESC LIMIT 30', [key]);
}

// ── Application des variables de jeu au runtime ─────────────────────────────
onChange('gameplay', (v) => {
  runtime.money.startingCash = v.startingCash as number;
  runtime.money.startingBank = v.startingBank as number;
  runtime.money.giveCashMaxDistance = v.giveCashMaxDistance as number;
  runtime.crews.creationCost = v.crewCreationCost as number;
  GlobalState.set('fw:arrivalCinematic', v.arrivalCinematic === true, true);
});

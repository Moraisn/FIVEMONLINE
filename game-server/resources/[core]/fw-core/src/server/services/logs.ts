// Gestion → Logs (écran repris de Vision) : lecture de audit_logs, catégorisée comme dans Vision.
// Lecture seule, permission gestion.logs. STATUT : compilé, non exécuté avec un client.
import { db } from '../core/db.ts';
import * as staff from './staff.ts';

type Category = 'players' | 'economy' | 'inventory' | 'vehicles' | 'staff' | 'society' | 'illegal' | 'chat' | 'anticheat';
type Level = 'info' | 'warning' | 'error' | 'success';

const RULES: [RegExp, Category][] = [
  [/^(staff\.|gestion\.)/, 'staff'],
  [/^(inventory\.|clothes\.)/, 'inventory'],
  [/^vehicle\./, 'vehicles'],
  [/^crew\./, 'society'],
  [/^(robbery\.|mission\.|police\.)/, 'illegal'],
  [/^(bank\.|money\.|ledger\.|cash\.|p2p\.)/, 'economy'],
  [/^(rpc\.|security\.)/, 'anticheat'],
];
const WARN = /(ban|kick|warn|slay|clear|disable|freeze|violation)/;

const categoryOf = (action: string): Category => RULES.find(([re]) => re.test(action))?.[1] ?? 'players';

interface Row { id: number; at: string | Date; actor_type: string; actor_id: string | null; action: string; target_type: string | null; target_id: string | null; details: string | null }

export async function list(src: number) {
  staff.requirePerm(src, 'gestion.logs');
  const rows = await db.query<Row>('SELECT id, at, actor_type, actor_id, action, target_type, target_id, details FROM audit_logs ORDER BY id DESC LIMIT 500');
  // Noms des personnages (acteurs PLAYER) en une requête.
  const ids = [...new Set(rows.filter((r) => r.actor_type === 'PLAYER' && r.actor_id).map((r) => Number(r.actor_id)))].filter(Number.isInteger);
  const names = new Map<number, string>();
  if (ids.length) {
    const chars = await db.query<{ id: number; first_name: string; last_name: string }>(
      `SELECT id, first_name, last_name FROM characters WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
    for (const c of chars) names.set(c.id, `${c.first_name} ${c.last_name}`);
  }
  return rows.map((r) => {
    let details: Record<string, unknown> = {};
    try { details = r.details ? JSON.parse(r.details) : {}; } catch { /* JSON invalide : ignoré */ }
    const metadata: Record<string, string> = {};
    for (const [k, v] of Object.entries(details)) if (k !== 'slots') metadata[k] = typeof v === 'string' ? v : JSON.stringify(v);
    if (r.target_type) metadata.cible = `${r.target_type} ${r.target_id ?? ''}`.trim();
    const actorName = r.actor_type === 'PLAYER' ? names.get(Number(r.actor_id)) ?? `Personnage #${r.actor_id}`
      : r.actor_type === 'ADMIN' ? `Staff (compte #${r.actor_id})` : r.actor_type === 'SYSTEM' ? 'Système' : 'Service';
    const at = r.at instanceof Date ? r.at.toISOString() : `${String(r.at).replace(' ', 'T')}Z`;
    return {
      id: String(r.id), category: categoryOf(r.action), level: (WARN.test(r.action) ? 'warning' : 'info') as Level, timestamp: at,
      playerName: actorName, playerId: String(r.actor_id ?? ''), action: r.action,
      details: Object.entries(metadata).slice(0, 4).map(([k, v]) => `${k} : ${v}`).join(' · ').slice(0, 300), metadata,
    };
  });
}

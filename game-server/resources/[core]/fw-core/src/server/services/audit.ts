// Journal d'audit (ajout seul). Les écritures en échec ne bloquent jamais l'action métier, mais sont signalées.
import { db } from '../core/db.ts';
import { logger } from '../core/log.ts';

const log = logger('audit');

export interface AuditEntry {
  actorType: 'PLAYER' | 'ADMIN' | 'SYSTEM' | 'SERVICE';
  actorId?: string | number | null;
  action: string;
  targetType?: string;
  targetId?: string | number;
  details?: Record<string, unknown>;
}

export function audit(e: AuditEntry): void {
  db.query('INSERT INTO audit_logs (actor_type, actor_id, action, target_type, target_id, details) VALUES (?, ?, ?, ?, ?, ?)', [
    e.actorType,
    e.actorId == null ? null : String(e.actorId),
    e.action.slice(0, 64),
    e.targetType ?? null,
    e.targetId == null ? null : String(e.targetId),
    e.details ? JSON.stringify(e.details) : null,
  ]).catch((err) => log.error('audit write failed', { action: e.action, err: String(err) }));
}

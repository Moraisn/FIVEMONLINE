// Gestion du serveur depuis le menu (D-116) : ressources et redémarrage programmé.
// Pas de console libre. Ressources critiques protégées. Chaque action auditée.
// STATUT : compilé, non exécuté sur FXServer.
import { RpcError } from '../core/rpc.ts';
import { audit } from './audit.ts';
import * as staff from './staff.ts';

/** Ressources qu'on ne peut pas arrêter depuis le menu (le menu lui-même en dépend). */
const PROTECTED = new Set(['fw-core', 'oxmysql', 'fw-ui', 'fw-admin', 'fw-vui', 'sessionmanager', 'monitor', 'txAdmin']);

export function resources(src: number) {
  staff.requirePerm(src, 'gestion.resources');
  const out: { name: string; state: string; protected: boolean }[] = [];
  const n = GetNumResources();
  for (let i = 0; i < n; i++) {
    const name = GetResourceByFindIndex(i);
    if (!name || name === '_cfx_internal') continue;
    out.push({ name, state: GetResourceState(name), protected: PROTECTED.has(name) });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export function resourceAction(src: number, name: string, action: 'start' | 'stop' | 'restart') {
  const acc = staff.requirePerm(src, 'gestion.resources');
  const state = GetResourceState(name);
  if (state === 'missing' || state === 'unknown') throw new RpcError('NOT_FOUND');
  if (PROTECTED.has(name) && action !== 'start') throw new RpcError('PROTECTED_RESOURCE');
  audit({ actorType: 'ADMIN', actorId: acc, action: `gestion.resource.${action}`, targetType: 'RESOURCE', targetId: name, details: { previous: state } });
  if (action === 'start') StartResource(name);
  else if (action === 'stop') StopResource(name);
  else { StopResource(name); StartResource(name); }
  return { name, state: GetResourceState(name) };
}

let restartTimer: ReturnType<typeof setTimeout> | null = null;
const announceTimers: ReturnType<typeof setTimeout>[] = [];

/**
 * Redémarrage programmé : annonces à T-N, T-5, T-1 min puis arrêt du processus (`quit`).
 * Le redémarrage effectif dépend du superviseur (txAdmin relance FXServer). minutes = null : annule.
 */
export function scheduleRestart(src: number, minutes: number | null) {
  const acc = staff.requirePerm(src, 'gestion.restart');
  if (restartTimer) clearTimeout(restartTimer);
  announceTimers.splice(0).forEach(clearTimeout);
  restartTimer = null;
  audit({ actorType: 'ADMIN', actorId: acc, action: 'gestion.restart.schedule', details: { minutes } });
  if (minutes === null) {
    emitNet('fw:announce', -1, { message: 'Redémarrage du serveur annulé.', by: 'Serveur' });
    return { scheduled: false };
  }
  const say = (m: number) => emitNet('fw:announce', -1, { message: `Redémarrage du serveur dans ${m} minute${m > 1 ? 's' : ''}.`, by: 'Serveur' });
  say(minutes);
  for (const m of [5, 1]) if (m < minutes) announceTimers.push(setTimeout(() => say(m), (minutes - m) * 60_000));
  restartTimer = setTimeout(() => ExecuteCommand('quit "Redémarrage programmé"'), minutes * 60_000);
  return { scheduled: true, at: Date.now() + minutes * 60_000 };
}

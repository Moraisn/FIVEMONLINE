// Textes des notifications envoyées par le serveur (clés stables, voir ARCHITECTURE.md).
import { money } from './format';

type Fmt = (d: Record<string, unknown>) => { title: string; body?: string };

const FR: Record<string, Fmt> = {
  'inventory.received': (d) => ({ title: 'Objet reçu', body: `${Number(d.count ?? 1)} × ${String(d.label ?? '')}` }),
  'xp.gain': (d) => ({ title: `+${Number(d.xp ?? 0)} XP`, body: XP_REASON[String(d.reason ?? '')] ?? '' }),
  'level.up': (d) => ({ title: 'Niveau supérieur !', body: `Vous passez niveau ${Number(d.level ?? 0)}` }),
  'heist.prep': (d) => ({ title: 'Préparation terminée', body: `${String(d.label ?? '')} — ${Number(d.left ?? 0) > 0 ? `${d.left} restante(s)` : 'finale disponible au tableau'}` }),
  'heist.done': (d) => ({ title: 'Braquage réussi', body: `${String(d.label ?? '')} — tableau remis à zéro` }),
  'bank.error': (d) => ({ title: 'Banque', body: String(d.reason ?? '') }),
  'inventory.weapon': (d) => ({ title: 'Arme en main', body: String(d.label ?? '') }),
  'inventory.error': (d) => ({ title: 'Inventaire', body: INV_ERR[String(d.code ?? '')] ?? 'Action impossible' }),
  'bank.received': (d) => ({ title: 'Virement reçu', body: `${money(Number(d.amount))} crédités sur votre compte` }),
  'cash.received': (d) => ({ title: 'Argent liquide reçu', body: money(Number(d.amount)) }),
  'crew.invited': () => ({ title: 'Invitation de crew', body: 'Une invitation attend votre réponse' }),
  'crew.kicked': () => ({ title: 'Exclu du crew', body: 'Vos accès au patrimoine collectif ont été retirés' }),
  'crew.roleChanged': (d) => ({ title: 'Nouveau grade', body: String(d.role ?? '') }),
  'crew.nowFounder': () => ({ title: 'Vous dirigez désormais le crew' }),
  'staff.warned': (d) => ({ title: 'Avertissement du staff', body: String(d.reason ?? '') }),
  'robbery.started': (d) => ({ title: 'Braquage en cours', body: `${String(d.label ?? '')} — videz les caisses avant de partir` }),
  'robbery.loot': (d) => ({ title: 'Butin récupéré', body: money(Number(d.amount)) }),
  'robbery.done': () => ({ title: 'Braquage terminé', body: 'Tout a été vidé, disparaissez.' }),
  'robbery.error': (d) => ({ title: 'Braquage', body: String(d.reason ?? '') }),
  'robbery.aborted': () => ({ title: 'Braquage abandonné', body: 'Vous avez quitté les lieux.' }),
  'mission.briefing': (d) => ({ title: String(d.label ?? 'Mission'), body: String(d.text ?? '') }),
  'mission.step': (d) => ({ title: `Objectif ${Number(d.index)}/${Number(d.count)}`, body: String(d.label ?? '') }),
  'mission.success': (d) => ({ title: 'Mission réussie', body: `${money(Number(d.amount))}${Number(d.crew) > 0 ? ` · ${money(Number(d.crew))} pour le crew` : ''}` }),
  'mission.failed': (d) => ({ title: 'Mission échouée', body: String(d.reason ?? '') }),
  'mission.error': (d) => ({ title: 'Mission', body: String(d.reason ?? '') }),
  'vehicle.bought': (d) => ({ title: 'Véhicule acheté', body: `${String(d.label ?? '')} · plaque ${String(d.plate ?? '')} — disponible dans vos garages` }),
  'vehicle.out': (d) => ({ title: 'Véhicule sorti', body: String(d.label ?? '') }),
  'vehicle.stored': (d) => ({ title: 'Véhicule rangé', body: String(d.garage ?? '') }),
  'vehicle.lock': (d) => ({ title: d.locked ? 'Véhicule verrouillé' : 'Véhicule déverrouillé' }),
  'vehicle.error': (d) => ({ title: 'Véhicule', body: String(d.reason ?? '') }),
  'boot.failed': (d) => ({ title: 'Chargement du personnage impossible', body: `Reconnectez-vous. Si le problème continue, signalez-le au staff (code : ${String(d.reason ?? '')}).` }),
  'creator.failed': (d) => ({ title: 'Création impossible', body: String(d.reason ?? '') }),
};

const XP_REASON: Record<string, string> = { mission: 'Mission réussie', 'heist.prep': 'Préparation de braquage', 'heist.finale': 'Gros braquage', robbery: 'Braquage de magasin' };

const INV_ERR: Record<string, string> = {
  TOO_HEAVY: 'Trop lourd', NO_SPACE: "Plus de place", NOT_ENOUGH: 'Quantité insuffisante', NOT_FOUND: 'Objet introuvable',
  TOO_FAR: 'Trop loin', TARGET_OFFLINE: 'Personne à proximité', NO_WEAPON: 'Aucune arme en main', NOT_USABLE: "Cet objet ne s'utilise pas",
  ITEM_DISABLED: 'Objet désactivé', UNEQUIP_FIRST: "Rangez d'abord l'arme", CONFLICT_RETRY: 'Réessayez', RATE_LIMITED: 'Doucement…',
  NOT_SUPPORTED: 'Pas encore disponible', INVALID_POSITION: 'Case invalide',
};

export function describe(key: string, data: Record<string, unknown>): { title: string; body?: string } {
  return FR[key]?.(data) ?? { title: key };
}

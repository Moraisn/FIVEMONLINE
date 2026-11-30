// Commandes « / » du staff (reprises de Vision, adaptées). Exécutées côté serveur : la permission est vérifiée
// ici (jamais sur le client), chaque action est auditée par le service appelé. Les erreurs reviennent en notification.
// Commandes purement locales (noclip, tpm, coords, id) : fw-admin/client/commands.lua (permission revérifiée à l'usage).
// STATUT : compilé, non exécuté avec un client.
import { RpcError } from '../core/rpc.ts';
import { logger } from '../core/log.ts';
import * as staff from './staff.ts';
import * as tools from './staffTools.ts';
import * as sessions from './sessions.ts';
import * as jail from './jail.ts';
import * as heists from './heists.ts';
import * as surveillance from './surveillance.ts';
import type { StaffPermission } from '@domain/staff/permissions.ts';

const log = logger('staff-cmd');

const reply = (src: number, ok: boolean, text: string) =>
  emitNet('fw:staff:reply', src, { ok, text });

const ERRORS: Record<string, string> = {
  NO_PERMISSION: 'Permission insuffisante.', TARGET_OFFLINE: 'Joueur introuvable.', TARGET_PROTECTED: 'Grade égal ou supérieur au vôtre.',
  NO_CHARACTER: 'Ce joueur n’a pas de personnage chargé.', UNKNOWN_ITEM: 'Item inconnu.', SPAWN_FAILED: 'Modèle invalide ou création impossible.',
  INVALID_WEATHER: 'Météo inconnue.', NOT_JAILED: 'Ce joueur n’est pas en prison.', NOT_FOUND: 'Aucune position enregistrée.', TOO_HEAVY: 'Inventaire trop lourd.',
};

interface Cmd { perm: StaffPermission; usage: string; help: string; run: (src: number, args: string[]) => Promise<string> | string }

const int = (v: string | undefined) => { const n = Number(v); return Number.isInteger(n) ? n : NaN; };
const num = (v: string | undefined) => Number(String(v ?? '').replace(',', '.'));
/** Cible : identifiant serveur ou « me ». */
function who(src: number, v: string | undefined): number {
  if (v === undefined || v === 'me') return src;
  const n = int(v);
  if (!Number.isInteger(n) || !sessions.get(n)) throw new RpcError('TARGET_OFFLINE');
  return n;
}

const COMMANDS: Record<string, Cmd> = {
  surveillance: { perm: 'tools.heistbypass', usage: '/surveillance <id joueur|me> [valeur 0-1000]', help: 'Voir / régler la surveillance policière (tests)', run: async (src, a) => {
    const t = who(src, a[0]);
    const c = sessions.characterOf(t);
    if (!c) throw new RpcError('NO_CHARACTER');
    if (a[1] !== undefined) {
      const v = Math.max(0, Math.min(1000, int(a[1])));
      if (!Number.isInteger(v)) return 'Valeur 0 à 1000.';
      await surveillance.add('PLAYER', c, v - (await surveillance.heatOf('PLAYER', c)).heat, 'staff');
    }
    const h = await surveillance.heatOf('PLAYER', c);
    return `Surveillance : ${h.heat}/1000 (${h.label}).`;
  } },
  descente: { perm: 'tools.heistbypass', usage: '/descente <numéro de propriété>', help: 'Déclencher une descente de police sur un bien (tests)', run: async (_src, a) => {
    const id = int(a[0]);
    if (!Number.isInteger(id) || id <= 0) return 'Utilisation : /descente <numéro de la propriété> — visible dans F10 → Joueurs → (joueur) → Propriétés, et affiché au joueur devant sa porte.';
    const r = await surveillance.startRaid(id, 'staff');
    if (!r) return `Aucune propriété n° ${id}. Le numéro est celui de la propriété du joueur (F10 → Joueurs → Propriétés), pas celui du catalogue.`;
    return r.status === 'started' ? `Descente lancée sur « ${r.label} » (n° ${id}) : les policiers arrivent, les défenseurs ont le temps réglé dans la Gestion.`
      : r.status === 'active' ? `Une descente est déjà en cours sur « ${r.label} ».`
      : `Descente sur « ${r.label} » reportée : ni le propriétaire ni son crew ne sont connectés.`;
  } },
  braquagesolo: { perm: 'tools.heistbypass', usage: '/braquagesolo', help: 'Gros braquages : seul, sans niveau ni recharge (tests)', run: (src) =>
    heists.toggleBypass(src) ? 'Mode test des braquages ACTIVÉ : joueurs minimum, niveau et recharge ignorés pour vous.' : 'Mode test des braquages désactivé.' },
  car: { perm: 'vehicles.spawn', usage: '/car <modèle>', help: 'Véhicule temporaire', run: async (src, a) => {
    if (!a[0] || !/^[a-z0-9_]{2,30}$/i.test(a[0])) return 'Utilisation : /car <modèle>';
    await tools.spawnCar(src, a[0].toLowerCase()); return `Véhicule ${a[0]} créé.`;
  } },
  dv: { perm: 'vehicles.delete', usage: '/dv [rayon]', help: 'Supprimer le véhicule occupé ou ceux autour', run: (src, a) => {
    const r = Math.min(50, Math.max(1, num(a[0]) || 5));
    return `${tools.deleteVehicles(src, r).deleted} véhicule(s) supprimé(s).`;
  } },
  repair: { perm: 'vehicles.spawn', usage: '/repair', help: 'Réparer le véhicule', run: (src) => { tools.repair(src); return 'Véhicule réparé.'; } },
  tp: { perm: 'players.teleport', usage: '/tp <x> <y> <z>', help: 'Se téléporter', run: (src, a) => {
    const [x, y, z] = [num(a[0]), num(a[1]), num(a[2])];
    if (![x, y, z].every(Number.isFinite)) return 'Utilisation : /tp <x> <y> <z>';
    tools.teleportTo(src, x, y, z); return 'Téléporté.';
  } },
  goto: { perm: 'players.teleport', usage: '/goto <id>', help: 'Aller au joueur', run: (src, a) => { staff.goto(src, who(src, a[0])); return 'Téléporté au joueur.'; } },
  bring: { perm: 'players.teleport', usage: '/bring <id>', help: 'Ramener le joueur', run: (src, a) => { staff.bring(src, who(src, a[0])); return 'Joueur ramené.'; } },
  return: { perm: 'players.teleport', usage: '/return <id>', help: 'Renvoyer le joueur à sa position d’avant', run: (src, a) => { tools.returnPlayer(src, who(src, a[0])); return 'Joueur renvoyé.'; } },
  heal: { perm: 'players.heal', usage: '/heal [id]', help: 'Soigner', run: (src, a) => { staff.heal(src, who(src, a[0])); return 'Soigné.'; } },
  revive: { perm: 'players.heal', usage: '/revive [id]', help: 'Réanimer', run: (src, a) => { staff.heal(src, who(src, a[0])); return 'Réanimé.'; } },
  kill: { perm: 'players.slay', usage: '/kill <id>', help: 'Tuer le joueur', run: (src, a) => { tools.slay(src, who(src, a[0])); return 'Fait.'; } },
  freeze: { perm: 'players.freeze', usage: '/freeze <id>', help: 'Geler', run: (src, a) => { staff.freeze(src, who(src, a[0]), true); return 'Joueur gelé.'; } },
  unfreeze: { perm: 'players.freeze', usage: '/unfreeze <id>', help: 'Dégeler', run: (src, a) => { staff.freeze(src, who(src, a[0]), false); return 'Joueur dégelé.'; } },
  spectate: { perm: 'players.spectate', usage: '/spectate <id>', help: 'Regarder un joueur', run: (src, a) => {
    const t = who(src, a[0]); const r = staff.spectate(src, t); emitNet('fw:staff:spectate', src, { target: t, ...r }); return 'Spectate lancé.';
  } },
  kick: { perm: 'players.kick', usage: '/kick <id> <raison>', help: 'Expulser', run: async (src, a) => {
    const reason = a.slice(1).join(' ');
    if (reason.length < 3) return 'Utilisation : /kick <id> <raison>';
    await staff.kick(src, who(src, a[0]), reason); return 'Joueur expulsé.';
  } },
  warn: { perm: 'sanctions.warn', usage: '/warn <id> <raison>', help: 'Avertir', run: async (src, a) => {
    const reason = a.slice(1).join(' ');
    if (reason.length < 3) return 'Utilisation : /warn <id> <raison>';
    await staff.warn(src, who(src, a[0]), reason); return 'Avertissement enregistré.';
  } },
  msg: { perm: 'players.message', usage: '/msg <id> <message>', help: 'Message privé', run: (src, a) => {
    const text = a.slice(1).join(' ');
    if (text.length < 2) return 'Utilisation : /msg <id> <message>';
    tools.message(src, who(src, a[0]), text.slice(0, 300)); return 'Message envoyé.';
  } },
  jail: { perm: 'players.jail', usage: '/jail <id> <minutes> <raison>', help: 'Mettre en prison', run: async (src, a) => {
    const minutes = int(a[1]); const reason = a.slice(2).join(' ');
    if (!(minutes >= 1 && minutes <= 600) || reason.length < 3) return 'Utilisation : /jail <id> <minutes> <raison>';
    await jail.staffJail(src, who(src, a[0]), minutes, reason); return `Joueur en prison pour ${minutes} min.`;
  } },
  unjail: { perm: 'players.jail', usage: '/unjail <id>', help: 'Libérer de prison', run: async (src, a) => { await jail.staffUnjail(src, who(src, a[0])); return 'Joueur libéré.'; } },
  giveitem: { perm: 'items.give', usage: '/giveitem <id> <item> [quantité]', help: 'Donner un item', run: async (src, a) => {
    const t = who(src, a[0]); const count = Math.min(1000, Math.max(1, int(a[2]) || 1));
    if (!a[1]) return 'Utilisation : /giveitem <id> <item> [quantité]';
    const c = sessions.get(t)?.characterId; if (!c) throw new RpcError('NO_CHARACTER');
    await tools.giveItemTo(src, c, a[1], count); return `${count} × ${a[1]} donné(s).`;
  } },
  clearinventory: { perm: 'players.inventory', usage: '/clearinventory <id>', help: 'Vider l’inventaire (contenu gardé dans les logs)', run: async (src, a) => {
    const t = who(src, a[0]); staff.target(src, t);
    const c = sessions.get(t)?.characterId; if (!c) throw new RpcError('NO_CHARACTER');
    return `Inventaire vidé (${(await tools.clearInventory(src, c)).removed} cases).`;
  } },
  givemoney: { perm: 'money.give', usage: '/givemoney <id> <cash|bank> <montant>', help: 'Créditer / débiter', run: async (src, a) => {
    const account = a[1] === 'bank' ? 'bank' : a[1] === 'cash' ? 'cash' : null; const amount = int(a[2]);
    if (!account || !Number.isInteger(amount) || amount === 0) return 'Utilisation : /givemoney <id> <cash|bank> <montant>';
    await staff.adjustMoney(src, who(src, a[0]), account, amount, `cmd:${src}:${Date.now()}`); return `Ajustement de ${amount} $ (${account}).`;
  } },
  announce: { perm: 'announce', usage: '/announce <message>', help: 'Annonce serveur', run: (src, a) => {
    const m = a.join(' '); if (m.length < 3) return 'Utilisation : /announce <message>';
    staff.announce(src, m.slice(0, 300)); return 'Annonce envoyée.';
  } },
  weather: { perm: 'world.control', usage: '/weather <type>', help: 'Météo (EXTRASUNNY, CLEAR, RAIN, THUNDER, FOGGY, SNOW…)', run: async (src, a) => {
    if (!a[0]) return 'Utilisation : /weather <type>';
    await tools.setWeather(src, a[0]); return `Météo : ${a[0].toUpperCase()}.`;
  } },
  time: { perm: 'world.control', usage: '/time <heure> [minute]', help: 'Heure du jeu', run: async (src, a) => {
    const h = int(a[0]); const m = a[1] === undefined ? 0 : int(a[1]);
    if (!(h >= 0 && h <= 23) || !(m >= 0 && m <= 59)) return 'Utilisation : /time <0-23> [0-59]';
    await tools.setTime(src, h, m); return `Heure : ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}.`;
  } },
  freezetime: { perm: 'world.control', usage: '/freezetime', help: 'Figer / reprendre l’heure', run: async (src) => (await tools.toggleWorld(src, 'freezeTime')).freezeTime ? 'Heure figée.' : 'Heure reprise.' },
  blackout: { perm: 'world.control', usage: '/blackout', help: 'Coupure de courant', run: async (src) => (await tools.toggleWorld(src, 'blackout')).blackout ? 'Black-out activé.' : 'Black-out désactivé.' },
};

/** Liste des commandes autorisées pour un staff (aide /staffhelp et suggestions du chat). */
export function available(src: number) {
  return Object.entries(COMMANDS).filter(([, c]) => staff.has(src, c.perm)).map(([name, c]) => ({ name, usage: c.usage, help: c.help }));
}

export function register() {
  for (const [name, c] of Object.entries(COMMANDS)) {
    RegisterCommand(name, (src, args) => {
      if (!src) return; // console serveur : non pris en charge
      if (!staff.has(src, c.perm)) return reply(src, false, ERRORS.NO_PERMISSION);
      Promise.resolve()
        .then(() => c.run(src, args))
        .then((text) => reply(src, true, text))
        .catch((e) => {
          const code = e instanceof RpcError ? e.code : 'INTERNAL_ERROR';
          if (!(e instanceof RpcError)) log.error('command failed', { name, err: String(e) });
          reply(src, false, ERRORS[code] ?? `Erreur : ${code}`);
        });
    }, false);
  }
  log.info('staff commands registered', { count: Object.keys(COMMANDS).length });
}

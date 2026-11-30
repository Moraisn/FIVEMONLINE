// Mort et hôpital (D-012, GAME_DESIGN §7). La mort est constatée par le SERVEUR (vie du ped = 0, OneSync),
// jamais déclarée par le client. Réapparition après le délai : frais médicaux au registre (liquide puis banque,
// clé d'idempotence par mort), téléportation serveur à l'hôpital le plus proche, protection temporaire.
// La perte des marchandises de mission est gérée par missions.ts (même constat de mort).
// STATUT : compilé, non exécuté avec un client.
import { RpcError } from '../core/rpc.ts';
import { logger } from '../core/log.ts';
import * as sessions from './sessions.ts';
import * as cfg from './config.ts';
import * as money from './money.ts';
import { audit } from './audit.ts';
import * as properties from './properties.ts';
import * as police from './police.ts';
import * as jail from './jail.ts';
import { medicalFee, nearestHospital, respawnRemaining, splitPayment, type Hospital } from '@domain/character/death.ts';

const log = logger('death');
interface Dead { characterId: number; at: number; seq: number }
const dead = new Map<number, Dead>(); // src → mort en cours
let seq = Date.now() % 1_000_000;

type Medical = { respawnSeconds: number; feeBase: number; feeCashPercent: number; feeCap: number; protectionSeconds: number; hospitals: Hospital[] };
const settings = () => cfg.get<Medical>('medical');

export function isDead(src: number) { return dead.has(src); }

function announce(src: number, d: Dead) {
  const s = settings();
  emitNet('fw:death:state', src, { dead: true, timer: respawnRemaining(d.at, Date.now(), s.respawnSeconds), id: src });
}

/** Constat périodique (1 s) : vie à 0 → mort enregistrée ; vie revenue sans réapparition (soin staff) → effacée. */
export function start() {
  setInterval(() => {
    for (const s of sessions.all()) {
      if (!s.characterId) continue;
      const ped = GetPlayerPed(String(s.src));
      if (!ped) continue;
      const hp = GetEntityHealth(ped);
      const d = dead.get(s.src);
      if (!d && hp <= 0) {
        const nd = { characterId: s.characterId, at: Date.now(), seq: seq++ };
        dead.set(s.src, nd);
        audit({ actorType: 'SYSTEM', action: 'player.death', targetType: 'CHARACTER', targetId: s.characterId, details: { seq: nd.seq } });
        announce(s.src, nd);
      } else if (d && hp > 100 && Date.now() - d.at > 3000) {
        // Réanimé autrement (soin staff) : pas de frais, pas de téléportation.
        dead.delete(s.src);
        emitNet('fw:death:state', s.src, { dead: false });
      }
    }
  }, 1000);
}

/** Le joueur demande à réapparaître : délai vérifié, frais encaissés, téléportation à l'hôpital le plus proche. */
export async function respawn(src: number, characterId: number) {
  const d = dead.get(src);
  if (!d || d.characterId !== characterId) throw new RpcError('NOT_DEAD');
  const s = settings();
  if (respawnRemaining(d.at, Date.now(), s.respawnSeconds) > 0) throw new RpcError('TOO_EARLY');
  dead.delete(src);

  // Tué par la police pendant une recherche (D-128) : prison (peine + amende de la Gestion), pas d'hôpital ni de frais.
  const down = police.consumeDown(src);
  if (down?.byPolice && jail.prisonEnabled()) {
    const p = jail.insidePoint();
    emitNet('fw:death:state', src, { dead: false });
    emitNet('fw:death:respawn', src, { x: p.x, y: p.y, z: p.z, w: p.w ?? 0, protection: 0, fee: 0, hospital: 'Prison' });
    const r = await jail.arrestAfterDeath(src, characterId, down.level);
    audit({ actorType: 'SYSTEM', action: 'player.respawn', targetType: 'CHARACTER', targetId: characterId, details: { prison: true, level: down.level, fine: r.fine } });
    return { ok: true, fee: 0, prison: true };
  }

  const bal = await money.balances(characterId);
  const fee = medicalFee(bal.cash, s);
  const pay = splitPayment(fee, bal.cash, bal.bank);
  const key = `death:${characterId}:${d.seq}`;
  try {
    if (pay.cash > 0) await money.charge(characterId, 'cash', pay.cash, 'medical.fee', `${key}:cash`, 'fw-core:death');
    if (pay.bank > 0) await money.charge(characterId, 'bank', pay.bank, 'medical.fee', `${key}:bank`, 'fw-core:death');
  } catch (e) {
    log.warn('medical fee failed', { characterId, err: String(e) }); // la réapparition n'est jamais bloquée par le paiement
  }

  if (properties.insideOf(src)) properties.exit(src, true); // sortir de l'intérieur instancié
  const pos = sessions.serverPosition(src) ?? { x: 0, y: 0, z: 0, heading: 0 };
  const h = nearestHospital(pos, s.hospitals);
  const p = h?.position ?? { x: 298.6, y: -584.5, z: 43.3, w: 70 };
  SetEntityCoords(GetPlayerPed(String(src)), p.x, p.y, p.z, false, false, false, false);
  audit({ actorType: 'SYSTEM', action: 'player.respawn', targetType: 'CHARACTER', targetId: characterId, details: { hospital: h?.id, fee, paid: pay.cash + pay.bank } });
  emitNet('fw:death:state', src, { dead: false });
  emitNet('fw:death:respawn', src, { x: p.x, y: p.y, z: p.z, w: p.w ?? 0, protection: s.protectionSeconds, fee: pay.cash + pay.bank, hospital: h?.label ?? 'Hôpital' });
  return { ok: true, fee: pay.cash + pay.bank };
}

/** État courant (reconnexion de l'interface). */
export function state(src: number) {
  const d = dead.get(src);
  return d ? { dead: true, timer: respawnRemaining(d.at, Date.now(), settings().respawnSeconds) } : { dead: false, timer: 0 };
}

export function forget(src: number) { dead.delete(src); }

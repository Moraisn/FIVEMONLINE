// Progression (XP / niveaux) des personnages et des crews. Gains décidés par le serveur à la fin des activités
// (missions et gros braquages via missions.onFinish, braquages de magasins via robbery.ts). L'XP est écrite en base
// par incrément atomique ; le niveau est recalculé avec la courbe de la Gestion. Montée de niveau du crew : prime
// versée à la banque du crew (registre, clé par crew et niveau → jamais deux fois) et écran de Vision aux membres.
// STATUT : compilé, non exécuté avec un client.
import { db } from '../core/db.ts';
import { logger } from '../core/log.ts';
import * as sessions from './sessions.ts';
import * as cfg from './config.ts';
import * as money from './money.ts';
import * as missions from './missions.ts';
import { audit } from './audit.ts';
import { crewShare, levelFromXp, missionXp, progressOf, type Curve, type XpRules } from '@domain/character/progression.ts';
import { heistsOfMission, isFinale, normalizeHeist } from '@domain/missions/heists.ts';

const log = logger('progression');
type S = XpRules & { enabled: boolean; xpMission: number; xpPerThousand: number; xpHeistPrep: number; xpHeistFinale: number; xpRobbery: number;
  playerBase: number; playerGrowth: number; playerMaxLevel: number; crewBase: number; crewGrowth: number; crewMaxLevel: number; crewLevelReward: number };

function settings() {
  const s = cfg.get<S>('progression');
  const rules: XpRules = { mission: s.xpMission, perThousand: s.xpPerThousand, heistPrep: s.xpHeistPrep, heistFinale: s.xpHeistFinale, robbery: s.xpRobbery, crewSharePercent: s.crewSharePercent };
  const player: Curve = { base: s.playerBase, growth: s.playerGrowth, maxLevel: s.playerMaxLevel };
  const crew: Curve = { base: s.crewBase, growth: s.crewGrowth, maxLevel: s.crewMaxLevel };
  return { s, rules, player, crew };
}

export function crewCurve() { return settings().crew; }
export function playerCurve() { return settings().player; }

/** Niveau actuel d'un personnage (lu en base). */
export async function levelOf(characterId: number): Promise<number> {
  const r = await db.single<{ xp: number }>('SELECT xp FROM characters WHERE id = ?', [characterId]);
  return levelFromXp(Number(r?.xp ?? 0), settings().player);
}

/** Diffuse la progression du personnage (state bag répliqué : HUD, menus). */
export async function publish(characterId: number) {
  const src = sessions.srcOf(characterId);
  if (src === null) return;
  const r = await db.single<{ xp: number }>('SELECT xp FROM characters WHERE id = ?', [characterId]);
  const p = progressOf(Number(r?.xp ?? 0), settings().player);
  Player(src).state.set('fw:progress', { level: p.level, xp: Number(r?.xp ?? 0), current: p.current, needed: p.needed, percent: p.percent }, true);
}

/** Ajoute de l'XP à un personnage (et sa part à son crew). */
export async function grant(characterId: number, xp: number, reason: string) {
  const { s, rules, player } = settings();
  if (!s.enabled || xp <= 0) return;
  const before = await db.single<{ xp: number }>('SELECT xp FROM characters WHERE id = ?', [characterId]);
  if (!before) return;
  await db.update('UPDATE characters SET xp = xp + ? WHERE id = ?', [xp, characterId]);
  const oldLevel = levelFromXp(Number(before.xp), player);
  const newXp = Number(before.xp) + xp;
  const newLevel = levelFromXp(newXp, player);
  if (newLevel !== oldLevel) await db.update('UPDATE characters SET level = ? WHERE id = ?', [newLevel, characterId]);
  const src = sessions.srcOf(characterId);
  if (src !== null) {
    emitNet('fw:notify', src, { kind: 'crew', key: 'xp.gain', xp, reason });
    if (newLevel > oldLevel) emitNet('fw:notify', src, { kind: 'money', key: 'level.up', level: newLevel });
  }
  await publish(characterId);
  if (newLevel > oldLevel) audit({ actorType: 'SYSTEM', action: 'progression.level', targetType: 'CHARACTER', targetId: characterId, details: { from: oldLevel, to: newLevel } });

  const cm = await db.single<{ crew_id: number }>('SELECT crew_id FROM crew_members WHERE character_id = ?', [characterId]);
  const share = crewShare(xp, rules);
  if (cm && share > 0) await grantCrew(Number(cm.crew_id), share);
}

async function grantCrew(crewId: number, xp: number) {
  const { s, crew } = settings();
  const before = await db.single<{ xp: number; name: string; tag: string }>("SELECT xp, name, tag FROM crews WHERE id = ? AND status = 'active'", [crewId]);
  if (!before) return;
  await db.update('UPDATE crews SET xp = xp + ? WHERE id = ?', [xp, crewId]);
  const oldLevel = levelFromXp(Number(before.xp), crew);
  const newLevel = levelFromXp(Number(before.xp) + xp, crew);
  if (newLevel <= oldLevel) return;
  await db.update('UPDATE crews SET level = ? WHERE id = ?', [newLevel, crewId]);
  const rewards: { kind: string; label: string; value: string }[] = [];
  for (let l = oldLevel + 1; l <= newLevel; l++) {
    const amount = s.crewLevelReward * l;
    if (amount <= 0) continue;
    const r = await money.rewardCrew(crewId, amount, 'crew.level', `crew.level:${crewId}:${l}`, 'fw-core:progression');
    if (r.ok) rewards.push({ kind: 'money', label: 'Banque du crew', value: `${amount.toLocaleString('fr-FR')} $` });
    else log.error('crew level reward failed', { crewId, level: l });
  }
  rewards.push({ kind: 'xp', label: 'Niveau', value: `Niveau ${newLevel}` });
  audit({ actorType: 'SYSTEM', action: 'progression.crewLevel', targetType: 'crew', targetId: crewId, details: { from: oldLevel, to: newLevel } });
  const members = await db.query<{ character_id: number }>('SELECT character_id FROM crew_members WHERE crew_id = ?', [crewId]);
  for (const m of members) {
    const src = sessions.srcOf(Number(m.character_id));
    if (src !== null) emitNet('fw:progression:crewLevel', src, { crewLabel: `${before.name} [${before.tag}]`, crewType: 'crew', rankKey: String(newLevel), rankLabel: `Niveau ${newLevel}`, rewards });
  }
}

/** Branchements : fin de mission (missions et gros braquages). */
export function start() {
  missions.onFinish(async (run, status) => {
    if (status !== 'success') return;
    const { rules, s } = settings();
    if (!s.enabled) return;
    const def = (cfg.get<{ list: { id: string; reward: number }[] }>('missions').list ?? []).find((m) => m.id === run.missionId);
    const hs = heistsOfMission((cfg.get<{ list: Parameters<typeof normalizeHeist>[0][] }>('heists').list ?? []).map(normalizeHeist), run.missionId);
    const kind = hs.some((h) => isFinale(h, run.missionId)) ? 'finale' : hs.length > 0 ? 'prep' : 'mission';
    const xp = missionXp(def?.reward ?? 0, kind, rules);
    for (const c of run.participants) await grant(c, xp, kind === 'mission' ? 'mission' : kind === 'prep' ? 'heist.prep' : 'heist.finale');
  });
}

export function robberyDone(characterId: number) {
  const { rules } = settings();
  return grant(characterId, rules.robbery, 'robbery');
}

// Ordinateurs de missions dans les biens (D-121) : appartement / maison / planque, bunker, salle d'arcade.
// Liste des missions de l'ordinateur du bien où l'on se trouve (module Missions, champ « Lancement »),
// recharge restante, lancement (le groupe présent ressort devant la porte, puis la mission démarre).
// STATUT : compilé, non exécuté avec un client.
import { db } from '../core/db.ts';
import { RpcError } from '../core/rpc.ts';
import * as cfg from './config.ts';
import * as properties from './properties.ts';
import * as missions from './missions.ts';
import * as sessions from './sessions.ts';
import { audit } from './audit.ts';
import { boardOfProperty, type MissionDef } from '@domain/missions/missions.ts';

const BOARD_LABEL = { apartment: 'Ordinateur', bunker: 'Ordinateur du bunker', arcade: 'Borne de la salle d’arcade' } as const;

function requireBoard(src: number) {
  const i = properties.insideOf(src);
  const board = i?.def ? boardOfProperty(i.def.type) : null;
  if (!i || !board) throw new RpcError('NO_BOARD');
  return { inside: i, board };
}

const listFor = (board: string) => (cfg.get<{ list: MissionDef[] }>('missions').list ?? [])
  .filter((m) => m.enabled && !m.heistOnly && (m.board ?? 'contact') === board);

export async function view(src: number, characterId: number, now: number) {
  const { inside, board } = requireBoard(src);
  const out = [];
  for (const m of listFor(board)) {
    const last = await db.single<{ ended_at: string | Date }>(
      'SELECT ended_at FROM mission_runs WHERE leader_character = ? AND mission_id = ? AND ended_at IS NOT NULL ORDER BY ended_at DESC LIMIT 1', [characterId, m.id]);
    const ended = last ? (last.ended_at instanceof Date ? last.ended_at.getTime() : Date.parse(`${String(last.ended_at).replace(' ', 'T')}Z`)) : 0;
    const cooldown = Math.max(0, Math.ceil((ended + m.cooldownMinutes * 60_000 - now) / 1000));
    out.push({
      id: m.id, label: m.label, description: m.description, reward: m.reward, maxPlayers: m.maxPlayers, timeLimitMinutes: m.timeLimitMinutes,
      cooldownSeconds: cooldown, hostile: m.steps.some((s) => s.type === 'eliminate'),
      wanted: Math.max(0, ...m.steps.map((s) => s.wantedLevel ?? 0)), steps: m.steps.length,
    });
  }
  return { board, title: BOARD_LABEL[board], property: inside.def?.label ?? '', missions: out,
    players: missions.countNearbyCrew(src, sessions.get(src)?.crewId ?? null) };
}

export async function launch(src: number, characterId: number, missionId: string, now: number) {
  const { inside, board } = requireBoard(src);
  if (!listFor(board).some((m) => m.id === missionId)) throw new RpcError('NOT_FOUND');
  for (const o of properties.occupants(inside.ownedId)) properties.exit(o, true);
  const r = await missions.startMission(src, characterId, missionId, now, true);
  audit({ actorType: 'PLAYER', actorId: characterId, action: 'mission.board.launch', targetType: 'MISSION_RUN', targetId: r.runId, details: { missionId, board } });
  return r;
}

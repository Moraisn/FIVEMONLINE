// Moteur de braquage (logique pure, sans IO). Lieux définis dans la Gestion (module « robberies »).
// Déroulé : menacer le PNJ → braquage actif → vider caisses / coffre (présence + durée vérifiées) → butin.
// Le butin total est tiré AU DÉMARRAGE (serveur) puis réparti : 60 % caisses, 40 % coffre (100 % caisses sans coffre).
// Le serveur fournit l'heure, les positions (OneSync) et le tirage aléatoire : le client ne décide de rien.

export interface Vec3 { x: number; y: number; z: number; w?: number }

export interface RobberySite {
  id: string;
  label: string;
  type: string;
  enabled: boolean;
  clerk: Vec3;
  registers: Vec3[];
  safe: Vec3 | null;
  rewardMin: number;
  rewardMax: number;
  durationSeconds: number;   // durée pour vider UN point (caisse ou coffre)
  cooldownMinutes: number;
  wantedLevel: number;
  minPlayers: number;
}

export const RULES = {
  startDistance: 10,      // m du PNJ pour le menacer
  lootDistance: 2.0,      // m d'une caisse / du coffre
  areaRadius: 40,         // au-delà, le braquage est abandonné
  maxDurationMs: 10 * 60_000, // braquage abandonné s'il n'est pas terminé à temps
  safeShare: 0.4,
} as const;

export interface LootPoint { kind: 'register' | 'safe'; pos: Vec3; reward: number; looted: boolean }

export interface RobberyRun {
  runId: string;
  siteId: string;
  leader: number;              // identifiant de personnage
  startedAt: number;
  total: number;
  points: LootPoint[];
  looting: { point: number; by: number; since: number } | null;
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = <T>(error: string): Result<T> => ({ ok: false, error });

export function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/** Répartition entière du butin (le reste va au dernier point, aucun dollar perdu ni créé). */
export function splitReward(total: number, registers: number, hasSafe: boolean): { registers: number[]; safe: number } {
  if (!Number.isSafeInteger(total) || total < 0) throw new Error('INVALID_TOTAL');
  const safe = hasSafe ? (registers === 0 ? total : Math.floor(total * RULES.safeShare)) : 0;
  const pool = total - safe;
  if (registers === 0) return { registers: [], safe };
  const each = Math.floor(pool / registers);
  const out = Array.from({ length: registers }, () => each);
  out[registers - 1] += pool - each * registers;
  return { registers: out, safe };
}

/** Tirage du butin total dans [min, max] (rng ∈ [0, 1) fourni par le serveur). */
export function rollReward(site: Pick<RobberySite, 'rewardMin' | 'rewardMax'>, rng: number): number {
  const r = Math.min(Math.max(rng, 0), 0.999_999_999);
  return site.rewardMin + Math.floor(r * (site.rewardMax - site.rewardMin + 1));
}

export interface StartContext {
  site: RobberySite;
  actorCharacterId: number;
  actorPos: Vec3;
  playersNearby: number;          // joueurs dans areaRadius (acteur compris)
  activeRun: RobberyRun | null;   // braquage déjà en cours sur ce lieu
  cooldownUntil: number;
  now: number;
  rng: number;
  runId: string;
}

export function start(c: StartContext): Result<RobberyRun> {
  const s = c.site;
  if (!s.enabled) return fail('SITE_DISABLED');
  if (c.activeRun) return fail('ALREADY_ACTIVE');
  if (c.now < c.cooldownUntil) return fail('ON_COOLDOWN');
  if (distance(c.actorPos, s.clerk) > RULES.startDistance) return fail('TOO_FAR');
  if (c.playersNearby < s.minPlayers) return fail('NOT_ENOUGH_PLAYERS');
  if (s.registers.length === 0 && !s.safe) return fail('NOTHING_TO_LOOT');
  const total = rollReward(s, c.rng);
  const split = splitReward(total, s.registers.length, !!s.safe);
  const points: LootPoint[] = s.registers.map((pos, i) => ({ kind: 'register', pos, reward: split.registers[i], looted: false }));
  if (s.safe) points.push({ kind: 'safe', pos: s.safe, reward: split.safe, looted: false });
  return { ok: true, value: { runId: c.runId, siteId: s.id, leader: c.actorCharacterId, startedAt: c.now, total, points, looting: null } };
}

/** Début de fouille d'un point : présence vérifiée, un seul point à la fois par braquage. */
export function beginLoot(run: RobberyRun, point: number, by: number, pos: Vec3, now: number): Result<RobberyRun> {
  const p = run.points[point];
  if (!p) return fail('UNKNOWN_POINT');
  if (p.looted) return fail('ALREADY_LOOTED');
  if (run.looting && run.looting.by !== by) return fail('BUSY');
  if (distance(pos, p.pos) > RULES.lootDistance) return fail('TOO_FAR');
  return { ok: true, value: { ...run, looting: { point, by, since: now } } };
}

/** Fin de fouille : même personne, même point, toujours sur place, durée écoulée → part du butin. */
export function finishLoot(run: RobberyRun, site: RobberySite, point: number, by: number, pos: Vec3, now: number): Result<{ run: RobberyRun; reward: number; done: boolean }> {
  const l = run.looting;
  if (!l || l.point !== point || l.by !== by) return fail('NOT_LOOTING');
  const p = run.points[point];
  if (distance(pos, p.pos) > RULES.lootDistance) return fail('TOO_FAR');
  if (now - l.since < site.durationSeconds * 1000) return fail('TOO_SOON');
  const points = run.points.map((x, i) => (i === point ? { ...x, looted: true } : x));
  const next = { ...run, points, looting: null };
  return { ok: true, value: { run: next, reward: p.reward, done: points.every((x) => x.looted) } };
}

/** Abandon si les braqueurs ont quitté la zone ou si le braquage dure trop longtemps. */
export function shouldAbort(run: RobberyRun, site: RobberySite, participantPositions: Vec3[], now: number): string | null {
  if (now - run.startedAt > RULES.maxDurationMs) return 'TIMEOUT';
  if (!participantPositions.some((p) => distance(p, site.clerk) <= RULES.areaRadius)) return 'LEFT_AREA';
  return null;
}

export function cooldownAfter(site: RobberySite, endedAt: number): number {
  return endedAt + site.cooldownMinutes * 60_000;
}

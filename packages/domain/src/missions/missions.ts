// Moteur de missions v0 (Phase 4) — logique pure, sans IO.
// Une mission = un contact PNJ (point de départ) + une suite d'étapes, définies dans la Gestion (module « missions »).
// Étapes : « goto » (se rendre à un point), « interact » (rester sur place N secondes : ramasser, livrer, pirater…)
// ou « eliminate » (PNJ hostiles créés par le serveur à l'approche ; étape validée quand le serveur les constate tous morts).
// Une étape peut faire porter des marchandises (perdues à la mort du porteur → échec, D-012) et relever le niveau de recherche.
// Récompense calculée par le serveur à la fin : base × décroissance de répétition (ECONOMY : −15 %/répétition, fenêtre 2 h),
// part crew (banque du crew) puis partage égal entre participants, en entiers.

export interface Vec3 { x: number; y: number; z: number; w?: number }

export interface MissionStep {
  type: StepType;
  label: string;
  message?: string;          // ce que dit le contact en arrivant à l'étape (notification)
  position: Vec3;
  radius: number;            // m (arrivée / interaction)
  interactSeconds: number;   // pour « interact »
  carriesGoods: boolean;     // à partir de cette étape, le porteur transporte la marchandise
  wantedLevel: number;       // niveau de recherche relevé en terminant l'étape (0 = aucun)
  // « eliminate » : ennemis créés autour de `position` (dans `radius`) quand un participant approche.
  enemyCount?: number;
  enemyModel?: string;       // modèle de PNJ (ex. g_m_y_mexgoon_01)
  enemyWeapon?: string;      // arme (ex. WEAPON_SMG)
  enemyArmour?: number;      // 0..100
  enemyAccuracy?: number;    // 0..100
  // « interact » : présentation côté client (animation / mini-jeu). Le serveur ne contrôle que la position et la durée.
  interactKind?: InteractKind;
  // Fin d'étape : les participants sont déplacés par le serveur (entrée dans un bâtiment, traversée vers l'île…).
  teleportTo?: Vec3 | null;
  // « vehicle » : véhicule créé par le serveur à `vehicleSpawn`, à amener à `position` (rayon `radius`).
  vehicleModel?: string;
  vehicleSpawn?: Vec3 | null;
  // « loot » : points de butin (une prise chacun), valeur d'une prise, prises max. par sac (par joueur).
  lootPoints?: Vec3[];
  lootValue?: number;
  bagCapacity?: number;
}

export type StepType = 'goto' | 'interact' | 'eliminate' | 'vehicle' | 'loot' | 'escape';
export const STEP_TYPES: readonly { value: StepType; label: string }[] = [
  { value: 'goto', label: 'Se rendre à un point' }, { value: 'interact', label: 'Rester sur place (pirater, percer, fouiller…)' },
  { value: 'eliminate', label: 'Éliminer des PNJ hostiles' }, { value: 'vehicle', label: 'Voler un véhicule et l’amener au point' },
  { value: 'loot', label: 'Ramasser le butin (sacs)' }, { value: 'escape', label: 'S’enfuir : semer la police et quitter la zone' },
];
export type InteractKind = 'search' | 'hack' | 'drill' | 'photo' | 'plant' | 'grab' | 'talk';
export const INTERACT_KINDS: readonly { value: InteractKind; label: string }[] = [
  { value: 'search', label: 'Fouiller' }, { value: 'hack', label: 'Pirater (mini-jeu)' }, { value: 'drill', label: 'Percer' },
  { value: 'photo', label: 'Photographier' }, { value: 'plant', label: 'Poser (explosif, mouchard…)' }, { value: 'grab', label: 'Ramasser' },
  { value: 'talk', label: 'Parler / négocier' },
];

/** Portraits des notifications de mission (textures du jeu, affichées via nui-img). */
export const MISSION_PORTRAITS = [
  { value: 'CHAR_MP_FM_CONTACT', label: 'Contact (générique)' }, { value: 'CHAR_LESTER', label: 'Le cerveau (Lester)' },
  { value: 'CHAR_AGENT14', label: 'L’agent (Agent 14)' }, { value: 'CHAR_MARTIN', label: 'Le parrain (Martin)' },
  { value: 'CHAR_GERALD', label: 'Le dealer (Gerald)' }, { value: 'CHAR_SIMEON', label: 'Le concessionnaire (Simeon)' },
  { value: 'CHAR_LAMAR', label: 'Le pote du quartier (Lamar)' }, { value: 'CHAR_RON', label: 'Le paranoïaque (Ron)' },
  { value: 'CHAR_MP_MERRYWEATHER', label: 'Mercenaires (Merryweather)' }, { value: 'CHAR_MP_GERALD', label: 'Le fournisseur' },
  { value: 'CHAR_BLOCKED', label: 'Numéro masqué' },
] as const;

/** Où se lance une mission : contact PNJ (défaut) ou ordinateur d'un bien (D-121). */
export const MISSION_BOARDS = [
  { value: 'contact', label: 'Contact PNJ' }, { value: 'apartment', label: 'Ordinateur d’appartement / maison' },
  { value: 'bunker', label: 'Ordinateur du bunker' }, { value: 'arcade', label: 'Borne de la salle d’arcade' },
] as const;
export type MissionBoard = (typeof MISSION_BOARDS)[number]['value'];
/** Types de biens qui donnent accès à chaque ordinateur. */
export const BOARD_PROPERTY_TYPES: Record<Exclude<MissionBoard, 'contact'>, readonly string[]> = {
  apartment: ['apartment', 'house', 'hideout'], bunker: ['bunker'], arcade: ['arcade'],
};
export function boardOfProperty(type: string): Exclude<MissionBoard, 'contact'> | null {
  for (const [b, types] of Object.entries(BOARD_PROPERTY_TYPES)) if (types.includes(type)) return b as Exclude<MissionBoard, 'contact'>;
  return null;
}

export interface MissionDef {
  id: string;
  label: string;
  description: string;
  enabled: boolean;
  contactModel: string;
  contact: Vec3;
  instanced: boolean;        // participants placés dans une instance (routing bucket) dédiée
  maxPlayers: number;
  timeLimitMinutes: number;
  reward: number;            // $ total de base
  crewShare: number;         // 0..1, versé à la banque du crew si le meneur en a un
  cooldownMinutes: number;   // par joueur meneur
  steps: MissionStep[];
  heistOnly?: boolean;
  contactName?: string;
  portrait?: string;         // texture GTA CHAR_* affichée dans les notifications
  board?: MissionBoard;      // « contact » par défaut       // lancée seulement depuis le tableau d'une planque (gros braquage, D-120)
}

export const MISSION_RULES = {
  startDistance: 4,
  joinRadius: 25,            // membres du crew du meneur à proximité au démarrage
  repeatWindowMs: 2 * 3_600_000,
  repeatDecay: 0.15,
  minRewardRatio: 0.25,      // la décroissance ne descend pas sous 25 % de la base
} as const;

export type Status = 'active' | 'success' | 'failed' | 'abandoned';

export interface MissionRun {
  runId: string;
  missionId: string;
  leader: number;                    // personnage
  participants: number[];            // personnages (meneur inclus)
  crewId: number | null;
  startedAt: number;
  step: number;
  interacting: { by: number; since: number } | null;
  carrier: number | null;            // personnage portant la marchandise
  status: Status;
  // Butin (étapes « loot ») : points pris dans l'étape courante, prises par joueur, total ramassé, prise en cours.
  loot: number;
  looted: number[];
  bags: Record<number, number>;
  lootBy: { by: number; point: number; since: number }[];
  timeLimitMs: number | null;        // remplace le temps limite de la mission (bonus de préparation)
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = <T>(error: string): Result<T> => ({ ok: false, error });

export const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export interface StartInput {
  def: MissionDef;
  runId: string;
  leader: number;
  leaderPos: Vec3;
  crewId: number | null;
  nearbyCrewMates: number[];          // personnages du même crew dans joinRadius, sans mission en cours
  leaderBusy: boolean;                // déjà dans une mission
  cooldownUntil: number;
  now: number;
}

export function start(i: StartInput): Result<MissionRun> {
  const d = i.def;
  if (!d.enabled) return fail('MISSION_DISABLED');
  if (d.steps.length === 0) return fail('MISSION_EMPTY');
  if (i.leaderBusy) return fail('ALREADY_IN_MISSION');
  if (i.now < i.cooldownUntil) return fail('ON_COOLDOWN');
  if (distance(i.leaderPos, d.contact) > MISSION_RULES.startDistance) return fail('TOO_FAR');
  const mates = i.crewId === null ? [] : i.nearbyCrewMates.filter((c) => c !== i.leader).slice(0, Math.max(0, d.maxPlayers - 1));
  return {
    ok: true,
    value: {
      runId: i.runId, missionId: d.id, leader: i.leader, participants: [i.leader, ...mates], crewId: i.crewId,
      startedAt: i.now, step: 0, interacting: null, carrier: null, status: 'active',
      loot: 0, looted: [], bags: {}, lootBy: [], timeLimitMs: null,
    },
  };
}

function completeStep(run: MissionRun, def: MissionDef, by: number): MissionRun {
  const s = def.steps[run.step];
  const carrier = s.carriesGoods ? (run.carrier ?? by) : run.carrier;
  const step = run.step + 1;
  return { ...run, step, interacting: null, carrier, looted: [], lootBy: [], status: step >= def.steps.length ? 'success' : 'active' };
}

/** Arrivée sur une étape « goto » (position lue côté serveur). */
export function arrive(run: MissionRun, def: MissionDef, by: number, pos: Vec3): Result<MissionRun> {
  if (run.status !== 'active') return fail('NOT_ACTIVE');
  if (!run.participants.includes(by)) return fail('NOT_PARTICIPANT');
  const s = def.steps[run.step];
  if (s.type !== 'goto') return fail('WRONG_STEP');
  if (distance(pos, s.position) > s.radius) return fail('TOO_FAR');
  return { ok: true, value: completeStep(run, def, by) };
}

export function interactBegin(run: MissionRun, def: MissionDef, by: number, pos: Vec3, now: number): Result<MissionRun> {
  if (run.status !== 'active') return fail('NOT_ACTIVE');
  if (!run.participants.includes(by)) return fail('NOT_PARTICIPANT');
  const s = def.steps[run.step];
  if (s.type !== 'interact') return fail('WRONG_STEP');
  if (run.interacting && run.interacting.by !== by) return fail('BUSY');
  if (distance(pos, s.position) > s.radius) return fail('TOO_FAR');
  return { ok: true, value: { ...run, interacting: { by, since: now } } };
}

export function interactFinish(run: MissionRun, def: MissionDef, by: number, pos: Vec3, now: number): Result<MissionRun> {
  if (run.status !== 'active') return fail('NOT_ACTIVE');
  const s = def.steps[run.step];
  if (s.type !== 'interact' || !run.interacting || run.interacting.by !== by) return fail('NOT_INTERACTING');
  if (distance(pos, s.position) > s.radius) return fail('TOO_FAR');
  if (now - run.interacting.since < s.interactSeconds * 1000) return fail('TOO_SOON');
  return { ok: true, value: completeStep(run, def, by) };
}

/** Étape « eliminate » : constat serveur des ennemis encore en vie. Aucun vivant (et au moins un créé) → étape suivante. */
export function eliminateProgress(run: MissionRun, def: MissionDef, spawned: number, alive: number): Result<MissionRun> {
  if (run.status !== 'active') return fail('NOT_ACTIVE');
  const s = def.steps[run.step];
  if (s.type !== 'eliminate') return fail('WRONG_STEP');
  if (spawned === 0 || alive > 0) return { ok: true, value: run };
  return { ok: true, value: completeStep(run, def, run.leader) };
}

// ── Véhicule à voler et livrer ───────────────────────────────────────────────
/** Constat serveur : véhicule de mission détruit → échec ; amené dans le rayon du point → étape suivante. */
export function vehicleProgress(run: MissionRun, def: MissionDef, vehiclePos: Vec3 | null, wrecked: boolean): Result<MissionRun> {
  if (run.status !== 'active') return fail('NOT_ACTIVE');
  const s = def.steps[run.step];
  if (s.type !== 'vehicle') return fail('WRONG_STEP');
  if (wrecked || !vehiclePos) return fail('VEHICLE_LOST');
  if (distance(vehiclePos, s.position) > s.radius) return { ok: true, value: run };
  return { ok: true, value: completeStep(run, def, run.leader) };
}

// ── Butin ────────────────────────────────────────────────────────────────────
export const bagCapacityOf = (s: MissionStep) => Math.max(1, Math.min(20, Math.floor(s.bagCapacity ?? 4)));
const lootPointsOf = (s: MissionStep) => (s.lootPoints ?? []).slice(0, 30);

/** Le butin de l'étape est terminé : tous les points pris, ou tous les sacs des participants pleins. */
function lootDone(run: MissionRun, s: MissionStep): boolean {
  const cap = bagCapacityOf(s);
  return run.looted.length >= lootPointsOf(s).length || run.participants.every((c) => (run.bags[c] ?? 0) >= cap);
}

export function lootBegin(run: MissionRun, def: MissionDef, by: number, pos: Vec3, point: number, now: number): Result<MissionRun> {
  if (run.status !== 'active') return fail('NOT_ACTIVE');
  if (!run.participants.includes(by)) return fail('NOT_PARTICIPANT');
  const s = def.steps[run.step];
  if (s.type !== 'loot') return fail('WRONG_STEP');
  const pts = lootPointsOf(s);
  if (!Number.isInteger(point) || point < 0 || point >= pts.length) return fail('NOT_FOUND');
  if (run.looted.includes(point)) return fail('ALREADY_LOOTED');
  if (run.lootBy.some((l) => l.point === point && l.by !== by)) return fail('BUSY');
  if ((run.bags[by] ?? 0) >= bagCapacityOf(s)) return fail('BAG_FULL');
  if (distance(pos, pts[point]) > 2.5) return fail('TOO_FAR');
  return { ok: true, value: { ...run, lootBy: [...run.lootBy.filter((l) => l.by !== by), { by, point, since: now }] } };
}

/** Prise terminée (durée vérifiée par l'horloge serveur) : valeur ajoutée (bonus de préparation en %). */
export function lootFinish(run: MissionRun, def: MissionDef, by: number, pos: Vec3, point: number, now: number, bonusPercent = 0): Result<MissionRun> {
  if (run.status !== 'active') return fail('NOT_ACTIVE');
  const s = def.steps[run.step];
  if (s.type !== 'loot') return fail('WRONG_STEP');
  const cur = run.lootBy.find((l) => l.by === by && l.point === point);
  if (!cur) return fail('NOT_LOOTING');
  const pts = lootPointsOf(s);
  if (distance(pos, pts[point]) > 2.5) return fail('TOO_FAR');
  if (now - cur.since < Math.max(1, s.interactSeconds) * 1000) return fail('TOO_SOON');
  const value = Math.floor(Math.max(0, s.lootValue ?? 0) * (100 + Math.max(0, bonusPercent)) / 100);
  const next: MissionRun = { ...run, loot: run.loot + value, looted: [...run.looted, point], bags: { ...run.bags, [by]: (run.bags[by] ?? 0) + 1 },
    lootBy: run.lootBy.filter((l) => l.by !== by) };
  return { ok: true, value: lootDone(next, s) ? completeStep(next, def, by) : next };
}

// ── Fuite ────────────────────────────────────────────────────────────────────
/** Constat serveur : chaque participant en ligne hors du rayon autour du point et sans étoile → étape suivante. */
export function escapeProgress(run: MissionRun, def: MissionDef, states: { pos: Vec3 | null; wanted: number }[]): Result<MissionRun> {
  if (run.status !== 'active') return fail('NOT_ACTIVE');
  const s = def.steps[run.step];
  if (s.type !== 'escape') return fail('WRONG_STEP');
  if (states.length === 0) return { ok: true, value: run };
  const clear = states.every((x) => x.wanted === 0 && !!x.pos && distance(x.pos, s.position) > s.radius);
  return { ok: true, value: clear ? completeStep(run, def, run.leader) : run };
}

/** Nombre d'ennemis d'une étape, borné (budget d'entités). */
export const enemyCountOf = (s: MissionStep) => Math.max(1, Math.min(12, Math.floor(s.enemyCount ?? 4)));

/** Échec : délai dépassé, porteur mort (marchandise perdue), plus aucun participant en ligne. */
export function failureReason(run: MissionRun, def: MissionDef, now: number, deadCharacters: number[], onlineParticipants: number[]): string | null {
  if (run.status !== 'active') return null;
  if (now - run.startedAt > (run.timeLimitMs ?? def.timeLimitMinutes * 60_000)) return 'TIMEOUT';
  if (run.carrier !== null && deadCharacters.includes(run.carrier)) return 'GOODS_LOST';
  if (onlineParticipants.length === 0) return 'ALL_LEFT';
  return null;
}

/** Décroissance de répétition (même mission terminée par le meneur dans la fenêtre). */
export function rewardBase(def: MissionDef, recentCompletions: number): number {
  const ratio = Math.max(MISSION_RULES.minRewardRatio, 1 - MISSION_RULES.repeatDecay * Math.max(0, recentCompletions));
  return Math.floor(def.reward * ratio);
}

/** Partage en entiers : part crew (si crew), puis parts égales ; le reste va au meneur. Somme exacte. */
export function splitMissionReward(total: number, crewShare: number, hasCrew: boolean, participants: number[], leader: number): { crew: number; players: Map<number, number> } {
  if (!Number.isSafeInteger(total) || total < 0 || participants.length === 0) throw new Error('INVALID_SPLIT');
  const crew = hasCrew ? Math.floor(total * Math.min(Math.max(crewShare, 0), 1)) : 0;
  const pool = total - crew;
  const each = Math.floor(pool / participants.length);
  const players = new Map<number, number>(participants.map((p) => [p, each]));
  players.set(leader, (players.get(leader) ?? 0) + (pool - each * participants.length));
  return { crew, players };
}

// Configuration serveur lue depuis les convars (server.cfg / secrets.cfg). Aucun secret n'est répliqué.

export type Env = 'development' | 'staging' | 'production';

function env(): Env {
  const v = GetConvar('fw_env', 'development');
  return v === 'production' || v === 'staging' ? v : 'development';
}

export const config = {
  env: env(),
  ipSalt: GetConvar('fw_ip_salt', ''),
  characterSlots: GetConvarInt('fw_character_slots', 1),
  /** Position d'apparition par défaut (arrivée à LSIA, GAME_DESIGN §12). */
  defaultSpawn: { x: -1037.74, y: -2737.82, z: 20.17, heading: 330.0 },
  money: {
    startingCash: GetConvarInt('fw_starting_cash', 500),
    startingBank: GetConvarInt('fw_starting_bank', 5000),
    /** Distance maximale (m) pour donner de l'argent liquide à un joueur, vérifiée côté serveur. */
    giveCashMaxDistance: 3.0,
  },
  crews: {
    creationCost: GetConvarInt('fw_crew_creation_cost', 25000),
    invitationTtlMs: 48 * 3_600_000,
    approvalTtlMs: 24 * 3_600_000,
  },
  /** Intervalle d'échantillonnage serveur des positions (ms). */
  positionSampleMs: 30_000,
  positionPersistMs: 5 * 60_000,
};

export const isDev = () => config.env === 'development';

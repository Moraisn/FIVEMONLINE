// Discord (D-116) : lecture des rôles d'un membre via un bot, pour attribuer les accès staff.
// Le jeton du bot est un SECRET : convar `fw_discord_bot_token` dans secrets.cfg (`set`, jamais `setr`).
// Le serveur Discord (guild) et l'activation viennent du module de config « discord ».
// STATUT : compilé, non exécuté (aucun appel réel à Discord effectué).
import { logger } from '../core/log.ts';
import * as cfg from './config.ts';

const log = logger('discord');
const API = 'https://discord.com/api/v10';
const memberCache = new Map<string, { roles: string[]; at: number }>();
let guildRolesCache: { roles: { id: string; name: string; color: number; position: number }[]; at: number } | null = null;

interface DiscordCfg { enabled: boolean; guildId: string; requireMember: boolean; refreshMinutes: number }
/**
 * Réglages effectifs : module Gestion « Discord », sinon convars de server.cfg (fw_discord_guild).
 * Le guild défini dans server.cfg active la synchronisation même si le module n'a jamais été enregistré.
 */
const settings = (): DiscordCfg => {
  const s = cfg.get<DiscordCfg>('discord');
  const envGuild = GetConvar('fw_discord_guild', '');
  if (s.guildId !== '') return s;
  return envGuild !== '' ? { ...s, guildId: envGuild, enabled: true } : s;
};
/** Rôle Discord qui reçoit toutes les permissions (grade « Fondateur ») — server.cfg : fw_discord_admin_role. */
export const adminRoleId = () => GetConvar('fw_discord_admin_role', '');
const token = () => GetConvar('fw_discord_bot_token', '');

export function isActive(): boolean {
  const s = settings();
  return s.enabled && s.guildId !== '' && token() !== '';
}

async function call<T>(path: string): Promise<{ ok: true; data: T } | { ok: false; status: number }> {
  try {
    const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bot ${token()}` } });
    if (!res.ok) return { ok: false, status: res.status };
    return { ok: true, data: (await res.json()) as T };
  } catch (e) {
    log.warn('discord request failed', { path, err: String(e) });
    return { ok: false, status: 0 };
  }
}

/**
 * Rôles Discord d'un membre (identifiant Discord du joueur). null = non membre ou Discord indisponible.
 * Résultat mis en cache `refreshMinutes`.
 */
export async function memberRoles(discordId: string | null | undefined, force = false): Promise<string[] | null> {
  if (!discordId || !isActive()) return null;
  const s = settings();
  const hit = memberCache.get(discordId);
  if (!force && hit && Date.now() - hit.at < s.refreshMinutes * 60_000) return hit.roles;
  const r = await call<{ roles: string[] }>(`/guilds/${s.guildId}/members/${discordId}`);
  if (!r.ok) {
    if (r.status === 404) { memberCache.set(discordId, { roles: [], at: Date.now() }); return null; }
    log.warn('member lookup failed', { status: r.status });
    return hit?.roles ?? null; // Discord indisponible : on garde la dernière valeur connue
  }
  memberCache.set(discordId, { roles: r.data.roles, at: Date.now() });
  return r.data.roles;
}

/** Rôles du serveur Discord (nom, couleur) pour l'écran Permissions. */
export async function guildRoles() {
  if (!isActive()) return [];
  if (guildRolesCache && Date.now() - guildRolesCache.at < 5 * 60_000) return guildRolesCache.roles;
  const r = await call<{ id: string; name: string; color: number; position: number }[]>(`/guilds/${settings().guildId}/roles`);
  if (!r.ok) return guildRolesCache?.roles ?? [];
  guildRolesCache = { roles: r.data.map(({ id, name, color, position }) => ({ id, name, color, position })).sort((a, b) => b.position - a.position), at: Date.now() };
  return guildRolesCache.roles;
}

export function discordIdOf(src: number): string | null {
  const id = GetPlayerIdentifierByType(String(src), 'discord');
  return id ? id.replace('discord:', '') : null;
}

export function forget(discordId: string | null): void {
  if (discordId) memberCache.delete(discordId);
}

// fw : Permissions (même principe que Vision) — grades staff, liés ou non à un rôle Discord, et ce que chacun peut faire.
// Le serveur refuse : un grade ≥ au sien, ou une permission que l'on n'a pas soi-même (anti-escalade).
import { useEffect, useMemo, useState } from 'react';
import { STAFF_PERMISSIONS } from '../../../../../../../../../../packages/domain/src/staff/permissions.ts';
import Button from '../components/Button/Button';
import Toggle from '../components/Toggle/Toggle';
import CustomSelect from '../components/CustomSelect/CustomSelect';
import FieldRow from '../components/FieldRow/FieldRow';
import { SectionHeader } from '../components/ListGroup';
import { useSaveToastStore } from '@/store/useSaveToastStore';
import { errorText, rpc } from './api';
import styles from './fw.module.scss';

interface Role { id: number; name: string; rank: number; color: string; discordRoleId: string | null; permissions: string[] }
interface DiscordRole { id: string; name: string; color: number }
interface Page { roles: Role[]; discordRoles: DiscordRole[]; discordActive: boolean; myRank: number }

const LABELS: Record<string, string> = {
    menu: 'Ouvrir le menu staff (F10)', 'players.view': 'Voir les joueurs', 'players.teleport': 'Téléporter (aller / ramener)',
    'players.freeze': 'Geler', 'players.heal': 'Soigner / réanimer', 'players.spectate': 'Regarder (spectate)', 'players.kick': 'Expulser',
    'sanctions.warn': 'Avertir', 'sanctions.ban': 'Bannir', 'sanctions.unban': 'Lever un bannissement', 'money.give': 'Donner / retirer de l’argent',
    'reports.handle': 'Traiter les reports', 'tools.noclip': 'Noclip et TP marqueur', 'tools.gamertags': 'Gamertags', announce: 'Annonces',
    'staff.manage': 'Attribuer des grades', 'gestion.view': 'Ouvrir la Gestion (G)', 'gestion.config': 'Modifier TOUS les modules de configuration',
    'gestion.loadingScreen': 'Module : écran de chargement', 'gestion.discord': 'Module : Discord', 'gestion.gameplay': 'Module : variables de jeu',
    'gestion.robberies': 'Module : braquages', 'gestion.missions': 'Module : missions', 'gestion.police': 'Module : police', 'gestion.vehicles': 'Module : véhicules', 'gestion.items': 'Catalogue des items', 'gestion.clothes': 'Module : vêtements', 'gestion.medical': 'Module : mort et hôpital', 'gestion.prison': 'Module : prison', 'gestion.properties': 'Module : propriétés', 'gestion.heists': 'Module : gros braquages', 'gestion.progression': 'Module : progression', 'players.jail': 'Mettre en prison / libérer', 'items.give': 'Se donner / donner des items', 'gestion.permissions': 'Permissions (cette page)', 'gestion.resources': 'Démarrer / arrêter des ressources',
    'gestion.restart': 'Redémarrage programmé', 'gestion.logs': 'Journaux', 'gestion.boutique': 'Boutique',
};
const GROUPS: [string, string][] = [['players', 'Joueurs'], ['sanctions', 'Sanctions'], ['tools', 'Outils'], ['gestion', 'Gestion']];
const groupOf = (p: string) => GROUPS.find(([g]) => p.startsWith(`${g}.`))?.[0] ?? 'general';
const hex = (n: number) => `#${n.toString(16).padStart(6, '0').toUpperCase()}`;

const MOCK: Page = {
    discordActive: false, myRank: 1000, discordRoles: [{ id: '123456789012345678', name: 'Modération', color: 3447003 }],
    roles: [
        { id: 1, name: 'Fondateur', rank: 100, color: '#FF3D6E', discordRoleId: null, permissions: ['*'] },
        { id: 3, name: 'Modérateur', rank: 50, color: '#2E7BFF', discordRoleId: '123456789012345678', permissions: ['menu', 'players.view', 'players.kick', 'sanctions.warn'] },
    ],
};

export default function PermissionsFrame() {
    const [page, setPage] = useState<Page | null>(null);
    const [selected, setSelected] = useState<number | 'new' | null>(null);
    const [draft, setDraft] = useState<Omit<Role, 'id'> & { id?: number } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const showToast = useSaveToastStore(s => s.show);

    const load = async () => {
        const r = await rpc<Page>('gestion.permissions', {}, MOCK);
        if (r.ok) setPage(r.data); else setError(errorText(r.data));
    };
    useEffect(() => { void load(); }, []);
    useEffect(() => {
        if (!page || selected === null) return;
        if (selected === 'new') setDraft({ name: 'Nouveau grade', rank: Math.max(1, Math.min(page.myRank - 1, 10)), color: '#FFFFFF', discordRoleId: null, permissions: [] });
        else { const r = page.roles.find(x => x.id === selected); setDraft(r ? { ...r } : null); }
    }, [selected, page]);

    const sorted = useMemo(() => [...(page?.roles ?? [])].sort((a, b) => b.rank - a.rank), [page]);
    if (!page) return <div className={styles.frame}><SectionHeader title="Permissions" />{error ? <p className={styles.error}>{error}</p> : <p className={styles.muted}>Chargement…</p>}</div>;
    const editable = draft ? draft.rank < page.myRank && (!draft.id || (page.roles.find(r => r.id === draft.id)?.rank ?? 0) < page.myRank) : false;
    const has = (p: string) => !!draft && (draft.permissions.includes('*') || draft.permissions.includes(p));
    const toggle = (p: string) => draft && setDraft({ ...draft, permissions: has(p) ? draft.permissions.filter(x => x !== p && x !== '*') : [...draft.permissions, p] });

    const save = async () => {
        if (!draft) return;
        const r = await rpc<Page>('gestion.roleSave', { ...draft, discordRoleId: draft.discordRoleId || undefined, id: draft.id || undefined }, page);
        if (r.ok) { setPage(r.data); setError(null); showToast('Grade enregistré'); if (selected === 'new') setSelected(null); } else setError(errorText(r.data));
    };
    const remove = async () => {
        if (!draft?.id) return;
        const r = await rpc<Page>('gestion.roleDelete', { id: draft.id }, page);
        if (r.ok) { setPage(r.data); setSelected(null); setDraft(null); } else setError(errorText(r.data));
    };

    return <div className={styles.frame}>
        <SectionHeader title="Permissions" /><p className={styles.help}>{page.discordActive ? 'Synchronisation Discord active : les membres reçoivent le grade lié à leur rôle.' : 'Synchronisation Discord inactive (module Discord). Les grades s’attribuent depuis le menu staff.'}</p>
        <div className={styles.listEditor}>
            <aside className={styles.listColumn}>
                <SectionHeader title="Grades" count={sorted.length} />
                <div className={styles.listItems}>
                    {sorted.map(r => <button key={r.id} type="button" className={`${styles.listItem} ${selected === r.id ? styles.selected : ''}`} onClick={() => setSelected(r.id)}>
                        <span className={styles.dot} style={{ background: r.color }} />
                        <span>{r.name}</span>
                        <span className={styles.muted}>{r.rank}{r.discordRoleId ? ' · Discord' : ''}</span>
                    </button>)}
                </div>
                <Button label="Nouveau grade" suppressToast onClick={() => setSelected('new')} />
            </aside>
            <section className={styles.itemColumn}>
                {!draft ? <p className={styles.muted}>Choisissez un grade.</p> : <>
                    {!editable && <p className={styles.error}>Lecture seule : ce grade est égal ou supérieur au vôtre ({page.myRank}).</p>}
                    <div className={styles.fields}>
                        <FieldRow label="Nom"><input className={styles.input} maxLength={32} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></FieldRow>
                        <FieldRow label="Rang (plus haut = plus de pouvoir)"><div className={styles.numberRow}>
                            <input className={styles.input} type="number" min={1} max={999} value={draft.rank} onChange={e => setDraft({ ...draft, rank: Number(e.target.value) })} />
                            <span className={styles.bounds}>1 – {page.myRank - 1}</span></div></FieldRow>
                        <FieldRow label="Couleur"><input type="color" value={draft.color} onChange={e => setDraft({ ...draft, color: e.target.value.toUpperCase() })} /></FieldRow>
                        <FieldRow label="Rôle Discord lié">
                            {page.discordRoles.length > 0
                                ? <CustomSelect searchable value={draft.discordRoleId ?? ''} onChange={(v: string) => setDraft({ ...draft, discordRoleId: v || null })}
                                    options={[{ value: '', label: 'Aucun' }, ...page.discordRoles.map(d => ({ value: d.id, label: `${d.name} (${hex(d.color)})` }))]} />
                                : <input className={styles.input} placeholder="Identifiant du rôle (17–20 chiffres)" value={draft.discordRoleId ?? ''} onChange={e => setDraft({ ...draft, discordRoleId: e.target.value.trim() || null })} />}
                        </FieldRow>
                    </div>
                    <div className={styles.permGrid}>
                        {[['general', 'Général'] as [string, string], ...GROUPS].map(([g, label]) => <div key={g} className={styles.permGroup}>
                            <h3>{label}</h3>
                            {STAFF_PERMISSIONS.filter(p => groupOf(p) === g).map(p => <label key={p} className={styles.permRow}>
                                <span>{LABELS[p] ?? p}</span>
                                <Toggle checked={has(p)} onChange={() => editable && toggle(p)} />
                            </label>)}
                        </div>)}
                    </div>
                    {draft.permissions.includes('*') && <p className={styles.help}>Ce grade a toutes les permissions (« * »).</p>}
                    {error && <p className={styles.error}>{error}</p>}
                    <div className={styles.actionsRow}>
                        {draft.id && <Button label="Supprimer le grade" variant="danger" suppressToast disabled={!editable} onClick={() => void remove()} />}
                        <Button label="Enregistrer" variant="save" suppressToast disabled={!editable} onClick={() => void save()} />
                    </div>
                </>}
            </section>
        </div>
    </div>;
}

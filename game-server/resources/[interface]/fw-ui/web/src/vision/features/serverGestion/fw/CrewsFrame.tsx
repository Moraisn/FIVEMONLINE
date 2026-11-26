// fw : Gestion → Crews. Mise en page, styles et composants de l'écran Crews de Vision (Frames/crews),
// réduits à ce que nos crews gèrent réellement : fiche (nom, tag, couleur, devise, logo, niveau, XP, réputation),
// membres (grade, exclure, ajouter par identifiant de personnage), véhicules, banque, dissolution.
// Non repris (pas de système côté serveur) : types de crew, demandes de création, labos, positions, coffres,
// propriétés, territoires, rangs & récompenses. Routes : gestion.crew* (permission gestion.crews).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useT } from '@/i18n';
import { getCdnUrl } from '@utils/misc';
import MediaCdn from '@/components/mediaCdn/mediaCdn';
import List from '../components/List';
import { SectionHeader } from '../components/ListGroup';
import { FieldRow } from '../components/FieldRow';
import Button from '../components/Button/Button';
import CustomSelect from '../components/CustomSelect/CustomSelect';
import GestionActions from '../components/GestionActions';
import { useConfirm } from '../components/ConfirmPopup/useConfirm';
import { useSaveToastStore } from '@/store/useSaveToastStore';
import { errorText, rpc } from './api';
import styles from './crews.module.scss';

interface CrewSummary { id: number; name: string; tag: string; description: string; logo: string; color: string; level: number; xp: number; reputation: number; founder: string; members: number; createdAt: string }
interface Role { id: number; name: string; rankOrder: number; isFounder: boolean }
interface Member { id: number; fname: string; lname: string; roleId: number; joinedAt: string; online: boolean }
interface CrewDetail extends Omit<CrewSummary, 'members'> { bank: number; roles: Role[]; members: Member[]; vehicles: { vehName: string; plate: string; status: string }[] }

const EDITABLE = ['name', 'tag', 'color', 'description', 'logo', 'level', 'xp', 'reputation'] as const;
const STATUS: Record<string, string> = { stored: 'Au garage', out: 'Sorti', impounded: 'Fourrière' };

// Aperçu navigateur uniquement (rpc renvoie ces données hors FiveM) : jamais en jeu.
const MOCK_LIST: CrewSummary[] = [{ id: 1, name: 'Ballas du Sud', tag: 'BDS', description: 'Toujours debout', logo: '', color: '#A439A2', level: 3, xp: 2450, reputation: 120, founder: 'Jean Dupont', members: 3, createdAt: '2026-11-20' }];
const MOCK_DETAIL: CrewDetail = { ...MOCK_LIST[0], bank: 48500,
  roles: [{ id: 1, name: 'Fondateur', rankOrder: 0, isFounder: true }, { id: 2, name: 'Lieutenant', rankOrder: 1, isFounder: false }, { id: 3, name: 'Membre', rankOrder: 2, isFounder: false }],
  members: [{ id: 1, fname: 'Jean', lname: 'Dupont', roleId: 1, joinedAt: '2026-11-20', online: true }, { id: 4, fname: 'Marie', lname: 'Martin', roleId: 2, joinedAt: '2026-11-21', online: false }, { id: 7, fname: 'Lucas', lname: 'Bernard', roleId: 3, joinedAt: '2026-11-22', online: true }],
  vehicles: [{ vehName: 'baller', plate: 'BDS 042', status: 'stored' }] };

export default function CrewsFrame() {
  const t = useT();
  const { showConfirm } = useConfirm();
  const toast = useSaveToastStore((s) => s.show);
  const [crews, setCrews] = useState<CrewSummary[]>([]);
  const [crew, setCrew] = useState<CrewDetail | null>(null);
  const [original, setOriginal] = useState<CrewDetail | null>(null);
  const [search, setSearch] = useState('');
  const [memberSearch, setMemberSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    const r = await rpc<CrewSummary[]>('gestion.crews', {}, MOCK_LIST);
    if (r.ok) { setCrews(r.data); setError(null); } else setError(errorText(r.data));
  }, []);
  useEffect(() => { void loadList(); }, [loadList]);

  const apply = (r: { ok: true; data: CrewDetail } | { ok: false; data: string }) => {
    if (!r.ok) { setError(errorText(r.data)); return false; }
    setCrew(r.data); setOriginal(r.data); setError(null);
    return true;
  };
  const select = async (id: number) => apply(await rpc<CrewDetail>('gestion.crew', { crewId: id }, MOCK_DETAIL));

  const dirty = useMemo(() => !!crew && !!original && EDITABLE.some((k) => crew[k] !== original[k]), [crew, original]);
  const isDirty = (k: (typeof EDITABLE)[number]) => !!crew && !!original && crew[k] !== original[k];
  const update = <K extends keyof CrewDetail>(k: K, v: CrewDetail[K]) => setCrew((c) => (c ? { ...c, [k]: v } : c));

  const save = async () => {
    if (!crew) return;
    const { id, name, tag, color, description, logo, level, xp, reputation } = crew;
    if (apply(await rpc<CrewDetail>('gestion.crewSave', { id, name, tag: tag.toUpperCase(), color, description, logo, level, xp, reputation }))) {
      toast('Sauvegardé');
      void loadList();
    }
  };

  const dissolve = () => {
    if (!crew) return;
    showConfirm({
      title: 'Dissoudre le crew',
      message: `Dissoudre « ${crew.name} » ? Les ${crew.members.length} membres sont retirés (historique conservé). La banque et les véhicules restent rattachés au crew dissous.`,
      onConfirm: async () => {
        const r = await rpc('gestion.crewDissolve', { crewId: crew.id });
        if (!r.ok) return setError(errorText(r.data));
        setCrew(null); setOriginal(null); toast('Crew dissous'); void loadList();
      },
    });
  };

  const filteredCrews = crews.filter((c) => !search || `${c.name} ${c.tag}`.toLowerCase().includes(search.toLowerCase()));
  const roles = crew ? [...crew.roles].sort((a, b) => a.rankOrder - b.rankOrder) : [];
  const roleName = (id: number) => roles.find((r) => r.id === id)?.name ?? '—';
  const members = crew ? crew.members.filter((m) => !memberSearch || `${m.fname} ${m.lname} ${m.id}`.toLowerCase().includes(memberSearch.toLowerCase())) : [];

  return (
    <div className={styles.root}>
      {error && <p style={{ color: '#ff6b6b', fontFamily: 'Montserrat', fontSize: '0.7vw', margin: '0 0 0.5vh' }}>{error}</p>}
      <div className={styles.body}>
        {/* Col 1 : liste des crews */}
        <div className={`${styles.column} ${styles.nav}`}>
          <div className={styles.membersSearch}>
            <input type="text" placeholder="Rechercher un crew (nom ou tag)" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <List
            title="Crews actifs" titleIcon="Crew.svg" titleIconPath="assets/icons" titleCount={filteredCrews.length}
            elements={filteredCrews.map((c) => ({
              name: `${c.name} [${c.tag}]`, circle: { backgroundColor: c.color, padding: true },
              selected: crew?.id === c.id, onClick() { void select(c.id); },
            }))}
            fallback={t('serverGestion.crews.noCrew')}
          />
        </div>

        {crew ? (<>
          {/* Col 2 : fiche */}
          <div className={styles.column}>
            <div className={styles.editPanel}>
              <SectionHeader title={t('serverGestion.crews.groupSheet')} icon="Crew.svg" iconPath="assets/icons" />
              <div className={styles.preview}>
                <div className={styles.previewImgWrap} style={{ borderColor: crew.color }}>
                  {crew.logo ? <img className={styles.previewImg} src={crew.logo} alt={crew.name} /> : <MediaCdn path="assets/icons" name="Crew.svg" />}
                </div>
                <div className={styles.previewInfo}>
                  <div className={styles.previewName}>{crew.name}</div>
                  {crew.description && <div className={styles.previewMoto}>"{crew.description}"</div>}
                  <div className={styles.previewBadges}><div className={styles.previewType}>[{crew.tag}] · fondé par {crew.founder} · {crew.createdAt}</div></div>
                </div>
                <div className={styles.previewStats}>
                  <div className={styles.stat}><div className={styles.statValue}>{crew.level}</div><div className={styles.statLabel}>{t('serverGestion.crews.stat.level')}</div></div>
                  <div className={styles.stat}><div className={styles.statValue}>{crew.xp.toLocaleString('fr-FR')}</div><div className={styles.statLabel}>{t('serverGestion.crews.stat.xp')}</div></div>
                  <div className={styles.stat}><div className={styles.statValue}>{crew.members.length}</div><div className={styles.statLabel}>{t('serverGestion.crews.stat.members')}</div></div>
                </div>
              </div>

              <SectionHeader title={t('serverGestion.common.information')} subtitle icon="name.svg" />
              <div className={`${styles.metadata} ${styles.scrollbar}`}>
                <FieldRow icon="name.svg" label="Nom" dirty={isDirty('name')}><input type="text" value={crew.name} maxLength={40} onChange={(e) => update('name', e.target.value)} /></FieldRow>
                <FieldRow icon="name.svg" label="Tag (2 à 5)" dirty={isDirty('tag')}><input type="text" value={crew.tag} maxLength={5} onChange={(e) => update('tag', e.target.value)} /></FieldRow>
                <FieldRow icon="name.svg" label={t('serverGestion.crews.field.moto')} dirty={isDirty('description')}><input type="text" value={crew.description} maxLength={1000} onChange={(e) => update('description', e.target.value)} /></FieldRow>
                <FieldRow icon="name.svg" label={t('serverGestion.crews.field.color')} dirty={isDirty('color')}>
                  <div className={styles.colorField}>
                    <input type="color" value={crew.color} onChange={(e) => update('color', e.target.value.toUpperCase())} />
                    <span className={styles.colorSwatch} style={{ background: crew.color }} />
                  </div>
                </FieldRow>
                <FieldRow icon="name.svg" label={t('serverGestion.crews.field.level')} dirty={isDirty('level')}><input type="number" min={1} max={1000} value={crew.level} onChange={(e) => update('level', Math.max(1, Math.floor(Number(e.target.value) || 1)))} /></FieldRow>
                <FieldRow icon="name.svg" label={t('serverGestion.crews.field.xp')} dirty={isDirty('xp')}><input type="number" min={0} value={crew.xp} onChange={(e) => update('xp', Math.max(0, Math.floor(Number(e.target.value) || 0)))} /></FieldRow>
                <FieldRow icon="name.svg" label="Réputation" dirty={isDirty('reputation')}><input type="number" value={crew.reputation} onChange={(e) => update('reputation', Math.floor(Number(e.target.value) || 0))} /></FieldRow>
                <SectionHeader title={t('serverGestion.crews.logo')} subtitle icon="photo.svg" />
                <FieldRow icon="name.svg" label="URL du logo (https)" dirty={isDirty('logo')}><input type="text" value={crew.logo} maxLength={255} onChange={(e) => update('logo', e.target.value)} /></FieldRow>
                <SectionHeader title="Banque et véhicules" subtitle icon="name.svg" />
                <FieldRow icon="name.svg" label="Solde de la banque du crew"><span>{crew.bank.toLocaleString('fr-FR')} $</span></FieldRow>
                {crew.vehicles.length === 0 && <div className={styles.membersEmpty}>Aucun véhicule de crew.</div>}
                {crew.vehicles.map((v) => (
                  <FieldRow key={v.plate} icon="car.svg" label={`${v.vehName} · ${v.plate}`}><span>{STATUS[v.status] ?? v.status}</span></FieldRow>
                ))}
              </div>
              <GestionActions className={styles.footer}>
                <Button label={t('common.save')} onClick={save} variant="save" disabled={!dirty} />
                <Button label="Annuler" onClick={() => setCrew(original)} disabled={!dirty} />
                <Button label="Dissoudre" onClick={dissolve} variant="danger" />
              </GestionActions>
            </div>
          </div>

          {/* Col 3 : membres */}
          <div className={`${styles.column} ${styles.rightPanel}`}>
            <div className={styles.membersPanel}>
              <SectionHeader title={t('serverGestion.crews.members')} icon="user.svg" count={crew.members.length} />
              <div className={styles.membersSearch}>
                <input type="text" placeholder={t('serverGestion.crews.searchMember')} value={memberSearch} onChange={(e) => setMemberSearch(e.target.value)} />
              </div>
              <div className={`${styles.membersList} ${styles.scrollbar}`}>
                {members.map((m) => {
                  const founder = roles.find((r) => r.id === m.roleId)?.isFounder;
                  return (
                    <div key={m.id} className={styles.memberRow}>
                      <div className={styles.memberAvatar}><MediaCdn path="assets/gestion-serveur/crew" name="user.svg" props={{ style: { width: '1.3vh', height: '1.3vh', filter: 'brightness(0) invert(1)', opacity: 0.7 } }} /></div>
                      <div className={styles.memberInfo}>
                        <div className={styles.memberName}>{m.fname} {m.lname} {m.online ? '●' : ''}</div>
                        <div className={styles.memberId}>[{m.id}] · depuis le {m.joinedAt}</div>
                      </div>
                      {founder ? <div className={styles.memberId}>{roleName(m.roleId)}</div> : (
                        <div style={{ minWidth: '7vw' }}>
                          <CustomSelect
                            value={String(m.roleId)}
                            options={roles.filter((r) => !r.isFounder).map((r) => ({ value: String(r.id), label: r.name }))}
                            onChange={async (v) => apply(await rpc<CrewDetail>('gestion.crewSetRole', { crewId: crew.id, characterId: m.id, roleId: Number(v) }))}
                          />
                        </div>
                      )}
                      {!founder && (
                        <div className={styles.memberDelete} onClick={() => showConfirm({
                          title: t('serverGestion.crews.removeMemberTitle'),
                          message: t('serverGestion.crews.removeMemberMessage', `${m.fname} ${m.lname}`),
                          onConfirm: async () => { if (apply(await rpc<CrewDetail>('gestion.crewKick', { crewId: crew.id, characterId: m.id }))) void loadList(); },
                        })}>
                          <MediaCdn path="assets/icons" name="cross.svg" />
                        </div>
                      )}
                    </div>
                  );
                })}
                {members.length === 0 && <div className={styles.membersEmpty}>{t('serverGestion.crews.noMember')}</div>}
              </div>
              <div className={styles.membersAdd}>
                <List elements={[]} first={{
                  name: 'Ajouter (identifiant de personnage)', icon: getCdnUrl('assets/gestion-serveur', 'plus.svg'), selected: false,
                  input: {
                    type: 'number',
                    onEnter: async (e) => {
                      const el = e.currentTarget as HTMLInputElement;
                      const characterId = Math.floor(Number(el.value));
                      el.value = '';
                      if (characterId > 0 && apply(await rpc<CrewDetail>('gestion.crewAddMember', { crewId: crew.id, characterId }))) { toast('Membre ajouté'); void loadList(); }
                    },
                  },
                }} />
              </div>
            </div>
          </div>
        </>) : (
          <div className={styles.emptyState}>
            <div className={styles.emptyIcon}>&#9776;</div>
            <div className={styles.emptyText}>{t('serverGestion.crews.selectCrewHint')}</div>
          </div>
        )}
      </div>
    </div>
  );
}

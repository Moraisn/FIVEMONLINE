// fw : espace de travail de la Gestion — structure Vision (barre de navigation, fil d'Ariane, tableau de bord,
// pages), branché sur NOS modules : configuration à chaud (packages/domain/src/config), Permissions, Items, Serveur.
import { Fragment, useCallback, useEffect, useState } from 'react';
import { FaArrowLeft, FaArrowRight } from 'react-icons/fa6';
import { LuHouse, LuLoaderCircle, LuGamepad2, LuShield, LuServer, LuDrama, LuRoute, LuSiren, LuCar, LuPackage, LuShirt, LuScrollText, LuSun, LuUsers, LuFlag, LuHeartPulse, LuLock, LuVault, LuTrophy, LuWrench } from 'react-icons/lu';
import { FaDiscord } from 'react-icons/fa6';
import GestionFrame from './components/GestionFrame';
import GestionDashboard from './components/GestionDashboard/GestionDashboard';
import { ConfirmProvider } from './components/ConfirmPopup/useConfirm';
import { getCategory, type CategoryId } from './components/GestionDashboard/navigation';
import { playOnClickSound } from './utils/playSound';
import { useT } from '@/i18n';
import { useSaveToastStore } from '@/store/useSaveToastStore';
import { CONFIG_MODULES } from '../../../../../../../../../packages/domain/src/config/modules.ts';
import ConfigModuleFrame from './fw/ConfigModuleFrame';
import PermissionsFrame from './fw/PermissionsFrame';
import ServerFrame from './fw/ServerFrame';
import ItemsFrame from './Frames/item/items';
import LogsFrame from './Frames/logs/logs';
import PlayersFrame from './Frames/players/players';
import CrewsFrame from './fw/CrewsFrame';
import { errorText, rpc } from './fw/api';
import { mockModules } from './fw/mock';
import styles from './index.module.scss';

export interface ExternalItem { id: string; name: string; iconPath: string; iconName: string }
export interface TabLocation { title: string; category: CategoryId | 'home' }
export const GESTION_WORKSPACE_STORAGE_PREFIX = 'fwGestion.workspace.v1.';

type Entry = { key: string; allowed: boolean; value: Record<string, unknown> | null; version: number };
interface Props {
    id: number;
    isActive: boolean;
    homeVariant: 'dashboard' | 'search';
    allowedPages: number[];
    externalItems: ExternalItem[];
    fromShowcase: boolean;
    pageRequest?: { page: number; revision: number };
    onClose: () => void;
    onLocationChange: (id: number, location: TabLocation) => void;
}

const ICONS: Record<string, JSX.Element> = {
    loader: <LuLoaderCircle />, discord: <FaDiscord />, gamepad: <LuGamepad2 />, mask: <LuDrama />, route: <LuRoute />, police: <LuSiren />, car: <LuCar />, shirt: <LuShirt />, sun: <LuSun />, heart: <LuHeartPulse />, lock: <LuLock />, house: <LuHouse />, vault: <LuVault />, trophy: <LuTrophy />, wrench: <LuWrench />,
};
export const PERMISSIONS_PAGE = 10;
export const SERVER_PAGE = 11;
export const ITEMS_PAGE = 12;
export const LOGS_PAGE = 13;
export const PLAYERS_PAGE = 14;
export const CREWS_PAGE = 15;

export default function GestionWorkspace({ id, isActive, homeVariant, allowedPages, externalItems, pageRequest, onLocationChange }: Props) {
    const t = useT();
    const showToast = useSaveToastStore(s => s.show);
    const [activeItem, setActiveItem] = useState(0);
    const [category, setCategory] = useState<CategoryId | 'home'>('home');
    const [variant, setVariant] = useState(homeVariant);
    const [history, setHistory] = useState<number[]>([0]);
    const [cursor, setCursor] = useState(0);
    const [entries, setEntries] = useState<Entry[]>([]);
    const [loadError, setLoadError] = useState<string | null>(null);

    const load = useCallback(async () => {
        const r = await rpc<Entry[]>('gestion.modules', {}, mockModules());
        if (r.ok) { setEntries(r.data); setLoadError(null); } else setLoadError(errorText(r.data));
    }, []);
    useEffect(() => { if (isActive) void load(); }, [isActive, load]);

    const open = useCallback((item: number) => {
        if (allowedPages.length && !allowedPages.includes(item)) return;
        setActiveItem(item);
        setHistory(h => [...h.slice(0, cursor + 1), item]);
        setCursor(c => c + 1);
    }, [allowedPages, cursor]);
    useEffect(() => { if (pageRequest) open(pageRequest.page); }, [pageRequest]); // eslint-disable-line react-hooks/exhaustive-deps

    const travel = (to: number) => { if (to < 0 || to >= history.length) return; setCursor(to); setActiveItem(history[to]); };

    const save = async (key: string, value: Record<string, unknown>, version: number): Promise<string | null> => {
        const r = await rpc<{ version: number; value: Record<string, unknown> }>('gestion.save', { key, value, version }, { version: version + 1, value });
        if (!r.ok) return errorText(r.data);
        setEntries(list => list.map(e => e.key === key ? { ...e, value: r.data.value, version: r.data.version } : e));
        showToast('Sauvegardé');
        return null;
    };

    const items = [
        ...CONFIG_MODULES.map(m => ({ id: m.page, name: m.label, svg: ICONS[m.icon] ?? <LuShield /> })),
        { id: PERMISSIONS_PAGE, name: 'Permissions', svg: <LuShield /> },
        { id: ITEMS_PAGE, name: 'Items', svg: <LuPackage /> },
        { id: LOGS_PAGE, name: 'Logs', svg: <LuScrollText /> },
        { id: PLAYERS_PAGE, name: 'Joueurs', svg: <LuUsers /> },
        { id: CREWS_PAGE, name: 'Crews', svg: <LuFlag /> },
        { id: SERVER_PAGE, name: 'Serveur', svg: <LuServer /> },
    ];
    const moduleName = items.find(i => i.id === activeItem)?.name ?? '';
    const tabCategory = activeItem > 0 ? getCategory(activeItem) : category;
    const tabTitle = activeItem > 0 ? moduleName : category === 'home' ? t('serverGestion.dashboard.home') : t(`serverGestion.dashboard.categories.${category}`);
    useEffect(() => { onLocationChange(id, { title: tabTitle, category: tabCategory }); }, [id, tabTitle, tabCategory, onLocationChange]);
    const breadcrumbs = [t('serverGestion.topBar.title'), ...(activeItem > 0 ? [t(`serverGestion.dashboard.categories.${tabCategory}`)] : []), tabTitle];
    const isOverview = activeItem === 0;

    return <div className={styles.workspaceSurface} role="tabpanel" id={`gestion-panel-${id}`} hidden={!isActive}>
        <div className={styles.browserToolbar}>
            <button type="button" title={t('serverGestion.dashboard.back')} disabled={cursor === 0} onClick={() => travel(cursor - 1)}><FaArrowLeft /></button>
            <button type="button" title={t('serverGestion.window.forward')} disabled={cursor >= history.length - 1} onClick={() => travel(cursor + 1)}><FaArrowRight /></button>
            <button type="button" title={t('serverGestion.dashboard.home')} onClick={() => { setActiveItem(0); setCategory('home'); setVariant('dashboard'); playOnClickSound(); }}><LuHouse /></button>
            <nav className={styles.location}>
                {breadcrumbs.map((title, index) => <Fragment key={index}>
                    {index > 0 && <span aria-hidden="true">/</span>}
                    <span aria-current={index === breadcrumbs.length - 1 ? 'page' : undefined}>{title}</span>
                </Fragment>)}
            </nav>
        </div>
        <div className={`${styles.workspaceBody} ${isOverview ? styles.categoryOverview : ''}`}>
            <ConfirmProvider>
                <GestionDashboard
                    items={items} externalItems={externalItems} allowedPages={allowedPages} activeItem={activeItem}
                    homeVariant={variant} category={category}
                    onCategoryChange={c => { setCategory(c); if (c === 'home') setVariant('dashboard'); }}
                    refreshVersion={0} isCategoryOverview={isOverview}
                    onOpenSearch={target => open(target.id)}
                    languageActive={false} onOpenLanguage={() => undefined}
                    onNavigateHome={() => setActiveItem(0)} onBack={() => travel(cursor - 1)} canGoBack={cursor > 0}
                    onOpen={open} onExternalOpen={() => undefined}
                />
                <div className={styles.moduleWorkspace} hidden={activeItem === 0}>
                    {loadError && <p style={{ color: '#ff6b6b', fontFamily: 'Montserrat', fontSize: '0.7vw' }}>{loadError}</p>}
                    {CONFIG_MODULES.map(m => activeItem === m.page && <GestionFrame key={m.key} className={styles.frameEnter}>
                        <ConfigModuleFrame module={m} entry={entries.find(e => e.key === m.key)} onSave={save} />
                    </GestionFrame>)}
                    {activeItem === PERMISSIONS_PAGE && <GestionFrame className={styles.frameEnter}><PermissionsFrame /></GestionFrame>}
                    {activeItem === PLAYERS_PAGE && <GestionFrame className={styles.frameEnter}><PlayersFrame /></GestionFrame>}
                    {activeItem === CREWS_PAGE && <GestionFrame className={styles.frameEnter}><CrewsFrame /></GestionFrame>}
                    {activeItem === LOGS_PAGE && <GestionFrame className={styles.frameEnter}><LogsFrame /></GestionFrame>}
                    {activeItem === ITEMS_PAGE && <GestionFrame className={styles.frameEnter}><ItemsFrame /></GestionFrame>}
                    {activeItem === SERVER_PAGE && <GestionFrame className={styles.frameEnter}><ServerFrame /></GestionFrame>}
                </div>
            </ConfirmProvider>
        </div>
    </div>;
}

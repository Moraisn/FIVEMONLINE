import { useCallback, useEffect, useRef, useState } from 'react';
import { useNuiEvent, fetchNui } from '@/hook';
import { useEscapeKey } from '@/hook/useKeys';
import { InterfaceActivityContext } from '@/hook/InterfaceActivityContext';
import { useT } from '@/i18n';
import GestionWorkspace, { GESTION_WORKSPACE_STORAGE_PREFIX, type ExternalItem, type TabLocation } from './GestionWorkspace';
import WindowTabs, { type GestionTab } from './components/WindowTabs/WindowTabs';
import SaveToast from './components/SaveToast/SaveToast';
import { playOnClickSound } from './utils/playSound';
import styles from './index.module.scss';

const initialTab: GestionTab = { id: 1, title: '', category: 'home' };
const WINDOW_STORAGE_KEY = 'fwGestion.window.v1';
const validCategories = new Set(['home', 'general', 'illegal', 'gameplay', 'media', 'system']);

interface StoredWindowState {
    tabs: GestionTab[];
    activeId: number;
    maximized: boolean;
}

const readWindowState = (): StoredWindowState => {
    const fallback = { tabs: [initialTab], activeId: initialTab.id, maximized: false };
    try {
        const raw: unknown = JSON.parse(localStorage.getItem(WINDOW_STORAGE_KEY) ?? 'null');
        if (!raw || typeof raw !== 'object') return fallback;
        const saved = raw as Partial<StoredWindowState>;
        const seen = new Set<number>();
        const tabs = Array.isArray(saved.tabs) ? saved.tabs.flatMap(tab => {
            if (!tab || typeof tab !== 'object') return [];
            const candidate = tab as Partial<GestionTab>;
            if (typeof candidate.id !== 'number' || !Number.isInteger(candidate.id) || candidate.id < 1 || seen.has(candidate.id)) return [];
            seen.add(candidate.id);
            return [{
                id: candidate.id,
                title: typeof candidate.title === 'string' ? candidate.title : '',
                category: validCategories.has(candidate.category ?? '') ? candidate.category as GestionTab['category'] : 'home',
                homeVariant: candidate.homeVariant === 'search' ? 'search' as const : 'dashboard' as const,
            }];
        }).slice(0, 12) : [];
        if (!tabs.length) return fallback;
        const activeId = tabs.some(tab => tab.id === saved.activeId) ? saved.activeId as number : tabs[0].id;
        return { tabs, activeId, maximized: saved.maximized === true };
    } catch {
        return fallback;
    }
};

export default function ServerGestion() {
    const t = useT();
    const [initialWindow] = useState<StoredWindowState>(readWindowState);
    const [isVisible, setVisible] = useState(false);
    const [isMinimized, setMinimized] = useState(false);
    const [isMaximized, setMaximized] = useState(initialWindow.maximized);
    const [fromShowcase, setFromShowcase] = useState(false);
    const [zoneEditorActive, setZoneEditorActive] = useState(false);
    const [allowedPages, setAllowedPages] = useState<number[]>([]);
    const [externalItems, setExternalItems] = useState<ExternalItem[]>([]);
    const [tabs, setTabs] = useState<GestionTab[]>(initialWindow.tabs);
    const [activeId, setActiveId] = useState(initialWindow.activeId);
    const nextId = useRef(Math.max(...initialWindow.tabs.map(tab => tab.id)) + 1);
    const requestRevision = useRef(0);

    const hideWindow = useCallback(() => {
        setVisible(false);
        setMinimized(false);
        setZoneEditorActive(false);
        setFromShowcase(false);
    }, []);

    const handleClose = useCallback(() => {
        hideWindow();
        fetchNui('nui:closeServerGestion');
    }, [hideWindow]);

    const toggleMinimized = useCallback(() => {
        const minimize = !isMinimized;
        setMinimized(minimize);
        void fetchNui('nui:server-gestion:minimize', { minimize });
    }, [isMinimized]);

    useNuiEvent<boolean>('nui:server-gestion:visible', status => {
        if (status) {
            setMinimized(false);
            setVisible(true);
        } else {
            hideWindow();
        }
    });
    useNuiEvent<ExternalItem[]>('nui:server-gestion:externalItems', list => setExternalItems(Array.isArray(list) ? list : []));
    useNuiEvent<number[]>('nui:server-gestion:permissions', setAllowedPages);
    useNuiEvent<number>('nui:server-gestion:setPage', page => {
        if (!Number.isInteger(page) || page <= 0) return;
        const pageRequest = { page, revision: ++requestRevision.current };
        setTabs(previous => previous.map(tab => tab.id === activeId ? { ...tab, pageRequest } : tab));
    });
    useNuiEvent<boolean>('nui:server-gestion:fromShowcase', value => setFromShowcase(!!value));
    useNuiEvent<{ isEditing?: boolean }>('nui:server-gestion-events:zoneEditorUpdate', data => setZoneEditorActive(!!data?.isEditing));
    useNuiEvent<boolean>('nui:server-gestion:minimize', setMinimized);
    useEscapeKey(handleClose, isVisible);

    useEffect(() => {
        try {
            const savedTabs = tabs.map(({ id, title, category, homeVariant }) => ({ id, title, category, homeVariant }));
            localStorage.setItem(WINDOW_STORAGE_KEY, JSON.stringify({ tabs: savedTabs, activeId, maximized: isMaximized }));
        } catch {
            // The React state still preserves the workspace until the interface reloads.
        }
    }, [activeId, isMaximized, tabs]);

    useEffect(() => {
        if (!isVisible) return;
        const onKeyDown = (event: KeyboardEvent) => {
            const target = event.target as HTMLElement;
            if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
            if (!event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'g') toggleMinimized();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isVisible, toggleMinimized]);

    const updateLocation = useCallback((id: number, location: TabLocation) => {
        setTabs(previous => previous.map(tab => tab.id === id && (tab.title !== location.title || tab.category !== location.category)
            ? { ...tab, ...location } : tab));
    }, []);

    const addTab = () => {
        const id = nextId.current++;
        setTabs(previous => [...previous, { id, title: t('serverGestion.window.newTab'), category: 'home', homeVariant: 'search' }]);
        setActiveId(id);
        playOnClickSound();
    };
    const closeTab = (id: number) => {
        const index = tabs.findIndex(tab => tab.id === id);
        if (index < 0) return;
        if (tabs.length === 1) { handleClose(); return; }
        if (id === activeId) setActiveId((tabs[index + 1] || tabs[index - 1]).id);
        setTabs(previous => previous.filter(tab => tab.id !== id));
        try { localStorage.removeItem(`${GESTION_WORKSPACE_STORAGE_PREFIX}${id}`); } catch { /* no-op */ }
        playOnClickSound();
    };

    if (!isVisible) return null;
    return <div className={[styles.container, isMinimized ? styles.minimized : '', isMaximized ? styles.maximized : '', zoneEditorActive ? styles.editorMode : ''].filter(Boolean).join(' ')}>
        <div className={styles.panel} data-testid="gestion-window">
            <WindowTabs tabs={tabs.map(tab => ({ ...tab, title: tab.title || t('serverGestion.dashboard.home') }))}
                activeId={activeId} minimized={isMinimized} maximized={isMaximized}
                onMinimize={toggleMinimized}
                onSelect={id => { setActiveId(id); playOnClickSound(); }} onAdd={addTab} onCloseTab={closeTab}
                onMaximize={() => { setMaximized(value => !value); playOnClickSound(); }}
                onClose={() => { handleClose(); playOnClickSound(); }} />
            <div className={styles.windowContent} hidden={isMinimized}>
                {tabs.map(tab => <InterfaceActivityContext.Provider key={tab.id} value={tab.id === activeId && !isMinimized}>
                    <GestionWorkspace id={tab.id} isActive={tab.id === activeId && !isMinimized}
                        homeVariant={tab.homeVariant ?? 'dashboard'}
                        allowedPages={allowedPages} externalItems={externalItems} fromShowcase={fromShowcase}
                        pageRequest={tab.pageRequest} onClose={handleClose} onLocationChange={updateLocation} />
                </InterfaceActivityContext.Provider>)}
            </div>
        </div>
        {isMinimized && <div className={styles.minimizeHint}>
            <kbd>G</kbd> Agrandir
        </div>}
        <SaveToast />
    </div>;
}

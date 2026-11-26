import { useEffect, useRef, type KeyboardEvent } from 'react';
import { LuHouse, LuSettings2, LuBuilding2, LuShield, LuSwords, LuWrench, LuGamepad2, LuImage, LuLayers3, LuCarFront, LuPlus, LuSquare, LuCopy, LuX } from 'react-icons/lu';
import { useT } from '@/i18n';
import { LuMinus } from 'react-icons/lu';
import type { TabLocation } from '../../GestionWorkspace';
import styles from './WindowTabs.module.scss';

export interface GestionTab extends TabLocation {
    id: number;
    homeVariant?: 'dashboard' | 'search';
    pageRequest?: { page: number; revision: number };
}
interface Props {
    tabs: GestionTab[];
    activeId: number;
    minimized: boolean;
    maximized: boolean;
    onSelect: (id: number) => void;
    onAdd: () => void;
    onCloseTab: (id: number) => void;
    onMaximize: () => void;
    onMinimize: () => void;
    onClose: () => void;
}
const icons = { home: LuHouse, general: LuSettings2, companies: LuBuilding2, public: LuShield, illegal: LuSwords, features: LuWrench, gameplay: LuGamepad2, media: LuImage, system: LuLayers3, addons: LuCarFront };

export default function WindowTabs({ tabs, activeId, minimized, maximized, onSelect, onAdd, onCloseTab, onMaximize, onMinimize, onClose }: Props) {
    const t = useT();
    const activeRef = useRef<HTMLButtonElement>(null);
    const previousId = useRef(activeId);
    const activeTab = tabs.find(tab => tab.id === activeId);
    const ActiveIcon = icons[activeTab?.category ?? 'home'];
    useEffect(() => {
        activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        if (previousId.current !== activeId) activeRef.current?.focus({ preventScroll: true });
        previousId.current = activeId;
    }, [activeId]);

    const onTabKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
        let next: number | undefined;
        if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
        if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = tabs.length - 1;
        if (next !== undefined) { event.preventDefault(); onSelect(tabs[next].id); }
        if (event.key === 'Delete') { event.preventDefault(); onCloseTab(tabs[index].id); }
    };

    return <header className={`${styles.bar} ${minimized ? styles.minimized : ''}`}>
        {minimized && activeTab && <button type="button" onClick={onMinimize} className={styles.minimizedTitle} title={activeTab.title} aria-label="Restaurer le menu de gestion">
            <ActiveIcon aria-hidden="true" /><span>{activeTab.title}</span>
        </button>}
        {!minimized && <>
            <div className={styles.tabs} role="tablist" aria-label={t('serverGestion.window.tabs')}>
                {tabs.map((tab, index) => {
                    const Icon = icons[tab.category];
                    const selected = tab.id === activeId;
                    return <div key={tab.id} className={`${styles.tab} ${selected ? styles.selected : ''}`} role="presentation">
                        <button type="button" role="tab" id={`gestion-tab-${tab.id}`} aria-controls={`gestion-panel-${tab.id}`}
                            aria-selected={selected} tabIndex={selected ? 0 : -1} ref={selected ? activeRef : undefined}
                            title={tab.title} onClick={() => onSelect(tab.id)} onKeyDown={event => onTabKey(event, index)}>
                            <Icon aria-hidden="true" /><span>{tab.title}</span>
                        </button>
                        <button type="button" className={styles.closeTab} aria-label={t('serverGestion.window.closeTab', tab.title)}
                            title={t('serverGestion.window.closeTab', tab.title)} onClick={() => onCloseTab(tab.id)}><LuX aria-hidden="true" /></button>
                    </div>;
                })}
            </div>
            <button type="button" className={styles.add} aria-label={t('serverGestion.window.newTab')} title={t('serverGestion.window.newTab')} onClick={onAdd}><LuPlus aria-hidden="true" /></button>
        </>}
        <div className={styles.controls}>
            <button type="button" aria-label={minimized ? 'Restaurer' : 'Réduire'} title={minimized ? 'Restaurer' : 'Réduire'} onClick={onMinimize}>
                {minimized ? <LuSquare aria-hidden="true" /> : <LuMinus aria-hidden="true" />}
            </button>
            {!minimized && <button type="button" aria-label={t(maximized ? 'serverGestion.window.restoreSize' : 'serverGestion.window.maximize')}
                title={t(maximized ? 'serverGestion.window.restoreSize' : 'serverGestion.window.maximize')} onClick={onMaximize}>
                {maximized ? <LuCopy aria-hidden="true" /> : <LuSquare aria-hidden="true" />}
            </button>}
            <button type="button" className={styles.closeWindow} aria-label={t('serverGestion.dashboard.close')} title={t('serverGestion.dashboard.close')} onClick={onClose}><LuX aria-hidden="true" /></button>
        </div>
    </header>;
}

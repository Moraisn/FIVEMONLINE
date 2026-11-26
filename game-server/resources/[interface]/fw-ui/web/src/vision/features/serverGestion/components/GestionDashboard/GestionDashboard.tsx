import SearchScrollbar from './SearchScrollbar';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { FaMagnifyingGlass, FaXmark, FaLock } from 'react-icons/fa6';
import { LuArrowLeft, LuHouse, LuShield, LuSwords, LuGamepad2, LuImage, LuLayers3 } from 'react-icons/lu';
import { useT } from '@/i18n';
import { playOnClickSound } from '@/features/serverGestion/utils/playSound';
import { categories, getCategory, normalizeSearch, QUICK_ACCESS_IDS, readRecents, RECENTS_KEY, RECENTS_LIMIT, type CategoryId } from './navigation';
import styles from './GestionDashboard.module.scss';
import CategoryHeader from './CategoryHeader';
import Button from '../Button/Button';
import { searchPages, type SearchTarget } from './search';

interface ModuleItem { id: number; name: string; svg: ReactNode }
interface ExternalItem { id: string; name: string; iconPath: string; iconName: string }
interface Props {
    items: ModuleItem[];
    externalItems: ExternalItem[];
    allowedPages: number[];
    activeItem: number;
    homeVariant: 'dashboard' | 'search';
    category: CategoryId | 'home';
    onCategoryChange: (category: CategoryId | 'home') => void;
    refreshVersion: number;
    onOpen: (id: number) => void;
    onExternalOpen: (id: string) => void;
    onNavigateHome: () => void;
    onBack: () => void;
    canGoBack: boolean;
    isCategoryOverview: boolean;
    contextualSidebar?: ReactNode;
    sidebarDetails?: ReactNode;
    onOpenLanguage: () => void;
    languageActive: boolean;
    onOpenSearch: (target: SearchTarget) => void;
}
interface Card {
    key: string;
    name: string;
    resultPath?: string;
    icon: ReactNode;
    category: CategoryId;
    locked: boolean;
    open: () => void;
}

const sidebarCategoryIcons = {
    general: LuShield, illegal: LuSwords, gameplay: LuGamepad2, media: LuImage, system: LuLayers3,
};

// fw : icônes vectorielles (react-icons) au lieu des visuels Vision.
const categoryIcons: Record<CategoryId, ReactNode> = {
    general: <LuShield />, gameplay: <LuGamepad2 />, illegal: <LuSwords />, media: <LuImage />, system: <LuLayers3 />,
};
const landingCategoryIds: CategoryId[] = ['general', 'gameplay', 'illegal', 'media', 'system'];

export default function GestionDashboard({ items, externalItems, allowedPages, activeItem, homeVariant, category, onCategoryChange: setCategory, refreshVersion, onOpen, onExternalOpen, onNavigateHome, onBack, canGoBack, isCategoryOverview, contextualSidebar, sidebarDetails, onOpenLanguage, languageActive, onOpenSearch }: Props) {
    const t = useT();
    const headingId = useId();
    const searchScrollRef = useRef<HTMLDivElement>(null);
    const [query, setQuery] = useState('');
    const [recents, setRecents] = useState(readRecents);
    const permitted = (id: number) => allowedPages.length === 0 || allowedPages.includes(id);

    // Page 100 is still accepted by the existing Lua navigation.
    useEffect(() => { if (activeItem === 100) setCategory('system'); }, [activeItem, setCategory]);
    useEffect(() => { setQuery(''); }, [category]);
    useEffect(() => {
        if (refreshVersion > 0) { setQuery(''); setRecents(readRecents()); }
    }, [refreshVersion]);
    useEffect(() => {
        try { localStorage.setItem(RECENTS_KEY, JSON.stringify(recents)); } catch { /* NUI storage may be unavailable. */ }
    }, [recents]);

    const remember = (key: string) => setRecents(previous => [key, ...previous.filter(item => item !== key)].slice(0, RECENTS_LIMIT));
    const cards: Card[] = [
        ...items.filter(item => item.id !== 100).map(item => ({
            key: `internal:${item.id}`, name: item.name, icon: item.svg,
            category: getCategory(item.id), locked: !permitted(item.id),
            open: () => onOpen(item.id),
        })),
    ];
    const categoryName = (id: CategoryId) => t(`serverGestion.dashboard.categories.${id}`);
    const tokens = normalizeSearch(query).split(/\s+/).filter(Boolean);
    const results = cards.filter(card => {
        if (tokens.length) {
            const text = normalizeSearch(`${card.name} ${categoryName(card.category)}`);
            return tokens.every(token => text.includes(token));
        }
        return card.category === category;
    });
    if (tokens.length) {
        const deep = searchPages(query, t, id => items.find(item => item.id === id)?.name || '');
        for (const result of deep) {
            if (!permitted(result.target.id)) continue;
            results.push({ key: result.key, name: result.label, resultPath: result.path, icon: items.find(item => item.id === result.target.id)?.svg,
                category: getCategory(result.target.id), locked: false, open: () => onOpenSearch(result.target) });
        }
    }
    const quickAccess = QUICK_ACCESS_IDS.map(id => cards.find(card => card.key === `internal:${id}`)).filter((card): card is Card => !!card);
    const recentCards = recents.map(key => cards.find(card => card.key === key && !card.locked)).filter((card): card is Card => !!card);
    const isHome = category === 'home' && tokens.length === 0;
    const inModule = activeItem !== 0 && activeItem !== 100;
    const isLanding = homeVariant === 'search' && category === 'home' && !inModule;
    const selectedCategory = languageActive ? 'general' : inModule ? getCategory(activeItem) : category;
    const selectCategory = (id: CategoryId | 'home') => {
        setCategory(id); setQuery(''); playOnClickSound();
        onNavigateHome();
    };
    const landingCards: Card[] = landingCategoryIds.map(id => {
        return { key: `category:${id}`, name: categoryName(id), icon: categoryIcons[id],
            category: id, locked: false, open: () => selectCategory(id) };
    });

    const renderCard = (card: Card) => (
        <button key={card.key} type="button" className={styles.moduleCard}
            disabled={card.locked} title={card.locked ? `${card.name} — ${t('serverGestion.dashboard.restricted')}` : card.name}
            onClick={() => { if (card.locked) return; remember(card.key); playOnClickSound(); card.open(); }}>
            <span className={styles.moduleIcon} aria-hidden="true">{card.icon}</span>
            <span className={styles.moduleName}>{card.name}</span>
            <span className={styles.linkArrow} aria-hidden="true">›</span>
            {card.locked && <FaLock className={styles.lock} aria-hidden="true" />}
        </button>
    );

    const renderResult = (card: Card) => (
        <li key={card.key}>
            <button type="button" className={styles.searchResult} disabled={card.locked}
                title={card.locked ? t('serverGestion.dashboard.restricted') : undefined}
                onClick={() => { if (card.locked) return; remember(card.key); playOnClickSound(); card.open(); }}>
                <span className={styles.resultIcon} aria-hidden="true">{card.icon}</span>
                <span className={styles.resultCopy}>
                    <span className={styles.resultLabel}>{card.name}</span>
                    <span className={styles.resultPath}>{card.resultPath || categoryName(card.category)}</span>
                </span>
                <span className={styles.resultAction} aria-hidden="true">{card.locked ? <FaLock /> : '›'}</span>
            </button>
        </li>
    );

    return (
        <div className={`${styles.dashboard} ${isCategoryOverview ? styles.overview : ''} ${isLanding ? styles.landing : ''}`}>
            <aside className={styles.sidebar} hidden={isLanding}>
                {contextualSidebar || (inModule ? <div className={styles.themeSidebar}>
                    <nav className={styles.navigation} aria-label={categoryName(selectedCategory as CategoryId)}>
                        {cards.filter(card => card.category === selectedCategory).map(card => {
                            const selected = languageActive ? card.key === 'language' : card.key === `internal:${activeItem}`;
                            return <button key={card.key} disabled={card.locked} className={selected ? styles.selected : ''} aria-current={selected ? 'page' : undefined} onClick={() => { remember(card.key); card.open(); }}>
                                <span className={styles.themeIcon} aria-hidden="true">{card.icon}</span><span>{card.name}</span>
                            </button>;
                        })}
                    </nav>
                    {sidebarDetails}
                </div> : <>
                <div className={styles.categoryMenu}>
                    <nav className={`${styles.navigation} ${styles.categoryNavigation}`} aria-label={t('serverGestion.dashboard.navigation')}>
                        <button type="button" className={selectedCategory === 'home' ? styles.selected : ''} aria-current={selectedCategory === 'home' ? 'page' : undefined}
                            onClick={() => selectCategory('home')}><LuHouse aria-hidden="true" /><span>{t('serverGestion.dashboard.home')}</span></button>
                        {categories.map(({ id }) => {
                            const Icon = sidebarCategoryIcons[id];
                            return <button key={id} type="button" className={selectedCategory === id ? styles.selected : ''} aria-current={selectedCategory === id ? 'page' : undefined}
                                onClick={() => selectCategory(id)}><Icon aria-hidden="true" /><span>{categoryName(id)}</span></button>;
                        })}
                    </nav>
                </div>
                </>)}
                {!isCategoryOverview && <div className={styles.sidebarFooter}>
                    <Button
                        label={t('common.back')}
                        icon={<LuArrowLeft aria-hidden="true" />}
                        onClick={() => { setQuery(''); onBack(); }}
                        disabled={!canGoBack}
                    />
                </div>}
            </aside>
            <>{!inModule && isLanding && tokens.length > 0 && <SearchScrollbar key={query} target={searchScrollRef} itemCount={results.length} label="Défilement des résultats" />}<main className={`${styles.workspace} ${category !== 'home' ? styles.categoryWorkspace : ''} ${isLanding ? styles.landingWorkspace : ''}`} hidden={inModule}>
                <div className={`${styles.toolbar} ${isLanding ? styles.landingToolbar : ''}`} hidden={!isLanding}>
                    {isLanding && <header className={styles.homeBrand}>
                        <h1>{t('serverGestion.header.title')}</h1>
                        <p>{t('serverGestion.dashboard.homeSubtitle')}</p>
                    </header>}
                    <div className={`${styles.search} ${isLanding ? styles.landingSearch : ''}`} role="search">
                        <FaMagnifyingGlass aria-hidden="true" />
                        <input type="search" value={query} onChange={event => setQuery(event.target.value)}
                            aria-label={t('serverGestion.dashboard.search')} placeholder={t(isLanding ? 'serverGestion.dashboard.homeSearch' : 'serverGestion.dashboard.search')}
                            autoComplete="off" spellCheck={false} />
                        {query && <button type="button" aria-label={t('serverGestion.dashboard.clearSearch')} onClick={() => setQuery('')}><FaXmark /></button>}
                    </div>
                </div>
                <div ref={searchScrollRef} className={`${styles.scrollArea} ${isHome && !isLanding ? styles.homeLayout : ''} ${isLanding ? styles.landingContent : ''} ${isLanding && tokens.length ? styles.landingResults : ''}`}>
                    {isHome ? (isLanding ? <nav className={styles.homeCategories} aria-label={t('serverGestion.dashboard.navigation')}>
                        {landingCards.map(card => <button key={card.key} type="button" className={styles.homeCategory}
                            disabled={card.locked} title={card.locked ? t('serverGestion.dashboard.restricted') : undefined}
                            onClick={card.open}>
                            <span className={styles.homeIcon} aria-hidden="true">{card.icon}</span>
                            <span className={styles.homeLabel}>{card.name}</span>
                            {card.locked && <FaLock className={styles.lock} aria-hidden="true" />}
                        </button>)}
                    </nav> : <>
                        <section className={styles.section} aria-labelledby={`${headingId}-quick`}>
                            <h2 id={`${headingId}-quick`}>{t('serverGestion.dashboard.quickAccess')}</h2>
                            <div className={styles.moduleGrid}>{quickAccess.map(renderCard)}</div>
                        </section>
                        <section className={styles.section} aria-labelledby={`${headingId}-recent`}>
                            <h2 id={`${headingId}-recent`}>{t('serverGestion.dashboard.recent')}</h2>
                            {recentCards.length ? <div className={styles.moduleGrid}>{recentCards.map(renderCard)}</div>
                                : <div className={styles.emptyRecent}>{t('serverGestion.dashboard.noRecent')}</div>}
                        </section>
                        <section className={styles.categories} aria-labelledby={`${headingId}-categories`}>
                            <h2 id={`${headingId}-categories`}>{t('serverGestion.dashboard.allCategories')}</h2>
                            <div className={styles.categoryGrid}>
                                {categories.map(({ id }) => {
                                    const count = cards.filter(card => card.category === id && !card.locked).length;
                                    return <button key={id} type="button" className={styles.categoryCard} onClick={() => selectCategory(id)}>
                                        <span className={styles.categoryIcon} aria-hidden="true">{categoryIcons[id]}</span><span>{categoryName(id)}</span>
                                        <small>{t(count === 1 ? 'serverGestion.dashboard.moduleCount' : 'serverGestion.dashboard.modulesCount', count)}</small>
                                    </button>;
                                })}
                            </div>
                        </section>
                    </>) : <section className={styles.section} aria-labelledby={`${headingId}-results`}>
                        {tokens.length ? <div className={styles.resultHeading}>
                            <h2 id={`${headingId}-results`}>{t('serverGestion.dashboard.results')}</h2>
                            <span role="status">{t(results.length === 1 ? 'serverGestion.dashboard.moduleCount' : 'serverGestion.dashboard.modulesCount', results.length)}</span>
                        </div> : <CategoryHeader category={category as CategoryId} headingId={`${headingId}-results`} level={2} />}
                        {results.length ? (tokens.length ? <ul className={styles.searchResults}>{results.map(renderResult)}</ul> : <div className={styles.moduleLinks}>{results.map(renderCard)}</div>)
                            : <div className={styles.emptyResults}><FaMagnifyingGlass aria-hidden="true" /><p>{t('serverGestion.dashboard.noResults')}</p></div>}
                    </section>}
                </div>
            </main></>
        </div>
    );
}

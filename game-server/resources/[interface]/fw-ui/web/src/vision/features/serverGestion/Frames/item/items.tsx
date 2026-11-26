import GestionActions from '@/features/serverGestion/components/GestionActions';
import React, { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import { IConsumable, IDrug, IItem, IWeapon, TCategory, TItemTypes } from './types';
import { useNuiEvent } from '@/hook';
import { getCdnUrl2 } from '@utils/misc';
import { errorText, rpc } from '../../fw/api';
import { useSaveToastStore } from '@/store/useSaveToastStore';
import { useT } from '@/i18n';
import { playOnClickSound } from '@/features/serverGestion/utils/playSound';
import MediaCdn from "@/components/mediaCdn/mediaCdn";
import styles from "./item.module.scss";
import Button from "../../components/Button/Button";
import Toggle from "../../components/Toggle";
import CustomSelect from "../../components/CustomSelect/CustomSelect";
import { useConfirm } from "../../components/ConfirmPopup/useConfirm";
import { SectionHeader } from '../../components/ListGroup';

// fw : catalogue = table `items` de fw-core (routes gestion.items / itemSave / itemDisable, permission gestion.items).
// Les champs propres au type (faim, soif, prop, munitions…) vivent dans `data` côté serveur et sont « aplatis » ici
// comme dans Vision. Supprimer = désactiver (des inventaires peuvent encore contenir l'item).
type ServerItem = { name: string; label: string; weight: number; type: TItemTypes; data: Record<string, unknown>; image: string | null; stackable: boolean; usable: boolean; enabled: boolean };
const BASE_KEYS = ['name', 'label', 'weight', 'type', 'image', 'stackable', 'usable', 'enabled'];
const fromServer = (list: ServerItem[]): IItem[] => list.filter(i => i.enabled).map(i => ({
    buyPrice: 0, permanent: false, premium: false, prop: '', ...i.data,
    name: i.name, label: i.label, weight: i.weight, type: i.type, image: i.image ?? `assets/items/${i.name}.webp`, stackable: i.stackable, usable: i.usable, enabled: true,
}) as IItem);
const toServer = (item: IItem) => {
    const data: Record<string, unknown> = { type: item.type };
    for (const [k, v] of Object.entries(item)) if (!BASE_KEYS.includes(k) && v !== undefined) data[k] = v;
    return { name: item.name, label: item.label, weight: Number(item.weight) || 0, type: item.type, data, image: item.image ?? '',
        stackable: item.stackable ?? item.type !== 'weapon', usable: item.usable ?? ['consumable', 'weapon', 'ammo', 'gpb', 'drugs', 'clothes'].includes(item.type), enabled: true };
};

type SortKey = 'alphaAsc' | 'alphaDesc' | 'weightAsc' | 'weightDesc' | 'priceAsc' | 'priceDesc';

const SORT_KEYS: SortKey[] = ['alphaAsc', 'alphaDesc', 'weightAsc', 'weightDesc', 'priceAsc', 'priceDesc'];

const Item: React.FC = () => {
    const t = useT();
    const SORT_OPTIONS: { value: SortKey; label: string }[] = SORT_KEYS.map(k => ({
        value: k,
        label: t(`serverGestion.items.sortOptions.${k}`),
    }));
    const CATEGORIES_LOCAL: TCategory[] = [
        { name: t("serverGestion.items.categories.consumable"), page: "consumable", icon: <MediaCdn path="assets/gestion-serveur" name="food.svg" /> },
        { name: t("serverGestion.items.categories.weapon"), page: "weapon", icon: <MediaCdn path="assets/gestion-serveur" name="weapon.svg" /> },
        { name: t("serverGestion.items.categories.objects"), page: "objects", icon: <MediaCdn path="assets/gestion-serveur" name="object.png" /> },
        { name: t("serverGestion.items.categories.drugs"), page: "drugs", icon: <MediaCdn path="assets/gestion-serveur" name="drug.svg" /> },
        { name: t("serverGestion.items.categories.ammo"), page: "ammo", icon: <MediaCdn path="assets/gestion-serveur" name="weapon.svg" /> },
        { name: t("serverGestion.items.categories.gpb"), page: "gpb", icon: <MediaCdn path="assets/gestion-serveur" name="weapon.svg" /> },
        { name: "Vêtements", page: "clothes", icon: <MediaCdn path="assets/gestion-serveur" name="object.png" /> },
        { name: "Clés", page: "keys", icon: <MediaCdn path="assets/gestion-serveur" name="object.png" /> },
    ];
    const { showConfirm } = useConfirm();
    const [items, setItems] = useState<IItem[]>([]);
    const [selectedCategory, setSelectedCategory] = useState<TItemTypes>("consumable");
    const [originalItem, setOriginalItem] = useState<IItem | undefined>(undefined);
    const [editItem, setEditItem] = useState<IItem | undefined>(undefined);
    const [filter, setFilter] = useState("");
    const [globalSearch, setGlobalSearch] = useState(false);

    // Tri + filtres avances
    const [sortBy, setSortBy] = useState<SortKey>('alphaAsc');
    const [premiumOnly, setPremiumOnly] = useState(false);
    const [permanentOnly, setPermanentOnly] = useState(false);
    const [weightMin, setWeightMin] = useState<string>('');
    const [weightMax, setWeightMax] = useState<string>('');
    const [priceMin, setPriceMin] = useState<string>('');
    const [priceMax, setPriceMax] = useState<string>('');
    const [filtersOpen, setFiltersOpen] = useState(false);

    const nameRef = useRef<HTMLInputElement>(null);

    const showToast = useSaveToastStore(st => st.show);
    const [loadError, setLoadError] = useState<string | null>(null);
    const apply = useCallback((r: { ok: true; data: ServerItem[] } | { ok: false; data: string }) => {
        if (r.ok) { setItems(fromServer(r.data)); setLoadError(null); return true; }
        setLoadError(errorText(r.data));
        return false;
    }, []);
    useEffect(() => { void rpc<ServerItem[]>('gestion.items', {}, []).then(apply); }, [apply]);

    // Les sauvegardes serveur sont diffusées par item, sans rouvrir la gestion.
    useNuiEvent<Record<string, any>>('nui:items:bulkUpdate', changes => {
        setItems(previous => previous.flatMap(item => {
            const raw = changes[item.name];
            if (!raw) return [item];
            if (raw === 'delete') return [];
            const data = raw.data ?? {};
            return [{ ...item, label: raw.label ?? item.name, weight: raw.weight ?? 0.1,
                image: raw.image ?? item.image, premium: !!raw.premium, permanent: !!raw.perm,
                type: data.type ?? (item.name.includes('weapon_') ? 'weapon' : 'objects'),
                buyPrice: data.buyPrice ?? 0, hunger: Number(data.hunger) || 0,
                thirst: Number(data.thirst) || 0, expiration: Number(data.expiration) || null,
                anim: data.anim ?? '', prop: data.prop ?? '', alcool: !!data.alcool,
                duration: data.duration, effect: data.effect, ammoType: data.ammoType }];
        }));
    });

    useEffect(() => {
        if (!originalItem || !editItem) return;
        const latest = items.find(item => item.name === originalItem.name);
        if (latest === originalItem) return;
        if (!latest) {
            setOriginalItem(undefined);
            setEditItem(undefined);
            return;
        }
        // Rafraîchir la fiche sélectionnée sans perdre sa saisie non sauvegardée.
        const draft = { ...latest };
        for (const key of Object.keys(editItem)) {
            if (editItem[key] !== originalItem[key]) draft[key] = editItem[key];
        }
        setOriginalItem(latest);
        setEditItem(draft);
    }, [items, originalItem, editItem]);

    const matchesFilter = useCallback((item: IItem, q: string) => {
        if (!q) return true;
        return item.name.toLowerCase().includes(q) || item.label.toLowerCase().includes(q);
    }, []);

    // Applique tous les filtres avances (premium, permanent, ranges poids/prix)
    const matchesAdvanced = useCallback((item: IItem) => {
        if (premiumOnly && !item.premium) return false;
        if (permanentOnly && !item.permanent) return false;
        const wMin = weightMin === '' ? null : parseFloat(weightMin);
        const wMax = weightMax === '' ? null : parseFloat(weightMax);
        if (wMin !== null && !isNaN(wMin) && item.weight < wMin) return false;
        if (wMax !== null && !isNaN(wMax) && item.weight > wMax) return false;
        const pMin = priceMin === '' ? null : parseFloat(priceMin);
        const pMax = priceMax === '' ? null : parseFloat(priceMax);
        if (pMin !== null && !isNaN(pMin) && item.buyPrice < pMin) return false;
        if (pMax !== null && !isNaN(pMax) && item.buyPrice > pMax) return false;
        return true;
    }, [premiumOnly, permanentOnly, weightMin, weightMax, priceMin, priceMax]);

    const sortItems = useCallback((arr: IItem[]) => {
        const copy = [...arr];
        switch (sortBy) {
            case 'alphaAsc':   copy.sort((a, b) => a.label.localeCompare(b.label)); break;
            case 'alphaDesc':  copy.sort((a, b) => b.label.localeCompare(a.label)); break;
            case 'weightAsc':  copy.sort((a, b) => (a.weight ?? 0) - (b.weight ?? 0)); break;
            case 'weightDesc': copy.sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0)); break;
            case 'priceAsc':   copy.sort((a, b) => (a.buyPrice ?? 0) - (b.buyPrice ?? 0)); break;
            case 'priceDesc':  copy.sort((a, b) => (b.buyPrice ?? 0) - (a.buyPrice ?? 0)); break;
        }
        return copy;
    }, [sortBy]);

    // Items affiches dans la grid : si globalSearch, on ignore selectedCategory
    const filteredItems = useMemo(() => {
        const q = filter.toLowerCase();
        const filtered = items.filter(i =>
            (globalSearch ? true : i.type === selectedCategory)
            && matchesFilter(i, q)
            && matchesAdvanced(i)
        );
        return sortItems(filtered);
    }, [items, selectedCategory, filter, globalSearch, matchesFilter, matchesAdvanced, sortItems]);

    // Comptes par categorie : reflete tous les filtres (search + filtres avances)
    const categoryCounts = useMemo(() => {
        const q = filter.toLowerCase();
        return items.reduce((acc, item) => {
            if (q && !matchesFilter(item, q)) return acc;
            if (!matchesAdvanced(item)) return acc;
            acc[item.type] = (acc[item.type] || 0) + 1;
            return acc;
        }, {} as Record<string, number>);
    }, [items, filter, matchesFilter, matchesAdvanced]);

    const activeFilterCount =
        (premiumOnly ? 1 : 0) +
        (permanentOnly ? 1 : 0) +
        (weightMin !== '' ? 1 : 0) +
        (weightMax !== '' ? 1 : 0) +
        (priceMin !== '' ? 1 : 0) +
        (priceMax !== '' ? 1 : 0) +
        (sortBy !== 'alphaAsc' ? 1 : 0);

    const resetFilters = () => {
        setSortBy('alphaAsc');
        setPremiumOnly(false);
        setPermanentOnly(false);
        setWeightMin('');
        setWeightMax('');
        setPriceMin('');
        setPriceMax('');
    };

    const handleUpdateField = useCallback((key: string, value: any) => {
        setEditItem(prev => {
            if (!prev) return prev;

            if (key === "name") {
                const exists = items.some(i => i.name === value && i.name !== originalItem?.name);
                nameRef.current?.setCustomValidity(exists ? "Ce nom est déjà utilisé" : "");
                nameRef.current?.reportValidity();
                if (exists) return prev;
            }

            return { ...prev, [key]: value };
        });
    }, [items, originalItem]);

    const handleGive = () => {
        if (!originalItem) return;
        void rpc('gestion.itemGiveSelf', { item: originalItem.name, count: 1 }).then(r => r.ok ? showToast('Item reçu') : setLoadError(errorText(r.data)));
    };

    const selectItem = (item: IItem) => {
        // Re-clic sur l'item deja selectionne → deselection (ferme le panel d'edition)
        if (originalItem?.name === item.name) {
            setOriginalItem(undefined);
            setEditItem(undefined);
            return;
        }
        setOriginalItem(item);
        setEditItem({ ...item });
    };

    const handleAdd = () => {
        const newName = "item_" + Math.random().toString(36).substring(2, 7);
        const newItem: IItem = {
            name: newName,
            label: "Nouvel Item",
            weight: 0.1,
            buyPrice: 0,
            permanent: false,
            premium: false,
			prop: "",
            image: "assets/gestion-serveur/question.svg",
            type: selectedCategory,
        };

        setItems(prev => [...prev, newItem]); // fw : enregistré au clic sur « Sauvegarder »
        selectItem(newItem);
        playOnClickSound();
    };

    const handleDuplicate = () => {
        if (!originalItem) return;
        const duplicatedItem = {
            ...originalItem,
            name: `${originalItem.name}_copy`,
            label: `${originalItem.label} (Copy)`
        };

        setItems(prev => [...prev, duplicatedItem]);
        selectItem(duplicatedItem);
        playOnClickSound();
    };

    const handleSave = () => {
		if (!editItem) return;

		const previous = originalItem;
		const item = editItem;
		playOnClickSound();
		void (async () => {
			const r = await rpc<ServerItem[]>('gestion.itemSave', toServer(item));
			if (!apply(r)) return;
			// Renommage de l'identifiant : nouvel item créé, l'ancien est désactivé.
			if (previous && previous.name !== item.name) await rpc<ServerItem[]>('gestion.itemDisable', { name: previous.name }).then(r2 => { if (r2.ok) apply(r2); });
			setOriginalItem(item);
			showToast('Sauvegardé');
		})();
	};

	const handleDelete = () => {
		if (!originalItem) return;

		const name = originalItem.name;
		setOriginalItem(undefined);
		setEditItem(undefined);
		void rpc<ServerItem[]>('gestion.itemDisable', { name }).then(r => {
			// Item jamais enregistré : simple retrait local.
			if (!r.ok && r.data === 'NOT_FOUND') { setItems(list => list.filter(i => i.name !== name)); return; }
			apply(r);
		});
	};

    const hasSelection = !!(originalItem && editItem);

    return (
        <div className={styles.root}>
            {loadError && <p style={{ color: '#ff6b6b', fontFamily: 'Montserrat', fontSize: '0.7vw' }}>{loadError}</p>}
            <div className={`${styles.body} ${hasSelection ? styles.bodyEditing : ''}`}>
                {/* Left column - Categories */}
                <div className={styles.column}>
                    <div className={styles.categories}>
                        <SectionHeader title={t("serverGestion.items.categoriesTitle")} icon="catalogue.svg" iconPath="assets/icons" />
                        <div>
                            {CATEGORIES_LOCAL.map((c) => (
                                <div key={c.page} className={`${styles.catItem} ${selectedCategory === c.page ? styles.catActive : ""}`} onClick={() => setSelectedCategory(c.page)}>
                                    <div className={styles.catLabel}>
                                        {c.icon} {c.name}
                                    </div>
                                    <div className={styles.catCount}>{categoryCounts[c.page] || 0}</div>
                                </div>
                            ))}
                        </div>
                        <div className={styles.catSearch}>
                            <input type="text" placeholder={t("serverGestion.items.searchPh")} value={filter} onChange={(e) => setFilter(e.target.value)} />
                            <MediaCdn path="assets/gestion-serveur" name="search.svg" />
                        </div>
                        <label className={styles.catGlobalToggle}>
                            <input type="checkbox" checked={globalSearch} onChange={(e) => setGlobalSearch(e.target.checked)} />
                            <span>{t("serverGestion.items.globalSearch")}</span>
                        </label>

                        <button
                            type="button"
                            className={`${styles.filtersToggle} ${filtersOpen ? styles.filtersToggleOpen : ''}`}
                            onClick={() => setFiltersOpen(o => !o)}
                        >
                            <span>{t("serverGestion.items.filtersSort")}</span>
                            {activeFilterCount > 0 && <span className={styles.filtersBadge}>{activeFilterCount}</span>}
                            <span className={styles.filtersChevron}>{filtersOpen ? '▴' : '▾'}</span>
                        </button>

                        {filtersOpen && (
                            <div className={styles.filtersPanel}>
                                <div className={styles.filtersGroup}>
                                    <div className={styles.filtersGroupLabel}>{t("serverGestion.items.sort")}</div>
                                    <CustomSelect
                                        value={sortBy}
                                        onChange={(v) => setSortBy(v as SortKey)}
                                        options={SORT_OPTIONS}
                                    />
                                </div>

                                <div className={styles.filtersGroup}>
                                    <div className={styles.filtersGroupLabel}>{t("serverGestion.items.state")}</div>
                                    <label className={styles.filtersCheck}>
                                        <input type="checkbox" checked={premiumOnly} onChange={(e) => setPremiumOnly(e.target.checked)} />
                                        <span>{t("serverGestion.items.premiumOnly")}</span>
                                    </label>
                                    <label className={styles.filtersCheck}>
                                        <input type="checkbox" checked={permanentOnly} onChange={(e) => setPermanentOnly(e.target.checked)} />
                                        <span>{t("serverGestion.items.permanentOnly")}</span>
                                    </label>
                                </div>

                                <div className={styles.filtersGroup}>
                                    <div className={styles.filtersGroupLabel}>{t("serverGestion.items.weight")}</div>
                                    <div className={styles.filtersRange}>
                                        <input type="number" step="0.1" placeholder={t("serverGestion.items.min")} value={weightMin} onChange={(e) => setWeightMin(e.target.value)} />
                                        <span className={styles.filtersRangeDash}>—</span>
                                        <input type="number" step="0.1" placeholder={t("serverGestion.items.max")} value={weightMax} onChange={(e) => setWeightMax(e.target.value)} />
                                    </div>
                                </div>

                                <div className={styles.filtersGroup}>
                                    <div className={styles.filtersGroupLabel}>{t("serverGestion.items.buyPrice")}</div>
                                    <div className={styles.filtersRange}>
                                        <input type="number" step="1" placeholder={t("serverGestion.items.min")} value={priceMin} onChange={(e) => setPriceMin(e.target.value)} />
                                        <span className={styles.filtersRangeDash}>—</span>
                                        <input type="number" step="1" placeholder={t("serverGestion.items.max")} value={priceMax} onChange={(e) => setPriceMax(e.target.value)} />
                                    </div>
                                </div>

                                {activeFilterCount > 0 && (
                                    <button type="button" className={styles.filtersReset} onClick={resetFilters}>
                                        {t("serverGestion.items.reset")}
                                    </button>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {/* Middle column - Items grid */}
                <div className={styles.column}>
                    <div className={styles.mainSection}>
                        <SectionHeader title={t("serverGestion.items.listTitle")} icon="item.svg" iconPath="assets/icons" />
                        <SectionHeader
                            title={
                                globalSearch && filter
                                    ? t(filteredItems.length > 1 ? "serverGestion.items.globalSearchResultsPlural" : "serverGestion.items.globalSearchResultsSingular", filteredItems.length)
                                    : filter
                                        ? t(filteredItems.length > 1 ? "serverGestion.items.categoryResultsPlural" : "serverGestion.items.categoryResultsSingular", selectedCategory.toUpperCase(), filteredItems.length)
                                        : selectedCategory.toUpperCase()
                            }
                            subtitle
                        />
                        <div className={`${styles.gridContent} ${styles.scrollbar}`}>
                            {!globalSearch && (
                                <div className={styles.gridCard} onClick={handleAdd}>
                                    <div className={styles.addIcon}>+</div>
                                    <div className={styles.gridCardLabel}>{t("serverGestion.items.createItem")}</div>
                                </div>
                            )}
                            {filteredItems.map((item) => (
                                <div key={item.name} className={`${styles.gridCard} ${originalItem?.name === item.name ? styles.gridCardSelected : ""}`} onClick={() => selectItem(item)}>
                                    <img src={getCdnUrl2(item.image)} alt={item.label} />
                                    <div className={styles.gridCardLabel}>{item.label}</div>
                                </div>
                            ))}
                            {filteredItems.length === 0 && (globalSearch || filter) && (
                                <div className={styles.emptyResult}>
                                    <MediaCdn path="assets/gestion-serveur" name="search.svg" />
                                    <span>{t("serverGestion.items.noMatch")}</span>
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* Right column - Edit panel */}
                {originalItem && editItem && (
                    <div className={styles.column}>
                        <div className={styles.editPanel} key={originalItem.name}>
                            <SectionHeader title={t("serverGestion.items.edition")} icon="name.svg" />
                            <div className={styles.preview}>
                                <img className={styles.previewImg} src={getCdnUrl2(editItem.image)} alt={editItem.name} />
                                <div className={styles.previewInfos}>
                                    <div className={styles.previewName}>{originalItem.label}</div>
                                    <div className={styles.previewCategory}>{originalItem.type}</div>
                                </div>
                            </div>

                            <div className={`${styles.metadata} ${styles.scrollbar}`}>
                                <SectionHeader title={t("serverGestion.items.generalProps")} subtitle icon="name.svg" />

                                <Field label={t("serverGestion.items.category")} icon="type.svg" isDirty={originalItem.type !== editItem.type}>
                                    <CustomSelect
                                        value={editItem.type}
                                        onChange={(v) => handleUpdateField("type", v)}
                                        options={CATEGORIES_LOCAL.map(c => ({ value: c.page, label: c.name }))}
                                    />
                                </Field>

                                <Field label={t("serverGestion.items.uniqueId")} icon="type.svg" isDirty={originalItem.name !== editItem.name}>
                                    <input ref={nameRef} type="text" value={editItem.name} onChange={e => handleUpdateField("name", e.target.value)} />
                                </Field>

                                <Field label={t("serverGestion.items.label")} icon="name.svg" isDirty={originalItem.label !== editItem.label}>
                                    <input type="text" value={editItem.label} onChange={e => handleUpdateField("label", e.target.value)} />
                                </Field>

                                <Field label={t("serverGestion.items.weightLabel")} icon="weight.svg" isDirty={originalItem.weight !== editItem.weight}>
                                    <input type="number" step="0.01" value={editItem.weight} onChange={e => handleUpdateField("weight", parseFloat(e.target.value))} />
                                </Field>

                                <Field label={t("serverGestion.items.buyPriceLabel")} icon="money.svg" isDirty={originalItem.buyPrice !== editItem.buyPrice} hint={t("serverGestion.items.buyPriceHint")}>
                                    <input type="number" value={editItem.buyPrice} onChange={e => handleUpdateField("buyPrice", parseInt(e.target.value))} />
                                </Field>

                                <Field label={t("serverGestion.items.imageUrl")} icon="image.svg" isDirty={originalItem.image !== editItem.image}>
                                    <input type="text" value={editItem.image} onChange={e => handleUpdateField("image", e.target.value)} />
                                </Field>

                                <Field label={t("serverGestion.items.props")} icon="prop.svg" isDirty={originalItem.prop !== editItem.prop}>
                                    <input type="text" value={editItem.prop} onChange={e => handleUpdateField("prop", e.target.value)} />
                                </Field>

                                <Field label={t("serverGestion.items.premium")} icon="premium.svg" isDirty={originalItem.premium !== editItem.premium}>
                                    <Toggle checked={editItem.premium} onChange={(v) => handleUpdateField("premium", v)} />
                                </Field>

                                <Field label={t("serverGestion.items.permanent")} icon="permanent.svg" isDirty={originalItem.permanent !== editItem.permanent}>
                                    <Toggle checked={editItem.permanent} onChange={(v) => handleUpdateField("permanent", v)} />
                                </Field>

                                <SectionHeader title={t("serverGestion.items.specifications")} subtitle icon="name.svg" />

                                {editItem.type === "consumable" && (
                                    <>
                                        <Field label={t("serverGestion.items.hunger")} icon="hunger.svg" isDirty={(originalItem as IConsumable).hunger !== (editItem as IConsumable).hunger}>
                                            <input type="number" value={(editItem as IConsumable).hunger ?? ''} max="100" onChange={e => handleUpdateField("hunger", e.target.value === '' ? undefined : Number(e.target.value))} />
                                        </Field>
                                        <Field label={t("serverGestion.items.thirst")} icon="thirst.svg" isDirty={(originalItem as IConsumable).thirst !== (editItem as IConsumable).thirst}>
                                            <input type="number" value={(editItem as IConsumable).thirst ?? ''} max="100" onChange={e => handleUpdateField("thirst", e.target.value === '' ? undefined : Number(e.target.value))} />
                                        </Field>
                                        <Field label={t("serverGestion.items.expirationEnabled")} icon="expiry.svg" isDirty={!!(originalItem as IConsumable).expiration !== !!(editItem as IConsumable).expiration}>
                                            <Toggle checked={!!(editItem as IConsumable).expiration} onChange={(v) => handleUpdateField("expiration", v ? ((originalItem as IConsumable).expiration || 3) : null)} />
                                        </Field>
                                        {!!(editItem as IConsumable).expiration && (
                                            <Field label={t("serverGestion.items.expiration")} icon="expiry.svg" isDirty={(originalItem as IConsumable).expiration !== (editItem as IConsumable).expiration}>
                                                <input type="number" min="1" value={(editItem as IConsumable).expiration ?? ''} onChange={e => {
                                                    const n = parseInt(e.target.value);
                                                    handleUpdateField("expiration", isNaN(n) ? null : n);
                                                }} />
                                            </Field>
                                        )}
                                        <Field label={t("serverGestion.items.animation")} icon="anim.svg" isDirty={(originalItem as IConsumable).anim !== (editItem as IConsumable).anim}>
											<CustomSelect
												value={(editItem as IConsumable).anim || 'drink'}
												onChange={(v) => handleUpdateField("anim", v)}
												options={[
													{ value: "eat", label: t("serverGestion.items.eat") },
													{ value: "drink", label: t("serverGestion.items.drink") },
												]}
											/>
                                        </Field>
                                        <Field label={t("serverGestion.items.alcool")} icon="thirst.svg" isDirty={!!(originalItem as IConsumable).alcool !== !!(editItem as IConsumable).alcool}>
                                            <Toggle checked={!!(editItem as IConsumable).alcool} onChange={(v) => handleUpdateField("alcool", v)} />
                                        </Field>
                                    </>
                                )}

                                {editItem.type === "weapon" && (
                                    <Field label={t("serverGestion.items.ammoType")} icon="ammo.svg" isDirty={(originalItem as IWeapon).ammoType !== (editItem as IWeapon).ammoType}>
                                        <input type="text" value={(editItem as IWeapon).ammoType} onChange={e => handleUpdateField("ammoType", e.target.value)} />
                                    </Field>
                                )}

                                {editItem.type === "drugs" && (
                                    <>
                                        <Field label={t("serverGestion.items.effectStrength")} icon="strength.svg" isDirty={(originalItem as IDrug).effect !== (editItem as IDrug).effect}>
                                            <input type="number" value={(editItem as IDrug).effect} onChange={e => handleUpdateField("effect", parseInt(e.target.value))} />
                                        </Field>
                                        <Field label={t("serverGestion.items.durationSec")} icon="time.svg" isDirty={(originalItem as IDrug).duration !== (editItem as IDrug).duration}>
                                            <input type="number" value={(editItem as IDrug).duration} onChange={e => handleUpdateField("duration", parseInt(e.target.value))} />
                                        </Field>
                                    </>
                                )}
                            </div>

                            <SectionHeader title={t("serverGestion.items.actions")} icon="name.svg" />
<GestionActions className={styles.actionsFooter}>
                                <div className={styles.actionsRow}>
                                    <Button label={t("serverGestion.items.duplicate")} onClick={handleDuplicate} />
                                    <Button label={t("serverGestion.items.give")} onClick={handleGive} />
                                </div>
                                <div className={styles.actionsRow}>
                                    <Button label={t("serverGestion.items.save")} onClick={handleSave} variant="save" />
                                    <Button label={t("serverGestion.items.delete")} onClick={() => {
                                        showConfirm({
                                            title: t("serverGestion.items.deleteTitle"),
                                            message: t("serverGestion.items.deleteMessage", originalItem.label),
                                            onConfirm: handleDelete,
                                        });
                                    }} variant="danger" />
                                </div>
                            </GestionActions>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

const Field: React.FC<{ label: string; icon: string; isDirty: boolean; hint?: string; children: React.ReactNode }> = ({ label, icon, isDirty, hint, children }) => (
    <div className={hint ? `${styles.fieldRow} ${styles.fieldRowWithHint}` : styles.fieldRow}>
        <div className={styles.fieldIcon}><MediaCdn path="assets/gestion-serveur" name={icon} /></div>
        <div className={styles.fieldLabel}>
            {label}
            {isDirty && <span className={styles.dirtyDot}></span>}
        </div>
        <div className={styles.fieldValue}>{children}</div>
        {hint && <div className={styles.fieldHint}>{hint}</div>}
    </div>
);

export default Item;

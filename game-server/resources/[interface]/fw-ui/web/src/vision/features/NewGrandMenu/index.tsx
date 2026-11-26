import { LockerAccess } from "./LockerPin";
import ProgressBarStat from "@/features/escapeMenu/components/PacksComponents/ProgressBarStat/ProgressBarStat";
import ClothingScrollbar from './ClothingScrollbar';

import StudioMenuBlur from "@/features/characterCration/utils/StudioMenuBlur";
import ShopBrandLogo from './ShopBrandLogo';
import ReadyCategoryTabs, {readyCategoryLabels} from './ReadyCategoryTabs';
import DeferredClothingImage from "./DeferredClothingImage";
import ClothingCart from "./ClothingCart";

import "./index.scss";
import "./activity-center.scss";
import "./dealer-shop.scss";
import dealerCategoryImages from "./dealerCategoryImages";
import MaleTopImage from "./MaleTopImage";
import ClothingPreview, {hasClothingPreview} from "./ClothingPreview";
import BarberEyebrowPreview from "./BarberEyebrowPreview";
import BarberEyePreview from "./BarberEyePreview";
import BarberHairPreview from "./BarberHairPreview";

import React, {useState, useEffect, useRef, useLayoutEffect} from "react";
import {fetchNui as requestNui, useNuiEvent} from "@/hook";
import {useBackspaceKey, useEnterKey, useEscapeKey} from "@hooks/useKeys.tsx";
import {playCategoryWhoosh, playBoutiqueEnter, playBoutiqueLeave, playOnClickSound, playOnHoverSound} from "@utils/playSound";
import {CATALOGUE_IMAGE_CACHE_VERSION, cssUrl, getCdnUrl2, withCdnCacheVersion} from "@/utils";
import {getCurrencySymbol} from "@utils/currency";
import textToStyled from "@utils/textToStyled.tsx";
import {FULL_COLORS} from "@/staticData";
import { useT } from "@/i18n";

const bincoCategoryImages: Record<string, string> = {
    torso2: "https://cdn.visionrp.fr/vision-cdn-v2/binco-hd/torso2-v2.webp",
    pants: "https://cdn.visionrp.fr/vision-cdn-v2/binco-hd/leg-v2.webp",
    shoes: "https://cdn.visionrp.fr/vision-cdn-v2/binco-hd/shoes-v2.webp",
    mask: "https://cdn.visionrp.fr/vision-cdn-v2/binco-hd/mask-v2.webp",
    hat: "https://cdn.visionrp.fr/vision-cdn-v2/binco-hd/hat-v2.webp",
    glasses: "https://cdn.visionrp.fr/vision-cdn-v2/binco-hd/glasses-v2.webp",
    bag: "https://cdn.visionrp.fr/vision-cdn-v2/binco-hd/bag-v2.webp",
    accessory: "https://cdn.visionrp.fr/vision-cdn-v2/binco-hd/accessory-v2.webp",
};
const appearanceCatalogues = new Set([
    "clotheComponentShop", "VangelicoShopId", "VangelicoShopVar",
    "SheNailsShopId", "SheNailsShopVar", "masqueId", "masqueVar",
    "barberShopId", "TattooShopId",
]);

const capturedImageCatalogueEvents: Record<string, Set<string>> = {
    clothes: new Set(["clotheComponentShopGestion", "masqueComponentShopGestion"]),
    vangelico: new Set(["vangelicoComponentShopGestion"]),
    barber: new Set(["barberGestion", "barberShopId"]),
    shenails: new Set(["shenailsGestion"]),
    tattoo: new Set(["tattooGestion"]),
    vehicle_image: new Set(["locationGestion", "skateshopGestion", "cardealerCatalogueGestionList", "vehicleCatalogueGestion"]),
};

// Le CDN historique repond avec une image placeholder et un HTTP 200 pour ces
// objets absents. `onError` ne peut donc pas les detecter. Tant qu'ils ne sont
// pas recaptures, afficher leur ID evite une fausse vignette en damier.
const unavailableLegacyCatalogueImages = new Set([
    'outfits_greenscreener/female/clothing/mask/297.webp',
    'outfits_greenscreener/female/clothing/mask/298.webp',
    'outfits_greenscreener/female/clothing/mask/322.webp',
    'outfits_greenscreener/female/clothing/mask/323.webp',
    'outfits_greenscreener/female/clothing/mask/324.webp',
    'outfits_greenscreener/female/clothing/mask/348.webp',
    'outfits_greenscreener/female/clothing/mask/368.webp',
    'outfits_greenscreener/female/clothing/mask/369.webp',
    'outfits_greenscreener/female/clothing/mask/370.webp',
    'outfits_greenscreener/female/clothing/mask/376.webp',
    'outfits_greenscreener/female/clothing/mask/377.webp',
    'outfits_greenscreener/male/clothing/mask/249.webp',
    'outfits_greenscreener/male/clothing/mask/250.webp',
    'outfits_greenscreener/male/clothing/mask/257.webp',
    'outfits_greenscreener/male/clothing/bag/9.webp',
    'outfits_greenscreener/male/clothing/bag/20.webp',
    'outfits_greenscreener/male/clothing/bag/30.webp',
    'outfits_greenscreener/male/clothing/shoes/13.webp',
    'outfits_greenscreener/male/clothing/shoes/33.webp',
    'outfits_greenscreener/female/props/watch/1.webp',
    'outfits_greenscreener/male/clothing/accessory/369.webp',
]);

const isUnavailableLegacyCatalogueImage = (image?: string): boolean => {
    if (!image) return false;
    const normalized = image
        .split(/[?#]/, 1)[0]
        .replace(/^https?:\/\/cdn\.visionrp\.fr\/vision-cdn-v2\//i, '')
        .replace(/^\/+/, '');
    return unavailableLegacyCatalogueImages.has(normalized);
};

interface PriceCurve {
    base: number;
    min: number;
    max: number;
    target: number;
    sens: number;
    margin: number;
}

interface GrossisteSellItem {
    model: string;
    label: string;
    image: string;
    count: number;
    unitPrice: number;
    stock: number;
    allowed: boolean;
    companyLabel: string;
    priceCurve?: PriceCurve;
}

interface GrossisteBuyItem {
    model: string;
    label: string;
    image: string;
    pack: number;
    unitPrice: number;
    stock?: number | null;
    priceCurve?: PriceCurve;
}

interface GrossisteHistoryPoint {
    stock: number;
    sell: number;
    buy: number;
    ts: number;
}

export interface CatalogueData {
    style: {
        menuStyle: string;
        backgroundType: number;
        bannerType: number;
        gridType: number;
        lineColor?: string;
        title?: string;
        bannerImg?: string;
        buyType: number;
        buyTextType: string;
        buyText: string;
        itemsTop?: string;
        propsSchearch?: number;
        customImage?: boolean;
        // Active le sélecteur de quantité (+/-) sur chaque item sélectionné dans
        // les grids multi-select (gridType=5). Le selectBuy envoie alors
        // `[{ model, quantity }]` au lieu d'une liste de strings. Utilisé par les
        // grossistes pour éviter d'avoir à cliquer N fois.
        allowQuantity?: boolean;
    }
    eventName: string;
    editBinco: boolean;
    hideSexEdit?: boolean;
    spawnsEditMode?: boolean;
    disableScreen?: boolean;
    captureOnly?: boolean;
    allowVehicleDelete?: boolean;
    vehicleVariations?: boolean;
    vestiaireCreateMode?: boolean;
    bincoSex: "male" | "female";
    bincoComponent?: string;
    bincoVariation?: boolean;
    shopBrand?: "binco" | "suburban" | "ponsonbys";
    shopTheme?: "vision" | "binco" | "suburban" | "ponsonbys";
    batchRecapture?: {
        enabled: boolean;
        modelType: "numeric" | "string";
    };
    defaultPrice?: number;
    showStats: {
        show: boolean;
        default: boolean;
        showButton?: boolean;
    };
    showFavorites: boolean;
    mouseEvents: boolean;
    items: {
        type: number;
        number: boolean;
        style: string;
        id?: string;
        label: string;
        model: string;
        image: string;
        imageFallback?: string;
        image2?: string;
        catalogueFallback?: {
            icon?: string;
            number: string | number;
        };
        eyePreview?: {
            color: string;
            number: string | number;
        };
        eyebrowPreview?: {
            number: string | number;
        };
        price: number;
        premium: boolean;
        ban?: boolean;
        batchRecapture?: boolean;
        missingImage?: boolean;
        _oldModel?: string;
        stats?: {
            firstLabel: string;
            secondLabel: string;
            info: {
                label: string;
                value: number;
            }[];
        }
    }[];
    nameContainer: {
        show: boolean;
        top: boolean;
        auto?: boolean;
        firstLabel: string;
        secondLabel: string;
    };
    headCategory: {
        show: boolean;
        defaultIndex: number;
        items?: {
            id: string;
            label: string;
        }[];
    };
    category: {
        show: boolean;
        defaultIndex?: number;
        items?: {
            id: string;
            label: string;
            image: string;
        }[];
    };
    cameras: {
        show: boolean;
        label: string;
        items?: {
            id: string;
            image: string;
        }[];
    };
    color: {
        show: boolean;
        primary: boolean;
        primary_color: number;
        secondary: boolean;
        secondary_color: number;
        opacity: boolean;
        opacity_percent: number;
    };
    interim: {
        primaryTitle: string,
        secondaryTitle: string,
        backgroundImg: string,
        missions: [{ title: "" }, { title: "" }, { title: "" }]
        salary: number | string;
        duration: number;
        members: string; modeCount?: number;
    };
    securoserv: {
        primaryTitle: string,
        secondaryTitle: string,
        backgroundImg: string,
        missions: [{ title: "" }, { title: "" }, { title: "" }]
        butin: number;
        influ: string;
        crew: string;
        showLaunchButton?: boolean;
    };
    autoecole: {
        primaryTitle: string,
        secondaryTitle: string,
        carte: {
            name: string;
            dob: string;
            pob: string;
        };
        missions: [{ title: "" }, { title: "" }, { title: "" }]
        price: number;
        requis: string;
    }
    grossiste?: {
        name: string;
        label: string;
        image: string;
        canBuy?: boolean;
        sellItems: GrossisteSellItem[];
        buyItems: GrossisteBuyItem[];
    };
    isVariations?: boolean;
    focusItemIndex?: number;
    vestiaireManage?: boolean;
    vestiaireSex?: "male" | "female";
    vestiaireMode?: boolean;
    garageManage?: boolean;
    vestiaireDivisions?: {
        id: string;
        label: string;
        image: string;
    }[];
    vestiaireCategories?: {
        id: string;
        divisionId: string;
        label: string;
        image: string;
    }[];
}

export type CatalogueController = {
    data: Partial<CatalogueData> & Pick<CatalogueData, 'style' | 'eventName' | 'items'>;
    onAction: (action: string, payload: unknown) => unknown | Promise<unknown>;
};
const NewGrandMenu: React.FC<{ controller?: CatalogueController }> = ({ controller }) => {
    const lockerAction = useRef<HTMLButtonElement>(null);
    // fw : aperçu navigateur « binco-categories » de Vision retiré (fichiers dev non repris).
    const clothingResume = useRef<Record<string,{model:string;scroll:number}>>({});
    const fetchNui: typeof requestNui = async <T,>(eventName: string, payload?: unknown, mock?: { data: T; delay?: number }): Promise<T> => {
        if (data.eventName === 'clotheComponentShop' && !data.bincoVariation && (eventName.endsWith(':selectGridType') || eventName.endsWith(':enter'))) {
            const grid = document.querySelector('.newgrandcatalogue__navbar__container');
            clothingResume.current[data.bincoComponent ?? ''] = {model:String(payload),scroll:grid?.scrollTop ?? 0};
        }
        if (eventName.endsWith('clotheOutfitShop:selectGridType2')) setReadyShortcut(String(payload));
        if (import.meta.env.DEV && !window.GetParentResourceName && new URLSearchParams(window.location.search).get('preview') === 'garage-lspd') {
            window.dispatchEvent(new CustomEvent('catalogue-preview-action', {detail:{eventName,payload}}));
            return {} as T;
        }
        if (!controller) return requestNui<T>(eventName, payload, mock);
        const prefix = 'nui:newgrandcatalogue:' + controller.data.eventName + ':';
        return (eventName.startsWith(prefix) ? await controller.onAction(eventName.slice(prefix.length), payload) : {}) as T;
    };
    const t = useT();
    const [visible, setVisible] = useState(!!controller);
    const [activeIndex, setActiveIndex] = useState<any>(null);
    const [activeIndex2, setActiveIndex2] = useState<any>(null);
    const [activeIndexes, setActiveIndexes] = useState<number[]>([]);
    // Quantité par item indexée pour les catalogues multi-select qui activent
    // `style.allowQuantity` (ex: grossistes). Évite de devoir cliquer N fois pour
    // commander N packs : chaque item sélectionné expose un -/+ et la quantité
    // est envoyée au selectBuy en payload { model, quantity }.
    const [itemQuantities, setItemQuantities] = useState<Record<number, number>>({});
    const getItemQty = (i: number) => itemQuantities[i] ?? 1;
    const adjustItemQty = (i: number, delta: number) => setItemQuantities(prev => {
        const next = Math.max(1, (prev[i] ?? 1) + delta);
        return { ...prev, [i]: next };
    });
    const getBuyDisplayPrice = () => {
        if (data.style.allowQuantity) {
            const idxs = activeIndexes.length > 0 ? activeIndexes : (activeIndex !== null ? [activeIndex] : []);
            return idxs.reduce((sum, i) => sum + (data.items[i]?.price ?? 0) * getItemQty(i), 0);
        }
        if (activeIndex !== null && data.items[activeIndex]) return data.items[activeIndex].price;
        if (activeIndexes.length > 0 && data.items[activeIndexes[0]]) return data.items[activeIndexes[0]].price;
        return 0;
    };
    const [activeIndexCategory, setActiveIndexCategory] = useState<number | any>(0);
    const [activityCategoryPage, setActivityCategoryPage] = useState(0);
    const [activeIndexHeadCategory, setActiveIndexHeadCategory] = useState<number | null>(0);
    const [activeIndexCamera, setActiveIndexCamera] = useState<number | null>(0);
    const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
    const [hoveredIndexCategory, setHoveredIndexCategory] = useState<number | null>(null);
    const [forceShowStats, setForceShowStats] = useState<boolean>(false);
    const [inputValue, setInputValue] = useState("");
    const [valideProps, setValideProps] = useState(false);
    const [isClicking, setIsClicking] = useState(false);
    const [oldX, setOldX] = useState<number | null>(null);
    const [offset1, setOffset1] = useState(0);
    const [offset2, setOffset2] = useState(0);
    const [opacity, setOpacity] = useState(0);
    const [oldY, setOldY] = useState<number | null>(null);
    const [notifications, setNotifications] = useState<{ type: string, message: string, secondText: string }[]>([]);
    const [gestionMode, setGestionMode] = useState<'edit' | 'create'>('edit');
    const [catalogueImageVersion, setCatalogueImageVersion] = useState(CATALOGUE_IMAGE_CACHE_VERSION);
    const [catalogueMutationPending, setCatalogueMutationPending] = useState(false);
    const [batchRecaptureMode, setBatchRecaptureMode] = useState(false);
    const [batchRecaptureModels, setBatchRecaptureModels] = useState<string[]>([]);
    const [batchRecapturePending, setBatchRecapturePending] = useState(false);
    const [vehicleDeletePending, setVehicleDeletePending] = useState<string | null>(null);
    const [vehicleVariation, setVehicleVariation] = useState<{model: string; count: number; index: number} | null>(null);
    const [createItem, setCreateItem] = useState<{label: string; model: string; price: number; image: string; ban: boolean}>({label: '', model: '', price: 0, image: '', ban: false});
    const [colors, setColors] = useState({color1: 1, color2: 1, opacity: 0});
    const [vestiaireModal, setVestiaireModal] = useState<null | 'division' | 'category' | 'outfitCurrent'>(null);
    const [vestiaireModalLabel, setVestiaireModalLabel] = useState("");
    const [vestiaireModalImage, setVestiaireModalImage] = useState("");
    const [garageModal, setGarageModal] = useState<null | 'category' | 'vehicle'>(null);
    const [garageModalLabel, setGarageModalLabel] = useState("");
    const [garageModalImage, setGarageModalImage] = useState("");
    const [vestiaireLevel, setVestiaireLevel] = useState<'divisions' | 'categories' | 'outfits'>('divisions');
    const [vestiaireSelectedDiv, setVestiaireSelectedDiv] = useState<string | null>(null);
    const [vestiaireSelectedCat, setVestiaireSelectedCat] = useState<string | null>(null);
    const [vestiaireHoveredDiv, setVestiaireHoveredDiv] = useState<string | null>(null);
    const [vestiaireHoveredCat, setVestiaireHoveredCat] = useState<string | null>(null);
    const vestiaireAutoSelectedRef = useRef(false);
    const [vestiaireConfirm, setVestiaireConfirm] = useState<{ label: string; onConfirm: () => void } | null>(null);
    const [garageConfirm, setGarageConfirm] = useState<{ label: string; onConfirm: () => void } | null>(null);
    const [pendingScrollIndex, setPendingScrollIndex] = useState<number | null>(null);
    const [grossisteTab, setGrossisteTab] = useState<'sell' | 'buy'>('sell');
    const [grossisteSellQty, setGrossisteSellQty] = useState<Record<string, number>>({});
    const [grossisteBuyQty, setGrossisteBuyQty] = useState<Record<string, number>>({});
    const [grossisteChart, setGrossisteChart] = useState<{ model: string; label: string } | null>(null);
    const [grossisteChartData, setGrossisteChartData] = useState<GrossisteHistoryPoint[] | null>(null);
    const grossisteChartReq = useRef(0);
    const [data, setData] = useState<CatalogueData>({
        style: {
            menuStyle: "custom",
            backgroundType: 1,
            bannerType: 1,
            gridType: 1,
            lineColor: '',
            title: '',
            bannerImg: '',
            buyType: 1,
            buyTextType: "price",
            buyText: ""
        },
        eventName: '',
        editBinco: false,
        hideSexEdit: false,
        spawnsEditMode: false,
        bincoSex: "male",
        showStats: {
            show: false,
            default: false
        },
        showFavorites: false,
        mouseEvents: false,
        items: [],
        headCategory: {show: false, defaultIndex: 0, items: []},
        category: {show: false, defaultIndex: 0, items: []},
        cameras: {show: false, label: '', items: []},
        nameContainer: {show: false, top: false, firstLabel: '', secondLabel: ''},
        color: {
            show: true,
            primary: false,
            primary_color: 1,
            secondary: false,
            secondary_color: 2,
            opacity: false,
            opacity_percent: 0
        },
        interim: {
            primaryTitle: '',
            secondaryTitle: '',
            backgroundImg: '',
            missions: [{title: ""}, {title: ""}, {title: ""}],
            salary: 0,
            duration: 0,
            members: ''
        },
        securoserv: {
            primaryTitle: '',
            secondaryTitle: '',
            backgroundImg: '',
            missions: [{title: ""}, {title: ""}, {title: ""}],
            butin: 0,
            influ: '',
            crew: ''
        },
        autoecole: {
            primaryTitle: '',
            secondaryTitle: '',
            carte: {name: '', dob: '', pob: ''},
            missions: [{title: ""}, {title: ""}, {title: ""}],
            price: 0,
            requis: ''
        }
    });

    useEffect(() => {
        if (!controller) return;
        setData(previous => ({ ...previous, ...controller.data }));
        setActiveIndex(null); setActiveIndexes([]); setHoveredIndex(null);
        setActiveIndexCategory(controller.data.category?.defaultIndex ?? 0);
    }, [controller?.data]);
    const resetBatchRecapture = () => {
        setBatchRecaptureMode(false);
        setBatchRecaptureModels([]);
        setBatchRecapturePending(false);
    };
    const getRecaptureClothingType = () => {
        const headCatId = data.headCategory.show && data.headCategory.items && data.headCategory.items.length > 1
            ? data.headCategory.items[activeIndexHeadCategory ?? 0]?.id
            : undefined;
        return headCatId || data.category.items?.[activeIndexCategory ?? 0]?.id;
    };
    const isBatchRecapturableModel = (model: unknown) => {
        if (!data.batchRecapture?.enabled || model === null || model === undefined) return false;

        const normalizedModel = String(model).trim();
        if (normalizedModel === "" || normalizedModel.toLowerCase() === "aucun") return false;
        if (data.batchRecapture.modelType === "string") return /^[A-Za-z0-9_-]+$/.test(normalizedModel);
        if (data.batchRecapture.modelType !== "numeric") return false;

        const numericModel = Number(normalizedModel);
        return /^\d+$/.test(normalizedModel) && Number.isSafeInteger(numericModel) && numericModel >= 0;
    };
    const isBatchRecapturableItem = (item: CatalogueData["items"][number]) =>
        item.batchRecapture !== false && isBatchRecapturableModel(item.model);
    const selectableBatchModels = Array.from(new Set(
        data.items
            .filter(isBatchRecapturableItem)
            .map(item => String(item.model))
    ));
    const selectedBatchModels = Array.from(new Set(
        data.items
            .filter(isBatchRecapturableItem)
            .map(item => String(item.model))
            .filter(model => batchRecaptureModels.includes(model))
    ));
    const missingBatchModels = Array.from(new Set(
        data.items
            .filter(item => item.missingImage === true && isBatchRecapturableItem(item))
            .map(item => String(item.model))
    ));
    const canBatchRecapture = data.editBinco && data.batchRecapture?.enabled === true && selectableBatchModels.length > 0;
    const setVehicleImageStatus = (model: string, missingImage: boolean) => {
        if (data.eventName !== "vehicleCatalogueGestion") return;
        setData(current => ({
            ...current,
            items: current.items.map(item => String(item.model) === model && item.missingImage !== missingImage
                ? {...item, missingImage}
                : item),
        }));
    };

    const changeColor1 = (color: number) => {
        setColors(prevColors => ({...prevColors, color1: color}));
        fetchNui(`nui:newgrandcatalogue:${data.eventName}:changeColor1`, color);
    };

    const changeColor2 = (color: number) => {
        setColors(prevColors => ({...prevColors, color2: color}));
        fetchNui(`nui:newgrandcatalogue:${data.eventName}:changeColor2`, color);
    };

    const changeOpacity = (opacity: number) => {
        setColors(prevColors => ({...prevColors, opacity}));
        fetchNui(`nui:newgrandcatalogue:${data.eventName}:changeOpacity`, opacity);
    };

    useNuiEvent('nui:newgrandmenu:notify', (notice: { type: string, message: string, secondText: string }) => {
        if (controller) return;
        setNotifications(prev => /clothe|Outfit/i.test(data.eventName ?? '') ? [notice] : [...prev, notice]);
    });

    // useEffect(() => {
    //   const testNotification = { type: "vert", message: "Achat terminé", secondText: "~g~100$" };
    //   setNotifications(prev => [...prev, testNotification]);
    // }, []);

    useEffect(() => {
        if (notifications.length > 0) {
            const notificationTimeout = setTimeout(() => {
                setNotifications(prev => prev.slice(1));
            }, 3000);
            return () => clearTimeout(notificationTimeout);
        }
        if (notifications.length > 5) {
            setNotifications(prev => prev.slice(1));
        }
    }, [notifications]);

    useEscapeKey(() => {
        playBoutiqueLeave();
        fetchNui(`nui:newgrandcatalogue:${data.eventName}:close`);
        if (data.editBinco) {
            fetchNui('nui:newgrandmenu:backToGestion');
            window.dispatchEvent(new MessageEvent('message', {
                data: { action: 'nui:server-gestion:visible', data: true }
            }));
            window.dispatchEvent(new MessageEvent('message', {
                data: { action: 'nui:server-gestion:setPage', data: 3 }
            }));
        }
        setVisible(false);
    }, visible, 'keydown');

    const confirmMenuItem = (model = activeIndex === null ? undefined : data?.items?.[activeIndex]?.model) => {
        if (batchRecaptureMode || model === undefined) return;
        if (data.eventName === 'jobcasier') {
            if (activeIndex !== null && model === data.items[activeIndex]?.model) lockerAction.current?.click();
            return;
        }
        if (!studioBinco) playOnClickSound();
        if (data.eventName === 'clotheComponentShop' && data.bincoVariation) {
            window.dispatchEvent(new CustomEvent('clothing-cart:add-selected'));
            return;
        }
        const action = data.eventName === 'clotheComponentOutfitShop' ? 'selectBuy' : 'enter';
        void fetchNui(`nui:newgrandcatalogue:${data.eventName}:${action}`, model);
    };
    useEnterKey(() => confirmMenuItem(), visible && data.eventName !== "jobcasier");

    useBackspaceKey(() => {
        playOnClickSound();
        fetchNui(`nui:newgrandcatalogue:${data.eventName}:backspace`);
    }, visible, 'keyup');

    useEffect(() => {
        if (!visible) return;
        const onDelete = (event: KeyboardEvent) => {
            if (event.key !== 'Delete') return;
            const target = event.target as HTMLElement;
            if (target?.matches('input, textarea') || target?.isContentEditable) return;
            event.preventDefault();
            playOnClickSound();
            fetchNui(`nui:newgrandcatalogue:${data.eventName}:backspace`);
        };
        document.addEventListener('keyup', onDelete);
        return () => document.removeEventListener('keyup', onDelete);
    }, [visible, data]);

    // Essai véhicule (concessionnaire) : touche E, même comportement que le bouton
    // dédié. Bail si un input a le focus pour ne pas déclencher en plein texte.
    useEffect(() => {
        if (!visible || data.eventName !== "cardealer") return;
        const onKey = (e: KeyboardEvent) => {
            const el = document.activeElement;
            const isInput = el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || (el as HTMLElement).isContentEditable);
            if (isInput) return;
            if (e.key.toLowerCase() === "e" && activeIndex !== null && data.items[activeIndex]) {
                playOnClickSound();
                fetchNui(`nui:newgrandcatalogue:${data.eventName}:tryVehicle`, data.items[activeIndex].model);
            }
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [visible, data.eventName, activeIndex, data.items]);

    useNuiEvent('nui:newgrandmenu:visible', (status: boolean) => {
        if (controller) return;
        playBoutiqueEnter();
        setVisible(status)
        setActiveIndex(null);
        setActiveIndexes([]);
        setActiveIndex2(null);
        setActiveIndexCategory(0);
        setActiveIndexHeadCategory(0);
        setActiveIndexCamera(0);
        setHoveredIndex(null);
        setHoveredIndexCategory(null);
        setNotifications([]);
        setValideProps(false);
        setInputValue("");
        setGestionMode('edit');
        setCatalogueMutationPending(false);
        resetBatchRecapture();
        setCreateItem({label: '', model: '', price: 0, image: '',  ban: false});
        setVestiaireModal(null);
        setVestiaireModalLabel("");
        setVestiaireModalImage("");
        setVestiaireLevel('divisions');
        setVestiaireSelectedDiv(null);
        setVestiaireSelectedCat(null);
        setVestiaireHoveredDiv(null);
        setVestiaireHoveredCat(null);
        if (status) vestiaireAutoSelectedRef.current = false;
    });

    useNuiEvent('nui:newgrandmenu:show', (status: boolean) => {
        if (controller) return;
        setVisible(status);
        resetBatchRecapture();
        if (status) vestiaireAutoSelectedRef.current = false;
    })

    useNuiEvent('nui:newgrandmenu:invalidateImages', () => {
        setCatalogueImageVersion(String(Date.now()));
    });

    useNuiEvent<{model: string; count: number}>('nui:newgrandmenu:setVehicleVariations', (payload) => {
        if (!payload || data.eventName !== "vehicleCatalogueGestion") return;
        setVehicleVariation({
            model: String(payload.model),
            count: Math.max(0, Number(payload.count) || 0),
            index: 0,
        });
    });

    useNuiEvent<{
        configType: string;
        gender?: string;
        category?: string;
        model: string | number;
        image: string;
        imageFallback?: string;
    }>('nui:newgrandmenu:updateCapturedImage', (delta) => {
        if (!delta || !capturedImageCatalogueEvents[delta.configType]?.has(data.eventName)) return;
        if (delta.gender && data.bincoSex && delta.gender !== data.bincoSex) return;
        const selectedCategory = getRecaptureClothingType();
        const currentCategory = selectedCategory === "Degradé" ? "Degrade" : selectedCategory;
        if (delta.category && currentCategory && delta.category !== currentCategory) return;
        // Le modèle 0 est l'action « Aucun » pour les coupes et les barbes.
        if (data.eventName === "barberShopId" && String(delta.model) === "0" &&
            (currentCategory === "Coupe" || currentCategory === "Barbe")) return;

        const model = String(delta.model);
        setData(current => ({
            ...current,
            items: current.items.map(item => String(item.model) === model && item.batchRecapture !== false
                ? { ...item, image: delta.image, imageFallback: delta.imageFallback, missingImage: false }
                : item),
        }));
        setCatalogueImageVersion(String(Date.now()));
    });

    useNuiEvent('nui:newgrandmenu:setData', (data: CatalogueData) => {
        if (controller) return;
        const toArray = (v: any): any[] => Array.isArray(v) ? v : (v && typeof v === 'object' ? Object.values(v) : []);
        data.items = toArray(data.items);
        if (data.headCategory) data.headCategory.items = toArray(data.headCategory.items);
        if (data.category) data.category.items = toArray(data.category.items);
        if (data.eventName === 'clotheComponentShop' && data.category && data.bincoComponent) {
            const aliases: Record<string,string> = {undershirt:'torso2',torso:'torso2',legs:'pants',divers:'pants',decals:'bag',kevlar:'bag'};
            const selected = aliases[data.bincoComponent] || data.bincoComponent;
            const index = (data.category.items ?? []).findIndex(entry => entry.id === selected);
            if (index >= 0) data.category.defaultIndex = index;
        }
        setData(data)
        setVehicleVariation(null);
        if (data.headCategory && data.headCategory.defaultIndex !== null && data.headCategory.defaultIndex !== undefined) {
            setActiveIndexHeadCategory(data.headCategory.defaultIndex);
        }
        if (data.category && data.category.defaultIndex !== null && data.category.defaultIndex !== undefined) {
            setActiveIndexCategory(data.category.defaultIndex);
        }
        if (data.showStats.default) {
            setForceShowStats(data.showStats.default);
        }
        if (data.focusItemIndex !== undefined && data.focusItemIndex !== null) {
            setActiveIndex(data.focusItemIndex);
            setPendingScrollIndex(data.focusItemIndex);
        }
        // Restore vestiaire level after category creation
        if ((data as any).vestiaireInitLevel === 'categories' && (data as any).vestiaireInitDiv) {
            setVestiaireLevel('categories');
            setVestiaireSelectedDiv((data as any).vestiaireInitDiv);
            setVestiaireSelectedCat(null); // Reset category selection
        }
        // Restore vestiaire level after outfit creation
        else if ((data as any).vestiaireInitLevel === 'outfits' && (data as any).vestiaireInitDiv && (data as any).vestiaireInitCat) {
            setVestiaireLevel('outfits');
            setVestiaireSelectedDiv((data as any).vestiaireInitDiv);
            setVestiaireSelectedCat((data as any).vestiaireInitCat);
        }
        else if (data.vestiaireMode && data.vestiaireCategories && data.vestiaireCategories.length > 0 && !vestiaireAutoSelectedRef.current) {
            vestiaireAutoSelectedRef.current = true;
            const firstDiv = data.headCategory.items?.[data.headCategory.defaultIndex ?? 0]?.id ?? data.headCategory.items?.[0]?.id;
            const firstCat = firstDiv
                ? data.vestiaireCategories.find(c => c.divisionId === firstDiv)
                : data.vestiaireCategories[0];
            setVestiaireSelectedDiv(firstDiv ?? null);
            if (firstCat) {
                setVestiaireSelectedCat(firstCat.id);
                setVestiaireLevel('outfits');
                fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectCategory`, firstCat.id);
            } else {
                setVestiaireSelectedCat(null);
                setVestiaireLevel('categories');
            }
        }
    });

    useEffect(() => {
        if (pendingScrollIndex === null) return;
        const container = document.querySelector('.newgrandcatalogue__navbar__container');
        if (!container) return;
        const items = container.querySelectorAll('.newgrandcatalogue__navbar__container__item');
        const saved = data.eventName === 'clotheComponentShop' && !data.bincoVariation ? clothingResume.current[data.bincoComponent ?? ''] : undefined;
        if (saved) { container.scrollTop = saved.scroll; }
        else if (items[pendingScrollIndex]) {
            items[pendingScrollIndex].scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior });
        }
        setPendingScrollIndex(null);
    }, [pendingScrollIndex, data.items]);

    useEffect(() => {
        if (!batchRecaptureMode) return;
        if (!data.batchRecapture?.enabled || selectableBatchModels.length === 0) {
            resetBatchRecapture();
            return;
        }
        const availableModels = new Set(data.items
            .filter(isBatchRecapturableItem)
            .map(item => String(item.model)));
        setBatchRecaptureModels(models => models.filter(model => availableModels.has(model)));
    }, [batchRecaptureMode, data.items, data.batchRecapture?.enabled]);

    useLayoutEffect(() => {
        if (data.eventName !== 'clotheComponentShop' || data.bincoVariation) return;
        const saved = clothingResume.current[data.bincoComponent ?? ''];
        if (!saved) return;
        const index = data.items.findIndex(item => String(item.model) === saved.model);
        if (index < 0) return;
        setActiveIndex(index);
        setPendingScrollIndex(null);
        const grid = document.querySelector('.newgrandcatalogue__navbar__container');
        if (grid) grid.scrollTop = saved.scroll;
    }, [data.items, data.bincoComponent, data.bincoVariation, data.eventName]);

    const updateItem = (field: string, value: any) => {
        const itemIndex = activeIndex;
        if (itemIndex === null || itemIndex === undefined) return;
        setData(current => {
            if (!current.items[itemIndex]) return current;
            const newItems = [...current.items];
            newItems[itemIndex] = {
                ...newItems[itemIndex],
                [field]: value
            };
            return { ...current, items: newItems };
        });
    };

    const catalogueItemImage = (image: string | undefined): string => {
        const resolved = data.style.customImage ? (image || '') : getCdnUrl2(image);
        return withCdnCacheVersion(resolved, catalogueImageVersion);
    };

    useEffect(() => {
        if (!visible) return;
        setGrossisteTab('sell');
        setGrossisteSellQty({});
        setGrossisteBuyQty({});
        setGrossisteChart(null);
        setGrossisteChartData(null);
    }, [visible]);

    const toGrossisteArray = <T,>(v: T[] | undefined): T[] => Array.isArray(v) ? v : (v && typeof v === 'object' ? Object.values(v) as T[] : []);
    const grossisteSellItems = toGrossisteArray<GrossisteSellItem>(data.grossiste?.sellItems);
    const grossisteBuyItems = toGrossisteArray<GrossisteBuyItem>(data.grossiste?.buyItems);
    const grossisteCanBuy = data.grossiste?.canBuy === true;
    const grossisteActiveTab: 'sell' | 'buy' = grossisteCanBuy ? grossisteTab : 'sell';

    useEffect(() => {
        if (!grossisteCanBuy && grossisteTab === 'buy') setGrossisteTab('sell');
    }, [grossisteCanBuy, grossisteTab]);

    const grossisteStockClass = (stock?: number | null) => stock === 0 ? 'out' : (typeof stock === 'number' && stock < 10) ? 'low' : 'ok';
    const grossisteClamp = (v: number, lo: number, hi: number) => v < lo ? lo : (v > hi ? hi : v);
    const grossistePriceAt = (c: PriceCurve, mode: 'sell' | 'buy', stock: number): number => {
        const base = c.base || 0;
        const minP = c.min || 0;
        let maxP = (c.max || base);
        if (maxP < minP) maxP = minP;
        const target = Math.max(1, c.target || 100);
        const sens = grossisteClamp(c.sens ?? 0.5, 0, 5);
        const s = Math.max(0, Math.floor(stock || 0));
        const factor = 1 + sens * ((target - s) / target);
        const sell = grossisteClamp(base * factor, minP, maxP);
        if (mode === 'buy') {
            const margin = grossisteClamp(c.margin ?? 0.2, 0, 5);
            return Math.floor(grossisteClamp(sell * (1 + margin), minP, maxP * (1 + margin)) + 0.5);
        }
        return Math.floor(sell + 0.5);
    };
    const grossisteSellCapacity = (item: GrossisteSellItem) => item.priceCurve ? Math.max(0, item.priceCurve.target - (item.stock || 0)) : Infinity;
    const grossisteSellMaxUnits = (item: GrossisteSellItem) => Math.max(0, Math.min(item.count, grossisteSellCapacity(item)));
    const grossisteQuoteSell = (item: GrossisteSellItem, qty: number): number => {
        if (!item.priceCurve) return (item.unitPrice || 0) * qty;
        const stock = item.stock || 0;
        const n = Math.max(0, Math.min(qty, grossisteSellMaxUnits(item)));
        let total = 0;
        for (let k = 0; k < n; k++) total += grossistePriceAt(item.priceCurve, 'sell', stock + k);
        return total;
    };
    const grossisteQuoteBuy = (item: GrossisteBuyItem, qty: number): number => {
        if (!item.priceCurve || typeof item.stock !== 'number') return (item.unitPrice || 0) * qty;
        const stock = item.stock;
        let total = 0;
        for (let k = 0; k < qty; k++) total += grossistePriceAt(item.priceCurve, 'buy', stock - k);
        return total;
    };
    const getGrossisteSellQty = (model: string, count: number) => {
        if (grossisteSellQty[model] === undefined) return 0;
        return Math.min(Math.max(grossisteSellQty[model], 1), Math.max(count, 1));
    };
    const setGrossisteSellQtyClamped = (model: string, value: number, count: number) => setGrossisteSellQty(prev => ({...prev, [model]: Math.min(Math.max(value, 1), Math.max(count, 1))}));
    const toggleGrossisteSell = (item: GrossisteSellItem) => {
        if (!item.allowed || grossisteSellMaxUnits(item) <= 0) return;
        playOnClickSound();
        setGrossisteSellQty(prev => {
            const next = {...prev};
            if (next[item.model] !== undefined) delete next[item.model];
            else next[item.model] = 1;
            return next;
        });
    };
    const grossisteBuyMaxUnits = (item: GrossisteBuyItem) => typeof item.stock === 'number' ? Math.max(item.stock, 0) : 9999;
    const getGrossisteBuyUnits = (item: GrossisteBuyItem) => {
        if (grossisteBuyQty[item.model] === undefined) return 0;
        return Math.min(Math.max(grossisteBuyQty[item.model], 1), Math.max(grossisteBuyMaxUnits(item), 1));
    };
    const setGrossisteBuyUnitsClamped = (item: GrossisteBuyItem, value: number) => setGrossisteBuyQty(prev => ({...prev, [item.model]: Math.min(Math.max(value, 1), Math.max(grossisteBuyMaxUnits(item), 1))}));
    const toggleGrossisteBuy = (item: GrossisteBuyItem) => {
        if (grossisteBuyMaxUnits(item) === 0) return;
        playOnClickSound();
        setGrossisteBuyQty(prev => {
            const next = {...prev};
            if (next[item.model] !== undefined) delete next[item.model];
            else next[item.model] = 1;
            return next;
        });
    };
    const grossisteBuySelection = grossisteBuyItems.filter(item => grossisteBuyQty[item.model] !== undefined && grossisteBuyMaxUnits(item) > 0);
    const grossisteBuyTotal = grossisteBuySelection.reduce((sum, item) => sum + grossisteQuoteBuy(item, getGrossisteBuyUnits(item)), 0);
    const grossisteSellSelection = grossisteSellItems.filter(item => item.allowed && grossisteSellMaxUnits(item) > 0 && grossisteSellQty[item.model] !== undefined);
    const grossisteSellTotal = grossisteSellSelection.reduce((sum, item) => sum + grossisteQuoteSell(item, getGrossisteSellQty(item.model, grossisteSellMaxUnits(item))), 0);
    const confirmGrossisteSellBatch = () => {
        if (grossisteSellSelection.length === 0) return;
        playOnClickSound();
        fetchNui('nui:bourse:sellBatch', {
            items: grossisteSellSelection.map(item => ({ model: item.model, quantity: getGrossisteSellQty(item.model, grossisteSellMaxUnits(item)), unitPrice: item.unitPrice }))
        });
        setGrossisteSellQty({});
    };
    const confirmGrossisteBuy = () => {
        if (grossisteBuySelection.length === 0) return;
        playOnClickSound();
        fetchNui('nui:bourse:buy', {
            items: grossisteBuySelection.map(item => ({ model: item.model, quantity: getGrossisteBuyUnits(item), unitPrice: item.unitPrice }))
        });
        setGrossisteBuyQty({});
    };
    const grossisteImgSrc = (image: string) => withCdnCacheVersion(
        getCdnUrl2(image),
        catalogueImageVersion,
    );
    const grossisteMockHistory = (model: string): GrossisteHistoryPoint[] => {
        let seed = 0;
        for (let i = 0; i < model.length; i++) seed = (seed * 31 + model.charCodeAt(i)) % 100000;
        const base = 20 + (seed % 180);
        const now = Math.floor(Date.now() / 1000);
        const points: GrossisteHistoryPoint[] = [];
        for (let i = 47; i >= 0; i--) {
            const step = 47 - i;
            const wave = Math.sin((seed + step) / 5) * 0.15 + Math.sin((seed + step) / 13) * 0.1;
            const sell = Math.max(1, Math.round(base * (1 + wave)));
            points.push({
                stock: Math.max(0, Math.round(60 + Math.sin((seed + step) / 7) * 50)),
                sell,
                buy: Math.round(sell * 1.25),
                ts: now - i * 300
            });
        }
        return points;
    };
    const openGrossisteChart = (model: string, label: string) => {
        playOnClickSound();
        if (grossisteChart?.model === model) {
            setGrossisteChart(null);
            setGrossisteChartData(null);
            return;
        }
        const req = ++grossisteChartReq.current;
        setGrossisteChart({ model, label });
        setGrossisteChartData(null);
        fetchNui<GrossisteHistoryPoint[]>('nui:bourse:history', { model }, { data: grossisteMockHistory(model), delay: 350 }).then((points) => {
            if (grossisteChartReq.current !== req) return;
            setGrossisteChartData(toGrossisteArray<GrossisteHistoryPoint>(points));
        });
    };
    const grossisteTime = (ts: number) => {
        const d = new Date(ts * 1000);
        return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    };
    const grossisteChartGeo = (() => {
        if (!grossisteChartData || grossisteChartData.length === 0) return null;
        const W = 400, H = 170, PADX = 38, PADR = 10, PADY = 14;
        const vals = grossisteChartData.flatMap(p => [p.sell, p.buy]);
        const min = Math.min(...vals);
        const max = Math.max(...vals);
        const span = max - min || 1;
        const x = (i: number) => grossisteChartData.length === 1 ? (PADX + W - PADR) / 2 : PADX + (i * (W - PADX - PADR)) / (grossisteChartData.length - 1);
        const y = (v: number) => PADY + (H - PADY * 2) * (1 - (v - min) / span);
        const path = (key: 'sell' | 'buy') => grossisteChartData.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(p[key]).toFixed(1)}`).join(' ');
        const lastIndex = grossisteChartData.length - 1;
        const first = grossisteChartData[0];
        const last = grossisteChartData[lastIndex];
        return {
            W, H, x, y, first, last, lastIndex,
            sellPath: path('sell'),
            buyPath: path('buy'),
            areaPath: `${path('sell')} L ${x(lastIndex).toFixed(1)} ${(H - PADY).toFixed(1)} L ${x(0).toFixed(1)} ${(H - PADY).toFixed(1)} Z`,
            grid: [min, min + span / 3, min + (2 * span) / 3, max]
        };
    })();

    const studioDealer = !data.editBinco && data.eventName === "cardealer";
    const studioLTD = !data.editBinco && data.eventName === "ltd" && /header_ltd\./i.test(data.style.bannerImg ?? "");
    const studioGarage = ['catalogue:garage', 'catalogue:garageBoat', 'catalogue:garageHel'].includes(data.eventName) || data.eventName.startsWith('garage_hel_');
    const companyVestiaire = Boolean(data.vestiaireMode) || data.eventName.startsWith('vestiaire_');
    // Company banners are shared by several menus; they must not activate the shop layout.
    const studioShop = !data.editBinco && !studioGarage && !companyVestiaire && (studioDealer || studioLTD || /header_binco\./i.test(data.style.bannerImg ?? '') || ['clotheShop', 'clotheOutfitShop', 'createOutfit'].includes(data.eventName));
    const rentalVehicleStats = data.eventName === "location";
    const vehicleStats = studioDealer || studioGarage || rentalVehicleStats;
    const selectedVehicleStats = activeIndex !== null ? data.items[activeIndex]?.stats?.info : undefined;
    const hasVehicleStats = Array.isArray(selectedVehicleStats) && selectedVehicleStats.some(
        stat => Number.isFinite(stat.value) && stat.value > 0
    );
    const studioBinco = !studioGarage && !companyVestiaire && (/header_binco\./i.test(data.style.bannerImg ?? '') || ['clotheShop', 'clotheOutfitShop', 'createOutfit'].includes(data.eventName));

    const [accessoriesOpen, setAccessoriesOpen] = useState(false);
    const [accessoryHovered, setAccessoryHovered] = useState(false);
    const [shopShortcutHover, setShopShortcutHover] = useState<string | null>(null);
    const [previewShopBrand, setPreviewShopBrand] = useState<'binco' | 'suburban' | 'ponsonbys' | 'vision'>('vision');
    const showShopThemeDevtool = import.meta.env.DEV && !window.GetParentResourceName && studioBinco;
    const shopBrand = showShopThemeDevtool ? previewShopBrand : (data.shopTheme ?? 'vision');
    const logoBrand = showShopThemeDevtool && previewShopBrand !== 'vision' ? previewShopBrand : (data.shopBrand ?? 'binco');
    const showShopBrandLogo = studioBinco && ['clotheShop', 'clotheOutfitShop', 'createOutfit'].includes(data.eventName);
    const [readyShortcut, setReadyShortcut] = useState<string | null>(null);
    const [selectedShopOutfit, setSelectedShopOutfit] = useState<number | null>(null);
    const [myShopOutfits, setMyShopOutfits] = useState<{id: string | number; name: string; image?: string; imageFallback?: string}[] | null>(null);
    const openMyShopOutfits = async () => {
        setSelectedShopOutfit(null);
        if (myShopOutfits !== null) { setMyShopOutfits(null); return; }
        if (!window.GetParentResourceName) { setMyShopOutfits([{id:0,name:'Tenue décontractée',image:'https://cdn.visionrp.fr/vision-rp/greenscreen/male/clothing/torso2/6.webp'},{id:1,name:'Tenue habillée',image:'https://cdn.visionrp.fr/vision-rp/greenscreen/male/clothing/torso2/4.webp'}]); return; }
        const result = await requestNui<{items: NonNullable<typeof myShopOutfits>}>('nui:binco:myOutfits');
        setMyShopOutfits(result?.items ?? []);
    };
    useEffect(() => { if (!visible) setAccessoriesOpen(false); }, [visible]);
    const clothingCategoryTitle = ({torso2:"Hauts",undershirt:"Sous-hauts",torso:"Bras",pants:"Pantalons",legs:"Pantalons",shoes:"Chaussures",hat:"Chapeaux",glasses:"Lunettes",bag:"Sacs",accessory:"Colliers",mask:"Masques",divers:"Sous-hauts",decals:"Décals",kevlar:"Gilets"} as Record<string,string>)[data.bincoComponent ?? ""] ?? data.headCategory.items?.[0]?.label ?? "Vêtements";
    const groupedAccessories = studioShop && studioBinco && (data.category.items?.length ?? 0) > 4;
    const accessoryIds = new Set(['hat', 'bag', 'glasses', 'accessory']);
    const categoryStripRef = useRef<HTMLDivElement>(null);
    const clothingScrollRef = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        const strip = categoryStripRef.current;
        if (!strip || !(studioBinco || studioDealer)) return;
        const indicator = strip.querySelector<HTMLElement>('.categorySlidingHighlight');
        if (!indicator) return;
        const update = () => {
            let selected = strip.querySelector<HTMLElement>('.newgrandcatalogue__newCategory__container__item.active');
            if (selected && !selected.offsetWidth) selected = strip.querySelector<HTMLElement>('.accessoryGroup');
            if (!selected) { indicator.style.opacity = '0'; return; }
            indicator.style.transform = `translate(${selected.offsetLeft}px, ${selected.offsetTop}px)`;
            indicator.style.width = `${selected.offsetWidth}px`;
            indicator.style.height = `${selected.offsetHeight}px`;
            indicator.style.opacity = '1';
        };
        update();
        const observer = new ResizeObserver(update);
        observer.observe(strip);
        return () => observer.disconnect();
    }, [visible, studioBinco, studioDealer, activeIndexCategory, accessoriesOpen, data.category.items, data.eventName]);

    const categoryEntries = (data.category.items ?? []).map((cat, index) => ({cat, index}));
    const activityCategoryPages = Math.ceil(categoryEntries.length / 12);
    const visibleCategoryEntries = data.eventName === 'activityPreview' ? categoryEntries.slice(activityCategoryPage * 12, (activityCategoryPage + 1) * 12) : categoryEntries;
    return visible ? (
        <div className={`newgrandcatalogue ${data.eventName === "activityCenter" ? "activityCenter" : ""} ${studioShop ? "studioShop" : ""} ${studioDealer ? "studioDealer" : ""} ${studioGarage ? "garageVehicleStats" : ""} ${rentalVehicleStats ? "rentalVehicleStats" : ""} ${studioLTD ? "studioLTD" : ""} ${studioShop && studioBinco ? "studioBincoRounded" : ""}`} data-clothing-view={studioBinco && (data.eventName === "clotheComponentShop" || data.eventName === "preview") ? "true" : undefined} data-shop-brand={studioBinco ? shopBrand : undefined} data-glass-preview={studioShop && studioBinco && logoBrand === "binco" ? "clear" : undefined}>
            {(studioDealer || (studioShop && studioBinco && logoBrand === "binco")) && <div className="shopProgressiveGlass" aria-hidden="true"><StudioMenuBlur /></div>}
            {showShopThemeDevtool && <label className="shopThemeDevtool">Palette UI · Dev<select aria-label="Palette du magasin" value={previewShopBrand} onChange={event => setPreviewShopBrand(event.target.value as typeof previewShopBrand)}><option value="binco">Binco · Jaune orangé</option><option value="suburban">Sub Urban · Blanc / Noir</option><option value="ponsonbys">Ponsonbys · Doré</option><option value="vision">Vision V3 · Bleu ciel</option></select></label>}
                        {studioShop && studioBinco && (data.eventName === 'clotheComponentShop' || data.eventName === 'preview') && <ClothingCart onPurchased={() => { if (data.bincoVariation) void fetchNui(`nui:newgrandcatalogue:${data.eventName}:backspace`); }} onNotify={notice => setNotifications([notice])} hideHints={accessoriesOpen} images={Object.fromEntries(data.items.map(entry => [`${data.bincoComponent}:${entry.model}`, catalogueItemImage(entry.image)]))} variation={Boolean(data.bincoVariation)} onConfirm={() => confirmMenuItem()} onBack={() => fetchNui(`nui:newgrandcatalogue:${data.eventName}:backspace`)} item={activeIndex !== null && data.items[activeIndex] ? {...data.items[activeIndex], image: catalogueItemImage(data.items[activeIndex].image)} : undefined} category={data.bincoComponent} />}
            {data.editBinco && (
                <div className="newgrandcatalogue__gestionTopBar">
                    <div className="newgrandcatalogue__gestionTopBar__btn" onClick={() => {
                        playOnClickSound();
                        playBoutiqueLeave();
                        fetchNui(`nui:newgrandcatalogue:${data.eventName}:close`);
                        fetchNui('nui:newgrandmenu:backToGestion');
                        window.dispatchEvent(new MessageEvent('message', {
                            data: { action: 'nui:server-gestion:visible', data: true }
                        }));
                        window.dispatchEvent(new MessageEvent('message', {
                            data: { action: 'nui:server-gestion:setPage', data: 3 }
                        }));
                        setVisible(false);
                    }}>
                        <img src={getCdnUrl2("assets/icons/back.svg")} alt="" />
                    </div>
                    <div className="newgrandcatalogue__gestionTopBar__title">
                        {t("newGrandMenu.management")} <span>{t("newGrandMenu.catalogue")}</span>
                    </div>
                    <div className="newgrandcatalogue__gestionTopBar__right">
                        <div className="newgrandcatalogue__gestionTopBar__btn newgrandcatalogue__gestionTopBar__btnDanger" onClick={() => {
                            playOnClickSound();
                            playBoutiqueLeave();
                            fetchNui(`nui:newgrandcatalogue:${data.eventName}:close`);
                        }}>
                            <img src={getCdnUrl2("assets/icons/cross.svg")} alt="" />
                        </div>
                    </div>
                </div>
            )}
            {data.editBinco && (
                <div className="newgrandcatalogue__editPanel">
                    {!data.hideSexEdit && (
                        <div className="newgrandcatalogue__editSex">
                            <img src={getCdnUrl2("assets/man.svg")} onClick={() => {
                                if (data.bincoSex === "male") return;
                                resetBatchRecapture();
                                setActiveIndex(null);
                                setData({ ...data, bincoSex: "male"});
                                fetchNui("nui:binco:gestion:changeSex", "male");
                            }} className={`male ${(data.bincoSex === "male") ? "active" : ""}`} />
                            <img src={getCdnUrl2("assets/woman.svg")} onClick={() => {
                                if (data.bincoSex === "female") return;
                                resetBatchRecapture();
                                setActiveIndex(null);
                                setData({ ...data, bincoSex: "female"});
                                fetchNui("nui:binco:gestion:changeSex", "female");
                            }} className={`female ${(data.bincoSex === "female") ? "active" : ""}`} />
                        </div>
                    )}
                    {data.defaultPrice !== undefined ? (
                        <div className="newgrandcatalogue__priceCat">
                            <div className="title">{t("newGrandMenu.defaultPrice")}</div>
                            <div className="editor">
                                <input
                                    type="text"
                                    value={data.defaultPrice}
                                    pattern="\d*"
                                    onChange={e => setData({ ...data, defaultPrice: Number(e.target.value)})}
                                />
                                <div className="validate" onClick={() => fetchNui("nui:binco:gestion:changeCat", data.defaultPrice)}>✓</div>
                            </div>
                        </div>
                    ) : null}
                    {data.cameras.show && !studioBinco && (
                        <div className="newgrandcatalogue__cameras">
                            <div className="newgrandcatalogue__cameras__label">
                                <span>{t("newGrandMenu.cameras")}</span>
                            </div>
                            <div className="newgrandcatalogue__cameras__container">
                                {data.cameras.items?.map((camera: { id: string; image: string }, index: number) => (
                                    <div
                                        key={`${camera.id}-${index}`}
                                        className={`newgrandcatalogue__cameras__container__item ${activeIndexCamera === index ? 'active' : ''}`}
                                        onClick={() => {
                                            setActiveIndexCamera(index);
                                            playOnHoverSound();
                                            fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectCamera`, camera.id);
                                        }}
                                    >
                                        <img src={getCdnUrl2(`${camera.image}`)} alt={camera.id} />
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                    {!data.vestiaireCreateMode && (gestionMode === 'create' || (data.items?.[activeIndex] && data.items?.[activeIndex].model !== "aucun")) && (
                        <div className="newgrandcatalogue__editBinco">
                            <div className="editBinco__header">{gestionMode === 'create' ? t("newGrandMenu.newItem") : t("newGrandMenu.preview")}</div>

                            <div className="editBinco__preview">
                                <div className="editBinco__previewImg">
                                    {gestionMode === 'create' ? (
                                        createItem.image ? (
                                            <img src={createItem.image} alt={createItem.label} />
                                        ) : (
                                            <span className="editBinco__previewEmpty">+</span>
                                        )
                                    ) : activeIndex !== null && data.items[activeIndex].image ? (
                                        <img key={`preview-${catalogueImageVersion}`} src={catalogueItemImage(data.items[activeIndex].image)} alt={data.items[activeIndex].label} />
                                    ) : (
                                        <span className="editBinco__previewEmpty">{t("newGrandMenu.noImage")}</span>
                                    )}
                                </div>
                                <div className="editBinco__previewInfos">
                                    <div className="editBinco__previewName">{gestionMode === 'create' ? (createItem.label || t("newGrandMenu.newItem")) : data.items[activeIndex]?.label}</div>
                                    <div className="editBinco__previewModel">{gestionMode === 'create' ? t("newGrandMenu.creating") : `ID: ${data.items[activeIndex]?.model}`}</div>
                                </div>
                            </div>

                            {data.captureOnly && activeIndex !== null && data.items[activeIndex] && (
                                <div className={`editBinco__imageStatus ${data.items[activeIndex].missingImage ? 'missing' : 'ready'}`}>
                                    <span className="editBinco__imageStatusDot" />
                                    {data.items[activeIndex].missingImage ? 'Image à refaire' : 'Image disponible'}
                                </div>
                            )}

                            {data.captureOnly && data.allowVehicleDelete && activeIndex !== null && data.items[activeIndex] && (
                                <div className="editBinco__field editBinco__field--delete">
                                    <span className="editBinco__fieldLabel">Supprimer</span>
                                    <div className="editBinco__fieldValue editBinco__fieldValue--toggle">
                                        <input
                                            type="checkbox"
                                            aria-label="Supprimer ce véhicule des catalogues"
                                            checked={vehicleDeletePending === String(data.items[activeIndex].model)}
                                            disabled={vehicleDeletePending !== null}
                                            onChange={async event => {
                                                if (!event.target.checked || vehicleDeletePending !== null) return;
                                                const item = data.items[activeIndex];
                                                const model = String(item.model);
                                                setVehicleDeletePending(model);
                                                playOnClickSound();
                                                try {
                                                    const result = await fetchNui<{ok?: boolean}>(`nui:newgrandcatalogue:${data.eventName}:deleteVehicle`, {model});
                                                    if (result?.ok === false) {
                                                        setNotifications(previous => [...previous, {
                                                            type: "rouge",
                                                            message: "Suppression impossible",
                                                            secondText: item.label,
                                                        }]);
                                                    }
                                                } finally {
                                                    setVehicleDeletePending(null);
                                                }
                                            }}
                                        />
                                    </div>
                                </div>
                            )}

                            {data.captureOnly && data.vehicleVariations && activeIndex !== null && vehicleVariation?.model === String(data.items[activeIndex]?.model) && (
                                <div className="editBinco__vehicleVariations">
                                    <div className="editBinco__vehicleVariationsTitle">Variations</div>
                                    {vehicleVariation.count > 0 ? (
                                        <div className="editBinco__vehicleVariationsControls">
                                            <button type="button" onClick={() => {
                                                const nextIndex = vehicleVariation.index <= 0 ? vehicleVariation.count : vehicleVariation.index - 1;
                                                setVehicleVariation({...vehicleVariation, index: nextIndex});
                                                fetchNui(`nui:newgrandcatalogue:${data.eventName}:setVehicleVariation`, {model: vehicleVariation.model, index: nextIndex});
                                                playOnClickSound();
                                            }}>‹</button>
                                            <span>{vehicleVariation.index === 0 ? 'Standard' : `Variation ${vehicleVariation.index}`} · {vehicleVariation.count}</span>
                                            <button type="button" onClick={() => {
                                                const nextIndex = vehicleVariation.index >= vehicleVariation.count ? 0 : vehicleVariation.index + 1;
                                                setVehicleVariation({...vehicleVariation, index: nextIndex});
                                                fetchNui(`nui:newgrandcatalogue:${data.eventName}:setVehicleVariation`, {model: vehicleVariation.model, index: nextIndex});
                                                playOnClickSound();
                                            }}>›</button>
                                        </div>
                                    ) : (
                                        <div className="editBinco__vehicleVariationsEmpty">Aucune variation détectée</div>
                                    )}
                                </div>
                            )}

                            {!data.captureOnly && <div className="editBinco__header">{t("newGrandMenu.informations")}</div>}

                            {!data.captureOnly && <div className="editBinco__field">
                                <span className="editBinco__fieldLabel">{t("newGrandMenu.fieldName")}</span>
                                <div className="editBinco__fieldValue">
                                    {gestionMode === 'create' ? (
                                        <input type="text" value={createItem.label} placeholder={t("newGrandMenu.fieldName")} onChange={e => setCreateItem({...createItem, label: e.target.value})} />
                                    ) : (
                                        <input type="text" value={data.items[activeIndex].label} onChange={e => updateItem("label", e.target.value)} />
                                    )}
                                </div>
                            </div>}
                            {!data.captureOnly && (data.spawnsEditMode ? (
                                <div className="editBinco__field">
                                    <span className="editBinco__fieldLabel">{t("newGrandMenu.spawn")}</span>
                                    <div className="editBinco__fieldValue">
                                        {gestionMode === 'create' ? (
                                            <input type="text" value={createItem.model} placeholder={t("newGrandMenu.spawnPlaceholder")} onChange={e => setCreateItem({...createItem, model: e.target.value})} />
                                        ) : (
                                            <input type="text" value={data.items[activeIndex].model} onChange={e => {
                                                const newItems = [...data.items];
                                                newItems[activeIndex] = {
                                                    ...newItems[activeIndex],
                                                    _oldModel: newItems[activeIndex]._oldModel || newItems[activeIndex].model,
                                                    model: e.target.value
                                                };
                                                setData({ ...data, items: newItems });
                                            }} />
                                        )}
                                    </div>
                                </div>
                            ) : (
                                <div className="editBinco__field editBinco__field--alt">
                                    <span className="editBinco__fieldLabel">{t("newGrandMenu.ban")}</span>
                                    <div className="editBinco__fieldValue">
                                        {gestionMode === 'create' ? (
                                            <div className={`editBinco__toggle ${createItem.ban ? 'editBinco__toggle--on' : ''}`} onClick={() => setCreateItem({...createItem, ban: !createItem.ban})}>
                                                <div className="editBinco__toggleKnob" />
                                            </div>
                                        ) : (
                                            <div className={`editBinco__toggle ${data.items[activeIndex].ban ? 'editBinco__toggle--on' : ''}`} onClick={() => updateItem("ban", !data.items[activeIndex].ban)}>
                                                <div className="editBinco__toggleKnob" />
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ))}
                            {!data.captureOnly && <div className={`editBinco__field ${gestionMode === 'create' ? 'editBinco__field--alt' : ''}`}>
                                <span className="editBinco__fieldLabel">{t("newGrandMenu.fieldPrice")}</span>
                                <div className="editBinco__fieldValue">
                                    {gestionMode === 'create' ? (
                                        <input type="text" value={createItem.price || ''} placeholder="0" pattern="\d*" onChange={e => setCreateItem({...createItem, price: Number(e.target.value) || 0})} />
                                    ) : (
                                        <input type="text" value={data.items[activeIndex].price} pattern="\d*" onChange={e => updateItem("price", Number(e.target.value) || 0)} />
                                    )}
                                </div>
                            </div>}

                            {!data.captureOnly && !data.spawnsEditMode && (
                                <div className={`editBinco__field ${gestionMode === 'create' ? '' : 'editBinco__field--alt'}`}>
                                    <span className="editBinco__fieldLabel">{t("newGrandMenu.fieldImage")}</span>
                                    <div className="editBinco__fieldValue">
                                        {gestionMode === 'create' ? (
                                            <input type="text" value={createItem.image} placeholder="https://..." onChange={e => setCreateItem({...createItem, image: e.target.value})} />
                                        ) : (
                                            <input type="text" value={data.items[activeIndex].image} onChange={e => updateItem("image", e.target.value)} />
                                        )}
                                    </div>
                                </div>
                            )}

                            {gestionMode !== 'create' && !data.disableScreen && !data.isVariations && (
                                <div className="editBinco__field editBinco__field--alt">
                                    <span className="editBinco__fieldLabel">{t("newGrandMenu.capture")}</span>
                                    <div className="editBinco__fieldValue">
                                        <div className="editBinco__captureActions">
                                            {!batchRecaptureMode ? (
                                                <>
                                                    <div className="editBinco__recaptureBtn" onClick={() => {
                                                        fetchNui(`nui:newgrandcatalogue:${data.eventName}:recapture`, {
                                                            clothingType: getRecaptureClothingType(),
                                                            model: data.items[activeIndex].model,
                                                            eventName: data.eventName,
                                                        });
                                                        playOnClickSound();
                                                    }}>
                                                        {t("newGrandMenu.recapture")}
                                                    </div>
                                                    {canBatchRecapture && (
                                                        <div className="editBinco__batchModeBtn" onClick={() => {
                                                            setBatchRecaptureMode(true);
                                                            const currentModel = String(data.items[activeIndex].model);
                                                            setBatchRecaptureModels(isBatchRecapturableItem(data.items[activeIndex]) ? [currentModel] : []);
                                                            playOnClickSound();
                                                        }}>
                                                            {t("newGrandMenu.multiSelect")}
                                                        </div>
                                                    )}
                                                </>
                                            ) : (
                                                <>
                                                    <div className="editBinco__batchSummary">
                                                        {t("newGrandMenu.selectedItems").replace("%s", String(selectedBatchModels.length))}
                                                    </div>
                                                    <div className="editBinco__batchTools">
                                                        {missingBatchModels.length > 0 && (
                                                            <button type="button" onClick={() => {
                                                                setBatchRecaptureModels(missingBatchModels);
                                                                playOnClickSound();
                                                            }}>
                                                                Manquants
                                                            </button>
                                                        )}
                                                        <button type="button" onClick={() => {
                                                            setBatchRecaptureModels(selectableBatchModels);
                                                            playOnClickSound();
                                                        }}>
                                                            {t("newGrandMenu.selectAll")}
                                                        </button>
                                                        <button type="button" onClick={() => {
                                                            setBatchRecaptureModels([]);
                                                            playOnClickSound();
                                                        }}>
                                                            {t("newGrandMenu.clearSelection")}
                                                        </button>
                                                        <button type="button" onClick={() => {
                                                            resetBatchRecapture();
                                                            playOnClickSound();
                                                        }}>
                                                            {t("common.cancel")}
                                                        </button>
                                                    </div>
                                                    <div
                                                        className={`editBinco__recaptureBtn editBinco__recaptureBtn--batch ${selectedBatchModels.length === 0 || batchRecapturePending ? 'disabled' : ''}`}
                                                        onClick={async () => {
                                                            if (selectedBatchModels.length === 0 || batchRecapturePending) return;
                                                            setBatchRecapturePending(true);
                                                            playOnClickSound();
                                                            try {
                                                                const result = await fetchNui<{ok?: boolean}>(`nui:newgrandcatalogue:${data.eventName}:recaptureBatch`, {
                                                                    clothingType: getRecaptureClothingType(),
                                                                    models: selectedBatchModels,
                                                                    eventName: data.eventName,
                                                                });
                                                                if (result?.ok === false) {
                                                                    setNotifications(prev => [...prev, {
                                                                        type: "rouge",
                                                                        message: t("newGrandMenu.batchRecaptureFailed"),
                                                                        secondText: "",
                                                                    }]);
                                                                }
                                                            } finally {
                                                                setBatchRecapturePending(false);
                                                            }
                                                        }}
                                                    >
                                                        {t("newGrandMenu.recaptureCount").replace("%s", String(selectedBatchModels.length))}
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* {data.category.show && data.category.items && data.category.items.length > 0 && (
                                <>
                                    <div className="editBinco__header">Catégorie</div>
                                    <div className="editBinco__field">
                                        <span className="editBinco__fieldLabel">Principale</span>
                                        <div className="editBinco__fieldValue">
                                            <select
                                                value={data.category.items[activeIndexCategory]?.id ?? ''}
                                                onChange={e => {
                                                    const idx = data.category.items!.findIndex(c => c.id === e.target.value);
                                                    if (idx === -1) return;
                                                    setActiveIndexCategory(idx);
                                                    fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectCategory`, e.target.value);
                                                }}
                                            >
                                                {data.category.items.map(cat => (
                                                    <option key={cat.id} value={cat.id}>{cat.label}</option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>
                                    {data.headCategory.show && data.headCategory.items && data.headCategory.items.length > 1 && (
                                        <div className="editBinco__field editBinco__field--alt">
                                            <span className="editBinco__fieldLabel">Sous-cat.</span>
                                            <div className="editBinco__fieldValue">
                                                <select
                                                    value={data.headCategory.items[activeIndexHeadCategory ?? 0]?.id ?? ''}
                                                    onChange={e => {
                                                        const idx = data.headCategory.items!.findIndex(c => c.id === e.target.value);
                                                        if (idx === -1) return;
                                                        setActiveIndexHeadCategory(idx);
                                                        fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectHeadCategory`, e.target.value);
                                                    }}
                                                >
                                                    {data.headCategory.items.map(cat => (
                                                        <option key={cat.id} value={cat.id}>{cat.label}</option>
                                                    ))}
                                                </select>
                                            </div>
                                        </div>
                                    )}
                                </>
                            )} */}

                            {!data.captureOnly && <div className="editBinco__actions">
                                {gestionMode === 'create' ? (
                                    <div className="editBinco__btn editBinco__btn--save" onClick={() => {
                                        fetchNui("nui:binco:gestion:create", {
                                            label: createItem.label,
                                            model: createItem.model,
                                            price: createItem.price,
                                            image: createItem.image,
                                            ban: createItem.ban,
                                            category: data.category.items?.[activeIndexCategory]?.id,
                                            headCategory: data.headCategory.items?.[activeIndexHeadCategory ?? 0]?.id
                                        });
                                        setCreateItem({label: '', model: '', price: data.defaultPrice ?? 40, image: '', ban: false});
                                    }}>
                                        <span className="editBinco__btnDot editBinco__btnDot--save" />
                                        {t("common.create")}
                                    </div>
                                ) : (
                                    <>
                                        <div className="editBinco__btn editBinco__btn--save" onClick={() => fetchNui("nui:binco:gestion:update", data.items[activeIndex])}>
                                            <span className="editBinco__btnDot editBinco__btnDot--save" />
                                            {t("common.save")}
                                        </div>
                                    </>
                                )}
                            </div>}
                        </div>
                    )}
                </div>
            )}
            {data.style.menuStyle === "custom" ? (
                <div className={`newgrandcatalogue__navbar backgroundType${data.style.backgroundType} ${data.editBinco ? 'withTopBar' : ''}`}>


                    {studioShop && <div className="studioShopTitle">{studioDealer ? <>Concessionnaire <span>{data.style.title === "CONCESSIONNAIRE" ? "PDM" : data.style.title}</span></> : showShopBrandLogo ? (logoBrand === "binco" ? <span className="studioBincoBanner"><img src="https://cdn.visionrp.fr/vision-cdn-v2/binco-hd/binco-header-hd.webp" alt="Binco" /></span> : <ShopBrandLogo brand={logoBrand} />) : <>{studioGarage ? "Véhicules" : studioBinco ? (data.bincoVariation ? clothingCategoryTitle : "Vêtements") : "Supérette"} <span>{studioGarage ? (data.headCategory.items?.[activeIndexHeadCategory ?? 0]?.label ?? "Service") : studioBinco ? (data.bincoVariation ? "Variation" : data.eventName === "clotheComponentOutfitShop" ? (readyCategoryLabels[readyShortcut ?? data.headCategory.items?.[0]?.id ?? ""] ?? "Prêt-à-porter") : data.style.gridType === 1 ? (({torso2:"Hauts",undershirt:"Sous-hauts",torso:"Bras",pants:"Pantalons",legs:"Pantalons",shoes:"Chaussures",hat:"Chapeaux",glasses:"Lunettes",bag:"Sacs",accessory:"Colliers",mask:"Masques",divers:"Sous-hauts",decals:"Décals",kevlar:"Gilets"} as Record<string,string>)[data.bincoComponent ?? ""] ?? data.headCategory.items?.[0]?.label ?? data.category.items?.[data.category.defaultIndex ?? activeIndexCategory ?? 0]?.label ?? "Vêtements") : "Vestimentaire") : "LTD"}</span></>}</div>}
                    {studioBinco && ['clotheShop', 'clotheOutfitShop', 'createOutfit'].includes(data.eventName) && <div className="shopModeTabs" role="tablist" aria-label="Mode du magasin">
                        {[['catalogue', 'Vêtements', 'clotheShop'], ['Pret_a_porter', 'Prêt-à-porter', 'clotheOutfitShop'], ['Cree_une_tenue', 'Créer une tenue', 'createOutfit']].map(([id, label, event]) => <button type="button" role="tab" aria-selected={data.eventName === event} className={data.eventName === event ? 'active' : ''} key={id} onClick={() => { if (data.eventName !== event) { fetchNui('nui:newgrandcatalogue:clothePreShop:selectGridType2', id); } }}>{label}</button>)}
                    </div>}
                    {studioBinco && data.eventName === 'clotheComponentOutfitShop' && <ReadyCategoryTabs selected={readyShortcut ?? data.headCategory.items?.[0]?.id} onSelect={id => fetchNui('nui:newgrandcatalogue:clotheOutfitShop:selectGridType2',id)} />}
                    {data.style.bannerType == 1 ? (
                        <>
                            <div className="newgrandcatalogue__navbar__linecolor"
                                 style={{background: data.style.lineColor}}></div>
                            {!studioShop && <h1>{data.style.title}</h1>}
                        </>
                    ) : data.style.bannerType == 2 ? (
                        <>
                            {!data.editBinco && (
                                <img className="newgrandcatalogue__navbar__banner" src={getCdnUrl2(data.style.bannerImg)}
                                     alt=''/>
                            )}
                            {data.headCategory.show && data.eventName !== 'clotheComponentOutfitShop' ? (
                                <div className="newgrandcatalogue__navbar__headCategory">
                                    {data.headCategory.items?.length === 1 && !data.vestiaireManage && !data.garageManage ? (
                                        <div
                                            className="newgrandcatalogue__navbar__headCategory__container__itemNo disabled"
                                        >
                                            {data.headCategory.items[0].label}
                                        </div>
                                    ) : (
                                        <>
                                            {data.headCategory.items?.map((cat: {
                                                id: string;
                                                label: string
                                            }, index: number) => (
                                                <div
                                                    key={`${cat.id}-${index}`}
                                                    className={`newgrandcatalogue__navbar__headCategory__container__item ${activeIndexHeadCategory === index ? 'active' : ''}`}
                                                    onClick={() => {
                                                        if (activeIndexHeadCategory === index) return;
                                                        resetBatchRecapture();
                                                        setActiveIndexHeadCategory(index);
                                                        setActiveIndex(null);
                                                        if (!studioBinco) playOnHoverSound();
                                                        if (data.vestiaireMode) {
                                                            setVestiaireSelectedDiv(cat.id);
                                                            const firstCat = data.vestiaireCategories?.find(c => c.divisionId === cat.id);
                                                            if (firstCat) {
                                                                setVestiaireSelectedCat(firstCat.id);
                                                                setVestiaireLevel('outfits');
                                                                fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectCategory`, firstCat.id);
                                                            } else {
                                                                setVestiaireSelectedCat(null);
                                                                setVestiaireLevel('categories');
                                                            }
                                                        }
                                                        fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectHeadCategory`, cat.id);
                                                    }}
                                                >
                                                    {cat.label}
                                                    {!data.vestiaireMode && data.vestiaireManage && activeIndexHeadCategory === index && (
                                                        <span className="vestiaireDelete" onClick={(e) => {
                                                            e.stopPropagation();
                                                            playOnClickSound();
                                                            fetchNui(`nui:newgrandcatalogue:${data.eventName}:vestiaireDeleteDivision`, cat.id);
                                                        }}>×</span>
                                                    )}
                                                    {data.garageManage && (
                                                        <span className="garageDeleteCat" onClick={(e) => {
                                                            e.stopPropagation();
                                                            playOnClickSound();
                                                            setGarageConfirm({
                                                                label: cat.label,
                                                                onConfirm: () => fetchNui(`nui:newgrandcatalogue:${data.eventName}:garageDeleteCategory`, cat.id),
                                                            });
                                                        }}>×</span>
                                                    )}
                                                </div>
                                            ))}
                                            {data.garageManage && (
                                                <div
                                                    className="newgrandcatalogue__navbar__headCategory__container__item garageAddCat"
                                                    onClick={() => {
                                                        playOnClickSound();
                                                        setGarageModal('category');
                                                        setGarageModalLabel("");
                                                    }}
                                                >
                                                    {t("newGrandMenu.addCategory")}
                                                </div>
                                            )}
                                        </>
                                    )}
                                </div>
                            ) : null}
                        </>
                    ) : null}
                    {(!data.vestiaireMode || vestiaireLevel === 'outfits') && (<>
                    {data.style.gridType == 1 ? (
                        <div
                            ref={clothingScrollRef} data-binco-divers={data.eventName === 'clotheComponentShop' && data.bincoComponent === 'divers' ? 'true' : undefined}

                            className={`newgrandcatalogue__navbar__container ${!vehicleStats && activeIndex !== null && forceShowStats && data.showStats && data.items[activeIndex]?.stats ? 'with-stats' : 'without-stats'} ${data.style.bannerType === 2 ? 'bannerType2' : ''} ${data.style.buyType === 0 ? 'bigCatalogues' : ''} ${data.eventName.startsWith('Vangelico') ? 'vangelicoCatalog' : ''} ${data.eventName === 'VangelicoShopId' && data.category?.items?.[data.category.defaultIndex ?? 0]?.id === "Boucle d'oreilles" ? 'vangelicoEarringsCatalog' : ''} ${data.eventName === 'clotheComponentShop' && data.category?.items?.[data.category.defaultIndex ?? 0]?.id === 'shoes' ? 'bincoShoesCatalog' : ''} ${data.eventName === 'clotheComponentShop' && ['torso2', 'undershirt', 'torso'].includes(data.bincoComponent || '') ? 'bincoCenteredTops' : ''} ${data.eventName === 'clotheComponentShop' && data.bincoSex === 'male' && ['pants', 'legs', 'divers'].includes(data.bincoComponent || '') ? 'bincoMaleBottomsCatalog' : ''} ${data.eventName === 'clotheComponentShop' && data.bincoSex === 'female' && data.bincoComponent === 'torso2' ? 'bincoFemaleTopsCatalog' : ''} ${data.eventName === 'SheNailsShopId' && data.category?.items?.[data.category.defaultIndex ?? 0]?.id === 'Maquillage' ? 'shenailsMakeupCatalog' : ''}`}>{(studioDealer || (studioBinco && (data.eventName === "clotheComponentShop" || data.eventName === "preview"))) && <ClothingScrollbar target={clothingScrollRef} itemCount={data.items.length} label={studioDealer ? "Défilement des véhicules" : undefined} />} {data.items.map((item, index) => {
                            const showHoverDetails = !(studioShop && studioBinco && !data.bincoVariation && ['torso2', 'undershirt'].includes(data.bincoComponent ?? '') && String(item.model) === '15') && (appearanceCatalogues.has(data.eventName) || (studioShop && studioBinco)) && /^\d+$/.test(String(item.model));
                            const batchSelectable = batchRecaptureMode && isBatchRecapturableItem(item);
                            const batchSelected = batchSelectable && batchRecaptureModels.includes(String(item.model));
                            const isBarberHair = data.eventName === 'barberShopId' &&
                                data.category?.items?.[data.category.defaultIndex ?? 0]?.id === 'Coupe' &&
                                Number(item.model) > 0;
                            const unavailableLegacyImage = isUnavailableLegacyCatalogueImage(item.image) &&
                                (!item.imageFallback || isUnavailableLegacyCatalogueImage(item.imageFallback));
                            return (
                            <div
                                className={`newgrandcatalogue__navbar__container__item ${activeIndex === index ? 'active' : ''} ${data.style.allowQuantity && activeIndex === index ? 'qtyActive' : ''} ${batchSelected ? 'batchSelected' : ''} ${batchSelectable ? 'batchSelectable' : ''}`}
                                data-hover-details={showHoverDetails ? "true" : undefined}
                                key={`${item.label}-${index}`}
                                onDoubleClick={studioBinco ? undefined : () => confirmMenuItem(item.model)}
                                onClick={() => {
                                    if (batchRecaptureMode && !batchSelectable) return;
                                    setActiveIndex(index);
                                    if (data.vehicleVariations) setVehicleVariation(null);
                                    if (!studioBinco) playOnHoverSound();
                                    void fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectGridType`, item.model);
                                    if (batchSelectable && canBatchRecapture) {
                                        const model = String(item.model);
                                        setBatchRecaptureModels(models => models.includes(model)
                                            ? models.filter(selectedModel => selectedModel !== model)
                                            : [...models, model]);
                                    }
                                }}
                                onMouseEnter={() => {
                                    setHoveredIndex(index)
                                }}
                                onMouseLeave={() => setHoveredIndex(null)}
                            >
                                {batchSelectable && (
                                    <span className={`batchRecaptureCheck ${batchSelected ? 'selected' : ''}`}>
                                        {batchSelected ? "✓" : ""}
                                    </span>
                                )}
                                {item.missingImage && (
                                    <span className="catalogueMissingImage">À refaire</span>
                                )}
                                <DeferredClothingImage key={`${item.model}-${item.image}-${catalogueImageVersion}`} enabled={studioShop && (studioBinco || studioDealer)}> {item.eyePreview ? (
                                    <BarberEyePreview color={item.eyePreview.color} number={item.eyePreview.number}/>
                                ) : item.eyebrowPreview ? (
                                    <BarberEyebrowPreview number={item.eyebrowPreview.number}/>
                                ) : item.catalogueFallback || unavailableLegacyImage ? (
                                    <div className="catalogueFallbackTile" aria-label={`Aperçu indisponible, identifiant ${item.catalogueFallback?.number ?? item.model}`}>
                                        <span>{item.catalogueFallback?.number ?? item.model}</span>
                                    </div>
                                ) : item.number ? (
                                    !showHoverDetails && <span className="index">{item.model}</span>
                                ) : (
                                    isBarberHair ? (
                                        <BarberHairPreview key={`${item.image}-${catalogueImageVersion}`}
                                            src={catalogueItemImage(item.image)}
                                            fallback={item.imageFallback ? catalogueItemImage(item.imageFallback) : undefined}
                                            alt={String(item.model ?? '')}/>
                                    ) : data.eventName === 'clotheComponentShop' && hasClothingPreview(catalogueItemImage(item.image)) ? (
                                        <ClothingPreview key={`${item.image}-${catalogueImageVersion}`}
                                            src={catalogueItemImage(item.image)}
                                            fallback={item.imageFallback ? catalogueItemImage(item.imageFallback) : undefined}
                                            alt={String(item.model ?? '')}/>
                                    ) : data.eventName === 'clotheComponentShop' &&
                                    ['torso2','undershirt','torso'].includes(data.bincoComponent ?? '') ? (
                                        <MaleTopImage key={`${item.image}-${item.imageFallback || ''}-${catalogueImageVersion}`}
                                            src={catalogueItemImage(item.image)}
                                            fallback={item.imageFallback ? catalogueItemImage(item.imageFallback) : undefined}
                                            alt={String(item.model ?? '')}/>
                                    ) : <img
                                        key={`${item.model}-${catalogueImageVersion}`}
                                        className={data.eventName === 'clotheComponentShop' && data.bincoComponent === 'glasses' && /^\d+$/.test(String(item.model)) ? 'bincoGlassesImage'
                                            : undefined}
                                        src={catalogueItemImage(item.image)}
                                        alt={typeof item.model === 'string' ? item.model : ''}
                                        onLoad={() => setVehicleImageStatus(String(item.model), false)}
                                        onError={(e) => {
                                            setVehicleImageStatus(String(item.model), true);
                                            const fb = item.imageFallback;
                                            if (!fb) return;
                                            const fbSrc = catalogueItemImage(fb);
                                            const target = e.currentTarget;
                                            if (target.dataset.fbApplied === "1") return;
                                            target.dataset.fbApplied = "1";
                                            target.src = fbSrc;
                                        }}
                                    ></img>
                                )}
                                {showHoverDetails && !item.catalogueFallback && <span className="catalogueItemId">{item.model}</span>}
                                </DeferredClothingImage>{item.label != null && !showHoverDetails &&
                                    !data.eventName.startsWith('Vangelico') &&
                                    !(data.eventName === 'clotheComponentShop' && data.category?.items?.[data.category.defaultIndex ?? 0]?.id === 'shoes') &&
                                    <span className="label">{item.label}</span>}
                                {(item as any).sex && <span className="sexBadge">{(item as any).sex === 'male' ? 'H' : 'F'}</span>}
                                {(showHoverDetails ? item.price != null && String(item.price) !== "" : !!item.price) && <span className="price">{item.price}{getCurrencySymbol()}</span>}
                                {item.ban && <span className="ban">X</span>}
                                {data.style.allowQuantity && activeIndex === index && (
                                    <div
                                        className={`newgrandcatalogue__qtyCtrl ${studioShop && getItemQty(index) === 1 ? "quantitySingle" : ""}`}
                                        onClick={e => e.stopPropagation()}
                                        onMouseDown={e => e.stopPropagation()}
                                    >
                                        <button
                                            type="button"
                                            onClick={e => { e.stopPropagation(); playOnClickSound(); adjustItemQty(index, -1); }}
                                        >−</button>
                                        <input
                                            type="number"
                                            min={1}
                                            className="newgrandcatalogue__qtyCtrl__input"
                                            value={getItemQty(index)}
                                            onClick={e => e.stopPropagation()}
                                            onChange={e => {
                                                const v = parseInt(e.currentTarget.value, 10);
                                                setItemQuantities(prev => ({ ...prev, [index]: isNaN(v) || v < 1 ? 1 : v }));
                                            }}
                                        />
                                        <button
                                            type="button"
                                            onClick={e => { e.stopPropagation(); playOnClickSound(); adjustItemQty(index, +1); }}
                                        >+</button>
                                    </div>
                                )}
                                {data.garageManage && (
                                    <span className="garageDeleteVeh" onClick={(e) => {
                                        e.stopPropagation();
                                        playOnClickSound();
                                        fetchNui(`nui:newgrandcatalogue:${data.eventName}:garageDeleteVehicle`, item.id);
                                    }}>×</span>
                                )}
                            </div>
                        ); })}
                        {studioBinco && (data.eventName === 'clotheComponentShop' || data.eventName === 'preview') && Array.from({length: (3 - data.items.length % 3) % 3}, (_, index) => (
                            <div key={`empty-clothing-${index}`} className="clothingGridPlaceholder" aria-hidden="true" />
                        ))}
                        {data.garageManage && (
                            <div
                                className="newgrandcatalogue__navbar__container__item garageAddVeh"
                                onClick={() => {
                                    playOnClickSound();
                                    setGarageModal('vehicle');
                                    setGarageModalLabel("");
                                    setGarageModalImage("");
                                }}
                            >
                                <span className="label">{t("newGrandMenu.addVehicle")}</span>
                            </div>
                        )}
                        </div>
                    ) : data.style.gridType == 2 ? (
                        <div
                            className={`newgrandcatalogue__navbar__containerType2 ${data.eventName === 'clotheOutfitShop' ? 'shopReadyCategories' : data.eventName === 'clotheShop' ? 'shopClothingCategories' : ''}`}
                        >
                            {data.items.map((item, index) => (
                                <div
                                    className={`newgrandcatalogue__navbar__containerType2__item ${hoveredIndex === index ? 'hovered' : ''} ${data.eventName === "clotheShop" && ["hat", "glasses"].includes(String(item.model)) ? "normal" : item.style}`}
                                    key={`${item.label}-${index}`}
                                    onDoubleClick={studioBinco ? undefined : () => confirmMenuItem(item.model)}
                                    onClick={() => {
                                        if (!studioBinco) playOnHoverSound();
                                        fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectGridType2`, item.model);
                                    }}
                                    onMouseEnter={() => setHoveredIndex(index)}
                                    onMouseLeave={() => setHoveredIndex(null)}
                                >
                                    {item.image ? <img
                                        src={studioBinco && data.eventName === "clotheShop" && bincoCategoryImages[String(item.model)] ? bincoCategoryImages[String(item.model)] : getCdnUrl2(item.image)}
                                        data-binco-category={studioBinco && data.eventName === "clotheShop" ? String(item.model) : undefined}
                                        alt={item.model}
                                    /> : null}
                                    <span className="item-label">{data.eventName === "clotheShop" ? item.label.charAt(0).toLocaleUpperCase("fr-FR") + item.label.slice(1).toLocaleLowerCase("fr-FR") : item.label}</span>
                                </div>
                            ))}

                        </div>
                    ) : data.style.gridType == 3 ? (
                        <div
                            className={`newgrandcatalogue__navbar__containerType3 ${!vehicleStats && activeIndex !== null && forceShowStats && data.showStats && data.items[activeIndex]?.stats ? 'with-stats' : 'without-stats'} ${data.style.bannerType === 2 ? 'bannerType2' : ''}`}>
                            {data.items.map((item, index) => (
                                <div
                                    className={`newgrandcatalogue__navbar__containerType3__item ${activeIndex === index ? 'active' : ''}`}
                                    style={{backgroundImage: cssUrl(catalogueItemImage(item.image))}}
                                    key={`${item.label}-${index}`}
                                    onDoubleClick={studioBinco ? undefined : () => confirmMenuItem(item.model)}
                                    onClick={() => {
                                        setActiveIndex(index);
                                        playOnHoverSound();
                                        fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectGridType3`, item.model);
                                    }}
                                    onMouseEnter={() => {
                                        setHoveredIndex(index)
                                    }}
                                    onMouseLeave={() => setHoveredIndex(null)}
                                >
                                    {item.label && <span className="label">{item.label}</span>}
                                    {Boolean(item.price) && <span className="price">{item.price}{getCurrencySymbol()}</span>}
                                </div>
                            ))}
                        </div>
                    ) : data.style.gridType == 4 ? (
                        <div className={`newgrandcatalogue__navbar__containerType4 ${activeIndex !== null}`}>
                            {data.items.map((item, index) => (
                                <div
                                    className={`newgrandcatalogue__navbar__containerType4__item ${activeIndex === index ? 'active' : ''}`}
                                    key={`${item.label}-${index}`}
                                    onDoubleClick={studioBinco ? undefined : () => confirmMenuItem(item.model)}
                                    onClick={() => {
                                        setActiveIndex(index);
                                        playOnHoverSound();
                                        fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectGridType4`, item.model);
                                    }}
                                    onMouseEnter={() => {
                                        setHoveredIndex(index)
                                    }}
                                    onMouseLeave={() => setHoveredIndex(null)}
                                >
                                    <img className="leftImg" src={catalogueItemImage(item.image)} alt=""></img>
                                    <img className="rightImg" src={catalogueItemImage(item.image2)} alt=""></img>
                                    {item.label != null && <span className="label">{item.label}</span>}
                                </div>
                            ))}
                        </div>
                    ) : data.style.gridType == 5 ? (
                        <div
                            className={`newgrandcatalogue__navbar__containerType5 ${activeIndexes.length > 0 && forceShowStats && data.showStats && data.items[activeIndexes[0]]?.stats ? 'with-stats' : 'without-stats'} ${data.style.bannerType === 2 ? 'bannerType2' : ''}`}>
                            {data.items.map((item, index) => (
                                <div
                                    className={`newgrandcatalogue__navbar__containerType5__item ${activeIndexes.includes(index) ? 'active' : ''} ${data.style.allowQuantity && activeIndexes.includes(index) ? 'qtyActive' : ''}`}
                                    key={`${item.label}-${index}`}
                                    onDoubleClick={studioBinco ? undefined : () => confirmMenuItem(item.model)}
                                    onClick={() => {
                                        setActiveIndexes(prev => prev.includes(index) ? prev.filter(i => i !== index) : [...prev, index]);
                                        playOnHoverSound();
                                    }}
                                    onMouseEnter={() => {
                                        setHoveredIndex(index)
                                    }}
                                    onMouseLeave={() => setHoveredIndex(null)}
                                >
                                    {studioShop && studioBinco && !data.bincoVariation && ['torso2', 'undershirt'].includes(data.bincoComponent ?? '') && String(item.model) === '15' ? (
                                    <><span className="studioShopNone" aria-label="Aucun haut">×</span><span className="studioShopNoneLabel">Aucun</span></>
                                ) : item.number ? (
                                        <span className="index">{item.model}</span>
                                    ) : (
                                        <img src={catalogueItemImage(item.image)} alt={item.model}></img>
                                    )}
                                    {item.label != null && <span className="label">{item.label}</span>}
                                    {Boolean(item.price) && <span className="price">{item.price}{getCurrencySymbol()}</span>}
                                    {data.style.allowQuantity && activeIndexes.includes(index) && (
                                        <div
                                            className={`newgrandcatalogue__qtyCtrl ${studioShop && getItemQty(index) === 1 ? "quantitySingle" : ""}`}
                                            onClick={e => e.stopPropagation()}
                                            onMouseDown={e => e.stopPropagation()}
                                        >
                                            <button
                                                type="button"
                                                onClick={e => { e.stopPropagation(); playOnClickSound(); adjustItemQty(index, -1); }}
                                            >−</button>
                                            <input
                                                type="number"
                                                min={1}
                                                className="newgrandcatalogue__qtyCtrl__input"
                                                value={getItemQty(index)}
                                                onClick={e => e.stopPropagation()}
                                                onChange={e => {
                                                    const v = parseInt(e.currentTarget.value, 10);
                                                    setItemQuantities(prev => ({ ...prev, [index]: isNaN(v) || v < 1 ? 1 : v }));
                                                }}
                                            />
                                            <button
                                                type="button"
                                                onClick={e => { e.stopPropagation(); playOnClickSound(); adjustItemQty(index, +1); }}
                                            >+</button>
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    ) : data.style.gridType == 6 ? (
                        <div className={`newgrandcatalogue__navbar__containerType6 ${activeIndex !== null}`}>
                            {data.items.map((item, index) => (
                                <div
                                    className={`newgrandcatalogue__navbar__containerType6__item ${activeIndex === index ? 'active' : ''}`}
                                    key={`${item.label}-${index}`}
                                    onDoubleClick={studioBinco ? undefined : () => confirmMenuItem(item.model)}
                                    onClick={() => {
                                        setActiveIndex(index);
                                        playOnHoverSound();
                                        fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectGridType6`, item.model);
                                    }}
                                    onMouseEnter={() => {
                                        setHoveredIndex(index)
                                    }}
                                    onMouseLeave={() => setHoveredIndex(null)}
                                >
                                    <img className="leftImg" src={catalogueItemImage(item.image)} alt=""></img>
                                    {item.label != null && <span className="label">{item.label}</span>}
                                </div>
                            ))}
                        </div>
                    ) : data.style.gridType == 7 ? (
                        <>
                            {data.style.propsSchearch != undefined ? (
                                <>
                                    <div className="newgrandcatalogue__navbar__itemsTop7">{t("newGrandMenu.itemName")}</div>
                                    <div className="newgrandcatalogue__navbar__propsSchearch">
                                        <input
                                            className={(valideProps && data.style.propsSchearch === 1) ? "valide" : ""}
                                            type="text"
                                            placeholder={(data.style.propsSchearch === 1) ? t("newGrandMenu.searchObject") : t("newGrandMenu.searchPlacedObject")}
                                            value={inputValue}
                                            onChange={async (e) => {
                                                setInputValue(e.target.value);
                                                if (data.style.propsSchearch === 1) {
                                                    const valide: boolean = await fetchNui(`nui:newgrandcatalogue:${data.eventName}:search`, e.target.value);
                                                    setValideProps(valide);
                                                }
                                            }}
                                            onBlur={() => fetchNui(`nui:newgrandcatalogue:${data.eventName}:unfocus`)}
                                            onFocus={() => fetchNui(`nui:newgrandcatalogue:${data.eventName}:focus`)}
                                        />
                                        <img
                                            src="https://cdn.visionrp.fr/vision-cdn-v2/assets/icons/plebmaster.webp"
                                            alt=""
                                            style={{ cursor: "pointer" }}
                                            onClick={() => {
                                                (window as unknown as { invokeNative?: unknown }).invokeNative
                                                    ? ((window as unknown as { invokeNative: (a: string, b: string) => void }).invokeNative)("openUrl", "https://forge.plebmasters.de/objects")
                                                    : window.open("https://forge.plebmasters.de/objects", "_blank");
                                            }}
                                        />
                                    </div>
                                </>
                            ) : null}
                            {data.style.itemsTop ? <div className="newgrandcatalogue__navbar__itemsTop7">{data.style.itemsTop}</div> : null}
                            <div className={`newgrandcatalogue__navbar__containerType7 ${activeIndex !== null}`}>
                                {(data.style.propsSchearch === 2
                                    ? data.items.filter(item =>
                                        item.label?.toLowerCase().includes(inputValue.toLowerCase())
                                    )
                                    : data.items
                                ).map((item, index) => (
                                    <div
                                        className={`newgrandcatalogue__navbar__containerType7__item ${activeIndex === index ? 'active' : ''}`}
                                        key={`${item.label}-${index}`}
                                        onDoubleClick={studioBinco ? undefined : () => confirmMenuItem(item.model)}
                                        onClick={() => {
                                            playOnHoverSound();
                                            if (data.style.propsSchearch === 1) {
                                                setInputValue(item.label);
                                                setValideProps(true);
                                            } else {
                                                setActiveIndex(index);
                                                fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectGridType7`, item.model);
                                            }
                                        }}
                                        onMouseEnter={() => {
                                            setHoveredIndex(index);
                                            fetchNui(`nui:newgrandcatalogue:${data.eventName}:hoverGridType7`, item.model);
                                        }}
                                        onMouseLeave={() => {
                                            setHoveredIndex(null);
                                            fetchNui(`nui:newgrandcatalogue:${data.eventName}:hoverGridType7`);
                                        }}
                                    >
                                        {item.label != null && <span className="label">{item.label}</span>}
                                    </div>
                                ))}
                            </div>
                        </>
                    ) : null}
                    {data.showStats.show && (vehicleStats ? hasVehicleStats : data.showStats.showButton) && data.style.gridType != 2 && (
                        <div className="newgrandcatalogue__navbar__stats">
                            <div className="newgrandcatalogue__navbar__stats__header">
                                <div className="newgrandcatalogue__navbar__stats__labels">
                                    {(vehicleStats || forceShowStats) && activeIndex !== null && data.items[activeIndex]?.stats ? (
                                        <>
                                            <span className="newgrandcatalogue__navbar__stats__fistLabel">{data.items[activeIndex]?.stats.firstLabel}</span>
                                            <span className="newgrandcatalogue__navbar__stats__secondLabel">{data.items[activeIndex]?.stats.secondLabel}</span>
                                        </>
                                    ) : (
                                        <span className="newgrandcatalogue__navbar__stats__fistLabel">{t("newGrandMenu.statistics")}</span>
                                    )}
                                </div>
                                <div className="newgrandcatalogue__navbar__stats__toggle"
                                    onClick={() => {
                                        setForceShowStats(!forceShowStats);
                                        playOnClickSound();
                                    }}
                                >
                                    <span className="newgrandcatalogue__navbar__stats__toggleDot" />
                                    {forceShowStats ? t("newGrandMenu.hide") : t("newGrandMenu.show")}
                                </div>
                            </div>
                            {studioDealer && activeIndex !== null && data.items[activeIndex] && (
                                <div className="dealerStatsPrice">{data.items[activeIndex].price}{getCurrencySymbol()}</div>
                            )}
                            {(vehicleStats || forceShowStats) && activeIndex !== null && data.items[activeIndex]?.stats && (
                                <div className="newgrandcatalogue__navbar__stats__info">
                                    {data.items[activeIndex]?.stats.info.map((stat: {
                                        label: string;
                                        value: number
                                    }, index: number) => (
                                        vehicleStats ? (
                                        <ProgressBarStat key={`${data.items[activeIndex].model}-${index}`} label={stat.label} baseValue={Number.isFinite(stat.value) ? Math.max(0, Math.min(100, stat.value)) : 0} modifiedValue={Number.isFinite(stat.value) ? Math.max(0, Math.min(100, stat.value)) : 0} max={100} />
                                    ) : (<div key={index} className="newgrandcatalogue__navbar__stats__info__item">
                                            <span>{stat.label}</span>
                                            <div className="newgrandcatalogue__navbar__stats__info__progress">
                                                <div className="newgrandcatalogue__navbar__stats__info__progress__bar"
                                                     style={{width: `${stat.value}%`}}></div>
                                            </div>
                                        </div>
                                    )))}
                                </div>
                            )}
                        </div>
                    )}
                    
                    <div className="newgrandcatalogue__navbar__button">
                        {studioShop && (
                            <button type="button" className="studioShopCancel" disabled={studioDealer && (activeIndex === null || !data.items[activeIndex])} onClick={() => {
                                if (studioDealer) {
                                    if (activeIndex !== null && data.items[activeIndex]) {
                                        playOnClickSound();
                                        void fetchNui(`nui:newgrandcatalogue:${data.eventName}:tryVehicle`, data.items[activeIndex].model);
                                    }
                                } else if (studioBinco) {
                                    playOnClickSound();
                                    fetchNui(`nui:newgrandcatalogue:${data.eventName}:backspace`);
                                } else {
                                    playBoutiqueLeave();
                                    fetchNui(`nui:newgrandcatalogue:${data.eventName}:close`);
                                    setVisible(false);
                                }
                            }}>{studioDealer ? 'Essayer' : studioBinco ? 'Retour' : 'Annuler'}</button>
                        )}
                        {data.showFavorites && (
                            <div
                                className="newgrandcatalogue__navbar__button__showFavorites"
                                onClick={() => {
                                    fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectFavorite`, data.items[activeIndex].model);
                                    playOnClickSound();
                                }}
                            >
                                {t("newGrandMenu.favorites")}
                            </div>
                        )}
                        {data.style.buyType == 1 ? (
                            <div className="newgrandcatalogue__navbar__button__buy"
                                 onClick={() => {
                                     playOnClickSound();
                                     if (data.style.gridType === 5) {
                                         const payload = data.style.allowQuantity
                                             ? activeIndexes.map(index => ({ model: data.items[index].model, quantity: getItemQty(index) }))
                                             : activeIndexes.map(index => data.items[index].model);
                                         fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectBuy`, payload);
                                     } else {
                                         const single = data.style.allowQuantity && activeIndex !== null
                                             ? { model: data.items[activeIndex].model, quantity: getItemQty(activeIndex) }
                                             : data.items[activeIndex].model;
                                         fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectBuy`, single);
                                     }
                                     setActiveIndexes([])
                                     setItemQuantities({})
                                 }}
                            >
                                {activeIndex !== null && data.items[activeIndex] ? (
                                    studioGarage ? "Utiliser le véhicule" : studioDealer ? "Acheter" : data.style.buyTextType === 'price' ? `${getBuyDisplayPrice()}${getCurrencySymbol()}` : data.style.buyText
                                ) : studioGarage ? "Utiliser le véhicule" : studioDealer ? "Acheter" : t("common.none")}
                            </div>
                        ) : data.style.buyType == 2 ? (
                            data.eventName === "jobcasier" ? (
                                <LockerAccess number={Number(data.items[activeIndex ?? -1]?.model)} actionRef={lockerAction} onCancel={()=>setActiveIndex(null)}
                                    onError={message=>setNotifications([{type: "rouge", message, secondText: ""}])} />
                            ) : data.editBinco ? (
                                data.captureOnly ? (
                                    <div className="newgrandcatalogue__navbar__button__gestion">
                                        <div className="newgrandcatalogue__navbar__button__gestionBtn newgrandcatalogue__navbar__button__gestionBtn--edit active">
                                            Sélectionnez un véhicule pour afficher et refaire son visuel
                                        </div>
                                    </div>
                                ) : data.vestiaireCreateMode ? (
                                    <div className="newgrandcatalogue__navbar__button__gestion">
                                        <div
                                            className="newgrandcatalogue__navbar__button__gestionBtn newgrandcatalogue__navbar__button__gestionBtn--create active"
                                            onClick={() => {
                                                playOnClickSound();
                                                fetchNui("nui:binco:gestion:create", {
                                                    label: '',
                                                    price: 0,
                                                    image: '',
                                                    ban: false,
                                                });
                                            }}
                                        >
                                            <span className="gestionDot" />
                                            {t("common.create")}
                                        </div>
                                    </div>
                                ) : (
                                <div className="newgrandcatalogue__navbar__button__gestion">
                                    <div
                                        className={`newgrandcatalogue__navbar__button__gestionBtn newgrandcatalogue__navbar__button__gestionBtn--create ${gestionMode === 'create' ? 'active' : ''}`}
                                        onClick={() => {
                                            playOnClickSound();
                                            resetBatchRecapture();
                                            setGestionMode('create');
                                            setCreateItem({label: '', model: '', price: data.defaultPrice ?? 40, image: '', ban: false});
                                        }}
                                    >
                                        <span className="gestionDot" />
                                        {t("common.create")}
                                    </div>
                                    <div
                                        className={`newgrandcatalogue__navbar__button__gestionBtn newgrandcatalogue__navbar__button__gestionBtn--edit ${gestionMode === 'edit' ? 'active' : ''} ${activeIndex === null || data.items[activeIndex]?.model === "aucun" ? 'disabled' : ''}`}
                                        onClick={() => {
                                            if (activeIndex === null || data.items[activeIndex]?.model === "aucun") return;
                                            playOnClickSound();
                                            setGestionMode('edit');
                                        }}
                                    >
                                        <span className="gestionDot" />
                                        {t("common.edit")}
                                    </div>
                                    <div
                                        className={`newgrandcatalogue__navbar__button__gestionBtn newgrandcatalogue__navbar__button__gestionBtn--ban ${activeIndex === null || data.items[activeIndex]?.model === "aucun" || catalogueMutationPending ? 'disabled' : ''}`}
                                        onClick={async () => {
                                            if (catalogueMutationPending || activeIndex === null || data.items[activeIndex]?.model === "aucun") return;
                                            playOnClickSound();
                                            if (data.spawnsEditMode) {
                                                fetchNui("nui:binco:gestion:update", {...data.items[activeIndex], _delete: true})
                                            } else {
                                                const itemIndex = activeIndex;
                                                const item = data.items[itemIndex];
                                                const toggled = !item.ban;
                                                updateItem("ban", toggled);
                                                setCatalogueMutationPending(true);
                                                const response = await fetchNui<{ok?: boolean}>("nui:binco:gestion:update", { ...item, ban: toggled });
                                                if (response?.ok === false) {
                                                    setData(current => {
                                                        if (!current.items[itemIndex] || current.items[itemIndex].model !== item.model) return current;
                                                        const items = [...current.items];
                                                        items[itemIndex] = { ...items[itemIndex], ban: item.ban };
                                                        return { ...current, items };
                                                    });
                                                }
                                                setCatalogueMutationPending(false);
                                            };
                                        }}
                                    >
                                        <span className="gestionDot" />
                                        {data.spawnsEditMode ? t("common.delete") : t("newGrandMenu.banId")}
                                    </div>
                                </div>
                                )
                            ) : data.vestiaireManage ? (
                                <div className="newgrandcatalogue__navbar__button__vestiaireManage">
                                    {activeIndex !== null && data.items[activeIndex] && (
                                        <div
                                            className="vestiaireManage__btn vestiaireManage__btn--delete"
                                            onClick={() => {
                                                playOnClickSound();
                                                setVestiaireConfirm({
                                                    label: data.items[activeIndex].label,
                                                    onConfirm: () => fetchNui(`nui:newgrandcatalogue:${data.eventName}:vestiaireDeleteOutfit`, { label: data.items[activeIndex].label }),
                                                });
                                            }}
                                        >
                                            {t("common.delete")}
                                        </div>
                                    )}
                                    <div
                                        className={`vestiaireManage__btn vestiaireManage__btn--recup ${activeIndex === null ? 'disabled' : ''}`}
                                        onClick={() => {
                                            if (activeIndex === null) return;
                                            playOnClickSound();
                                            if (data.eventName === "jobvetement") {
                                                fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectBuy`, data.items[activeIndex]);
                                            } else {
                                                fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectBuy`, data.items[activeIndex].model);
                                            }
                                        }}
                                    >
                                        {data.style.buyText || t("newGrandMenu.recover")}
                                    </div>
                                </div>
                            ) : (
                                <>
                                    <div
                                        className={`newgrandcatalogue__navbar__button__${activeIndex !== null && data.items[activeIndex]?.premium ? 'buyTypePremium' : 'buyType2'}`}
                                        style={data.eventName === 'clotheComponentOutfitShop' && (readyShortcut ?? data.headCategory.items?.[0]?.id) === 'Activites' && (activeIndex === null || !data.items[activeIndex]) ? {display: 'none'} : undefined}
                                        onClick={() => {
                                            if (studioDealer && (activeIndex === null || !data.items[activeIndex])) return;
                                            playOnClickSound();
                                            if (data.eventName === "jobvetement") {
                                                fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectBuy`, data.items[activeIndex]);
                                            } else if (data.style.gridType === 5) {
                                                const payload = data.style.allowQuantity
                                                    ? activeIndexes.map(index => ({ model: data.items[index].model, quantity: getItemQty(index) }))
                                                    : activeIndexes.map(index => data.items[index].model);
                                                fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectBuy`, payload);
                                                setActiveIndexes([])
                                                setItemQuantities({})
                                            } else {
                                                const single = data.style.allowQuantity && activeIndex !== null
                                                    ? { model: data.items[activeIndex].model, quantity: getItemQty(activeIndex) }
                                                    : data.items[activeIndex].model;
                                                fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectBuy`, single);
                                                setItemQuantities({})
                                            }
                                        }}
                                    >
                                        {(activeIndex !== null && data.items[activeIndex] !== undefined) || (activeIndexes.length > 0 && data.items[activeIndexes[0]] !== undefined) ? (
                                            studioGarage ? "Utiliser le véhicule" : studioDealer ? "Acheter" : data.style.buyTextType === 'price' ? `${getBuyDisplayPrice()}${getCurrencySymbol()}` : data.style.buyText
                                        ) : studioGarage ? "Utiliser le véhicule" : studioDealer ? "Acheter" : t("common.none")}
                                    </div>
                                </>
                            )
                        ) : data.style.buyType == 3 ? (
                            <>
                                <div
                                    className="newgrandcatalogue__navbar__button__buyType2"
                                    onClick={() => {
                                        playOnClickSound();
                                        fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectBuy`, inputValue);
                                        setActiveIndexes([])
                                    }}
                                >
                                    {valideProps ? t("newGrandMenu.appear") : studioGarage ? "Utiliser le véhicule" : studioDealer ? "Acheter" : t("common.none")}
                                </div>
                            </>
                        ) : null}

                    </div>
                    </>)}
                    {data.vestiaireMode && vestiaireLevel === 'outfits' && (
                        <div className="vestiaireOutfitBar">
{data.vestiaireManage && (
                                <div className="vestiaireOutfitBar__addBtn" onClick={() => {
                                    playOnClickSound();
                                    setVestiaireModal('outfitCurrent');
                                    setVestiaireModalLabel("");
                                }}>
                                    {t("newGrandMenu.addOutfit")}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            ) : data.style.menuStyle === "tenue" ? (
                <div className={`newgrandcatalogue__navbarTenue backgroundType${data.style.backgroundType}`}>
                    <div className="newgrandcatalogue__navbarTenue__linecolor"
                         style={{background: data.style.lineColor}}></div>

                    <h1 className="studioShopTitle">{showShopBrandLogo ? (logoBrand === "binco" ? <span className="studioBincoBanner"><img src="https://cdn.visionrp.fr/vision-cdn-v2/binco-hd/binco-header-hd.webp" alt="Binco" /></span> : <ShopBrandLogo brand={logoBrand} />) : <>Style <span>Vestimentaire</span></>}</h1>                    {studioBinco && ['clotheShop', 'clotheOutfitShop', 'createOutfit'].includes(data.eventName) && <div className="shopModeTabs" role="tablist" aria-label="Mode du magasin">
                        {[['catalogue', 'Vêtements', 'clotheShop'], ['Pret_a_porter', 'Prêt-à-porter', 'clotheOutfitShop'], ['Cree_une_tenue', 'Créer une tenue', 'createOutfit']].map(([id, label, event]) => <button type="button" role="tab" aria-selected={data.eventName === event} className={data.eventName === event ? 'active' : ''} key={id} onClick={() => { if (data.eventName !== event) { fetchNui('nui:newgrandcatalogue:clothePreShop:selectGridType2', id); } }}>{label}</button>)}
                    </div>}

                    {myShopOutfits === null && <><span className="inputText"><img src={getCdnUrl2("assets/icons/renames.svg")} alt=""></img>{t("newGrandMenu.outfitName")}</span>
                    <input type="text" value={inputValue} onChange={(e) => setInputValue(e.target.value)}/>
                    <span className="vetement"><img src={getCdnUrl2("assets/icons/tshirt.svg")} alt=""></img>{t("newGrandMenu.clothes")}</span>
                    <div className={`newgrandcatalogue__navbarTenue__containerTop`}>
                        {data.items
                            .filter(item => item.type === 1)
                            .map((item, index) => (
                                <div
                                    className={`newgrandcatalogue__navbarTenue__containerTop__item ${activeIndex === index ? 'active' : ''}`}
                                    key={`${item.label}-${index}`}
                                    onDoubleClick={studioBinco ? undefined : () => confirmMenuItem(item.model)}
                                    onClick={() => {
                                        setActiveIndex(index);
                                        playOnHoverSound();
                                        fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectGridType`, item.model);
                                    }}
                                    onMouseEnter={() => {
                                        setHoveredIndex(index)
                                    }}
                                    onMouseLeave={() => setHoveredIndex(null)}
                                >
                                    <img key={item.image} src={catalogueItemImage(item.image)} alt={item.model} onError={event => { const fallback = item.imageFallback && catalogueItemImage(item.imageFallback); if (fallback && event.currentTarget.src !== fallback) event.currentTarget.src = fallback; }} />
                                    {item.label != null && <span className="label">{item.label}</span>}
                                </div>
                            ))}
                    </div>
                    <span className="accessoires"><img src={getCdnUrl2("assets/catalogues/binco/chapeau.svg")}
                                                       alt=""></img>{t("newGrandMenu.accessories")}</span>
                    <div className={`newgrandcatalogue__navbarTenue__containerBottom`}>
                        {data.items
                            .filter(item => item.type === 2)
                            .map((item, index) => (
                                <div
                                    className={`newgrandcatalogue__navbarTenue__containerBottom__item ${activeIndex2 === index ? 'active' : ''}`}
                                    key={`${item.label}-${index}`}
                                    onDoubleClick={studioBinco ? undefined : () => confirmMenuItem(item.model)}
                                    onClick={() => {
                                        setActiveIndex2(index);
                                        playOnHoverSound();
                                        fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectGridType2`, item.model);
                                    }}
                                    onMouseEnter={() => {
                                        setHoveredIndex(index)
                                    }}
                                    onMouseLeave={() => setHoveredIndex(null)}
                                >
                                    <img key={item.image} src={catalogueItemImage(item.image)} alt={item.model} onError={event => { const fallback = item.imageFallback && catalogueItemImage(item.imageFallback); if (fallback && event.currentTarget.src !== fallback) event.currentTarget.src = fallback; }} />
                                    {item.label != null && <span className="label">{item.label}</span>}
                                </div>
                            ))}
                    </div>

                    </>}
                    {myShopOutfits !== null && <section className="shopMyOutfits" aria-label="Mes tenues">
                        <header>Mes tenues</header>
                        <div className="shopMyOutfitsGrid">
                            {Array.from({length: Math.max(12, Math.ceil(myShopOutfits.length / 3) * 3)}, (_, index) => {
                                const outfit = myShopOutfits[index];
                                const name = outfit?.name;
                                return <button type="button" disabled={!name} onClick={() => setSelectedShopOutfit(index)} aria-pressed={selectedShopOutfit === index} key={index} className={`shopMyOutfitCard ${name ? '' : 'isEmpty'} ${selectedShopOutfit === index ? 'active' : ''}`} aria-label={name || 'Emplacement vide'}>
                                    {outfit ? <><img src={getCdnUrl2(outfit.image || 'assets/icons/tshirt.svg')} alt="" onError={event => { const img = event.currentTarget; if (img.dataset.fallback) return; img.dataset.fallback = 'true'; img.src = getCdnUrl2(outfit.imageFallback || 'assets/icons/tshirt.svg'); }}/><span>{name}</span></> : null}
                                </button>;
                            })}
                        </div>
                    </section>}
                    <div className="newgrandcatalogue__navbarTenue__button">
                        {myShopOutfits !== null ? <>
                        <button type="button" className="shopMyOutfitsButton" onClick={() => setMyShopOutfits(null)}>Retour</button>
                        <button type="button" className="newgrandcatalogue__navbarTenue__button__buyType2" disabled={selectedShopOutfit === null} onClick={async () => {
                            if (selectedShopOutfit === null) return;
                            const outfit = myShopOutfits[selectedShopOutfit];
                            if (window.GetParentResourceName) {
                                const result = await requestNui<{ok: boolean; items: typeof data.items}>('nui:binco:selectMyOutfit', {id: outfit.id});
                                if (!result?.ok) return;
                                setData(current => ({...current, items: result.items}));
                            }
                            setInputValue(outfit.name);
                            if (!window.GetParentResourceName) {
                                const models = selectedShopOutfit === 0 ? [6,5,1] : [4,10,3];
                                setData(current => ({...current,items:['torso2','pants','shoes'].map((model,index)=>({model,label:['Haut','Pantalon','Chaussures'][index],type:1,number:false,style:'normal',price:0,premium:false,image:'https://cdn.visionrp.fr/vision-rp/greenscreen/male/clothing/'+model+'/'+models[index]+'.webp'}))}));
                            }
                            setMyShopOutfits(null);
                        }}>Sélectionner</button>
                        </> : <><button type="button" className="shopMyOutfitsButton" onClick={openMyShopOutfits}>Mes tenues</button>
                        <div className="newgrandcatalogue__navbarTenue__button__buyType2"
                             onClick={() => {
                                 playOnClickSound();
                                 fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectBuy`, inputValue);
                             }}
                        >{data.style.buyText}</div></>}
                    </div>
                </div>
            ) : data.style.menuStyle === "interim" ? (
                <div className={`newgrandcatalogue__navbarTenue backgroundType${data.style.backgroundType}`}>
                    <img className="newgrandcatalogue__navbar__banner" src={getCdnUrl2(data.style.bannerImg)} alt=''/>
                    <div className="newgrandcatalogue__navbar__headCategory">
                        {data.headCategory.items?.length === 1 ? (
                            <div
                                className="newgrandcatalogue__navbar__headCategory__container__itemNo disabled"
                            >
                                {data.headCategory.items[0].label}
                            </div>
                        ) : (
                            data.headCategory.items?.map((cat: { id: string; label: string }, index: number) => (
                                <div
                                    key={`${cat.id}-${index}`}
                                    className={`newgrandcatalogue__navbar__headCategory__container__item ${activeIndexHeadCategory === index ? 'active' : ''}`}
                                    onClick={() => {
                                        if (activeIndexHeadCategory === index) return;
                                        setActiveIndexHeadCategory(index);
                                        setActiveIndex(null);
                                        if (!studioBinco) playOnHoverSound();
                                        fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectHeadCategory`, cat.id);
                                    }}
                                >
                                    {cat.label}
                                </div>
                            ))
                        )}
                    </div>

                    <div className="newgrandcatalogue__navbarInterim">
                        <span className="newgrandcatalogue__navbarInterim__jobTitle">{data.interim.primaryTitle}</span>
                        <span
                            className="newgrandcatalogue__navbarInterim__jobSecondaryTitle">{data.interim.secondaryTitle}</span>
                        <img className="newgrandcatalogue__navbarInterim__background"
                             src={getCdnUrl2(data.interim.backgroundImg)} alt=""/>
                        <div className="newgrandcatalogue__navbarInterim__missions">
                            <div className="newgrandcatalogue__navbarInterim__missions__bar">
                                <img src={getCdnUrl2("assets/catalogues/interim/missions.svg")} alt=""/>
                                <span>{t("newGrandMenu.missions")}</span>
                            </div>
                            {data.interim.missions?.map((mission: { title: string }, index: number) => (
                                <li key={index}>{mission.title}</li>
                            ))}
                        </div>

                        <div className="newgrandcatalogue__navbarInterim__salary">
                            <div className="newgrandcatalogue__navbarInterim__salary__bar">
                                <img src={getCdnUrl2("assets/catalogues/interim/salary.svg")} alt=""/>
                                <span>{data.interim.primaryTitle.toLowerCase().startsWith("permis") ? t("newGrandMenu.examCost") : t("newGrandMenu.salary")}</span>
                                <h2>{data.interim.salary}{typeof data.interim.salary === "number" ? ` ${getCurrencySymbol()}` : ""}</h2>
                            </div>
                        </div>

                        <div className="newgrandcatalogue__navbarInterim__duration">
                            <div className="newgrandcatalogue__navbarInterim__duration__bar">
                                <img src={getCdnUrl2("assets/catalogues/interim/duration.svg")} alt=""/>
                                <span>{t("newGrandMenu.approxDuration")}</span>
                                <h2>{t("newGrandMenu.minutes", data.interim.duration)}</h2>
                            </div>
                        </div>

                        {
                            data.interim.members && (
                                <div className="newgrandcatalogue__navbarInterim__members">
                                    <div className="newgrandcatalogue__navbarInterim__members__bar">
                                        <img src={getCdnUrl2("assets/catalogues/interim/members.svg")} alt=""/>
                                        <span>{t("newGrandMenu.numParticipants")}</span>
                                        <h2>{data.interim.members}</h2>
                                    </div>
                                </div>
                            )
                        }

                        {(data.eventName === 'activityCenter' || data.eventName === 'activityPreview') && (
                            <div className="newgrandcatalogue__navbarInterim__members">
                                <div className="newgrandcatalogue__navbarInterim__members__bar">
                                    <img src={'/assets/activity-preview/modes-flag.svg'} alt=""/>
                                    <span>Nombre de mode</span>
                                    <h2>{data.interim.modeCount == null ? 'À définir' : data.interim.modeCount + (data.interim.modeCount === 1 ? ' mode de jeu' : ' modes de jeu')}</h2>
                                </div>
                            </div>
                        )}
                    </div>
                    <div className="newgrandcatalogue__navbarTenue__button">
                        <div
                            className={`newgrandcatalogue__navbar__button__${activeIndex !== null && data.items[activeIndex]?.premium ? 'buyTypePremium' : 'buyType2'}`}
                                        style={data.eventName === 'clotheComponentOutfitShop' && (readyShortcut ?? data.headCategory.items?.[0]?.id) === 'Activites' && (activeIndex === null || !data.items[activeIndex]) ? {display: 'none'} : undefined}
                            onClick={() => {
                                playOnClickSound();
                                fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectBuy`, data.interim.primaryTitle);
                                setActiveIndexes([])
                            }}
                        >{
                            (data.eventName === 'activityCenter' || data.eventName === 'activityPreview' || data.eventName === 'interim') ? <span className="activityGpsLabel"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>Position GPS</span> : data.style.buyText || (data.interim.primaryTitle.toLowerCase().startsWith("permi") ? t("newGrandMenu.startExam") : t("newGrandMenu.acceptJob"))
                        }
                        </div>
                    </div>
                </div>
            ) : data.style.menuStyle === "securoserv" ? (
                <div className={`newgrandcatalogue__navbarTenue backgroundType${data.style.backgroundType}`}>
                    <img className="newgrandcatalogue__navbar__banner" src={getCdnUrl2(data.style.bannerImg)} alt=''/>
                    <div className="newgrandcatalogue__navbar__headCategory">
                        {data.headCategory.items?.length === 1 ? (
                            <div
                                className="newgrandcatalogue__navbar__headCategory__container__itemNo disabled"
                            >
                                {data.headCategory.items[0].label}
                            </div>
                        ) : (
                            data.headCategory.items?.map((cat: { id: string; label: string }, index: number) => (
                                <div
                                    key={`${cat.id}-${index}`}
                                    className={`newgrandcatalogue__navbar__headCategory__container__item ${activeIndexHeadCategory === index ? 'active' : ''}`}
                                    onClick={() => {
                                        if (activeIndexHeadCategory === index) return;
                                        setActiveIndexHeadCategory(index);
                                        setActiveIndex(null);
                                        if (!studioBinco) playOnHoverSound();
                                        fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectHeadCategory`, cat.id);
                                    }}
                                >
                                    {cat.label}
                                </div>
                            ))
                        )}
                    </div>

                    <div className="newgrandcatalogue__navbarInterim">
                        <span
                            className="newgrandcatalogue__navbarInterim__jobTitle">{data.securoserv.primaryTitle}</span>
                        <span
                            className="newgrandcatalogue__navbarInterim__jobSecondaryTitle">{data.securoserv.secondaryTitle}</span>
                        <img className="newgrandcatalogue__navbarInterim__background"
                             src={getCdnUrl2(data.securoserv.backgroundImg)} alt=""/>
                        <div className="newgrandcatalogue__navbarInterim__missions">
                            <div className="newgrandcatalogue__navbarInterim__missions__bar">
                                <img src={getCdnUrl2("assets/catalogues/interim/missions.svg")} alt=""/>
                                <span>{t("newGrandMenu.missions")}</span>
                            </div>
                            {data.securoserv.missions?.map((mission: { title: string }, index: number) => (
                                <li key={index}>{mission.title}</li>
                            ))}
                        </div>

                        <div className="newgrandcatalogue__navbarInterim__salary">
                            <div className="newgrandcatalogue__navbarInterim__salary__bar">
                                <img src={getCdnUrl2("assets/catalogues/interim/salary.svg")} alt=""/>
                                <span>{t("newGrandMenu.loot")}</span>
                                <h2>{data.securoserv.butin} {getCurrencySymbol()}</h2>
                            </div>
                        </div>

                        <div className="newgrandcatalogue__navbarInterim__duration">
                            <div className="newgrandcatalogue__navbarInterim__duration__bar">
                                <img src={getCdnUrl2("assets/catalogues/securoserv/influ.svg")} alt=""/>
                                <span>{t("newGrandMenu.influence")}</span>
                                <h2 style={{color: "#FBB804"}}>{data.securoserv.influ}</h2>
                            </div>
                        </div>

                        <div className="newgrandcatalogue__navbarInterim__members">
                            <div className="newgrandcatalogue__navbarInterim__members__bar">
                                <img src={getCdnUrl2("assets/catalogues/securoserv/crew.svg")} alt=""/>
                                <span>{t("newGrandMenu.crewXp")}</span>
                                <h2 style={{color: "#FBB804"}}>{data.securoserv.crew}</h2>
                            </div>
                        </div>

                    </div>
                    {data.securoserv.showLaunchButton && (
                        <div className="newgrandcatalogue__navbarTenue__button">
                            <div
                                className="newgrandcatalogue__navbar__button__buyType2"
                                onClick={() => {
                                    playOnClickSound();
                                    fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectBuy`, data.securoserv.primaryTitle);
                                }}
                            >{t("newGrandMenu.launchMission")}
                            </div>
                        </div>
                    )}
                </div>
            ) : data.style.menuStyle === "autoecole" ? (
                <div className={`newgrandcatalogue__navbarTenue backgroundType${data.style.backgroundType}`}>
                    <img className="newgrandcatalogue__navbar__banner" src={getCdnUrl2(data.style.bannerImg)} alt=''/>
                    <div className="newgrandcatalogue__navbar__headCategory">
                        {data.headCategory.items?.length === 1 ? (
                            <div
                                className="newgrandcatalogue__navbar__headCategory__container__itemNo disabled"
                            >
                                {data.headCategory.items[0].label}
                            </div>
                        ) : (
                            data.headCategory.items?.map((cat: { id: string; label: string }, index: number) => (
                                <div
                                    key={`${cat.id}-${index}`}
                                    className={`newgrandcatalogue__navbar__headCategory__container__item ${activeIndexHeadCategory === index ? 'active' : ''}`}
                                    onClick={() => {
                                        if (activeIndexHeadCategory === index) return;
                                        setActiveIndexHeadCategory(index);
                                        setActiveIndex(null);
                                        if (!studioBinco) playOnHoverSound();
                                        fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectHeadCategory`, cat.id);
                                    }}
                                >
                                    {cat.label}
                                </div>
                            ))
                        )}
                    </div>

                    <div className="newgrandcatalogue__navbarAutoecole">
                        <span
                            className="newgrandcatalogue__navbarAutoecole__jobTitle">{data.autoecole.primaryTitle}</span>
                        <span
                            className="newgrandcatalogue__navbarAutoecole__jobSecondaryTitle">{data.autoecole.secondaryTitle}</span>
                        <img className="newgrandcatalogue__navbarAutoecole__background"
                             src={getCdnUrl2("assets/catalogues/autoecole/carte.png")} alt=""/>
                        <div className="newgrandcatalogue__navbarAutoecole__missions">
                            <div className="newgrandcatalogue__navbarAutoecole__missions__bar">
                                <img src={getCdnUrl2("assets/catalogues/interim/missions.svg")} alt=""/>
                                <span>{t("newGrandMenu.rules")}</span>
                            </div>
                            {data.autoecole.missions?.map((mission: { title: string }, index: number) => (
                                <li key={index}>{mission.title}</li>
                            ))}
                        </div>

                        <div className="newgrandcatalogue__navbarAutoecole__salary">
                            <div className="newgrandcatalogue__navbarAutoecole__salary__bar">
                                <img src={getCdnUrl2("assets/catalogues/interim/salary.svg")} alt=""/>
                                <span>{t("newGrandMenu.fieldPrice")}</span>
                                <h2>{data.autoecole.price} {getCurrencySymbol()}</h2>
                            </div>
                        </div>

                        <div className="newgrandcatalogue__navbarAutoecole__members">
                            <div className="newgrandcatalogue__navbarAutoecole__members__bar">
                                <img src={getCdnUrl2("assets/catalogues/interim/members.svg")} alt=""/>
                                <span>{t("newGrandMenu.required")}</span>
                                <h2>{data.autoecole.requis}</h2>
                            </div>
                        </div>

                    </div>
                    <div className="newgrandcatalogue__navbarTenue__button">
                        <div
                            className={`newgrandcatalogue__navbar__button__${activeIndex !== null && data.items[activeIndex]?.premium ? 'buyTypePremium' : 'buyType2'}`}
                                        style={data.eventName === 'clotheComponentOutfitShop' && (readyShortcut ?? data.headCategory.items?.[0]?.id) === 'Activites' && (activeIndex === null || !data.items[activeIndex]) ? {display: 'none'} : undefined}
                            onClick={() => {
                                playOnClickSound();
                                if (data.eventName === "jobvetement") {
                                    fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectBuy`, data.items[activeIndex]);
                                } else  if (data.style.gridType === 5) {
                                    fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectBuy`, activeIndexes.map(index => data.items[index].model));
                                } else {
                                    fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectBuy`, data.items[activeIndex].model);
                                }
                            }}
                        >{t("newGrandMenu.acceptMission")}
                        </div>
                    </div>
                </div>
            ) : data.style.menuStyle === "grossiste" && data.grossiste ? (
                <>
                <div className={`newgrandcatalogue__navbarGrossiste backgroundType${data.style.backgroundType}`}>
                    <div className="newgrandcatalogue__navbarGrossiste__header">
                        {data.style.bannerImg ? (
                            <img className="newgrandcatalogue__navbarGrossiste__header__banner" src={grossisteImgSrc(data.style.bannerImg)} alt=""/>
                        ) : null}
                    </div>
                    <div className="newgrandcatalogue__navbarGrossiste__tabs">
                        <div
                            className={`newgrandcatalogue__navbarGrossiste__tabs__tab ${grossisteActiveTab === 'sell' ? 'active' : ''}`}
                            onClick={() => {
                                if (grossisteActiveTab === 'sell') return;
                                playOnClickSound();
                                setGrossisteTab('sell');
                            }}
                            onMouseEnter={() => playOnHoverSound()}
                        >{t("newGrandMenu.grossiste.sellTab")}</div>
                        <div
                            className={`newgrandcatalogue__navbarGrossiste__tabs__tab ${grossisteActiveTab === 'buy' ? 'active' : ''} ${!grossisteCanBuy ? 'disabled' : ''}`}
                            title={!grossisteCanBuy ? t("newGrandMenu.grossiste.buyCompanyOnly") : undefined}
                            onClick={() => {
                                if (!grossisteCanBuy || grossisteActiveTab === 'buy') return;
                                playOnClickSound();
                                setGrossisteTab('buy');
                            }}
                            onMouseEnter={() => { if (grossisteCanBuy) playOnHoverSound(); }}
                        >{t("newGrandMenu.grossiste.buyTab")}</div>
                    </div>
                    {!grossisteCanBuy && (
                        <div className="newgrandcatalogue__navbarGrossiste__tabsHint">{t("newGrandMenu.grossiste.buyCompanyOnly")}</div>
                    )}
                    <div className="newgrandcatalogue__navbarGrossiste__list">
                        {grossisteActiveTab === 'sell' ? (
                            grossisteSellItems.length === 0 ? (
                                <div className="newgrandcatalogue__navbarGrossiste__empty">{t("newGrandMenu.grossiste.emptySell")}</div>
                            ) : (
                                grossisteSellItems.map((item, index) => {
                                    const sellMax = grossisteSellMaxUnits(item);
                                    const capReached = item.allowed && item.count > 0 && grossisteSellCapacity(item) <= 0;
                                    const selectable = item.allowed && sellMax > 0;
                                    const selected = selectable && getGrossisteSellQty(item.model, sellMax) > 0;
                                    return (
                                    <div
                                        key={`${item.model}-${index}`}
                                        className={`newgrandcatalogue__navbarGrossiste__row ${selectable ? 'selectable' : ''} ${selected ? 'selected' : ''} ${!item.allowed ? 'locked' : item.count === 0 ? 'empty' : ''}`}
                                        onMouseEnter={() => { if (selectable) playOnHoverSound(); }}
                                        onClick={() => toggleGrossisteSell(item)}
                                    >
                                        <div className="newgrandcatalogue__navbarGrossiste__row__img">
                                            {item.image ? <img src={grossisteImgSrc(item.image)} alt={item.model}/> : null}
                                        </div>
                                        <div className="newgrandcatalogue__navbarGrossiste__row__info">
                                            <span className="label">{item.label}</span>
                                            <span className="price">
                                                {item.unitPrice} {getCurrencySymbol()}
                                                <em>{t("newGrandMenu.grossiste.perUnit")}</em>
                                            </span>
                                            <div className="meta">
                                                <span className="owned">{t("newGrandMenu.grossiste.owned", item.count)}</span>
                                                <span className={`stockBadge ${grossisteStockClass(item.stock)}`}>
                                                    {item.stock === 0 ? t("newGrandMenu.grossiste.outOfStock") : t("newGrandMenu.grossiste.globalStock", item.stock)}
                                                </span>
                                            </div>
                                        </div>
                                        <div
                                            className={`newgrandcatalogue__navbarGrossiste__row__chartBtn ${grossisteChart?.model === item.model ? 'active' : ''}`}
                                            title={t("newGrandMenu.grossiste.chart")}
                                            onMouseEnter={() => playOnHoverSound()}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                openGrossisteChart(item.model, item.label);
                                            }}
                                        >
                                            <svg viewBox="0 0 16 16">
                                                <path d="M1.5 13.5 L5.5 8 L8.5 10 L12 4 L14.5 6.5" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
                                            </svg>
                                        </div>
                                        {selectable && selected && (
                                            <div className="newgrandcatalogue__navbarGrossiste__row__controls" onClick={(e) => e.stopPropagation()}>
                                                <div className="qty">
                                                    <div className="qtyBtn" onClick={() => {
                                                        playOnClickSound();
                                                        setGrossisteSellQtyClamped(item.model, getGrossisteSellQty(item.model, sellMax) - 1, sellMax);
                                                    }}>-</div>
                                                    <input
                                                        type="text"
                                                        value={getGrossisteSellQty(item.model, sellMax)}
                                                        onChange={(e) => setGrossisteSellQtyClamped(item.model, Number(e.target.value.replace(/\D/g, '')) || 1, sellMax)}
                                                    />
                                                    <div className="qtyBtn" onClick={() => {
                                                        playOnClickSound();
                                                        setGrossisteSellQtyClamped(item.model, getGrossisteSellQty(item.model, sellMax) + 1, sellMax);
                                                    }}>+</div>
                                                    <div className="qtyMax" onClick={() => {
                                                        playOnClickSound();
                                                        setGrossisteSellQtyClamped(item.model, sellMax, sellMax);
                                                    }}>{t("newGrandMenu.grossiste.max")}</div>
                                                </div>
                                            </div>
                                        )}
                                        {!item.allowed && (
                                            <div className="newgrandcatalogue__navbarGrossiste__row__reserved">
                                                {t("newGrandMenu.grossiste.reserved", item.companyLabel)}
                                            </div>
                                        )}
                                        {item.allowed && capReached && (
                                            <div className="newgrandcatalogue__navbarGrossiste__row__reserved">
                                                {t("newGrandMenu.grossiste.targetFull")}
                                            </div>
                                        )}
                                    </div>
                                    );
                                })
                            )
                        ) : (
                            grossisteBuyItems.length === 0 ? (
                                <div className="newgrandcatalogue__navbarGrossiste__empty">{t("newGrandMenu.grossiste.emptyBuy")}</div>
                            ) : (
                                grossisteBuyItems.map((item, index) => {
                                    const selected = getGrossisteBuyUnits(item) > 0;
                                    const outOfStock = grossisteBuyMaxUnits(item) === 0;
                                    return (
                                        <div
                                            key={`${item.model}-${index}`}
                                            className={`newgrandcatalogue__navbarGrossiste__row selectable ${selected ? 'selected' : ''} ${outOfStock ? 'out' : ''}`}
                                            onMouseEnter={() => { if (!outOfStock) playOnHoverSound(); }}
                                            onClick={() => toggleGrossisteBuy(item)}
                                        >
                                            <div className="newgrandcatalogue__navbarGrossiste__row__img">
                                                {item.image ? <img src={grossisteImgSrc(item.image)} alt={item.model}/> : null}
                                            </div>
                                            <div className="newgrandcatalogue__navbarGrossiste__row__info">
                                                <span className="label">{item.label}</span>
                                                <span className="price">
                                                    {item.unitPrice} {getCurrencySymbol()}
                                                    <em>{t("newGrandMenu.grossiste.perUnit")}</em>
                                                </span>
                                                {typeof item.stock === 'number' && (
                                                    <div className="meta">
                                                        <span className={`stockBadge ${grossisteStockClass(item.stock)}`}>
                                                            {item.stock === 0 ? t("newGrandMenu.grossiste.outOfStock") : t("newGrandMenu.grossiste.globalStock", item.stock)}
                                                        </span>
                                                    </div>
                                                )}
                                            </div>
                                            <div
                                                className={`newgrandcatalogue__navbarGrossiste__row__chartBtn ${grossisteChart?.model === item.model ? 'active' : ''}`}
                                                title={t("newGrandMenu.grossiste.chart")}
                                                onMouseEnter={() => playOnHoverSound()}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    openGrossisteChart(item.model, item.label);
                                                }}
                                            >
                                                <svg viewBox="0 0 16 16">
                                                    <path d="M1.5 13.5 L5.5 8 L8.5 10 L12 4 L14.5 6.5" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
                                                </svg>
                                            </div>
                                            {selected && (
                                                <div className="newgrandcatalogue__navbarGrossiste__row__controls" onClick={(e) => e.stopPropagation()}>
                                                    <div className="qty">
                                                        <div className="qtyBtn" onClick={() => {
                                                            playOnClickSound();
                                                            setGrossisteBuyUnitsClamped(item, getGrossisteBuyUnits(item) - 1);
                                                        }}>-</div>
                                                        <input
                                                            type="text"
                                                            value={getGrossisteBuyUnits(item)}
                                                            onChange={(e) => setGrossisteBuyUnitsClamped(item, Number(e.target.value.replace(/\D/g, '')) || 1)}
                                                        />
                                                        <div className="qtyBtn" onClick={() => {
                                                            playOnClickSound();
                                                            setGrossisteBuyUnitsClamped(item, getGrossisteBuyUnits(item) + 1);
                                                        }}>+</div>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })
                            )
                        )}
                    </div>
                    <div className="newgrandcatalogue__navbarGrossiste__footer">
                        <div className="newgrandcatalogue__navbarGrossiste__footer__total">
                            <div className="labels">
                                <span className="totalLabel">{t("newGrandMenu.grossiste.total")}</span>
                                <span className="countLabel">{t("newGrandMenu.grossiste.selectedCount", grossisteActiveTab === 'sell' ? grossisteSellSelection.length : grossisteBuySelection.length)}</span>
                            </div>
                            <h2>{grossisteActiveTab === 'sell' ? grossisteSellTotal : grossisteBuyTotal} {getCurrencySymbol()}</h2>
                        </div>
                        {grossisteActiveTab === 'sell' ? (
                            <div
                                className={`newgrandcatalogue__navbarGrossiste__footer__buyBtn ${grossisteSellSelection.length === 0 ? 'disabled' : ''}`}
                                onMouseEnter={() => playOnHoverSound()}
                                onClick={() => confirmGrossisteSellBatch()}
                            >{t("newGrandMenu.grossiste.sell")}</div>
                        ) : (
                            <div
                                className={`newgrandcatalogue__navbarGrossiste__footer__buyBtn ${grossisteBuySelection.length === 0 ? 'disabled' : ''}`}
                                onMouseEnter={() => playOnHoverSound()}
                                onClick={() => confirmGrossisteBuy()}
                            >{t("newGrandMenu.grossiste.buy")}</div>
                        )}
                    </div>
                </div>
                {grossisteChart && (
                    <div className="newgrandcatalogue__navbarGrossiste__chart">
                        <div className="newgrandcatalogue__navbarGrossiste__chart__head">
                            <div className="titles">
                                <span className="title">{grossisteChart.label}</span>
                                <span className="sub">{t("newGrandMenu.grossiste.chartTitle")}</span>
                            </div>
                            <div className="close" onClick={() => {
                                playOnClickSound();
                                setGrossisteChart(null);
                                setGrossisteChartData(null);
                            }}>✕</div>
                        </div>
                        {grossisteChartData === null ? (
                            <div className="newgrandcatalogue__navbarGrossiste__chart__state">{t("newGrandMenu.grossiste.loading")}</div>
                        ) : !grossisteChartGeo ? (
                            <div className="newgrandcatalogue__navbarGrossiste__chart__state">{t("newGrandMenu.grossiste.noData")}</div>
                        ) : (
                            <>
                                <div className="newgrandcatalogue__navbarGrossiste__chart__legend">
                                    <span className="sell"><i/>{t("newGrandMenu.grossiste.sellLine")} · {grossisteChartGeo.last.sell} {getCurrencySymbol()}</span>
                                    <span className="buy"><i/>{t("newGrandMenu.grossiste.buyLine")} · {grossisteChartGeo.last.buy} {getCurrencySymbol()}</span>
                                </div>
                                <svg className="newgrandcatalogue__navbarGrossiste__chart__svg" viewBox={`0 0 ${grossisteChartGeo.W} ${grossisteChartGeo.H}`}>
                                    {grossisteChartGeo.grid.map((v, i) => (
                                        <React.Fragment key={i}>
                                            <line x1={38} x2={grossisteChartGeo.W - 10} y1={grossisteChartGeo.y(v)} y2={grossisteChartGeo.y(v)} stroke="rgba(255, 255, 255, 0.08)" strokeWidth="1"/>
                                            <text x={4} y={grossisteChartGeo.y(v) + 3} fontSize="9" fill="rgba(255, 255, 255, 0.45)">{Math.round(v)}</text>
                                        </React.Fragment>
                                    ))}
                                    <path d={grossisteChartGeo.areaPath} fill="rgba(42, 189, 83, 0.1)"/>
                                    <path d={grossisteChartGeo.sellPath} stroke="#2ABD53" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
                                    <path d={grossisteChartGeo.buyPath} stroke="#7B8CE0" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
                                    <circle cx={grossisteChartGeo.x(grossisteChartGeo.lastIndex)} cy={grossisteChartGeo.y(grossisteChartGeo.last.sell)} r="3" fill="#2ABD53"/>
                                    <circle cx={grossisteChartGeo.x(grossisteChartGeo.lastIndex)} cy={grossisteChartGeo.y(grossisteChartGeo.last.buy)} r="3" fill="#7B8CE0"/>
                                </svg>
                                <div className="newgrandcatalogue__navbarGrossiste__chart__footer">
                                    <span className={`stock ${grossisteChartGeo.last.stock === 0 ? 'out' : ''}`}>
                                        {grossisteChartGeo.last.stock === 0 ? t("newGrandMenu.grossiste.outOfStock") : t("newGrandMenu.grossiste.currentStock", grossisteChartGeo.last.stock)}
                                    </span>
                                    <span className="range">{grossisteTime(grossisteChartGeo.first.ts)} → {grossisteTime(grossisteChartGeo.last.ts)}</span>
                                </div>
                            </>
                        )}
                    </div>
                )}
                </>
            ) : null}


            {studioBinco && ['clotheShop', 'clotheOutfitShop', 'createOutfit'].includes(data.eventName) && <div className="shopQuickModes">
                <div className="shopQuickModesLabel">{shopShortcutHover ?? (data.eventName === 'clotheOutfitShop' ? 'Prêt-à-porter' : data.eventName === 'createOutfit' ? 'Créer une tenue' : 'Vêtements')}</div>
                <div className="shopQuickModesButtons">
                {[['catalogue','Vêtements','clotheShop'],['Pret_a_porter','Prêt-à-porter','clotheOutfitShop'],['Cree_une_tenue','Créer une tenue','createOutfit']].map(([id,label,event],index) => <button type="button" key={id} aria-label={label} aria-pressed={data.eventName === event} onMouseEnter={() => setShopShortcutHover(label)} onMouseLeave={() => setShopShortcutHover(null)} onFocus={() => setShopShortcutHover(label)} onBlur={() => setShopShortcutHover(null)} onClick={() => {if(data.eventName !== event) { fetchNui('nui:newgrandcatalogue:clothePreShop:selectGridType2',id); }}}>
                {index === 0 ? <img src={getCdnUrl2('assets/icons/tshirt.svg')} alt=""/> : index === 1 ? <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m23 7 9 7 9-7 15 5-3 12-11 4v10H22V28L11 24 8 12z"/><path d="m23 7-6 19M41 7l6 19M22 38l-4 19h12l2-14 2 14h12l-4-19M22 38h20"/></svg> : <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M25 18a7 7 0 1 1 12 5c-3 3-5 3-5 8"/><circle cx="32" cy="35" r="3.5"/><path d="M28.5 36L7 47c-3 2-3 5 1 5h48c4 0 4-3 1-5L35.5 36"/></svg>}
                </button>)}
                </div>
            </div>}

            {data.vestiaireMode ? (
                <div className="newgrandcatalogue__vestiairePanel">
                    <div className="newgrandcatalogue__vestiairePanel__label">
                        <span>{vestiaireHoveredCat ? data.vestiaireCategories?.find(c => c.id === vestiaireHoveredCat)?.label : t("newGrandMenu.categories")}</span>
                        {void vestiaireHoveredDiv}
                    </div>
                    <div className="newgrandcatalogue__vestiairePanel__grid">
                        {data.vestiaireCategories?.filter(c => {
                                const effectiveDiv = vestiaireSelectedDiv ?? data.headCategory.items?.[0]?.id;
                                if (!effectiveDiv) return true;
                                const hasMatch = data.vestiaireCategories?.some(cat => cat.divisionId === effectiveDiv);
                                return hasMatch ? c.divisionId === effectiveDiv : true;
                            }).map((cat, index) => (
                            <div
                                key={`cat-${cat.id}-${index}`}
                                className={`newgrandcatalogue__vestiairePanel__grid__item ${vestiaireSelectedCat === cat.id ? 'selected' : ''}`}
                                onMouseEnter={() => setVestiaireHoveredCat(cat.id)}
                                onMouseLeave={() => setVestiaireHoveredCat(null)}
                                onClick={() => {
                                    playOnHoverSound();
                                    setVestiaireSelectedCat(cat.id);
                                    setVestiaireLevel('outfits');
                                    setActiveIndex(null);
                                    fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectCategory`, cat.id);
                                }}
                            >
                                {cat.image ? <img src={getCdnUrl2(cat.image)} alt={cat.label} /> : <span className="itemLabel">{cat.label}</span>}
                                <span className="hoverLabel">{cat.label}</span>
                                {data.vestiaireManage && (
                                    <span className="deleteBtn" onClick={(e) => {
                                        e.stopPropagation();
                                        playOnClickSound();
                                        setVestiaireConfirm({
                                            label: cat.label,
                                            onConfirm: () => fetchNui(`nui:newgrandcatalogue:${data.eventName}:vestiaireDeleteCategory`, cat.id),
                                        });
                                    }}>×</span>
                                )}
                            </div>
                        ))}
                        {data.vestiaireManage && (
                            <div
                                className="newgrandcatalogue__vestiairePanel__grid__item newgrandcatalogue__vestiairePanel__grid__item--add"
                                onClick={() => {
                                    playOnClickSound();
                                    setVestiaireModal('category');
                                    setVestiaireModalLabel("");
                                    setVestiaireModalImage("");
                                }}
                            >
                                <span className="addIcon">+</span>
                            </div>
                        )}
                    </div>
                </div>
            ) : (data.category.show || data.vestiaireManage) && (
                <div className="newgrandcatalogue__newCategory" data-event-name={data.eventName}>
                    <div className="newgrandcatalogue__newCategory__label">
                        {activeIndexCategory !== null &&
                            <span key={studioBinco ? (accessoryHovered ? `accessories-${accessoriesOpen}` : data.category.items?.[hoveredIndexCategory ?? activeIndexCategory]?.id) : undefined}>{accessoryHovered ? (accessoriesOpen ? "Masquer" : "Accessoires") : data.category.items?.[hoveredIndexCategory ?? activeIndexCategory]?.label}</span>}
                    </div>
                    <div ref={categoryStripRef} className={`newgrandcatalogue__newCategory__container ${studioBinco || studioDealer ? "hasSlidingHighlight" : ""}`}
                         style={{gridTemplateColumns: studioDealer ? `repeat(${Math.max(1, Math.ceil((data.category.items?.length ?? 0) / 2))}, 1fr)` : groupedAccessories ? `repeat(${accessoriesOpen ? 8 : 4}, 1fr)` : `repeat(${(data.category.items?.length ?? 0) + (data.vestiaireManage ? 1 : 0) <= 4 ? (data.category.items?.length ?? 0) + (data.vestiaireManage ? 1 : 0) : (data.category.items?.length ?? 0) == 8 ? 4 : (data.category.items?.length ?? 0) == 10 ? 5 : 7 }, 1fr)`}}>
                        {(studioBinco || studioDealer) && <div className="categorySlidingHighlight" aria-hidden="true" />}{groupedAccessories && <button type="button" aria-label={accessoriesOpen ? "Masquer" : "Accessoires"} onMouseEnter={() => setAccessoryHovered(true)} onMouseLeave={() => setAccessoryHovered(false)} aria-expanded={accessoriesOpen} className="newgrandcatalogue__newCategory__container__item accessoryGroup" onClick={() => setAccessoriesOpen(value => !value)}>
                            {accessoriesOpen ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A11 11 0 0 1 12 5c6 0 10 7 10 7a18 18 0 0 1-3.1 3.7M6.2 6.2A20 20 0 0 0 2 12s4 7 10 7a11 11 0 0 0 5.8-1.8"/></svg> : <svg className="accessoryPlus" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>}
                        </button>}
                        {visibleCategoryEntries.map(({cat, index}) => (
                            <div
                                key={`${cat.id}-${index}`}
                                style={groupedAccessories && !accessoriesOpen && accessoryIds.has(cat.id) ? {display: 'none'} : undefined}
                                className={`newgrandcatalogue__newCategory__container__item ${groupedAccessories && accessoriesOpen && accessoryIds.has(cat.id) ? "accessoryRevealed" : ""} ${activeIndexCategory === index ? 'active' : ''}`}
                                onClick={() => {
                                    if (activeIndexCategory === index && (!studioBinco || data.bincoComponent === cat.id)) return
                                    resetBatchRecapture();
                                    setActiveIndexCategory(index);
                                    if (data.eventName === 'activityPreview') setActivityCategoryPage(Math.floor(index / 12));
                                    setActiveIndex(null);
                                    if (!studioBinco) playCategoryWhoosh();
                                    // Category dispatch uses the clicked id, independently of the previous selection.
                                    fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectCategory`, cat.id);
                                }}
                                onMouseEnter={() => setHoveredIndexCategory(index)}
                                onMouseLeave={() => setHoveredIndexCategory(null)}
                            >
                                <img src={studioDealer && dealerCategoryImages[cat.id] ? dealerCategoryImages[cat.id] : getCdnUrl2(`${cat.image}`)} alt={cat.id}></img>
                                {data.vestiaireManage && activeIndexCategory === index && (
                                    <span className="vestiaireDeleteCat" onClick={(e) => {
                                        e.stopPropagation();
                                        playOnClickSound();
                                        fetchNui(`nui:newgrandcatalogue:${data.eventName}:vestiaireDeleteCategory`, cat.id);
                                    }}>×</span>
                                )}
                            </div>
                        ))}
                        {data.vestiaireManage && (
                            <div
                                className="newgrandcatalogue__newCategory__container__item vestiaireAddCat"
                                onClick={() => {
                                    playOnClickSound();
                                    setVestiaireModal('category');
                                    setVestiaireModalLabel("");
                                    setVestiaireModalImage("");
                                }}
                            >
                                <span className="vestiaireAddIcon">+</span>
                            </div>
                        )}
                    </div>
                    {data.eventName === 'activityPreview' && activityCategoryPages > 1 && (
                        <div className="activityCategoryPager" aria-label="Pages des activités">
                            <button type="button" aria-label="Page précédente" disabled={activityCategoryPage === 0} onClick={() => setActivityCategoryPage(page => Math.max(0, page - 1))}>‹</button>
                            <span>{activityCategoryPage + 1} / {activityCategoryPages}</span>
                            <button type="button" aria-label="Page suivante" disabled={activityCategoryPage >= activityCategoryPages - 1} onClick={() => setActivityCategoryPage(page => Math.min(activityCategoryPages - 1, page + 1))}>›</button>
                        </div>
                    )}
                </div>
            )}
            {data.cameras.show && !data.editBinco && !studioBinco && (
                <div className="newgrandcatalogue__cameras">
                    <div className="newgrandcatalogue__cameras__label">
                        <span>{t("newGrandMenu.cameras")}</span>
                    </div>
                    <div className="newgrandcatalogue__cameras__container">
                        {data.cameras.items?.map((camera: { id: string; image: string }, index: number) => (
                            <div
                                key={`${camera.id}-${index}`}
                                className={`newgrandcatalogue__cameras__container__item ${activeIndexCamera === index ? 'active' : ''}`}
                                onClick={() => {
                                    setActiveIndexCamera(index);
                                    playOnHoverSound();
                                    fetchNui(`nui:newgrandcatalogue:${data.eventName}:selectCamera`, camera.id);
                                }}
                            >
                                <img src={getCdnUrl2(`${camera.image}`)} alt={camera.id}></img>
                            </div>
                        ))}
                    </div>
                </div>
            )}
            {data.mouseEvents && (
                <div
                    className={"newgrandcatalogue__mouseEvents" + (isClicking ? " selected" : "")}
                    onMouseDown={(e) => {
                        setOldX(e.pageX);
                        setOldY(e.pageY);
                        setIsClicking(true);
                    }}
                    onMouseUp={() => {
                        setIsClicking(false);
                    }}
                    onMouseLeave={() => {
                        setIsClicking(false);
                    }}
                    onMouseMove={e => {
                        if (isClicking) {
                            // Un glissement strictement horizontal (ou vertical) doit passer :
                            // exiger les deux axes bloquait la rotation au pixel près.
                            if (oldX !== null && oldY !== null && (e.pageX !== oldX || e.pageY !== oldY)) {
                                fetchNui(`nui:newgrandcatalogue:${data.eventName}:mouseEvents`, {
                                    x: e.pageX - oldX,
                                    y: e.pageY - oldY
                                });
                            }

                            setOldY(e.pageY);
                            setOldX(e.pageX);
                        }
                    }}
                    onWheel={e => {
                        fetchNui(`nui:newgrandcatalogue:${data.eventName}:mouseWheel`, {
                            delta: e.deltaY > 0 ? -1 : 1
                        });
                    }}
                ></div>
            )}
            {data.nameContainer.show && (() => {
                const autoLabel = data.nameContainer.auto && activeIndex !== null && data.items[activeIndex]?.label;
                const first = autoLabel || data.nameContainer.firstLabel;
                const second = autoLabel ? '' : data.nameContainer.secondLabel;
                return first ? (
                    <div className='newgrandcatalogue__nameContainer' style={{top: data.nameContainer.top ? '0' : 'auto'}}>
                        <h1>{textToStyled(first)}
                            {second && <span>{textToStyled(second)}</span>}</h1>
                    </div>
                ) : null;
            })()}
            {!studioBinco && notifications.slice().reverse().map((notification, index) => {
                const isSuccess = notification.type === 'vert';
                return (
                    <div key={index} className={`newgrandcatalogue__notification newgrandcatalogue__notification--${notification.type}${data.eventName === 'jobcasier' ? ' newgrandcatalogue__notification--locker' : ''}`} style={studioBinco ? {top: `${24 + index * 76}px`, bottom: 'auto'} : {bottom: `${index * 7}vh`}}>
                        <div className="newgrandcatalogue__notification__icon">
                            <svg viewBox="0 0 24 24" width="100%" height="100%">
                                {isSuccess ? (
                                    <path d="M5 12.5l4.5 4.5L19 7.5" stroke="white" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
                                ) : (
                                    <path d="M7 7l10 10M17 7L7 17" stroke="white" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
                                )}
                            </svg>
                        </div>
                        <span className="message">{textToStyled(notification.message.toString())}</span>
                        <span className="secondText">{textToStyled(notification.secondText.toString())}</span>
                    </div>
                );
            })}
            {data.color.show && (
                <div className="newgrandcatalogue__colorContainer">
                    {data.color.primary && (
                        <div className="Container">
                            <div className="span">{t("newGrandMenu.colors")}</div>
                            <div className="colorPick" onWheel={(ev) => {
                                if (ev?.deltaY < 0) {
                                    if (offset1 < 0) setOffset1(offset1 + 25);
                                }
                                if (ev?.deltaY > 0) {
                                    if (offset1 > 25 * FULL_COLORS.length * -1 + 25 * 11) setOffset1(offset1 - 25);
                                }
                            }}>
                                {FULL_COLORS.map((c, i) => (
                                    <div
                                        key={i}
                                        className={["color", colors?.color1 === i + 1 ? 'selected' : '', ((colors?.color1 === undefined && i + 1) === 1 ? 'selected' : '')].join(' ')}
                                        onClick={() => changeColor1(i + 1)}
                                        style={{
                                            background: `linear-gradient(180deg, ${c}FF 0%, ${c}FF 100%)`,
                                            transform: `translateX(${offset1}px)`,
                                        }}>
                                        <div style={{
                                            background: `linear-gradient(180deg, ${c}FF  0%, ${c}66 100%)`,
                                        }}></div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {data.color.secondary && (
                        <div className="Container">
                            <div className="span">{t("newGrandMenu.secondaryColors")}</div>
                            <div className="colorPick" onWheel={(ev) => {
                                if (ev?.deltaY < 0) {
                                    if (offset2 < 0) setOffset2(offset2 + 25);
                                }
                                if (ev?.deltaY > 0) {
                                    if (offset2 > 25 * FULL_COLORS.length * -1 + 25 * 11) setOffset2(offset2 - 25);
                                }
                            }}>
                                {FULL_COLORS.map((c, i) => (
                                    <div
                                        key={i}
                                        className={["color", colors?.color2 === i + 1 ? 'selected' : '', ((colors?.color1 === undefined && i + 1) === 1 ? 'selected' : '')].join(' ')}
                                        onClick={() => changeColor2(i + 1)}
                                        style={{
                                            background: `linear-gradient(180deg, ${c}FF  0%, ${c}66 100%)`,
                                            transform: `translateX(${offset2}px)`,
                                        }}>
                                        <div style={{
                                            background: `linear-gradient(180deg, ${c}FF  0%, ${c}66 100%)`,
                                        }}></div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {data.color.opacity && (
                        <>
                            <div className="span">{t("newGrandMenu.opacity")}</div>
                            <div className="opacityContainer">
                                <div className="opacity">
                                    {/* fw : curseur natif à la place de @mui/material */}
                                    <input type="range" min={0} max={100} style={{ width: '100%' }} value={colors?.opacity ?? 100} onChange={e => {
                                        setOpacity(Number(e.target.value));
                                        changeOpacity(Number(e.target.value));
                                    }}/>
                                </div>
                                <div className="opacityValue">{opacity}%</div>
                            </div>
                        </>
                    )}
                </div>
            )}
            {vestiaireConfirm && (
                <div className="vestiaireModal__overlay" onClick={() => setVestiaireConfirm(null)}>
                    <div className="vestiaireModal" onClick={(e) => e.stopPropagation()}>
                        <div className="vestiaireModal__title">{t("newGrandMenu.confirmation")}</div>
                        <div className="vestiaireModal__hint">{t("newGrandMenu.deleteConfirm", vestiaireConfirm.label)}</div>
                        <div className="vestiaireModal__actions">
                            <div className="vestiaireModal__btn vestiaireModal__btn--cancel" onClick={() => setVestiaireConfirm(null)}>{t("common.cancel")}</div>
                            <div className="vestiaireModal__btn vestiaireModal__btn--danger" onClick={() => {
                                playOnClickSound();
                                vestiaireConfirm.onConfirm();
                                setVestiaireConfirm(null);
                            }}>{t("common.delete")}</div>
                        </div>
                    </div>
                </div>
            )}
            {vestiaireModal && (
                <div className="vestiaireModal__overlay" onClick={() => setVestiaireModal(null)}>
                    <div className="vestiaireModal" onClick={(e) => e.stopPropagation()}>
                        <div className="vestiaireModal__title">
                            {vestiaireModal === 'division' ? t("newGrandMenu.newDivision") : vestiaireModal === 'category' ? t("newGrandMenu.newCategory") : t("newGrandMenu.newOutfit")}
                        </div>
                        <div className="vestiaireModal__field">
                            <label>{t("newGrandMenu.fieldName")}</label>
                            <input
                                type="text"
                                value={vestiaireModalLabel}
                                onChange={(e) => setVestiaireModalLabel(e.target.value)}
                                placeholder={vestiaireModal === 'division' ? t("newGrandMenu.placeholders.division") : vestiaireModal === 'category' ? t("newGrandMenu.placeholders.category") : t("newGrandMenu.placeholders.outfit")}
                                onKeyDown={(e) => { if (e.key === 'Enter' && vestiaireModalLabel.trim()) { e.preventDefault(); (e.target as HTMLInputElement).closest<HTMLElement>('.vestiaireModal')?.querySelector<HTMLElement>('.vestiaireModal__btn--confirm')?.click(); } }}
                                autoFocus
                            />
                        </div>
                        {(vestiaireModal === 'division' || vestiaireModal === 'category') && (
                            <div className="vestiaireModal__field">
                                <label>{t("newGrandMenu.imageUrlOrPath")}</label>
                                <input
                                    type="text"
                                    value={vestiaireModalImage}
                                    onChange={(e) => setVestiaireModalImage(e.target.value)}
                                    placeholder={t("newGrandMenu.placeholders.imageUrl")}
                                />
                            </div>
                        )}
                        {vestiaireModal === 'outfitCurrent' && (
                            <div className="vestiaireModal__hint">
                                {t("newGrandMenu.currentOutfitCopied", data.vestiaireSex === "male" ? t("newGrandMenu.male") : t("newGrandMenu.female"))}
                            </div>
                        )}
                        <div className="vestiaireModal__actions">
                            <div className="vestiaireModal__btn vestiaireModal__btn--cancel" onClick={() => setVestiaireModal(null)}>
                                {t("common.cancel")}
                            </div>
                            <div className="vestiaireModal__btn vestiaireModal__btn--confirm" onClick={() => {
                                if (!vestiaireModalLabel.trim()) return;
                                playOnClickSound();
                                if (vestiaireModal === 'division') {
                                    fetchNui(`nui:newgrandcatalogue:${data.eventName}:vestiaireAddDivision`, { label: vestiaireModalLabel.trim(), image: vestiaireModalImage.trim() });
                                } else if (vestiaireModal === 'category') {
                                    fetchNui(`nui:newgrandcatalogue:${data.eventName}:vestiaireAddCategory`, { label: vestiaireModalLabel.trim(), image: vestiaireModalImage.trim() });
                                } else if (vestiaireModal === 'outfitCurrent') {
                                    fetchNui(`nui:newgrandcatalogue:${data.eventName}:vestiaireAddOutfitCurrent`, { label: vestiaireModalLabel.trim() });
                                }
                                setVestiaireModal(null);
                                setVestiaireModalLabel("");
                                setVestiaireModalImage("");
                            }}>
                                {t("common.confirm")}
                            </div>
                        </div>
                    </div>
                </div>
            )}
            {garageConfirm && (
                <div className="vestiaireModal__overlay" onClick={() => setGarageConfirm(null)}>
                    <div className="vestiaireModal" onClick={(e) => e.stopPropagation()}>
                        <div className="vestiaireModal__title">{t("newGrandMenu.confirmation")}</div>
                        <div className="vestiaireModal__hint">{t("newGrandMenu.garageDeleteConfirm", garageConfirm.label)}</div>
                        <div className="vestiaireModal__actions">
                            <div className="vestiaireModal__btn vestiaireModal__btn--cancel" onClick={() => setGarageConfirm(null)}>{t("common.cancel")}</div>
                            <div className="vestiaireModal__btn vestiaireModal__btn--danger" onClick={() => {
                                playOnClickSound();
                                garageConfirm.onConfirm();
                                setGarageConfirm(null);
                            }}>{t("common.delete")}</div>
                        </div>
                    </div>
                </div>
            )}
            {garageModal && (
                <div className="vestiaireModal__overlay" onClick={() => setGarageModal(null)}>
                    <div className="vestiaireModal" onClick={(e) => e.stopPropagation()}>
                        <div className="vestiaireModal__title">
                            {garageModal === 'category' ? t("newGrandMenu.newCategory") : t("newGrandMenu.newVehicle")}
                        </div>
                        <div className="vestiaireModal__field">
                            <label>{t("newGrandMenu.fieldName")}</label>
                            <input
                                type="text"
                                value={garageModalLabel}
                                onChange={(e) => setGarageModalLabel(e.target.value)}
                                placeholder={garageModal === 'category' ? t("newGrandMenu.placeholders.categoryName") : t("newGrandMenu.placeholders.vehicleName")}
                                onKeyDown={(e) => { if (e.key === 'Enter' && garageModalLabel.trim()) { e.preventDefault(); (e.target as HTMLInputElement).closest<HTMLElement>('.vestiaireModal')?.querySelector<HTMLElement>('.vestiaireModal__btn--confirm')?.click(); } }}
                                autoFocus
                            />
                        </div>
                        {garageModal === 'vehicle' && (
                            <div className="vestiaireModal__field">
                                <label>{t("newGrandMenu.vehicleImageLabel")}</label>
                                <input
                                    type="text"
                                    value={garageModalImage}
                                    onChange={(e) => setGarageModalImage(e.target.value)}
                                    placeholder={t("newGrandMenu.placeholders.vehicleImage")}
                                />
                            </div>
                        )}
                        {garageModal === 'vehicle' && (
                            <div className="vestiaireModal__hint">
                                {t("newGrandMenu.garageVehicleHint")}
                            </div>
                        )}
                        <div className="vestiaireModal__actions">
                            <div className="vestiaireModal__btn vestiaireModal__btn--cancel" onClick={() => setGarageModal(null)}>
                                {t("common.cancel")}
                            </div>
                            <div className="vestiaireModal__btn vestiaireModal__btn--confirm" onClick={() => {
                                if (!garageModalLabel.trim()) return;
                                playOnClickSound();
                                if (garageModal === 'category') {
                                    fetchNui(`nui:newgrandcatalogue:${data.eventName}:garageAddCategory`, { label: garageModalLabel.trim() });
                                } else if (garageModal === 'vehicle') {
                                    fetchNui(`nui:newgrandcatalogue:${data.eventName}:garageAddVehicle`, { label: garageModalLabel.trim(), image: garageModalImage.trim() });
                                }
                                setGarageModal(null);
                                setGarageModalLabel("");
                                setGarageModalImage("");
                            }}>
                                {t("common.confirm")}
                            </div>
                        </div>
                    </div>
                </div>
            )}
            {studioGarage && (
<div className="companyGarageShortcuts" aria-label="Raccourcis du garage">
        <div className="companyGarageShortcut">
          <span>Rotation</span>
          <svg className="companyGarageShortcut__hand" viewBox="0 0 24 26" aria-hidden="true">
            <path d="M8 13V5a2 2 0 0 1 4 0v7-8a2 2 0 0 1 4 0v8-6a2 2 0 0 1 4 0v10c0 5-3 8-7 8-3 0-5-2-7-5l-3-5a2 2 0 0 1 3-2l2 3" />
          </svg>
        </div>
        <div className="companyGarageShortcut">
          <span>Quitter</span>
          <kbd>ESC</kbd>
        </div>
        <div className="companyGarageShortcut">
          <span>Valider</span>
          <kbd>ENTER</kbd>
        </div>
      </div>
            )}
            {data.eventName === "cardealer" && activeIndex !== null && data.items[activeIndex] && (
                <div
                    className="newgrandcatalogue__tryVeh"
                    onClick={() => {
                        playOnClickSound();
                        fetchNui(`nui:newgrandcatalogue:${data.eventName}:tryVehicle`, data.items[activeIndex].model);
                    }}
                >
                    <span className="key">E</span>
                    <span className="label">{t("newGrandMenu.tryVehicle")}</span>
                </div>
            )}
        </div>
    ) : null;
};

export default NewGrandMenu;

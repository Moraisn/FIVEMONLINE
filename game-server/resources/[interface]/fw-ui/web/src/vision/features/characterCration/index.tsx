import { capitalize as capitalizeCategoryTitle } from "@utils/misc";
import "./style.scss";
import { skinToCreator } from "./utils/skinToCreator";
import { randomAppearance } from "./utils/randomAppearance";
import { randomHumanPed } from "./utils/randomHumanPed";
import { PedSelectionResult } from "./utils/pedOptions";
import { canFinalizeCharacter } from "./utils/canFinalizeCharacter";


import { isEnvBrowser } from "@/utils/misc";

import React, { useCallback, useEffect, useMemo, useRef, useState, lazy, Suspense } from "react";

import Button from "./utils/button";

import CreationContexte from "./creationContexte";
import Identity from "./steps/identity";




import { fetchNui, useNuiEvent } from "@/hook";
import { ICharacterCreatorData, ICharacterCreatorStore, ICharacterCreatorUserData, PageNameStringType } from "./types";
import MediaCdn from "@/components/mediaCdn/mediaCdn";
import { PAGES_LABEL } from "./staticData";
import { useEscapeKey } from "@hooks/useKeys";
import { CATALOGUE_IMAGE_CACHE_VERSION, getCdnUrl2, withCdnCacheVersion } from "@/utils/misc"
import { useT } from "@/i18n";
import identity from "../../../../../../../../../packages/shared-config/identity.json"; // fw

const Apparence = lazy(() => import("./steps/apparence"));

const Character = lazy(() => import("./steps/character"));

const Outfit = lazy(() => import("./steps/outfit"));

const Ped = lazy(() => import("./steps/ped"));

const SpawnPoint = lazy(() => import("./steps/spawnPoint"));

const Visage = lazy(() => import("./steps/visage"));

interface CatalogueImageUpdate {
  configType: string;
  path: unknown;
  image: string;
}

const refreshInitialCatalogueImages = (data: ICharacterCreatorData): ICharacterCreatorData => ({
  ...data,
  buttons: Array.isArray(data.buttons) ? data.buttons : [],
  peds: Array.isArray(data.peds) ? data.peds : [],
  pedsVariantes: Array.isArray(data.pedsVariantes) ? data.pedsVariantes : [],
  hideItemList: Array.isArray(data.hideItemList) ? data.hideItemList : [],
  recoverableCharacters: Array.isArray(data.recoverableCharacters) ? data.recoverableCharacters : [],
  spawnPoints: Array.isArray(data.spawnPoints) ? data.spawnPoints : [],
  catalogue: (Array.isArray(data.catalogue) ? data.catalogue : []).map(item => {
    const image = item.img ?? item.image;
    if (!image) return item;
    const refreshedImage = withCdnCacheVersion(image, CATALOGUE_IMAGE_CACHE_VERSION, 'creator_v');
    return {
      ...item,
      image: refreshedImage,
      ...('img' in item ? { img: refreshedImage } : {}),
    };
  }),
});

const catalogueImageUpdateKey = (configType: string, path: unknown) =>
  `${configType}:${JSON.stringify(path)}`;

const CreationPersonnage: React.FC = () => {
  const t = useT();
  const [visible, setVisible] = useState(false);
  const [current, setCurrent] = useState(0);
  const [, setMaxCurrent] = useState(0);
  const [defaultData, setDefaultData] = useState<ICharacterCreatorData | undefined>(undefined);
  const [data, setData] = useState<ICharacterCreatorUserData>({});
  const navigationGuard = useRef<(() => Promise<boolean>) | null>(null);
  const setNavigationGuard = useCallback((guard: (() => Promise<boolean>) | null) => { navigationGuard.current = guard; }, []);
  const [stageLoading, setStageLoading] = useState(false);
  const [stageReady, setStageReady] = useState<string | null>(null);
  const [stageError, setStageError] = useState('');
  const [stageRetry, setStageRetry] = useState(0);
  const [randomizing, setRandomizing] = useState(false);
  const [randomError, setRandomError] = useState('');
  const randomLock = useRef(false);
  const [canContinue, setCanContinue] = useState(false);
  const [hideNavigation, setHideNavigation] = useState(false);
  const [hidden2, setHidden2] = useState(false);
  const [camera, setCamera] = useState(0);
  const [isClicking, setIsClicking] = useState(false);
  const oldX = useRef<number | null>(null);
  const lastCameraMove = useRef(0);
  const isPed = data.identity?.characterChoice === 'custom';
  const preparing = defaultData?.preparing === true;
  const pendingCatalogueImages = useRef<Map<string, CatalogueImageUpdate>>(new Map());
  const catalogueImageFlush = useRef<ReturnType<typeof setTimeout> | null>(null);

  const queueCatalogueImageUpdates = useCallback((updates: CatalogueImageUpdate[]) => {
    for (const update of updates) {
      if (!update || typeof update.image !== 'string' || !update.image) continue;
      pendingCatalogueImages.current.set(catalogueImageUpdateKey(update.configType, update.path), update);
    }
    if (catalogueImageFlush.current !== null) return;

    catalogueImageFlush.current = setTimeout(() => {
      catalogueImageFlush.current = null;
      const queued = new Map(pendingCatalogueImages.current);
      pendingCatalogueImages.current.clear();
      if (queued.size === 0) return;

      const version = Date.now();
      setDefaultData(previous => {
        if (!previous) return previous;
        let changed = false;
        const catalogue = previous.catalogue.map(item => {
          if (!item.configImage) return item;
          const imagePaths = [item.configImage.path, ...(item.configImage.fallbackPaths ?? [])];
          const update = imagePaths
            .map(path => queued.get(catalogueImageUpdateKey(item.configImage!.configType, path)))
            .find(Boolean);
          if (!update) return item;

          const refreshedImage = withCdnCacheVersion(update.image, version, 'creator_v');
          changed = true;
          return {
            ...item,
            image: refreshedImage,
            ...('img' in item ? { img: refreshedImage } : {}),
          };
        });
        return changed ? { ...previous, catalogue } : previous;
      });
    }, 50);
  }, []);

  const creatorMessages = useRef(0);
  useNuiEvent<boolean>('nui:char-creator:visible', (status) => {
    creatorMessages.current += 1;
    if (status && !visible) setCamera(0);
    setVisible(status)
  });

  const receiveCreatorData = (incomingData: ICharacterCreatorData) => {
    if (incomingData.preparing) {
      setCurrent(0);
      setMaxCurrent(0);
      setData({});
      setCanContinue(false);
      setHideNavigation(false);
      setHidden2(false);
      setRandomError('');
    }
    setDefaultData(refreshInitialCatalogueImages(incomingData))
  };
  useNuiEvent<ICharacterCreatorData>('nui:char-creator:data', (incomingData) => {
    creatorMessages.current += 1;
    receiveCreatorData(incomingData);
  });

  // Recover messages sent while the root UI was hidden or still mounting.
  // A live close/data message must always win over an older HTTP response.
  useEffect(() => {
    if (isEnvBrowser()) return;
    let live = true;
    const sequence = creatorMessages.current;
    fetchNui<{visible?: boolean; data?: ICharacterCreatorData}>('nui:char-creator:ready').then(state => {
      if (!live || creatorMessages.current !== sequence || state?.visible !== true) return;
      if (state.data) receiveCreatorData(state.data);
      setVisible(true);
    });
    return () => { live = false; };
  }, []);

  useNuiEvent<CatalogueImageUpdate>('nui:char-creator:catalogueImage', (update) => {
    queueCatalogueImageUpdates([update]);
  });

  useNuiEvent<{ updates: CatalogueImageUpdate[] }>('nui:char-creator:catalogueImages', (payload) => {
    queueCatalogueImageUpdates(payload?.updates ?? []);
  });

  useEffect(() => () => {
    if (catalogueImageFlush.current !== null) clearTimeout(catalogueImageFlush.current);
  }, []);

  // Browser-only entry point for the devtool; never accepts preview state in FiveM.
  useNuiEvent<ICharacterCreatorUserData>('dev:char-creator:appearance', (previewData) => {
    if (!isEnvBrowser()) return;
    setData(previewData);
    setCurrent(3);
    setMaxCurrent(3);
    setHideNavigation(false);
    setCanContinue(true);
  });

  useEscapeKey(async () => {
    if (navigationGuard.current && !await navigationGuard.current()) return;
    fetchNui('nui:char-creator:close');
  }, visible, 'keypress');

  const currentPageName: PageNameStringType = useMemo(() => {
    if (current === 1 && data?.identity?.characterChoice === "custom") return 'ped';
    return PAGES_LABEL[current];
  }, [current, data.identity?.characterChoice])

  useEffect(() => {
    if (!visible || preparing) return;
    const stage = current === 5 ? 'spawn' : currentPageName;
    if (!['apparence','vetements','ped','spawn'].includes(stage)) {setStageLoading(false);setStageError('');return;}
    let live = true;
    setStageLoading(true); setStageError(''); setStageReady(null);
    fetchNui<{ok:boolean;error?:string}>('vision:v3:creator-stage',{stage},{data:{ok:true}}).then(result=>{
      if (!live) return;
      setStageLoading(false);
      if (result?.ok) setStageReady(stage);
      if (!result?.ok) setStageError(result?.error || 'Catalogue indisponible. Réessayez.');
    });
    return ()=>{live=false};
  },[visible,preparing,current,currentPageName,stageRetry]);

  // Debounce du fetchNui : avant chaque drag de slider (visage, apparence, character) déclenchait
  // un fetchNui IMMÉDIAT par tick. Avec 12 sliders dans visage.tsx, on saturait le bridge NUI→Lua
  // et le côté Lua spammait skinchanger:change → lag visible. Maintenant on coalesce à 100ms :
  // seule la dernière valeur du burst est envoyée.
  const pageData = data[currentPageName];
  const fetchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!visible || pageData === undefined) return;
    if (fetchTimer.current) clearTimeout(fetchTimer.current);
    fetchTimer.current = setTimeout(() => {
      fetchNui(`nui:char-creator:${currentPageName}`, {
        newData: pageData,
      });
    }, 100);
    return () => {
      if (fetchTimer.current) clearTimeout(fetchTimer.current);
    };
  }, [pageData, currentPageName, visible]);

  useEffect(() => {
    if (!visible) return;
    const onNavigationKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey ||
          (target instanceof HTMLElement && target.closest('input, textarea, select, button, [contenteditable="true"], .xmlImportOverlay, .devtool'))) return;
      if (hideNavigation || document.querySelector('.creationPersonnage .xmlImportOverlay')) return;
      const selector = event.key === 'Enter' ? '.creatorNext' : event.key === 'Delete' ? '.creatorPrevious' : null;
      if (!selector) return;
      const button = document.querySelector<HTMLButtonElement>(`.creationPersonnage ${selector}`);
      if (button && !button.disabled) {
        event.preventDefault();
        button.click();
      }
    };
    window.addEventListener('keydown', onNavigationKey);
    return () => window.removeEventListener('keydown', onNavigationKey);
  }, [visible, hideNavigation, current]);
  const navigateToCategory = async (next: number) => {
    if (preparing || randomLock.current) return;
    if (next >= 2 && next <= 4 && isPed) return;
    if (navigationGuard.current && !await navigationGuard.current()) return;
    setHideNavigation(false);
    setHidden2(false);
    setCurrent(next);
    setMaxCurrent(previous => Math.max(previous, next));
  };
  const generateAppearance = async () => {
    if (preparing || randomLock.current) return;
    randomLock.current = true;
    setRandomizing(true); setRandomError('');
    try {
      if (data.identity?.characterChoice === 'custom') {
        const model = randomHumanPed(defaultData?.peds ?? [], data.ped?.selectedPled.id);
        if (!model) { setRandomError('Aucun PED homme ou femme disponible.'); return; }
        const response = await fetchNui<PedSelectionResult>('nui:char-creator:select-ped', { id: model.id, preview: false }, { data: { ok: true, modelId: model.id, physique: {} } });
        if (!response?.ok || response.modelId !== model.id) { setRandomError(response?.error || 'Ce PED est indisponible. Réessayez.'); return; }
        setData(previous => ({ ...previous, ped: { sexe: model.category, selectedPled: model, physique: response.physique ?? {} } }));
        return;
      }
      const choice = data.identity?.characterChoice ?? 'men';
      const response = await fetchNui<{ok: boolean; skin?: Record<string,number>; error?: string}>('vision:v3:random-player-appearance', {choice}, {data:{ok:true}});
      if (!response?.ok || (!isEnvBrowser() && !response.skin)) { setRandomError(response?.error || 'Aucune apparence disponible pour ce personnage.'); return; }
      const generated = response.skin ? skinToCreator(response.skin) : randomAppearance(choice, defaultData?.catalogue ?? []);
      setData(previous => ({ ...previous, ...generated }));
    } catch { setRandomError('Impossible de générer le personnage. Réessayez.'); }
    finally { randomLock.current = false; setRandomizing(false); }
  };
  const store: ICharacterCreatorStore = {
    current,
    data,
    setData,
    canContinue,
    setCanContinue,
    setCamera,
    setNavigationGuard,
    hideNavigation,
    hidden2,
    setHideNavigation,
    setHidden2,
    catalogue: defaultData?.catalogue ?? [],
    dataButtons: defaultData?.buttons ?? [],
    peds: defaultData?.peds ?? [],
    pedsVariantes: defaultData?.pedsVariantes ?? [],
    hideItemList: defaultData?.hideItemList ?? [],
    setCurrent,
    premium: defaultData?.premium ?? false,
    allowPedMenu: defaultData?.allowPedMenu !== false, // fw : piloté par le jeu
    tattoosEnabled: defaultData?.tattoosEnabled !== false,
    recoverableCharacters: defaultData?.recoverableCharacters ?? [],
    creatorImages: defaultData?.creatorImages ?? {},
  };

  return visible ? (
    <CreationContexte.Provider value={store}>
      <div className={"creationPersonnage " + (current === 5 ? "spawnPage " : "") + (isClicking ? " selected" : "")} onMouseUp={() => setIsClicking(false)}>
        <div
          className={"cameraMove" + (isClicking ? " selected" : "")}
          onMouseDown={() => {
            setIsClicking(true);
          }}
          onMouseMove={e => {
            if (isClicking) {
              if (performance.now() - lastCameraMove.current < 33) return;
              lastCameraMove.current = performance.now();
              if (e.pageX < (oldX.current ?? e.pageX)) {
                fetchNui("CreationPersonnageMouseMove", {
                  moveCamera: -1,
                });
              } else if (e.pageX > (oldX.current ?? e.pageX)) {
                fetchNui("CreationPersonnageMouseMove", {
                  moveCamera: 1,
                });
              }

              oldX.current = e.pageX;
            }
          }}></div>
        <div className="creatorCameras" role="group" aria-label={t("characterCreation.camera")}>
          <span className="creatorCamerasTitle">
            {t("characterCreation.camera")}
            <svg width="21" height="16" viewBox="0 0 24 18" fill="none" aria-hidden="true">
              <path d="M2 9s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 9 2 9Z" stroke="currentColor" strokeWidth="1.6" />
              <circle cx="12" cy="9" r="3" stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </span>
          <div className="creatorCamerasOptions">
            {([
              { id: 1, view: "face", number: "1", label: "Visage" },
              { id: 2, view: "chest", number: "2", label: "Visage rapproché" },
            ] as const).map(option => (
              <button
                key={option.id}
                type="button"
                className="creatorCamera"
                aria-label={`${t("characterCreation.camera")} ${option.number} — ${option.label}`}
                title={option.label}
                aria-pressed={camera === option.id}
                onClick={event => {
                  if (current === 3) event.currentTarget.blur();
                  setCamera(option.id);
                  fetchNui("CreationPersonnageSetCamera", { newCamera: option.view });
                }}
              >
                <span className="creatorCameraNumber">{option.number}</span>

              </button>
            ))}
          </div>
        </div>

        {!hideNavigation && (
          <div className="creatorKeyHints" aria-label="Raccourcis clavier">
<div className="creatorRotationHint" title="Maintenez le clic et glissez sur le personnage pour le faire tourner.">
                        <span>Rotation</span>
                        <svg width="21" height="24" viewBox="0 0 24 26" fill="#fff" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 13V5a2 2 0 0 1 4 0v7-8a2 2 0 0 1 4 0v8-6a2 2 0 0 1 4 0v10c0 5-3 8-7 8-3 0-5-2-7-5l-3-5a2 2 0 0 1 3-2l2 3" /></svg>
                    </div>
            <div className={current === 0 ? 'unavailable' : ''}><span>Retour</span><kbd>SUPPR</kbd></div>
            <div className={preparing || !canContinue ? 'unavailable' : ''}><span>Valider</span><kbd>ENTER</kbd></div>
          </div>
        )}
        <div className={"menu" + (randomizing ? " creatorRandomizing" : "")}>
          <header className="menuHeader">
            {/* fw : bannière fournie par le jeu ; à défaut, nom du projet (identity.json). */}
            {store.creatorImages.banner
              ? <img src={getCdnUrl2(store.creatorImages.banner)} />
              : <div className="fwBannerFallback"><span>{identity.shortName}</span><strong>{identity.displayName}</strong></div>}
          </header>
          <nav className={"menuNavigation"}>
            <button
              type="button"
              aria-label={t("characterCreation.identity.title")}
              className={`navigationItem ${current === 0 ? "currentStep" : ""}`}
              onClick={() => {
                navigateToCategory(0);
              }}>
              <MediaCdn path="assets/icons" name="fingerPrint.svg" props={{ width: 22 }} />
            </button>
            <button
              type="button"
              aria-label={isPed ? "Peds" : t("characterCreation.character.title")}
              disabled={preparing}
              className={`navigationItem ${current === 1 ? "currentStep" : ""}`}
              onClick={() => {
                navigateToCategory(1);
              }}>
              <MediaCdn path="assets/icons" name="usertorso.svg" props={{ width: 19 }} />
            </button>
            <button
              type="button"
              aria-label={t("characterCreation.visage.title")}
              disabled={preparing || isPed}
              className={`navigationItem ${current === 2 ? "currentStep" : ""}`}
              onClick={() => {
                navigateToCategory(2);
              }}>
              <MediaCdn path="assets/icons" name="eyee.svg" props={{ width: 21 }} />
            </button>
            <button
              type="button"
              aria-label={t("characterCreation.apparence.title")}
              disabled={preparing || isPed}
              className={`navigationItem ${current === 3 ? "currentStep" : ""}`}
              onClick={() => {
                navigateToCategory(3);
              }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-label={capitalizeCategoryTitle(t("characterCreation.apparence.title").toLocaleLowerCase())}>
                <circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" />
                <path d="m8.1 8.1 11.4 11.4M14 10l5.5-5.5M8.1 15.9 11 13" />
              </svg>
            </button>
            <button
              type="button"
              aria-label={t("characterCreation.outfit.title")}
              disabled={preparing || isPed}
              className={`navigationItem ${current === 4 ? "currentStep" : ""}`}
              onClick={() => {
                navigateToCategory(4);
              }}>
              <MediaCdn path="assets/icons" name="tshirt.svg" props={{ width: 21 }} />
            </button>
            {(defaultData?.spawnSelectorEnabled !== false) && (
            <button
              type="button"
              aria-label={t("characterCreation.spawn.title")}
              disabled={preparing}
              className={`navigationItem ${current === 5 ? "currentStep" : ""}`}
              onClick={() => {
                navigateToCategory(5);
              }}>
              <MediaCdn path="assets/icons" name="mapPins.svg" props={{ width: 17 }} />
            </button>
            )}
          </nav>

          <div className={"menuContent"}>
            {stageLoading && <p role="status">Chargement de cette catégorie…</p>}
            {stageError && <p role="alert">{stageError} <button onClick={() => setStageRetry(value => value + 1)}>Réessayer</button></p>}
            <Suspense fallback={<p role="status">Chargement de cette page…</p>}>
            {current === 0 && <Identity isPremium={defaultData?.premium ?? false} />}
            {current === 0 && preparing && <p className="creatorPreparing" role="status">Préparation du personnage…</p>}
            {current === 0 && randomError && <p className="creatorRandomError" role="alert">{randomError}</p>}
            {current === 1 && stageReady === 'ped' && data?.identity?.characterChoice === "custom" && <Ped onNext={() => {
                if (defaultData?.spawnSelectorEnabled !== false) setCurrent(5);
                else if (canFinalizeCharacter(data)) fetchNui("nui:char-creator:spawnpoint", { spawnPoint: { id: "__direct__" } });
              }} nextLabel={defaultData?.spawnSelectorEnabled === false ? t("common.validate") : undefined}
              canProceed={defaultData?.spawnSelectorEnabled !== false || canFinalizeCharacter(data)} />}
            {current === 1 && data?.identity?.characterChoice !== "custom" && <Character />}
            {current === 2 && <Visage />}
            {current === 3 && stageReady === 'apparence' && <Apparence />}
            {current === 4 && stageReady === 'vetements' && <Outfit />}
            {current === 5 && stageReady === 'spawn' && <SpawnPoint spawnPoints={defaultData?.spawnPoints} />}
            </Suspense>
          </div>

          <div className={"menuNavigationButtons " + (hideNavigation ? "hidden" : "")}>
            {current === 0 && <Button className="creatorPrevious creatorRandom" disabled={preparing || randomizing} onClick={() => void generateAppearance()}>Aléatoire</Button>}
            {current > 0 && (
              <Button
                onClick={() => setCurrent(current - 1)}
                type="warn"
                className="creatorPrevious"
              >
                Retour
              </Button>
            )}
            <Button
              onClick={() => {
                if (current === 4 && defaultData?.spawnSelectorEnabled === false) {
                  fetchNui("nui:char-creator:spawnpoint", {
                    spawnPoint: { id: "__direct__" },
                  });
                } else {
                  setCurrent(current + 1);
                  setMaxCurrent(current + 1);
                }
              }}
              className="creatorNext"
              disabled={preparing || randomizing || stageLoading || !!stageError || !canContinue || (current === 4 && defaultData?.spawnSelectorEnabled === false && !canFinalizeCharacter(data))}
              type="success">
              {current === 4 && defaultData?.spawnSelectorEnabled === false ? t("common.validate") : t("characterCreation.next")}
            </Button>
          </div>
        </div>
      </div>
    </CreationContexte.Provider>
  ) : null;
};

export default CreationPersonnage;

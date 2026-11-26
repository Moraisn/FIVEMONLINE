import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import ApperanceSelector from "../utils/apperanceSelector";
import { fetchNui } from "@/hook";
import CreationContexte from "../creationContexte";
import { IVisageMenuItem } from "../types";
import MediaCdn from "@/components/mediaCdn/mediaCdn";
import { capitalize, getCdnUrl2 } from "@utils/misc";
import Button from "../utils/button";
import { FEMALE_VISAGE_MENU_DATA, MALE_VISAGE_MENU_DATA } from "../staticData";
import { useT } from "@/i18n";

const TATTOO_BATCH_SIZE = 36;
const TATTOO_PRELOAD_COUNT = 8;

const resolveCatalogueImage = (image: string | undefined) => {
	if (!image) return '';
	return getCdnUrl2(image);
};

const Apparence: React.FC = () => {
	const t = useT();
	const { setData, data, setCanContinue, setHideNavigation, catalogue, tattoosEnabled } = useContext(CreationContexte);
	const [localData, setLocalData] = useState(structuredClone(data.apparence) ?? {});
	const [currentCategory, setCurrentCategory] = useState<null | string>(null);
    const [categoryReady,setCategoryReady]=useState<string|null>(null);
    const [categoryError,setCategoryError]=useState('');
    const [retry,setRetry]=useState(0);
    useEffect(()=>{
      if(!currentCategory)return;
      let live=true;setCategoryReady(null);setCategoryError('');
      fetchNui<{ok:boolean;error?:string}>('vision:v3:creator-stage',{stage:'appearance',category:currentCategory},{data:{ok:true}}).then(r=>{
        if(!live)return;
        if(r?.ok)setCategoryReady(currentCategory);else setCategoryError(r?.error||'Chargement impossible.');
      });
      return ()=>{live=false};
    },[currentCategory,retry]);
    const isEditing = currentCategory !== null;

	useEffect(() => {
		fetchNui("CreationPersonnage", {
			onglet: "apparence",
		});
	}, []);

	useEffect(() => {
		if (JSON.stringify(data.apparence) === JSON.stringify(localData)) return;
		setData({
			...data,
			apparence: structuredClone(localData),
		});
		setCanContinue(true);
	}, [localData, data]);

	const wasOnTattooRef = useRef(false);
	useEffect(() => {
		setHideNavigation(isEditing);
		const onTattoo = !!(currentCategory && currentCategory.startsWith("tattoo_"));
		if (onTattoo) {
			const zone = (currentCategory ?? '').replace(/^tattoo_/, '');
			fetchNui("CreationPersonnageClickBouton", `Tatouages:${zone}`);
		} else if (wasOnTattooRef.current) {
			fetchNui("CreationPersonnageClickBouton", "Tatouages");
		}
		wasOnTattooRef.current = onTattoo;
	}, [currentCategory]);

	const handleItemClicked = (_a: IVisageMenuItem) => {
		setCurrentCategory(_a.id);
	};

	const DATA_LIST = useMemo(() => {
		const base = data?.identity?.characterChoice === 'women' ? FEMALE_VISAGE_MENU_DATA : MALE_VISAGE_MENU_DATA;
		if (tattoosEnabled === false) {
			return base.filter(s => s.name !== 'Tatouages');
		}
		return base;
	}, [data, tattoosEnabled]);
	const tattooZoneImages = useMemo(() => {
		const images = new Map<string, string>();
		for (const item of catalogue) {
			if (item.category !== 'Tatouages' || item.subCategory !== 'Zone' || !item.image) continue;
			const zone = String(item.idVariation ?? item.id ?? item.label ?? '');
			if (zone) images.set(zone, resolveCatalogueImage(item.image));
		}
		return images;
	}, [catalogue]);

  const currentCategoryValues = DATA_LIST.flatMap(section => section.items).find(item => item.id === currentCategory);

  useEffect(() => {
    setCanContinue(true);
    return () => {
      setHideNavigation(false);
      if (wasOnTattooRef.current) fetchNui('nui:char-creator:tattoo:cancel');
    };
  }, [setCanContinue, setHideNavigation]);

  const closeCategory = (confirm: boolean) => {
    if (currentCategoryValues?.choices.includes('tattoo')) {
      fetchNui(confirm ? 'nui:char-creator:tattoo:confirm' : 'nui:char-creator:tattoo:cancel');
    }
    setCurrentCategory(null);
  };

	useEffect(() => {
    if (!isEditing) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, button, [contenteditable="true"], .devtool')) return;
      if (event.key !== 'Enter' && event.key !== 'Delete') return;
      event.preventDefault();
      closeCategory(event.key === 'Enter');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentCategory, currentCategoryValues]);

  const tattooZoneLabel = useMemo(() => (currentCategory ?? '').replace(/^tattoo_/, ''), [currentCategory]);
	const TATTOO_ZONE_LABEL_KEYS: Record<string, string> = {
		"Visage": "characterCreation.tattooZone.visage",
		"Torse": "characterCreation.tattooZone.torse",
		"Bras gauche": "characterCreation.tattooZone.leftArm",
		"Bras droit": "characterCreation.tattooZone.rightArm",
		"Jambe gauche": "characterCreation.tattooZone.leftLeg",
		"Jambe droite": "characterCreation.tattooZone.rightLeg",
	};
	const localizedTattooZone = TATTOO_ZONE_LABEL_KEYS[tattooZoneLabel] ? t(TATTOO_ZONE_LABEL_KEYS[tattooZoneLabel]) : tattooZoneLabel;
	const tattoosForZone = useMemo(
		() => catalogue.filter(e => e.category === 'Tatouages' && e.subCategory === 'Tatouage' && String(e.targetId) === tattooZoneLabel),
		[catalogue, tattooZoneLabel]
	);
	const [visibleTattooCount, setVisibleTattooCount] = useState(TATTOO_BATCH_SIZE);
	const visibleTattoos = useMemo(
		() => tattoosForZone.slice(0, visibleTattooCount),
		[tattoosForZone, visibleTattooCount]
	);
	useEffect(() => {
		setVisibleTattooCount(TATTOO_BATCH_SIZE);
		for (const tattoo of tattoosForZone.slice(0, TATTOO_PRELOAD_COUNT)) {
			const src = resolveCatalogueImage(tattoo.image);
			if (!src) continue;
			const image = new Image();
			image.decoding = 'async';
			image.src = src;
		}
	}, [tattooZoneLabel, tattoosForZone]);
	const [selectedTattooId, setSelectedTattooId] = useState<string | null>(null);
	useEffect(() => { setSelectedTattooId(null); }, [tattooZoneLabel]);
	const handleTattooClick = (t: any) => {
		setSelectedTattooId(t.id != null ? String(t.id) : null);
		fetchNui("CreationPersonnageClickHabit", t);
	};

	return (
		<>
			<div className={"apparenceStep" + (isEditing ? " isEditing" : "")}>
				<header className="appearanceHeading">
                    <div className="stepTitle">
                        <svg className="appearanceHeadingIcon" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="m8.1 8.1 11.4 11.4M14 10l5.5-5.5M8.1 15.9 11 13" /></svg>
                        <span>{capitalize(t("characterCreation.apparence.title").toLocaleLowerCase())}</span>
                    </div>
                    <p>Personnalisez votre coiffure et les détails de votre apparence.</p>
                </header>
                {isEditing && currentCategoryValues && <div className="appearanceCategoryHeading">
          <h2>{currentCategoryValues.fullNameKey ? t(currentCategoryValues.fullNameKey) : currentCategoryValues.fullName || capitalize(currentCategoryValues.labelKey ? t(currentCategoryValues.labelKey) : currentCategoryValues.name)}</h2>
          {currentCategoryValues.choices.includes('items') && <span>{catalogue.filter(item => item.category === currentCategory).length}</span>}
        </div>}
				{!isEditing &&
					DATA_LIST.map((_apparence, i) => (
						<React.Fragment key={"apparenceElement" + i}>
							<label style={{ marginBottom: 0, marginTop: 20 }}>{_apparence.i18nKey ? t(_apparence.i18nKey) : _apparence.name}</label>

							<div className={_apparence.name === 'Pilosité' ? "apparenceLargeButtonContainer" : "apparenceButtonContainer"}>

								{_apparence?.items.map((_apparenceItem, index) => {
									const tattooZone = _apparenceItem.id.startsWith('tattoo_') ? _apparenceItem.id.replace(/^tattoo_/, '') : '';
									const tattooZoneImage = tattooZone ? tattooZoneImages.get(tattooZone) : undefined;
									return <React.Fragment key={index}>
										{_apparence.name === 'Pilosité' ? <button type="button"
											style={{ marginTop: 10 }}
											className="apparenceLargeButton"
											onClick={event => { handleItemClicked(_apparenceItem); event.currentTarget.blur(); }}
										>
											<MediaCdn path="assets/character-creator" name={_apparenceItem.image + ".png"} />
											<span className="appearanceCategoryName">{capitalize(_apparenceItem.labelKey ? t(_apparenceItem.labelKey) : _apparenceItem.name)}</span>
										</button>
							: <button type="button" className={"apparenceButton" + (tattooZoneImage ? " apparenceButton--withImage" : "") + (_apparenceItem.id === currentCategory ? " selected" : "")} onClick={event => { handleItemClicked(_apparenceItem); event.currentTarget.blur(); }}>
												{tattooZoneImage && <img src={tattooZoneImage} alt="" loading="eager" decoding="async" draggable={false} />}
												<span>{capitalize(_apparenceItem.labelKey ? t(_apparenceItem.labelKey) : _apparenceItem.name)}</span>
												</button>}
									</React.Fragment>;
								})}
							</div>
						</React.Fragment>
					))}
				{isEditing && categoryReady!==currentCategory && <div role="status">{categoryError || 'Chargement de cette catégorie…'}{categoryError && <button onClick={()=>setRetry(v=>v+1)}>Réessayer</button>}</div>}
                {categoryReady===currentCategory && currentCategoryValues && currentCategoryValues.choices.includes("tattoo") && (
					<div className="tattooSelector">
						<label style={{ marginBottom: 12 }}>{t("characterCreation.apparence.tattoosForZone", localizedTattooZone)}</label>
						<div
							className="tattooSelector__grid"
							onScroll={event => {
								const grid = event.currentTarget;
								if (grid.scrollHeight - grid.scrollTop - grid.clientHeight > 320) return;
								setVisibleTattooCount(count => Math.min(count + TATTOO_BATCH_SIZE, tattoosForZone.length));
							}}
						>
							{visibleTattoos.map((tattoo, i) => (
								<div
									key={`${tattoo.id ?? i}-${tattoo.image ?? ''}`}
									className={`tattooSelector__item${selectedTattooId !== null && tattoo.id != null && selectedTattooId === String(tattoo.id) ? ' is-selected' : ''}`}
									onClick={() => handleTattooClick(tattoo)}
								>
									{tattoo.image && <img
										src={resolveCatalogueImage(tattoo.image)}
										alt={tattoo.label}
										draggable={false}
										loading={i < TATTOO_PRELOAD_COUNT ? 'eager' : 'lazy'}
										decoding="async"
										fetchPriority={i < TATTOO_PRELOAD_COUNT ? 'high' : 'low'}
										onLoad={(ev) => { ev.currentTarget.style.visibility = 'visible'; }}
										onError={(ev) => { ev.currentTarget.style.visibility = 'hidden'; }}
									/>}
									<span>{tattoo.label}</span>
								</div>
							))}
							{tattoosForZone.length === 0 && <div className="tattooSelector__empty">{t("characterCreation.apparence.noTattoosForZone")}</div>}
						</div>
					</div>
				)}
				{categoryReady===currentCategory && currentCategoryValues && !currentCategoryValues.choices.includes("tattoo") && (
					<ApperanceSelector
            key={currentCategory}
						items={catalogue.filter(e => e.category === currentCategory)}
						currentCategory={currentCategoryValues}

						showOpacity={currentCategoryValues?.choices.includes("opacity") ?? false}
						showColor1={currentCategoryValues?.choices.includes("color1") ?? false}
						showColor2={currentCategoryValues?.choices.includes("color2") ?? false}
						itemValue={localData[currentCategory ?? '']?.item}
						opacityValue={localData[currentCategory ?? '']?.opacity ?? 100}
						color1Value={localData[currentCategory ?? '']?.color1 ?? undefined}
						color2Value={localData[currentCategory ?? '']?.color2 ?? undefined}
						setValue={(type: 'color1' | 'color2' | 'opacity', e: number) => {
							if (!currentCategory) return;
							const temp = {
								...localData,
							};
							if (!temp[currentCategory]) {
								temp[currentCategory] = {};
							}
							temp[currentCategory][type] = e;
							setLocalData(temp);
						}}
					/>
				)}
			</div>
      {isEditing && <>
                <div className="menuNavigationButtons">
                    <Button className="creatorPrevious" type="secondary" onClick={() => closeCategory(false)}>{t("common.back")}</Button>
                    <Button className="creatorNext creatorConfirm" type="success" onClick={() => closeCategory(true)}>{t("common.validate")}</Button>
                </div>
                <div className="creatorKeyHints" aria-label="Raccourcis clavier">
<div className="creatorRotationHint" title="Maintenez le clic et glissez sur le personnage pour le faire tourner.">
                        <span>Rotation</span>
                        <svg width="21" height="24" viewBox="0 0 24 26" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 13V5a2 2 0 0 1 4 0v7-8a2 2 0 0 1 4 0v8-6a2 2 0 0 1 4 0v10c0 5-3 8-7 8-3 0-5-2-7-5l-3-5a2 2 0 0 1 3-2l2 3" /></svg>
                    </div>
                    <div><span>Retour</span><kbd>SUPPR</kbd></div>
                    <div><span>Valider</span><kbd>ENTER</kbd></div>
                </div>
            </>}
		</>
	);
};

export default Apparence;

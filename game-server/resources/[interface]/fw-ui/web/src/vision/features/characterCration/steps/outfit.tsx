import { capitalize as capitalizeCategoryTitle } from "@utils/misc";
import React, { useCallback, useContext, useEffect, useMemo, useState } from "react";

import CreationContexte from "../creationContexte";
import { fetchNui } from "@/hook";
import MediaCdn from "@/components/mediaCdn/mediaCdn";
import MenuBuilder from "@/components/menuBuilder/menuBuilder";
import { useBackspaceKey, useEnterKey } from "@/hook/useKeys";
import { IMenuBuilderListElement, IMenuBuilderTabsData } from "@/components/menuBuilder/types";
import Button from "../utils/button";
import { useT } from "@/i18n";

const HAUTS_GROUP = ["Hauts", "Sous-Hauts", "Bras"];

const Outfit: React.FC = () => {
    const [loadingCategory,setLoadingCategory] = useState(false);
    const [categoryError,setCategoryError] = useState('');
    const [readyCategory,setReadyCategory] = useState<string | null>(null);
    const [categoryRetry,setCategoryRetry] = useState(0);
	const t = useT();
	const HAUTS_SUBTABS = [
		{ id: "Hauts", label: t("characterCreation.outfit.hauts") },
		{ id: "Sous-Hauts", label: t("characterCreation.outfit.sousHauts") },
		{ id: "Bras", label: t("characterCreation.outfit.bras") },
	];
	const [show, setShow] = useState<string | null>("main");
	const [selections, setSelections] = useState<(IMenuBuilderListElement & {
		targetId?: string;
		idVariation?: string;
		default?: boolean;
	})[]>([]);
	const [selected, setSelected] = useState<(IMenuBuilderListElement & {
		targetId?: string;
		idVariation?: string;
		default?: boolean;
	}) | null>(null);
	const [currentCategory, setCurrentCategory] = useState<string | null>(null);
	const [activeSubTab, setActiveSubTab] = useState<string>("Hauts");
	const { setData, data, setCamera, setHideNavigation: setHidden, hideNavigation, catalogue, dataButtons, hideItemList } = useContext(CreationContexte);

	const isInHautsGroup = HAUTS_GROUP.includes(show ?? '');
	const effectiveShow = isInHautsGroup ? activeSubTab : show;

	useEffect(() => {
		// Automatic clothing views do not select either manual face camera.
		setCamera(effectiveShow === "main" || effectiveShow === "Tatouages" ? 0 : -1);
	}, [effectiveShow, setCamera]);

    useEffect(() => {
        if (!effectiveShow || effectiveShow==='main' || effectiveShow==='finalSubmit') return;
        let live=true;
        setLoadingCategory(true);setCategoryError('');setReadyCategory(null);
        fetchNui<{ok:boolean;error?:string}>('vision:v3:creator-stage',{stage:'clothing',category:effectiveShow},{data:{ok:true}}).then(result=>{
            if (!live) return;
            setLoadingCategory(false);
            if(result?.ok)setReadyCategory(effectiveShow);else setCategoryError(result?.error || 'Impossible de charger cette catégorie.');
        });
        return ()=>{live=false};
    },[effectiveShow,categoryRetry]);

	const buttons = useMemo(() => ((dataButtons).map(e => {
		e.onClickCallback = () => {
			const name = e.name ?? null;
			if (name === "Hauts") {
				setActiveSubTab("Hauts");
			}
			setShow(name);
			setCurrentCategory(name);
			setSelections([]);
			fetchNui("CreationPersonnageClickBouton", name);
		};
		return e;
	})), [dataButtons]);

	const mainButtons = useMemo(() =>
		buttons.filter(b => !["Sous-Hauts", "Bras"].includes(b.name ?? '')),
	[buttons]);

	const handleSubTabClick = useCallback((tabId: string) => {
		if (tabId === activeSubTab) return;
		setActiveSubTab(tabId);
		setSelections([]);
		setSelected(null);
		fetchNui("CreationPersonnageClickBouton", tabId);
	}, [activeSubTab]);

	useEffect(() => {
		fetchNui("CreationPersonnage", {
			onglet: "vetements",
		});
	}, []);

	useEnterKey(() => {
		if (selected) {
			setSelections([...selections, selected]);
			setSelected(null);
		}
	});

	useBackspaceKey(() => {
		setSelected(null);
		if (selections.length === 0) {
			setCurrentCategory(null);
			setShow("main");
			fetchNui("CreationPersonnageBackToMain");
		} else {
			const _a = [...selections];
			while (_a[_a.length - 1]?.default === true) {
				_a.pop();
			}
			_a.pop();
			setSelections(_a);
			if (show === "finalSubmit") {
				setShow(currentCategory);
			}
		}
	});

	useEffect(() => {
		if (readyCategory !== effectiveShow) return;
		const cat = isInHautsGroup ? effectiveShow : show;
		if (selections.length > 0 && cat !== "main") {
			const _data = { ...data };
			if (!_data.vetements) _data.vetements = {};
			_data.vetements[cat ?? ''] = selections;
			setData(_data);
		}
		if (
			catalogue.filter(
				e =>
					e.category === cat &&
					e.subCategory === buttons.find(_e => _e?.name === cat)?.progressBar[selections.length]?.name &&
					(selections[selections.length - 1]?.idVariation === undefined
						? true
						: e?.targetId === selections[selections.length - 1]?.idVariation),
			).length === 0 &&
			cat !== "main" &&
			cat !== "finalSubmit"
		) {
			setSelections([...selections, { default: true }]);
		}
		if (selections.length === buttons.find(_e => _e.name === cat)?.progressBar.length && selections.length > 0) {
			fetchNui("nui:char-creator:back-to-outfit", {
				origin: currentCategory
			});
			setShow("main");
			setCurrentCategory(null);
		}
	}, [selections, readyCategory]);

	useEffect(() => {
		setHidden(currentCategory && currentCategory !== "eyes" ? true : false);
	}, [currentCategory]);

	const currentCat = isInHautsGroup ? effectiveShow : show;
	const isTattooStep = show === "Tatouages" &&
		buttons.find(e => e?.name === currentCat)?.progressBar[selections.length]?.name === "Tatouage";

	const handleNext = useCallback(() => {
		if (selected) {
			// Sur l'étape tatouages, "Suivant" confirme le preview Lua avant
			// d'avancer (sinon le tatouage prévisualisé est perdu).
			if (isTattooStep) {
				fetchNui("nui:char-creator:tattoo:confirm");
			}
			setSelections([...selections, selected]);
			setSelected(null);
		}
	}, [selected, selections, isTattooStep]);

	const handleCancelTattoo = useCallback(() => {
		fetchNui("nui:char-creator:tattoo:cancel");
		setSelected(null);
	}, []);

	const getTab = (): IMenuBuilderTabsData => {
		if (show === "main") {
			return [
				{
					name: "",
					type: "buttons",
					elements: [...mainButtons],
				},
			];
		}
		const cat = isInHautsGroup ? effectiveShow : show;
		return [
			{
				name: "",
				type: "elements",
				...(hideItemList?.includes(buttons.find(_e => _e?.name === cat)?.progressBar[selections.length]?.name ?? '')
					? { variation: "no-image" }
					: {}),
				elements: (
					catalogue?.filter(
						e =>
							e.category === cat &&
							e.subCategory === buttons.find(_e => _e?.name === cat)?.progressBar[selections.length]?.name &&
							(selections[selections.length - 1]?.idVariation === undefined
								? true
								: e?.targetId === selections[selections.length - 1]?.idVariation),
					) ?? []
				).map((_e) => {
					_e.onClickCallback = () => {
						fetchNui("CreationPersonnageClickHabit", _e);
						setSelected(_e as IMenuBuilderListElement);
					};
					return _e;
				}),
			},
		];
	};

	return (
		<>
			<div className={`outfitStep${show === "main" ? " outfitMain" : ""}`} style={hideNavigation ? { padding: '30px 29px' } : {}}>
				{<div className="outfitHeader">
					<div className="stepTitle">
                        <MediaCdn path="assets/icons" name="tshirt.svg" props={{ className: "outfitHeadingIcon", width: 25, height: 25 }} />
						{capitalizeCategoryTitle(t("characterCreation.outfit.title").toLocaleLowerCase())}
					</div>
					<p className="outfitDescription">Composez votre tenue et affirmez votre style.</p>
                    {show !== "main" && <label className="outfitSectionLabel">{isInHautsGroup ? HAUTS_SUBTABS.find(tab => tab.id === activeSubTab)?.label : currentCategory}</label>}
				</div>}
				{show !== "main" && isInHautsGroup && (
					<div className="outfitSubTabs">
						{HAUTS_SUBTABS.map(tab => (
							<button
								key={tab.id}
								className={`outfitSubTab${activeSubTab === tab.id ? ' active' : ''}`}
								onClick={() => handleSubTabClick(tab.id)}
							>
								{tab.label}
							</button>
						))}
					</div>
				)}
				{show === "main" && (
                    <div className="outfitCategories">
                        {mainButtons.map((button, index) => (
                            <button type="button" className="outfitCategory" key={`${button.name}-${index}`} onClick={() => button.onClickCallback?.()}>
                                <span className="outfitCategoryImage" style={{ backgroundImage: `url("${button.image}")` }} />
                                <span className="outfitCategoryName">{capitalizeCategoryTitle((button.name ?? "").toLocaleLowerCase())}</span>
                            </button>
                        ))}
                    </div>
                )}
                {loadingCategory && <p role="status">Chargement de {effectiveShow}…</p>}
                {categoryError && <p role="alert">{categoryError} <button onClick={()=>setCategoryRetry(value=>value+1)}>Réessayer</button></p>}
                {readyCategory===effectiveShow && show !== "main" && show !== "finalSubmit" && (
					<MenuBuilder
						showTurnAroundButtons={false}
						headerIcon=""
						headerIconName=""
						headerImage=""
						selected={selected}
						tabs={getTab()}
						progressBar={
							show !== "main"
								? {
									current: selections.length,
									elements: buttons.find(e => e.name === currentCat)?.progressBar ?? [],
								}
								: undefined
						}
					/>
				)}
			</div>

			{hideNavigation && (
                <div className="creatorKeyHints" aria-label="Raccourcis clavier">
<div className="creatorRotationHint" title="Maintenez le clic et glissez sur le personnage pour le faire tourner.">
                        <span>Rotation</span>
                        <svg width="21" height="24" viewBox="0 0 24 26" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 13V5a2 2 0 0 1 4 0v7-8a2 2 0 0 1 4 0v8-6a2 2 0 0 1 4 0v10c0 5-3 8-7 8-3 0-5-2-7-5l-3-5a2 2 0 0 1 3-2l2 3" /></svg>
                    </div>
                    <div><span>Retour</span><kbd>SUPPR</kbd></div>
                    <div className={!selected ? 'unavailable' : ''}><span>Valider</span><kbd>ENTER</kbd></div>
                </div>
            )}
            {hideNavigation &&
				<div className="menuNavigationButtons">
					<Button
						onClick={() => {
							// Sur l'étape tatouage, le "Retour" annule aussi le preview Lua.
							if (isTattooStep) {
								fetchNui("nui:char-creator:tattoo:cancel");
							}
							setCurrentCategory(null);
							setShow("main");
							fetchNui("CreationPersonnageBackToMain");
						}}
						className="creatorPrevious"
						type="secondary">
						{t("common.back")}
					</Button>

					{isTattooStep && (
						<Button
							onClick={handleCancelTattoo}
							className="creatorOutfitCancel"
							disabled={!selected}
							type="secondary">
							{t("common.cancel")}
						</Button>
					)}

					<Button
						onClick={handleNext}
						className="creatorNext"
						disabled={!selected}
						type="success">
						{isTattooStep
							? t("common.confirm")
							: (selections.length + 1 < (buttons.find(e => e.name === currentCat)?.progressBar?.length ?? 0) ? t("characterCreation.next") : t("characterCreation.apparence.select"))}
					</Button>
				</div>
			}
		</>
	);
};

export default Outfit;

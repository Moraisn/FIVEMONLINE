import { capitalize as capitalizeCategoryTitle } from "@utils/misc";
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import CreationContexte from "../creationContexte";
import InputRange from "../utils/inputRange";
import { fetchNui } from "@/hook";
import MediaCdn from "@/components/mediaCdn/mediaCdn";
import { PARENT_LIST } from "../staticData";
import { useT } from "@/i18n";


const DEFAULT_MOTHER = PARENT_LIST.findIndex(parent => parent.image.startsWith('parent_female_')) + 1;
const DEFAULT_FATHER = PARENT_LIST.findIndex(parent => parent.image.startsWith('parent_male_')) + 1;

const Character: React.FC = () => {
	const t = useT();
	const { setData, data, setCanContinue, creatorImages } = useContext(CreationContexte);
	const [lookingValue, setLookingValue] = useState((data?.character?.lookingValue ?? .5) * 10);
	const [skinValue, setSkinValue] = useState((data?.character?.skinValue ?? .5) * 10);
	const [parent1, setParent1] = useState(data?.character?.parent1 ?? DEFAULT_MOTHER);
	const [parent2, setParent2] = useState(data?.character?.parent2 ?? DEFAULT_FATHER);
	const [pageParent1, setPageParent1] = useState(() => Math.max(1, Math.min(PARENT_LIST.length - 3, parent1 - 1)));
	const [pageParent2, setPageParent2] = useState(() => Math.max(1, Math.min(PARENT_LIST.length - 3, parent2 - 1)));
	const totalPages = useMemo(() => Math.max(1, PARENT_LIST.length - 3), [PARENT_LIST]);

	useEffect(() => {
		fetchNui("CreationPersonnage", {
			onglet: "personnage",
		});
	}, []);

	useEffect(() => {
		const characterData = {
			lookingValue: lookingValue / 10,
			skinValue: skinValue / 10,
			parent1: parent1,
			parent2: parent2,
		};
		setCanContinue(Boolean(parent1 && parent2));
        if (JSON.stringify(data.character) === JSON.stringify(characterData)) return;
		setData({
			...data,
			character: structuredClone(characterData),
		});

	}, [parent1, parent2, skinValue, lookingValue]);


    const wheelState = useRef([{ last: 0, total: 0, until: 0 }, { last: 0, total: 0, until: 0 }]);
    const movePage = useCallback((index: number, direction: number) => {
        const update = index === 1 ? setPageParent1 : setPageParent2;
        update(page => Math.max(1, Math.min(totalPages, page + direction * 2)));
    }, [totalPages]);
    const prevPage = (index: number) => movePage(index, -1);
    const nextPage = (index: number) => movePage(index, 1);
    const onParentWheel = (index: number, event: React.WheelEvent) => {
        event.stopPropagation();
        const state = wheelState.current[index - 1];
        const now = performance.now();
        const delta = (Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY) * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 160 : 1);
        if (now - state.last > 180 || Math.sign(delta) !== Math.sign(state.total)) state.total = 0;
        state.last = now;
        if (now < state.until) return;
        state.total += delta;
        if (Math.abs(state.total) < 45) return;
        movePage(index, Math.sign(state.total));
        state.total = 0;
        state.until = now + 180;
    };
    const renderParents = (index: number, page: number, selected: number | null, select: (id: number) => void) => (
        <div className="parentCarousel" onWheel={event => onParentWheel(index, event)}>
            <div className="parentCarouselWindow">
                <div className="parentCarouselTrack" style={{ transform: `translateX(calc(-${page - 1} * (100% + 12px) / 4))` }}>
                    {PARENT_LIST.map((parent, offset) => (
                        <button type="button" key={parent.name}
                            className={'parentPortrait' + (selected === offset + 1 ? ' selected' : '')}
                            aria-label={parent.name} aria-pressed={selected === offset + 1}
                            tabIndex={offset >= page - 1 && offset < page + 3 ? 0 : -1}
                            onClick={() => select(offset + 1)}>
                            <MediaCdn path="assets/character-creator/parents" name={parent.name + '.png'}
                                props={{ loading: 'eager', draggable: false, alt: parent.name }} />
                            <span>{parent.name}</span>
                        </button>
                    ))}
                </div>
            </div>
            <input className="parentScrollRange" type="range" min={1} max={totalPages} step={1} value={page}
                aria-label={`Défilement des portraits du parent ${index}`}
                onChange={event => (index === 1 ? setPageParent1 : setPageParent2)(event.target.valueAsNumber)} />
        </div>
    );

	return (
		<div className="characterStep">
			<header className="heritageHeading">
                <div className="stepTitle">
                    <MediaCdn path="assets/icons" name="usertorso.svg" props={{ className: "heritageHeadingIcon", width: 25, height: 25 }} />
                    <span>{capitalizeCategoryTitle(t("characterCreation.character.title").toLocaleLowerCase())}</span>
                </div>
                <p>Choisissez vos parents et façonnez votre héritage.</p>
            </header>
			<div className="selectedParents" style={{ marginLeft: 4, marginTop: 7 }}>
				{creatorImages.parentsBackground
					? <img className="selectedParentsBackground" src={creatorImages.parentsBackground} alt="" />
					: <MediaCdn path="assets/character-creator" name="parentsBackground.png" props={{ className: "selectedParentsBackground" }} />
				}
				{parent1 && <MediaCdn key={`preview-1-${parent1}`}
					path="assets/character-creator/parents"
					name={`${PARENT_LIST.find((_, i) => i + 1 === parent1)?.name}.png`}
					props={{
						className: "selectedParentsImage",
						style: { left: 20 }
					}}
				/>}
				{parent2 && <MediaCdn key={`preview-2-${parent2}`}
					path="assets/character-creator/parents"
					name={`${PARENT_LIST.find((_, i) => i + 1 === parent2)?.name}.png`}
					props={{
						className: "selectedParentsImage",
						style: { right: 24 }
					}}
				/>}
			</div>
			<div className="parentSelectors">
				<div className="parentSelector">
					<label style={{ marginLeft: 4, fontSize: 13.5 }}>{t("characterCreation.character.parent1")}</label>
					<button
                        type="button"
                        onClick={() => prevPage(1)}
                        className="parentArrow left"
                        disabled={pageParent1 <= 1}
                        aria-label={`${t("characterCreation.character.parent1")} — Précédent`}
                    >
                        <svg width="16" height="28" viewBox="0 0 16 28" fill="none" aria-hidden="true">
                            <path d="M4 3 L12 14 L4 25" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                    </button>
                    {renderParents(1, pageParent1, parent1, setParent1)}
					<button
                        type="button"
                        onClick={() => nextPage(1)}
                        className="parentArrow right"
                        disabled={pageParent1 >= totalPages}
                        aria-label={`${t("characterCreation.character.parent1")} — Suivant`}
                    >
                        <svg width="16" height="28" viewBox="0 0 16 28" fill="none" aria-hidden="true">
                            <path d="M4 3 L12 14 L4 25" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                    </button>
				</div>

				<div className="parentSelector" style={{ marginTop: 16 }}>
					<label style={{ marginLeft: 4, fontSize: 13.5 }}>{t("characterCreation.character.parent2")}</label>
					<button
                        type="button"
                        onClick={() => prevPage(2)}
                        className="parentArrow left"
                        disabled={pageParent2 <= 1}
                        aria-label={`${t("characterCreation.character.parent2")} — Précédent`}
                    >
                        <svg width="16" height="28" viewBox="0 0 16 28" fill="none" aria-hidden="true">
                            <path d="M4 3 L12 14 L4 25" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                    </button>
                    {renderParents(2, pageParent2, parent2, setParent2)}
					<button
                        type="button"
                        onClick={() => nextPage(2)}
                        className="parentArrow right"
                        disabled={pageParent2 >= totalPages}
                        aria-label={`${t("characterCreation.character.parent2")} — Suivant`}
                    >
                        <svg width="16" height="28" viewBox="0 0 16 28" fill="none" aria-hidden="true">
                            <path d="M4 3 L12 14 L4 25" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                    </button>
				</div>
			</div>

			<div className="heritageSliders">
				<InputRange
					onChange={(event) => {
						setLookingValue(event.target.valueAsNumber);
					}}
					defaultV={lookingValue}
					rangeName={t("characterCreation.character.resemblance")}
					className="lookingRange"
                    customStyle={{
                        backgroundImage: 'linear-gradient(90deg, #5e6cb6, #f4f8ff), linear-gradient(rgba(213,225,243,.2), rgba(213,225,243,.2))',
                        backgroundSize: `${lookingValue * 10}% 100%, 100% 100%`,
                        backgroundRepeat: 'no-repeat',
                    }}
                    containerStyle={{
						width: 'calc(100% + 3px)',
					}}
				/>
				<div style={{ marginTop: 14 }}>
					<InputRange
						onChange={(event) => {
							setSkinValue(event.target.valueAsNumber);
						}}
						className="skinRange"
						rangeName={t("characterCreation.character.skin")}
						defaultV={skinValue}
						customStyle={{
                            backgroundImage: 'linear-gradient(90deg, #5e6cb6, #f4f8ff), linear-gradient(rgba(213,225,243,.2), rgba(213,225,243,.2))',
                            backgroundSize: `${skinValue * 10}% 100%, 100% 100%`,
                            backgroundRepeat: 'no-repeat',
                        }}
                        containerStyle={{
							width: 'calc(100% + 3px)',
							marginTop: 2
						}}
					/>
				</div>
			</div>
			</div>
	);
};

export default Character;

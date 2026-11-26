import { capitalize as capitalizeCategoryTitle } from "@utils/misc";
import React, { useContext, useEffect, useState } from "react";

import CreationContexte from "../creationContexte";
import InputRange from "../utils/inputRange";
import SquareSelector from "../utils/squareSelector";
import MediaCdn from "@/components/mediaCdn/mediaCdn";
import { fetchNui } from "@/hook";
import { useT } from "@/i18n";

const Visage: React.FC = () => {
	const t = useT();
	const { setData, data, setCanContinue } = useContext(CreationContexte);
	const [nose, setNose] = useState({ x: data?.visage?.nose?.x ?? 0, y: data?.visage?.nose?.y ?? 0 });
	const [noseProfile, setNoseProfile] = useState({ x: data?.visage?.noseProfile?.x ?? 0, y: data?.visage?.noseProfile?.y ?? 0 });
	const [nosePointe, setNosePointe] = useState({ x: data?.visage?.nosePointe?.x ?? 0, y: data?.visage?.nosePointe?.y ?? 0 });
	const [sourcils, setSourcils] = useState({ x: data?.visage?.sourcils?.x ?? 0, y: data?.visage?.sourcils?.y ?? 0 });
	const [pommettes, setPommettes] = useState({ x: data?.visage?.pommettes?.x ?? 0, y: data?.visage?.pommettes?.y ?? 0 });
	const [menton, setMenton] = useState({ x: data?.visage?.menton?.x ?? 0, y: data?.visage?.menton?.y ?? 0 });
	const [mentonShape, setMentonShape] = useState({ x: data?.visage?.mentonShape?.x ?? 0, y: data?.visage?.mentonShape?.y ?? 0 });
	const [machoire, setMachoire] = useState({ x: data?.visage?.machoire?.x ?? 0, y: data?.visage?.machoire?.y ?? 0 });
	const [joues, setJoues] = useState((data?.visage?.joues ?? 0) / 2 + 50 || 50);
	const [yeux, setYeux] = useState((data?.visage?.yeux ?? 0) / 2 + 50 || 50);
	const [levres, setLevres] = useState((data?.visage?.levres ?? 0) / 2 + 50 || 50);
	const [cou, setCou] = useState((data?.visage?.cou ?? 0) / 2 + 50 || 50);

	useEffect(() => {
		const visageData = {
			nose: {
				x: Number(nose.x.toFixed(2)),
				y: Number(nose.y.toFixed(2)),
			},
			nosePointe: {
				x: Number(nosePointe.x.toFixed(2)),
				y: Number(nosePointe.y.toFixed(2)),
			},
			noseProfile: {
				x: Number(noseProfile.x.toFixed(2)),
				y: Number(noseProfile.y.toFixed(2)),
			},
			sourcils: {
				x: Number(sourcils.x.toFixed(2)),
				y: Number(sourcils.y.toFixed(2)),
			},
			pommettes: {
				x: Number(pommettes.x.toFixed(2)),
				y: Number(pommettes.y.toFixed(2)),
			},
			menton: {
				x: Number(menton.x.toFixed(2)),
				y: Number(menton.y.toFixed(2)),
			},
			mentonShape: {
				x: Number(mentonShape.x.toFixed(2)),
				y: Number(mentonShape.y.toFixed(2)),
			},
			machoire: {
				x: Number(machoire.x.toFixed(2)),
				y: Number(machoire.y.toFixed(2)),
			},
			joues: Number((joues * 2 - 100).toFixed(2)),
			yeux: Number((yeux * 2 - 100).toFixed(2)),
			levres: Number((levres * 2 - 100).toFixed(2)),
			cou: Number((cou * 2 - 100).toFixed(2)),
		};
		if (JSON.stringify(data.visage) === JSON.stringify(visageData)) return;
		setData({
			...data,
			visage: structuredClone(visageData),
		});
		setCanContinue(true);
	}, [nose, noseProfile, nosePointe, sourcils, pommettes, menton, mentonShape, machoire, joues, yeux, levres, cou, data]);

	useEffect(() => {
		fetchNui("CreationPersonnage", {
			onglet: "visage",
			currentData: data,
		});
	}, []);

	return (
		<div className="traitsStep">
			<header className="visageHeading">
                <div className="stepTitle">
                    <MediaCdn path="assets/icons" name="eyee.svg" props={{ className: "visageHeadingIcon", width: 25, height: 25 }} />
                    <span>{capitalizeCategoryTitle(t("characterCreation.visage.title").toLocaleLowerCase())}</span>
                </div>
                <p>Affinez les traits et les proportions de votre visage.</p>
            </header>
			<div className="traitsWrapper" style={{ marginTop: 10 }}>
				<div className="container square">
					<label style={{ marginLeft: 5, marginTop: 10, paddingBottom: 5 }}>{t("characterCreation.visage.nose")}</label>
					<SquareSelector style={{ marginLeft: -8, marginTop: 2 }} value={nose} setValue={setNose} typesNames={[t("characterCreation.visage.high"), t("characterCreation.visage.wide"), t("characterCreation.visage.low"), t("characterCreation.visage.thin")]} />
				</div>
				<div className="container square">
					<label style={{ marginLeft: 10, fontSize: 14 }}>{t("characterCreation.visage.noseProfile")}</label>
					<SquareSelector style={{ marginLeft: -1, marginTop: 1 }} value={noseProfile} setValue={setNoseProfile} typesNames={[t("characterCreation.visage.brokenTopRight"), t("characterCreation.visage.long"), t("characterCreation.visage.brokenBottomLeft"), t("characterCreation.visage.short")]} />
				</div>
				<div className="container square">
					<label style={{ marginLeft: 5, marginTop: 5 }}>{t("characterCreation.visage.nosePointe")}</label>
					<SquareSelector
						value={nosePointe}
						setValue={setNosePointe}
						typesNames={[t("characterCreation.visage.brokenLeft"), t("characterCreation.visage.tipHigh"), t("characterCreation.visage.brokenRight"), t("characterCreation.visage.tipLow")]}
						style={{ marginLeft: -6, marginTop: 8 }}
					/>
				</div>
				<div className="container square">
					<label>{t("characterCreation.visage.sourcils")}</label>
					<SquareSelector style={{ marginTop: 8 }} value={sourcils} setValue={setSourcils} typesNames={[t("characterCreation.visage.high"), t("characterCreation.visage.outer"), t("characterCreation.visage.low"), t("characterCreation.visage.inner")]} />
				</div>
				<div className="container square">
					<label>{t("characterCreation.visage.pommettes")}</label>
					<SquareSelector style={{ marginLeft: -6, marginTop: 8 }} value={pommettes} setValue={setPommettes} typesNames={[t("characterCreation.visage.high"), t("characterCreation.visage.hollow"), t("characterCreation.visage.low"), t("characterCreation.visage.puffy")]} />
				</div>
				<div className="container square">
					<label>{t("characterCreation.visage.menton")}</label>
					<SquareSelector style={{ marginTop: 8 }} value={menton} setValue={setMenton} typesNames={[t("characterCreation.visage.high"), t("characterCreation.visage.outer"), t("characterCreation.visage.low"), t("characterCreation.visage.inner")]} />
				</div>
				<div className="container square">
					<label>{t("characterCreation.visage.mentonShape")}</label>
					<SquareSelector style={{ marginLeft: -6, marginTop: 8 }} value={mentonShape} setValue={setMentonShape} typesNames={[t("characterCreation.visage.pointed"), t("characterCreation.visage.round"), t("characterCreation.visage.rounded"), t("characterCreation.visage.square")]} />
				</div>
				<div className="container square">
					<label>{t("characterCreation.visage.machoire")}</label>
					<SquareSelector style={{ marginTop: 8 }} value={machoire} setValue={setMachoire} typesNames={[t("characterCreation.visage.jawRound"), t("characterCreation.visage.jawThin"), t("characterCreation.visage.jawSquare"), t("characterCreation.visage.jawWide")]} />
				</div>
				<div className="container line">
					<div className="label left">{t("characterCreation.visage.puffed")}</div>
					<div className="label right">{t("characterCreation.visage.hollows")}</div>
					<label>{t("characterCreation.visage.joues")}</label>
					<InputRange
						onChange={(event) => {
							setJoues(event.target.valueAsNumber);
						}}
						className="--flex"
						max={100}
						min={1}
						defaultV={joues}
                        customStyle={{
                            backgroundImage: 'linear-gradient(90deg, #5e6cb6, #f4f8ff), linear-gradient(rgba(213,225,243,.2), rgba(213,225,243,.2))',
                            backgroundSize: `${(joues - 1) / 99 * 100}% 100%, 100% 100%`,
                            backgroundRepeat: 'no-repeat',
                        }}
					/>
				</div>
				<div className="container line">
					<div className="label left">{t("characterCreation.visage.eyesOpen")}</div>
					<div className="label right">{t("characterCreation.visage.eyesNarrow")}</div>
					<label>{t("characterCreation.visage.yeux")}</label>
					<InputRange
						onChange={(event) => {
							setYeux(event.target.valueAsNumber);
						}}
						className="--flex"
						max={100}
						min={1}
						defaultV={yeux}
                        customStyle={{
                            backgroundImage: 'linear-gradient(90deg, #5e6cb6, #f4f8ff), linear-gradient(rgba(213,225,243,.2), rgba(213,225,243,.2))',
                            backgroundSize: `${(yeux - 1) / 99 * 100}% 100%, 100% 100%`,
                            backgroundRepeat: 'no-repeat',
                        }}
					/>
				</div>
				<div className="container line">
					<div className="label left">{t("characterCreation.visage.lipsThick")}</div>
					<div className="label right">{t("characterCreation.visage.lipsThin")}</div>
					<label>{t("characterCreation.visage.levres")}</label>
					<InputRange
						onChange={(event) => {
							setLevres(event.target.valueAsNumber);
						}}
						className="--flex"
						max={100}
						min={1}
						defaultV={levres}
                        customStyle={{
                            backgroundImage: 'linear-gradient(90deg, #5e6cb6, #f4f8ff), linear-gradient(rgba(213,225,243,.2), rgba(213,225,243,.2))',
                            backgroundSize: `${(levres - 1) / 99 * 100}% 100%, 100% 100%`,
                            backgroundRepeat: 'no-repeat',
                        }}
					/>
				</div>
				<div className="container line">
					<div className="label left">{t("characterCreation.visage.thinM")}</div>
					<div className="label right">{t("characterCreation.visage.thickM")}</div>
					<label>{t("characterCreation.visage.cou")}</label>
					<InputRange
						onChange={(event) => {
							setCou(event.target.valueAsNumber);
						}}
						className="--flex"
						max={100}
						min={1}
						defaultV={cou}
                        customStyle={{
                            backgroundImage: 'linear-gradient(90deg, #5e6cb6, #f4f8ff), linear-gradient(rgba(213,225,243,.2), rgba(213,225,243,.2))',
                            backgroundSize: `${(cou - 1) / 99 * 100}% 100%, 100% 100%`,
                            backgroundRepeat: 'no-repeat',
                        }}
					/>
				</div>
			</div>
		</div>
	);
};

export default Visage;

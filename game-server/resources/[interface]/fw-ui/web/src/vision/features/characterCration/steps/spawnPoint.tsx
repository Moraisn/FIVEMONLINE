import { capitalize as capitalizeCategoryTitle } from "@utils/misc";
import React, { useContext, useEffect, useMemo, useState } from "react";

import { canFinalizeCharacter } from "../utils/canFinalizeCharacter";
import Button from "../utils/button";
import CreationContexte from "../creationContexte";
import { fetchNui } from "@/hook";
import { SPAWN_POINTS } from "../staticData";
import { ISpawnPoint, ISpawnpointElement } from "../types";
import MediaCdn from "@/components/mediaCdn/mediaCdn";
import { useT } from "@/i18n";

interface Props {
	spawnPoints?: ISpawnPoint[];
}

const SpawnPoint: React.FC<Props> = ({ spawnPoints }) => {
	const t = useT();
	const { setHideNavigation, data } = useContext(CreationContexte);
	// Utilise les points d'apparition dynamiques (VFW.GameplayConfig.spawnPoints),
	// avec fallback sur SPAWN_POINTS statique si la config n'est pas encore arrivée.
	const effectiveSpawnPoints = useMemo<ISpawnPoint[]>(
		() => (spawnPoints && spawnPoints.length > 0 ? spawnPoints : SPAWN_POINTS),
		[spawnPoints]
	);
	const [spawnPoint, setSpawnPoint] = useState<ISpawnpointElement>(effectiveSpawnPoints[0]?.elements?.[0]);
	useEffect(() => {
		setHideNavigation(true);
	}, []);
	// Keep the creator position and camera until the player confirms the spawn.


	return (
		<>
        <div className="spawnStep">
			<div className="spawnHeader">
				<div className="stepTitle">
                    <MediaCdn path="assets/icons" name="mapPins.svg" props={{ className: "spawnHeadingIcon", width: 25, height: 25 }} />
					{capitalizeCategoryTitle(t("characterCreation.spawn.title").toLocaleLowerCase())}
				</div>
			<p>Choisissez le lieu où commence votre aventure.</p>
            </div>

			<div className="SpawnList">
				{effectiveSpawnPoints.map((_e) => (
					<React.Fragment key={_e.name}>
						<label style={{ padding: 0, marginBottom: 0, marginTop: 16 }}>{_e?.name}</label>
						{_e?.elements?.map(_e => <button type="button" key={_e.id} aria-pressed={spawnPoint?.id === _e?.id} className={"Spawn" + (spawnPoint?.id === _e?.id ? " Selected" : "")} onClick={() => setSpawnPoint(_e)}>
							{_e?.image?.startsWith('http')
								? <img src={_e.image} alt={_e?.name} />
								: <MediaCdn path={"assets/character-creator"} name={_e?.image + '.png'} />
							}
							<div className="Name">{_e?.name}</div>
						</button>
						)}

					</React.Fragment>
				))}
			</div>
			</div>
            <div className="menuNavigationButtons creatorStartActions">

				<Button
					onClick={() => {
						fetchNui("nui:char-creator:spawnpoint", {
							spawnPoint: spawnPoint,
						});
					}}
					className="creatorNext creatorConfirm creatorStart" disabled={!spawnPoint || !canFinalizeCharacter(data)} type="success">
					Commencer à jouer
				</Button>
			</div>


		</>
    );
};

export default SpawnPoint;

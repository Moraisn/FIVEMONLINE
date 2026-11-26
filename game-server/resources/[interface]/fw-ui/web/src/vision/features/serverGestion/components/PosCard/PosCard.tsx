import React from 'react';
import MediaCdn from '@/components/mediaCdn/mediaCdn';
import styles from './PosCard.module.scss';
import { useT } from '@/i18n';

interface Props {
	icon: string;
	label: string;
	pos?: { x: number; y: number; z: number } | null;
	onDefine: () => void;
	onTp?: () => void;
	onDelete?: () => void;
	inline?: boolean;
	iconUrl?: string;
	iconColor?: string;
}

const PosCard: React.FC<Props> = ({ icon, label, pos: rawPos, onDefine, onTp, onDelete, inline = false, iconUrl, iconColor }) => {
	const t = useT();
	const pos = rawPos ?? { x: 0, y: 0, z: 0 };
	const isSet = pos.x !== 0 || pos.y !== 0 || pos.z !== 0;
	return (
		<div className={`${styles.posCard} ${inline ? styles.posCardInline : ''}`}>
			<div className={styles.posCardTop}>
				<div className={`${styles.posCardIcon} ${iconUrl ? styles.posCardIconCustom : ''}`} style={iconColor ? { background: iconColor + '25', borderColor: iconColor + '40' } : undefined}>
					{iconUrl ? <img src={iconUrl} alt="" className={styles.posCardIconImg} /> : <MediaCdn path="assets/icons" name={inline ? "blip.svg" : icon} />}
				</div>
				<div className={styles.posCardLabel}>{label}</div>
				<div className={`${styles.posCardStatus} ${isSet ? styles.posCardSet : ''}`} />
				{onDelete && (
					<button className={styles.posCardBtnDelete} onClick={onDelete}>
						<MediaCdn path="assets/icons" name="cross.svg" />
					</button>
				)}
				{inline && (
					<>
						<div className={styles.posCardCoords}>
							{isSet ? (
								<>
									<span className={styles.posCoord}><span className={styles.posCoordAxis}>x</span><span className={styles.posCoordVal}>{Math.round(pos.x)}</span></span>
									<span className={styles.posCoord}><span className={styles.posCoordAxis}>y</span><span className={styles.posCoordVal}>{Math.round(pos.y)}</span></span>
									<span className={styles.posCoord}><span className={styles.posCoordAxis}>z</span><span className={styles.posCoordVal}>{Math.round(pos.z)}</span></span>
								</>
							) : (
								<span className={styles.posCardNotSet}>{t("serverGestion.components.posCard.notSet")}</span>
							)}
						</div>
						<button className={styles.posCardBtn} onClick={onDefine} title={t("serverGestion.components.posCard.define")}>
							<MediaCdn path="assets/icons" name="blip.svg" />
						</button>
						{isSet && onTp && (
							/* Variante inline : "TP" en toutes lettres plutot que l'icone, qui
							   etait identique a celle du bouton "Definir" juste a cote. Le libelle
							   traduit ("Teleporter") reste en infobulle, trop long pour le carre. */
							<button className={styles.posCardBtnTp} onClick={onTp} title={t("serverGestion.components.posCard.tp")}>
								TP
							</button>
						)}
					</>
				)}
			</div>
			{!inline && (
				<div className={styles.posCardBottom}>
					<div className={styles.posCardCoords}>
						{isSet ? (
							<>
								<span className={styles.posCoord}><span className={styles.posCoordAxis}>x</span><span className={styles.posCoordVal}>{Math.round(pos.x)}</span></span>
								<span className={styles.posCoord}><span className={styles.posCoordAxis}>y</span><span className={styles.posCoordVal}>{Math.round(pos.y)}</span></span>
								<span className={styles.posCoord}><span className={styles.posCoordAxis}>z</span><span className={styles.posCoordVal}>{Math.round(pos.z)}</span></span>
							</>
						) : (
							<span className={styles.posCardNotSet}>{t("serverGestion.components.posCard.notSet")}</span>
						)}
					</div>
					<div className={styles.posCardActions}>
						<button className={styles.posCardBtn} onClick={onDefine}>
							<MediaCdn path="assets/gestion-serveur/crew" name="map.svg" />
							{t("serverGestion.components.posCard.define")}
						</button>
						{isSet && onTp && (
							<button className={styles.posCardBtnTp} onClick={onTp}>
								<MediaCdn path="assets/gestion-serveur/crew" name="map.svg" />
								{t("serverGestion.components.posCard.tp")}
							</button>
						)}
					</div>
				</div>
			)}
		</div>
	);
};

export default PosCard;

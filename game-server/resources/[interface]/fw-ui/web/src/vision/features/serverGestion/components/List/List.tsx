import React from 'react';
import TElement from './types';
import styles from "./List.module.scss";
import { SectionHeader } from '../ListGroup';
import { useT } from '@/i18n';

// Fallback inline (point d'interrogation indigo) — toujours dispo, pas de loop
const ICON_FALLBACK = 'data:image/svg+xml;utf8,' + encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
	'<rect width="64" height="64" rx="8" fill="#1a1d2c"/>' +
	'<text x="32" y="44" text-anchor="middle" font-family="Arial,sans-serif" font-size="36" font-weight="bold" fill="#5e6cb6" opacity="0.6">?</text>' +
	'</svg>'
);

const handleIconError = (e: React.SyntheticEvent<HTMLImageElement>) => {
	const img = e.currentTarget;
	if (img.src !== ICON_FALLBACK) img.src = ICON_FALLBACK;
};

interface MainProps {
	title?: string;
	titleIcon?: string;
	titleIconPath?: string;
	titleCount?: number;
	elements: TElement[];
	first?: TElement;
	last?: TElement;
	maxHeight?: string;
	fallback?: string;
	largeElementIcons?: boolean;
}

interface CircleProps {
	color: string;
	padding: boolean;
}

const Circle: React.FC<CircleProps> = ({ color, padding }) => {
	return (
		<React.Fragment>
			{padding && (
				<div className={styles.circlePadding}>
					<div className={styles.inner} style={{ backgroundColor: color }}></div>
				</div>
			) || (
					<div className={styles.circle} style={{ backgroundColor: color }}></div>
				)}
		</React.Fragment>
	)
}

const Item: React.FC<MainProps> = ({ title, titleIcon, titleIconPath, titleCount, elements, maxHeight, first, last, fallback, largeElementIcons = false }) => {
	const t = useT();
	return (
		<div className={`${styles.list}`}>
			{title && <SectionHeader title={title} icon={titleIcon} iconPath={titleIconPath} count={titleCount} />}
			<div className={styles.items} style={{ maxHeight: maxHeight ? `${maxHeight}` : "auto" }}>
				{first && (
					<div className={`${styles.item}`} onClick={() => first.onClick && first.onClick()}>
						<div className={styles.row}>
							<div className={styles.label}>
								{first.circle && <Circle color={first.circle.backgroundColor} padding={first.circle.padding} />}
								{first.icon && <img className={styles.icon} src={first.icon} alt={first.name} onError={handleIconError} />}
								{first.iconNode && <span className={styles.inlineIcon}>{first.iconNode}</span>}
								{first.input && (
									<input
										type={first.input.type}
										placeholder={first.name}
										onKeyDown={(e: React.KeyboardEvent) => e.key === "Enter" && first.input?.onEnter && first.input.onEnter(e)}
									/>
								) || (
									<span className={styles.itemName}>{first.name}</span>
								)}
							</div>
							{first.endlabel && (
								<div className={styles.endlabel}>
									{first.endlabel.input && (
										<input
											type="number"
											defaultValue={first.endlabel.value}
											max={first.endlabel.max}
											onBlur={first.onBlur}
										/>) || (
											<span>{first.endlabel.value}</span>
										)}
								</div>
							)}
						</div>
					</div>
				)}
				
				{elements.map((e, i) => (
					<div key={i} className={`${styles.item} ${e.selected ? styles.selected : ""}`} onClick={() => e.onClick && e.onClick()}>
						<div className={styles.row}>
							<div className={styles.label}>
								{e.circle && <Circle color={e.circle.backgroundColor} padding={e.circle.padding} />}
								{e.icon && <img className={`${styles.icon} ${largeElementIcons ? styles.largeIcon : ""}`} src={e.icon} alt={e.name} onError={handleIconError} />}
								{e.iconNode && <span className={styles.inlineIcon}>{e.iconNode}</span>}
								<span className={styles.itemName}>{e.name}</span>
								{e.delete && (
									<img
										src={e.delete.icon}
										alt="Delete"
										className={styles.deleteIcon}
										onClick={e.delete.onClick}
									/>
								)}
							</div>
							{e.posEdition && (
								<button
									className={styles.buttonT}
									onClick={(ev) => { ev.stopPropagation(); e.onPosEdit && e.onPosEdit(); }}
								>
									{t("serverGestion.components.list.setCurrentPos")}
									<div className={styles.tooltip}>
										x : {e.value?.x} y: {e.value?.y} z: {e.value?.z}
									</div>
								</button>
							)}
							{e.input && (
								<input
									className={styles.inputt}
									type={e.input.type}
									placeholder={e.name}
									defaultValue={e.input.value}
									onKeyDown={(r: React.KeyboardEvent) => r.key === "Enter" && e.input?.onEnter && e.input.onEnter(r)}
								/>
							)}
							{e.endlabel && (
								<div className={styles.endlabel}>
									{e.endlabel.input && (
										<input
											type="number"
											defaultValue={e.endlabel.value}
											max={e.endlabel.max}
											onBlur={e.onBlur}
											/>) || (
											<span>{e.endlabel.value}</span>
										)}
								</div>
							)}
						</div>
					</div>
				))}

				{elements.length === 0 && fallback && (
					<div className={`${styles.item}`} style={{ pointerEvents: "none" }}>
						<div className={styles.row}>
							<div className={styles.label}>
								<span>{fallback}</span>
							</div>
						</div>
					</div>
				)}

				{last && (
					<div className={`${styles.item}`} onClick={() => last.onClick && last.onClick()}>
						<div className={styles.row}>
							<div className={styles.label}>
								{last.circle && <Circle color={last.circle.backgroundColor} padding={last.circle.padding} />}
								{last.icon && <img className={styles.icon} src={last.icon} alt={last.name} onError={handleIconError} />}
								{last.iconNode && <span className={styles.inlineIcon}>{last.iconNode}</span>}
								{last.input && (
									<input
										type={last.input.type}
										placeholder={last.name}
										onKeyDown={(e: React.KeyboardEvent) => e.key === "Enter" && last.input?.onEnter && last.input.onEnter(e)}
									/>
								) || (
									<span>{last.name}</span>
								)}
							</div>
							{last.endlabel && (
								<div className={styles.endlabel}>
									{last.endlabel.input && (
										<input
											type="number"
											defaultValue={last.endlabel.value}
											max={last.endlabel.max}
											onBlur={last.onBlur}
										/>) || (
											<span>{last.endlabel.value}</span>
										)}
								</div>
							)}
						</div>
					</div>
				)}
			</div>
		</div>
	);
};

export default Item;

import Portrait from "@/components/Portrait";
import React, { useState, useCallback } from "react";
import MediaCdn from "@/components/mediaCdn/mediaCdn";
import { fetchNui } from "@hooks/fetchNui";
import { getCdnUrl2 } from "@utils/misc";
import { getCurrencySymbol } from "@utils/currency";
import { useInventorySettings, HudStatStyle } from "@/store/useInventorySettings";
import WeightTooltip from "./WeightTooltip";
import { useT } from "@/i18n";

export interface IInventoryHudProps {
	hunger: number;
	thirst: number;
	maxWeight: number;
	currentWeight: number;
	playerInfo: {
		charId?: number;
		firstname: string;
		lastname: string;
		mugshot: string;
		money: number;
	};
}

interface StatProps {
	value: number;
	style: HudStatStyle;
	color: string;
	bgImage: string;
	suffix?: string;
	bubbles?: boolean;
}

const HudStat: React.FC<StatProps> = ({ value, style, color, bgImage, suffix = "%", bubbles = true }) => {
	const clamped = Math.max(0, Math.min(100, value));

	if (style === "bar") {
		return (
			<div className="hud-item hud-item-bar" style={{ backgroundImage: `url("${bgImage}")` }}>
				<div className="hud-bar-track">
					<div className="hud-bar-fill" style={{ width: `${clamped}%`, background: color }} />
				</div>
				<p className="hud-percent">{Math.round(clamped)}{suffix}</p>
			</div>
		);
	}

	if (style === "bubble" && bubbles) {
		return (
			<div className="hud-item hud-item-bubble" style={{ backgroundImage: `url("${bgImage}")` }}>
				<div className="hud-bubble-glass">
					<div
						className="hud-bubble-liquid"
						style={{
							height: `${clamped}%`,
							background: `linear-gradient(180deg, ${color}cc 0%, ${color} 100%)`,
						}}
					>
						<div className="hud-bubble-wave" style={{ background: color }} />
						<div className="hud-bubble-wave hud-bubble-wave-2" style={{ background: color }} />
						<span className="hud-bubble-bub hud-bubble-bub-1" />
						<span className="hud-bubble-bub hud-bubble-bub-2" />
						<span className="hud-bubble-bub hud-bubble-bub-3" />
					</div>
				</div>
				<p className="hud-percent">{Math.round(clamped)}{suffix}</p>
			</div>
		);
	}

	// Bubble pour le poids = juste un rond plein de couleur (pas de bulles)
	if (style === "bubble" && !bubbles) {
		return (
			<div className="hud-item hud-item-bubble" style={{ backgroundImage: `url("${bgImage}")` }}>
				<div className="hud-bubble-glass">
					<div
						className="hud-bubble-liquid"
						style={{
							height: `${clamped}%`,
							background: color,
						}}
					/>
				</div>
				<p className="hud-percent">{Math.round(clamped)}{suffix}</p>
			</div>
		);
	}

	// Default : circle
	return (
		<div className="hud-item" style={{ backgroundImage: `url("${bgImage}")` }}>
			<svg height="60" width="60">
				<circle cx="30" cy="30" r="27" fill="transparent" stroke={`${color}33`} strokeWidth="5" />
			</svg>
			<svg height="60" width="60">
				<circle
					cx="30"
					cy="30"
					r="27"
					stroke={color}
					strokeWidth="5.5"
					fill="transparent"
					strokeDasharray={`${2 * Math.PI * 27 * (clamped / 100)}, ${2 * Math.PI * 27}`}
					style={{ transform: "rotate(-90deg)", transformOrigin: "50% 50%" }}
				/>
			</svg>
			<p className="hud-percent">{Math.round(clamped)}{suffix}</p>
		</div>
	);
};

const InventoryHud: React.FC<IInventoryHudProps> = props => {
	const t = useT();
	const { playerInfo } = props;
	const money = playerInfo?.money;
	const formatMoney = money.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");

	const hudStatStyle = useInventorySettings(s => s.hudStatStyle);
	const hudColorWeight = useInventorySettings(s => s.hudColorWeight);
	const hudColorThirst = useInventorySettings(s => s.hudColorThirst);
	const hudColorHunger = useInventorySettings(s => s.hudColorHunger);

	const weightPct = (props.currentWeight / props.maxWeight) * 100;

	const [weightTooltip, setWeightTooltip] = useState<{ x: number; y: number } | null>(null);

	const onWeightEnter = useCallback((e: React.MouseEvent) => {
		setWeightTooltip({ x: e.clientX, y: e.clientY });
	}, []);
	const onWeightMove = useCallback((e: React.MouseEvent) => {
		setWeightTooltip({ x: e.clientX, y: e.clientY });
	}, []);
	const onWeightLeave = useCallback(() => setWeightTooltip(null), []);

	return (
		<>
			<div className="inventory-hud">
				<div className="hud-money">
					<div className="hud-moneyValue">
						<div className="label-moneyValue">
							<MediaCdn path="assets/inventory" name={`moneys.svg`} />
							<p>{t("inventory.hud.money")}</p>
						</div>
						<span>{getCurrencySymbol()} {formatMoney}</span></div>
					<div
						className="hud-give"
						onClick={() => fetchNui('nui:inventory:giveMoney')}
					>
						<MediaCdn path="assets/inventory" props={{ style: { width: "18px", height: "18px" } }} name={`giveMoney.svg`} />
					</div>
				</div>
				<div className="hud-character">
					<Portrait charId={playerInfo?.charId} src={playerInfo?.mugshot} alt={t("inventory.hud.avatarAlt")} />
					<p>{playerInfo?.firstname} {playerInfo?.lastname}</p>
				</div>
				<div className="hud-items">
					<div
						onMouseEnter={onWeightEnter}
						onMouseMove={onWeightMove}
						onMouseLeave={onWeightLeave}
						style={{ display: "contents" }}
					>
						<HudStat
							value={weightPct}
							style={hudStatStyle}
							color={hudColorWeight}
							bgImage={getCdnUrl2("assets/inventory/cdnweight.svg")}
							bubbles={false}
						/>
					</div>
					<HudStat
						value={props.thirst}
						style={hudStatStyle}
						color={hudColorThirst}
						bgImage={getCdnUrl2("assets/inventory/thirst.webp")}
					/>
					<HudStat
						value={props.hunger}
						style={hudStatStyle}
						color={hudColorHunger}
						bgImage={getCdnUrl2("assets/inventory/hunger.webp")}
					/>
				</div>
			</div>
			<WeightTooltip
				pos={weightTooltip}
				current={props.currentWeight}
				max={props.maxWeight}
				color={hudColorWeight}
			/>
		</>
	);
};

export default InventoryHud;

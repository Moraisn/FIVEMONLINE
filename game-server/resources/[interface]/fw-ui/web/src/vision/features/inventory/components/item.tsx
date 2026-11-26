
import React, { useCallback, useEffect, useMemo, useState } from "react";

import { IInventoryItem } from "../types";
import { fetchNui } from "@hooks/fetchNui";
import { formatQuantity } from "../utils";
import { cssUrl, useItemImageSafe } from "@utils/misc";
import { getCurrencyImage } from "@utils/currency";
import { useT } from "@/i18n";

type IItem = IInventoryItem & { dragged?: boolean; selected: boolean; draggedLength?: number | undefined };

const InventoryItem: React.FC<IItem> = React.memo((props: IItem) => {
	const t = useT();
	const [loading, setLoading] = useState(true);
	const [hovered, setHovered] = useState(false);

	const isMoney = props.name === "money";
	const manufacture = props.metadatas?.manufacture;
	const isKeysWithManufacture = props.name === "keys" && !!manufacture;
	const itemNameForLookup = isKeysWithManufacture ? manufacture : props.name;
	const storeUrl = useItemImageSafe(itemNameForLookup, isKeysWithManufacture ? null : props.url);

	const resolvedUrl = useMemo(() => {
		if (isMoney) return getCurrencyImage();
		return storeUrl;
	}, [isMoney, storeUrl]);

	const imageSrc = useMemo(() => cssUrl(resolvedUrl), [resolvedUrl]);

	useEffect(() => {
		const img = new Image();
		img.src = resolvedUrl;
		img.onload = () => setLoading(false);
		img.onerror = () => setLoading(false);
	}, [resolvedUrl]);

	const handleMouseEnter = useCallback(() => setHovered(true), []);
	const handleMouseLeave = useCallback(() => setHovered(false), []);

	const handleDoubleClick = useCallback(() => {
		fetchNui('nui:inventory:use-item', props);
	}, [props]);

	useEffect(() => {
		if (props.dragged) setHovered(false);
	}, [props.dragged]);

	return (
		<div
			data-customization-status={props.metadatas?.customizationStatus as string | undefined}
            className={`inventory-item ${props.premium ? "premium" : ""} ${props.metadatas?.event ? "event-item" : ""} ${props.dragged ? "dragged" : ""} ${props.selected ? "inventory-item-selected" : ""}`}
			onDoubleClick={handleDoubleClick}
			onMouseEnter={handleMouseEnter}
			onMouseLeave={handleMouseLeave}
		>
			{hovered && props.metadatas?.weaponId && (
				<div className="weapon-serial-number">
					{props.metadatas?.weaponId}
				</div>
			)}

			{hovered && props.metadatas?.note && (
				<div className="item-note-tooltip">
					{props.metadatas.note}
				</div>
			)}

			<div className="item-quantity">{formatQuantity(props.count)}</div>
			{loading ? (
				<div className="item-image-loading-spinner" />
			) : (
				<div className={`item-image ${hovered ? "hovered" : ""}`} style={{ backgroundImage: imageSrc }}/>
			)}
			{props.draggedLength ? <div className="item-label">
				{t("inventory.item.draggedCount", props.draggedLength)}
			</div> : <div
				className="item-label"
				style={props.premium ? (props.durability ? { marginTop: "-7.5px", color: props.dragged || hovered || props.selected ? "#fff" : "#ffc826" } : {color: props.dragged || hovered || props.selected ? "#fff" : "#ffc826"}) : props.metadatas?.event ? (props.durability ? { marginTop: "-7.5px", color: props.dragged || hovered || props.selected ? "#fff" : "#21BB4B" } : {color: props.dragged || hovered || props.selected ? "#fff" : "#21BB4B"}) : (props.durability ? { marginTop: "-7.5px" } : {})}>
				{props.metadatas?.renamed || props.label}
			</div>}
			{props.durability ? <div className="item-durability">
				<div style={{ width: `${props.durability}%` }} />
			</div> : null}
		</div>
	);
});

InventoryItem.displayName = "InventoryItem";

export default InventoryItem;

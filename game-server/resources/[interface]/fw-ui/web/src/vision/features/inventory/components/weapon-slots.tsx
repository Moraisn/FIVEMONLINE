import React, { useCallback, useEffect, useState } from "react";
import { DragContainers, IInventoryItem, IInventoryShortcuts } from "../types";
import MediaCdn from "@/components/mediaCdn/mediaCdn";
import { cssUrl, useItemImageSafe } from "@utils/misc";
import { useInventorySettings } from "@/store/useInventorySettings";
import { formatQuantity } from "../utils";
import { useT } from "@/i18n";

const Slot: React.FC<{
	idx: 1 | 2 | 3 | 4 | 5;
	shortcut: IInventoryItem | undefined;
	setDropTo: (zone: DragContainers) => void;
	onItemDragStart: (item: IInventoryItem | undefined, from: DragContainers) => void;
	modern?: boolean;
}> = ({ idx, shortcut, setDropTo, onItemDragStart, modern }) => {
	const zone: DragContainers = `weapon${idx}` as DragContainers;
	const url = useItemImageSafe(shortcut?.name, shortcut?.url);
	const label = shortcut?.metadatas?.renamed || shortcut?.label || shortcut?.name;
	const count = shortcut?.count ?? 0;
	return (
		<div className="slot drop-effect" onMouseEnter={() => setDropTo(zone)} onMouseLeave={() => setDropTo("")}>
			{shortcut && (
				<div
					className="item-image"
					style={{ backgroundImage: cssUrl(url) }}
					onMouseDown={() => onItemDragStart(shortcut, zone)}
				/>
			)}
			<div className="placeholder" onMouseEnter={() => setDropTo(zone)} onMouseLeave={() => setDropTo("")}>{idx}</div>
			{modern && shortcut && count > 1 && (
				<div className="slot-count">{formatQuantity(count)}</div>
			)}
			{modern && shortcut && label && (
				<div className="slot-label">{label}</div>
			)}
		</div>
	);
};

const InventoryWeaponSlots: React.FC<{
	setDropTo: (zone: DragContainers) => void;
	onItemDragStart: (item: IInventoryItem | undefined, from: DragContainers) => void;
	shortcuts: IInventoryShortcuts;
	items: IInventoryItem[];
	initialShow: boolean;
	onShortcutVisibilityChange: (show: boolean) => void;
	healthOpen: boolean;
	settingsOpen: boolean;
	onSelectQuickInventory: () => void;
	onToggleHealth: () => void;
	onToggleSettings: () => void;
}> = props => {
	const t = useT();
	const inventoryStyle = useInventorySettings(s => s.inventoryStyle);
	const isModern = inventoryStyle === "modern";
	const [show, setShow] = useState(props.initialShow);

	useEffect(() => {
		setShow(props.initialShow);
	}, [props.initialShow]);

	const setShortcutVisibility = useCallback((next: boolean) => {
		setShow(next);
		props.onShortcutVisibilityChange(next);
	}, [props.onShortcutVisibilityChange]);

	const quickInventoryActive = !props.healthOpen && !props.settingsOpen;
	const quickInventoryExpanded = quickInventoryActive && show;
	const slotsVisible = (isModern || show) && quickInventoryActive;
	const handleQuickInventoryClick = useCallback(() => {
		if (quickInventoryActive) {
			setShortcutVisibility(!show);
			return;
		}

		props.onSelectQuickInventory();
		if (!show) setShortcutVisibility(true);
	}, [quickInventoryActive, props.onSelectQuickInventory, setShortcutVisibility, show]);

	return (
		<div className={`weapon-container ${isModern ? "is-modern" : ""} ${props.healthOpen ? "health-open" : ""} ${props.settingsOpen ? "settings-open" : ""} ${!isModern && quickInventoryActive && !show ? "shortcuts-hidden" : ""}`}>
			<div className="weapon-toolbar">
				{!isModern && (
					<button
						type="button"
						className={`show-weapons toolbar-entry ${quickInventoryExpanded ? "active" : ""}`}
						onClick={handleQuickInventoryClick}
						aria-expanded={quickInventoryExpanded}
						title={t("inventory.weaponSlots.quickInventory")}
					>
					<MediaCdn path="assets/icons" name="weapon.svg" />
						<span>{t("inventory.weaponSlots.quickInventory")}</span>
					</button>
				)}
				<button
					type="button"
					className={`inventory-utility-button inventory-health-button toolbar-entry ${props.healthOpen ? "active" : ""}`}
					onClick={props.onToggleHealth}
					aria-expanded={props.healthOpen}
					title={t("inventory.health.button")}
				>
					<svg viewBox="0 0 24 24" aria-hidden="true">
						<path d="M12 21s-8-4.9-8-11a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 6.1-8 11-8 11z" />
					</svg>
					<span>{t("inventory.health.button")}</span>
				</button>
				<button
					type="button"
					className={`inventory-utility-button inventory-settings-button toolbar-entry ${props.settingsOpen ? "active" : ""}`}
					onClick={props.onToggleSettings}
					aria-expanded={props.settingsOpen}
					title={t("inventory.settings.configuration")}
				>
					<svg className="inventory-settings-icon" viewBox="0 0 24 24" aria-hidden="true">
						<path d="M14.7 6.3a4.7 4.7 0 0 0-5.9 5.9L3.2 17.8a2 2 0 0 0 0 2.8l.2.2a2 2 0 0 0 2.8 0l5.6-5.6a4.7 4.7 0 0 0 5.9-5.9l-2.8 2.1-2.1-2.1 1.9-3Z" />
					</svg>
					<span>{t("inventory.settings.configuration")}</span>
				</button>
			</div>
			<div
				className={`weapon-slots ${slotsVisible ? "is-visible" : "is-hidden"}`}
				aria-hidden={!slotsVisible}
			>
				<Slot idx={1} shortcut={props.shortcuts[1]} setDropTo={props.setDropTo} onItemDragStart={props.onItemDragStart} modern={isModern} />
				<Slot idx={2} shortcut={props.shortcuts[2]} setDropTo={props.setDropTo} onItemDragStart={props.onItemDragStart} modern={isModern} />
				<Slot idx={3} shortcut={props.shortcuts[3]} setDropTo={props.setDropTo} onItemDragStart={props.onItemDragStart} modern={isModern} />
				<Slot idx={4} shortcut={props.shortcuts[4]} setDropTo={props.setDropTo} onItemDragStart={props.onItemDragStart} modern={isModern} />
				<Slot idx={5} shortcut={props.shortcuts[5]} setDropTo={props.setDropTo} onItemDragStart={props.onItemDragStart} modern={isModern} />
			</div>
		</div>
	);
};

export default InventoryWeaponSlots;

import { fetchNui } from "@hooks/fetchNui";
import { IInventoryItem, ClothesContainersList, ClothesContainers, DragContainers, WeaponsContainersList, WeaponsContainers } from "./types";

export const useItem = (item: IInventoryItem, quantity: number) => fetchNui("nui:inventory:use-item", { item, quantity });

export const putClothe = (item: IInventoryItem) => {
	if (ClothesContainersList.includes(item.name as ClothesContainers)) {
		fetchNui("nui:inventory:put-clothe", { item });
	}
};

// Helper function to extract weapon bind number
const extractWeaponBind = (container: string): number => {
	return parseInt(container.replace("weapon", ""), 10);
};

// Main function to determine the drop action based on context
export const getDropAction = (
	from: DragContainers,
	to: DragContainers,
	item: IInventoryItem,
	selected: IInventoryItem | IInventoryItem[] | undefined,
	selectedQuantity: number | undefined,
	inventoryViewCategory?: string,
): (() => void) | undefined => {
	if (selectedQuantity === 0) selectedQuantity = undefined;

	const isMultiSelect = Array.isArray(selected) && selected.length > 1;

	// Throw item from inventory
	if (to === "throw" && from === "inventory") {
		return () => fetchNui("nui:inventory:throw-item", { item: selected ? selected : item, quantity: selectedQuantity });
	}

	// Move item in inventory
	if (to.includes('inventory-grid') && from === "inventory") {
		if (isMultiSelect) return;
		const [_, x, y] = to.split('=');
		if (Number(x) == item?.position?.x && Number(y) == item?.position?.y) return;
		return () => fetchNui("nui:inventory:move-item", {
			item, newPosition: { x, y, }, quantity: selectedQuantity
		});
	}

	// Move item in target
	if (to.includes('target-grid') && from === "target") {
		if (isMultiSelect) return;
		const [_, x, y] = to.split('=');
		if (Number(x) == item?.position?.x && Number(y) == item?.position?.y) return;
		return () => fetchNui("nui:inventory:move-item-in-target", {
			item, newPosition: { x, y, }, quantity: selectedQuantity
		});
	}

	// Give item from inventory
	if (to === "give" && from === "inventory") {
		return () => fetchNui("nui:inventory:give", { item: selected ? selected : item, quantity: selectedQuantity });
	}

	// Bind weapon
	if (from === "inventory" && WeaponsContainersList.includes(to as WeaponsContainers)) {
		const bind = extractWeaponBind(to);
		return () => fetchNui("nui:inventory:bind-weapon", { item, bind });
	}

	// Unbind weapon
	if (WeaponsContainersList.includes(from as WeaponsContainers)) {
		const bind = extractWeaponBind(from);
		return () => fetchNui("nui:inventory:unbind-weapon", { item, bind });
	}

	// Take item from target
	if ((to === 'inventory' || to.includes('inventory-grid')) && from === "target") {
		const [, x, y] = to.split('=');
		const sameCategory = !inventoryViewCategory || inventoryViewCategory === item.type;
		const honorPosition = !isMultiSelect && sameCategory && x !== undefined && y !== undefined;
		const newPosition = honorPosition ? { x, y } : undefined;
		return () => fetchNui("nui:inventory:trade", {
			source: "target",
			item: selected ? selected : item,
			quantity: selectedQuantity,
			newPosition,
		});
	}

	// Put item to target
	if ((to === 'target' || to.includes('target-grid')) && from === "inventory") {
		const [, x, y] = to.split('=');
		const honorPosition = !isMultiSelect && x !== undefined && y !== undefined;
		const newPosition = honorPosition ? { x, y } : undefined;
		return () => fetchNui("nui:inventory:trade", {
			source: "inventory",
			item: selected ? selected : item,
			quantity: selectedQuantity,
			newPosition,
		});
	}

	return undefined; // Explicit return for undefined cases
};

export function formatQuantity(amount: number | undefined) {
	if (!amount) return '';

	amount = Math.floor(amount);

	if (amount >= 1_000_000) {
		const formatted = Math.floor(amount / 10_000) / 100;
		return (formatted % 1 === 0 ? formatted.toFixed(0) : formatted.toFixed(2)) + "M";
	}

	if (amount >= 1000) {
		const formatted = Math.floor(amount / 10) / 100;
		return (formatted % 1 === 0 ? formatted.toFixed(0) : formatted.toFixed(2)) + "k";
	}

	return amount.toString();
}

import React, { useMemo } from "react";
import { IItemGridProps } from "../types";
import InventoryItem from "./item";

const InventoryItemGrid: React.FC<IItemGridProps> = props => {

	const itemGrid = useMemo(() => {
		const items = [];
		const ys = props.items.map(e => e?.position?.y).filter((v): v is number => typeof v === 'number');
		const highestItemY = ys.length ? Math.max(...ys) : undefined;
		// Si maxSlots défini : grid fixe à ceil(maxSlots / 4) lignes (4 colonnes par ligne).
		// Sinon : comportement existant (dynamique min 5 lignes).
		const rowAmount = props.compact
			? Math.max(Math.ceil(props.items.length / 4), 5)
			: props.maxSlots && props.maxSlots > 0
			? Math.ceil(props.maxSlots / 4)
			: Math.max((highestItemY ?? 0) + 2, 5);
		const totalCells = props.maxSlots && props.maxSlots > 0 ? props.maxSlots : rowAmount * 4;
		let cellsRendered = 0;
		for (let y = 0; y <= rowAmount - 1; y++) {
			for (let x = 0; x <= 3; x++) {
				if (cellsRendered >= totalCells) break;
				cellsRendered++;
				let existingItem = props.compact
					? props.items[y * 4 + x]
					: props.items.find(e => (e.position?.x === x) && (e.position?.y === y))
				if (existingItem) {
					items.push(<div
						data-droptarget={`${props.containerName}-grid=${x}=${y}`}
						onMouseEnter={() => props.setDropTo?.(`${props.containerName}-grid=${x}=${y}`)}
						onMouseLeave={() => props.setDropTo?.("")}
						className="item-container"
						key={`item-${x}-${y}`}
						onClick={() => props.onItemClick?.(existingItem)}
						onMouseDown={(ev) => ev.button === 0 && props.onItemDragStart?.(existingItem)}
						onContextMenu={() => props.onItemRightClick?.(existingItem)}>
						<InventoryItem
							{...existingItem}
							dragged={(props.selectedItems && props.selectedItems.includes(existingItem) && !!props.draggedItem) || props.draggedItem === existingItem}
							selected={
								(!!props.allSelected ||
									props.selectedItem === existingItem ||
									(props.selectedItems && props.selectedItems.includes(existingItem))) ?? false
							}
						/>
					</div>)
				} else {
					items.push(<div className={`item-container disable-hover ${props.draggedItem ? "dragging" : ""}`} key={`placeholder-${x}-${y}`} data-droptarget={`${props.containerName}-grid=${x}=${y}`}
						onMouseEnter={() => props.setDropTo?.(`${props.containerName}-grid=${x}=${y}`)}
						onMouseLeave={() => props.setDropTo?.("")}></div>)
				}
			}
		}
		return items
	}, [props])

	return (
		<div className="grid-container" data-droptarget={props.containerName}
			onMouseEnter={() => props.setDropTo?.(props.containerName)}
			onMouseLeave={() => props.setDropTo?.("")}
		>
			<div className="inventory-grid">{itemGrid}</div>
		</div>
	);
};

export default InventoryItemGrid;

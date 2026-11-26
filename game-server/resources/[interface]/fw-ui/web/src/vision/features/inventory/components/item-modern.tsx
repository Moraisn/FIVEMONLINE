import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IItemGridProps, IInventoryItem } from "../types";
import ItemContextMenu from "./item-context-menu";
import ItemHoverPreview from "./item-hover-preview";
import { formatQuantity } from "../utils";
import { cssUrl, useItemImageSafe } from "@utils/misc";
import { fetchNui } from "@hooks/fetchNui";

/**
 * Style "2" — grille 4 colonnes type ox_inventory : items à leur position
 * réelle (x, y) comme la grille classique, juste avec un look minimaliste
 * compact (cases plus petites, count + weight en coin, label en pied).
 */
const COLS = 4;
const MIN_VISIBLE_ROWS = 7;
const HOVER_DELAY = 350;

const SlotInner: React.FC<{ item: IInventoryItem }> = ({ item }) => {
    const url = useItemImageSafe(item.name, item.url);
    const label = item.metadatas?.renamed || item.label || item.name || "";
    const count = item.count ?? 1;
    const weight = ((item.weight ?? 0) * count).toFixed(2);
    const durability = typeof item.durability === "number"
        ? Math.max(0, Math.min(100, item.durability))
        : null;
    const ammo = item.metadatas?.ammo;
    const note = item.metadatas?.note;

    return (
        <>
            <div className="inv-modern-slot-weight">{weight} kg</div>
            {count > 0 && <div className="inv-modern-slot-count">×{formatQuantity(count)}</div>}
            <div
                className="inv-modern-slot-image"
                style={url ? { backgroundImage: cssUrl(url) } : undefined}
            />
            <div className="inv-modern-slot-info">
                <div className="inv-modern-slot-label">{label}</div>
                <div className="inv-modern-slot-meta">
                    {ammo !== undefined && <span className="inv-modern-slot-ammo">{ammo}</span>}
                    {note && <span className="inv-modern-slot-note" title={note}>📝</span>}
                </div>
            </div>
            {durability !== null && (
                <div className="inv-modern-slot-durability">
                    <div
                        className="inv-modern-slot-durability-fill"
                        style={{ width: `${durability}%` }}
                    />
                </div>
            )}
        </>
    );
};

const InventoryItemModern: React.FC<IItemGridProps> = (props) => {
    const [ctxItem, setCtxItem] = useState<IInventoryItem | null>(null);
    const [ctxPos, setCtxPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
    const [hoverItem, setHoverItem] = useState<IInventoryItem | null>(null);
    const [hoverAnchor, setHoverAnchor] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
    const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => () => {
        if (hoverTimer.current) clearTimeout(hoverTimer.current);
    }, []);

    useEffect(() => {
        if (props.draggedItem || ctxItem) {
            if (hoverTimer.current) clearTimeout(hoverTimer.current);
            setHoverItem(null);
        }
    }, [props.draggedItem, ctxItem]);

    const rowCount = useMemo(() => {
        if (props.compact) return Math.max(Math.ceil(props.items.length / COLS), MIN_VISIBLE_ROWS);
        if (props.maxSlots && props.maxSlots > 0) return Math.ceil(props.maxSlots / COLS);
        const ys = props.items.map(e => e?.position?.y).filter((v): v is number => typeof v === "number");
        const highestItemY = ys.length ? Math.max(...ys) : -1;
        return Math.max(highestItemY + 2, MIN_VISIBLE_ROWS);
    }, [props.items, props.maxSlots]);

    const isSelected = useCallback((item: IInventoryItem): boolean => {
        if (props.allSelected) return true;
        if (Array.isArray(props.selectedItems) && props.selectedItems.some(s => s.id === item.id)) return true;
        if (Array.isArray(props.selectedItem)) return props.selectedItem.some(s => s.id === item.id);
        return props.selectedItem === item;
    }, [props.allSelected, props.selectedItem, props.selectedItems]);

    const isDragged = useCallback((item: IInventoryItem): boolean => {
        return props.draggedItem === item
            || (Array.isArray(props.selectedItems) && props.selectedItems.includes(item) && !!props.draggedItem);
    }, [props.draggedItem, props.selectedItems]);

    const handleContextMenu = useCallback((ev: React.MouseEvent, item: IInventoryItem) => {
        ev.preventDefault();
        ev.stopPropagation();
        props.onItemRightClick?.(item);
        setCtxPos({ x: ev.clientX, y: ev.clientY });
        setCtxItem(item);
    }, [props]);

    const handleDoubleClick = useCallback((item: IInventoryItem) => {
        fetchNui('nui:inventory:use-item', item);
    }, []);

    const closeCtx = useCallback(() => setCtxItem(null), []);

    const handleHoverEnter = useCallback((ev: React.MouseEvent, item: IInventoryItem) => {
        if (hoverTimer.current) clearTimeout(hoverTimer.current);
        const x = ev.clientX;
        const y = ev.clientY;
        setHoverAnchor({ x, y });
        hoverTimer.current = setTimeout(() => {
            setHoverItem(item);
        }, HOVER_DELAY);
    }, []);

    const handleHoverMove = useCallback((ev: React.MouseEvent) => {
        setHoverAnchor({ x: ev.clientX, y: ev.clientY });
    }, []);

    const handleHoverLeave = useCallback(() => {
        if (hoverTimer.current) clearTimeout(hoverTimer.current);
        setHoverItem(null);
    }, []);

    const cells: React.ReactNode[] = [];
    const totalCellsCap = props.maxSlots && props.maxSlots > 0 ? props.maxSlots : rowCount * COLS;
    let cellsRendered = 0;
    for (let y = 0; y <= rowCount - 1; y++) {
        for (let x = 0; x <= COLS - 1; x++) {
            if (cellsRendered >= totalCellsCap) break;
            cellsRendered++;
            const item = props.compact
                ? props.items[y * COLS + x]
                : props.items.find(e => e.position?.x === x && e.position?.y === y);
            const cellDrop = `${props.containerName}-grid=${x}=${y}`;
            if (!item) {
                cells.push(
                    <div
                        key={`me-${x}-${y}`}
                        className={`inv-modern-slot is-empty ${props.draggedItem ? "is-dragging" : ""}`}
                        data-droptarget={cellDrop}
                        onMouseEnter={() => props.setDropTo?.(cellDrop)}
                        onMouseLeave={() => props.setDropTo?.("")}
                    />
                );
                continue;
            }
            const selected = isSelected(item);
            const dragged = isDragged(item);
            cells.push(
                <div
                    key={`mi-${x}-${y}`}
                    className={`inv-modern-slot ${selected ? "is-selected" : ""} ${dragged ? "is-dragged" : ""} ${item.premium ? "is-premium" : ""} ${item.metadatas?.event ? "is-event" : ""} ${item.type === "weapons" || item.metadatas?.weaponId ? "is-weapon" : ""}`}
                    data-droptarget={cellDrop}
                    onMouseEnter={(ev) => { props.setDropTo?.(cellDrop); handleHoverEnter(ev, item); }}
                    onMouseMove={handleHoverMove}
                    onMouseLeave={() => { props.setDropTo?.(""); handleHoverLeave(); }}
                    onClick={() => props.onItemClick?.(item)}
                    onDoubleClick={() => handleDoubleClick(item)}
                    onMouseDown={(ev) => ev.button === 0 && props.onItemDragStart?.(item)}
                    onContextMenu={(ev) => handleContextMenu(ev, item)}
                >
                    <SlotInner item={item} />
                </div>
            );
        }
    }

    return (
        <div
            className="inv-modern-wrap"
            data-droptarget={props.containerName}
            onMouseEnter={() => props.setDropTo?.(props.containerName)}
            onMouseLeave={() => props.setDropTo?.("")}
        >
            <div className="inv-modern-grid">{cells}</div>

            {ctxItem && props.onOpenNote && (
                <ItemContextMenu
                    item={ctxItem}
                    x={ctxPos.x}
                    y={ctxPos.y}
                    onClose={closeCtx}
                    onOpenNote={props.onOpenNote}
                    onQuantityChange={props.onQuantityChange}
                />
            )}

            {hoverItem && !ctxItem && !props.draggedItem && (
                <ItemHoverPreview item={hoverItem} anchor={hoverAnchor} />
            )}
        </div>
    );
};

export default InventoryItemModern;

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ReactDOM from "react-dom";
import { IInventoryItem } from "../types";
import { fetchNui } from "@hooks/fetchNui";
import { useInventorySettings, buildThemeCssVars, buildStyle2CssVars } from "@/store/useInventorySettings";
import { useT } from "@/i18n";

interface Props {
    item: IInventoryItem;
    x: number;
    y: number;
    onClose: () => void;
    onOpenNote: (item: IInventoryItem) => void;
    onQuantityChange?: (q: number) => void;
}

const MENU_W = 240;
const MENU_H_EST = 360;

const ItemContextMenu: React.FC<Props> = ({ item, x, y, onClose, onOpenNote, onQuantityChange }) => {
    const t = useT();
    const ref = useRef<HTMLDivElement | null>(null);
    const [quantity, setQuantityState] = useState<number>(item.count ?? 1);
    const setQuantity = useCallback((q: number) => {
        setQuantityState(q);
        onQuantityChange?.(q);
    }, [onQuantityChange]);
    const [renameValue, setRenameValue] = useState<string>(item.metadatas?.renamed ?? "");
    const [activeInline, setActiveInline] = useState<"none" | "rename" | "quantity" | "note">("none");

    const theme = useInventorySettings(s => s.theme);
    const style2 = useInventorySettings(s => s.style2);
    const inventoryStyle = useInventorySettings(s => s.inventoryStyle);
    const themeVars = useMemo(() => ({
        ...buildThemeCssVars(theme),
        ...(inventoryStyle === "modern" ? buildStyle2CssVars(style2) : {}),
    }), [theme, style2, inventoryStyle]);

    const clamped = useMemo(() => {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const cx = Math.min(Math.max(x, 8), vw - MENU_W - 8);
        const cy = Math.min(Math.max(y, 8), vh - MENU_H_EST - 8);
        return { x: cx, y: cy };
    }, [x, y]);

    useEffect(() => {
        const onDocMouseDown = (ev: MouseEvent) => {
            if (!ref.current) return;
            if (ref.current.contains(ev.target as Node)) return;
            onClose();
        };
        const onKey = (ev: KeyboardEvent) => {
            if (ev.key === "Escape") {
                ev.preventDefault();
                onClose();
            }
        };
        window.addEventListener("mousedown", onDocMouseDown);
        window.addEventListener("keydown", onKey);
        return () => {
            window.removeEventListener("mousedown", onDocMouseDown);
            window.removeEventListener("keydown", onKey);
        };
    }, [onClose]);

    useEffect(() => {
        return () => {
            fetchNui("nui:inventory:unfocus");
        };
    }, []);

    const close = useCallback(() => onClose(), [onClose]);

    const handleUse = useCallback(() => {
        fetchNui("nui:inventory:use-item", item);
        close();
    }, [item, close]);

    const handleThrow = useCallback(() => {
        fetchNui("nui:inventory:throw-item", { item, quantity: Math.max(1, quantity) });
        close();
    }, [item, quantity, close]);

    const handleGive = useCallback(() => {
        fetchNui("nui:inventory:give", { item, quantity: Math.max(1, quantity) });
        close();
    }, [item, quantity, close]);

    const submitRename = useCallback(() => {
        const name = renameValue.trim();
        fetchNui("nui:inventory:rename", { item, name });
        fetchNui("nui:inventory:unfocus");
        close();
    }, [item, renameValue, close]);

    const handleNote = useCallback(() => {
        onOpenNote(item);
        close();
    }, [item, onOpenNote, close]);

    const label = item.metadatas?.renamed || item.label || item.name || "Item";
    const count = item.count ?? 1;

    return ReactDOM.createPortal(
        <div
            ref={ref}
            className="inv-ctx-menu"
            style={{ left: clamped.x, top: clamped.y, ...themeVars }}
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
        >
            <div className="inv-ctx-header">
                <div className="inv-ctx-thumb">
                    {item.url ? (
                        <img src={item.url} alt={label} draggable={false} />
                    ) : (
                        <span>{label.slice(0, 1).toUpperCase()}</span>
                    )}
                    {count > 1 && <span className="inv-ctx-thumb-count">×{count}</span>}
                </div>
                <div className="inv-ctx-header-text">
                    <div className="inv-ctx-title">{label}</div>
                    <div className="inv-ctx-sub">{item.type ?? item.name}</div>
                </div>
            </div>

            <div className="inv-ctx-divider" />

            <button className="inv-ctx-row" onClick={handleUse}>
                <span className="inv-ctx-icon">▶</span>
                <span className="inv-ctx-label">{t("inventory.actions.use")}</span>
                <span className="inv-ctx-shortcut">{t("inventory.contextMenu.doubleClick")}</span>
            </button>

            <button className="inv-ctx-row" onClick={handleGive}>
                <span className="inv-ctx-icon">↗</span>
                <span className="inv-ctx-label">{t("inventory.actions.give")}</span>
                <span className="inv-ctx-shortcut">×{quantity}</span>
            </button>

            <div className={`inv-ctx-row inv-ctx-row-input ${activeInline === "rename" ? "is-open" : ""}`}>
                <button
                    className="inv-ctx-row-trigger"
                    onClick={() => {
                        setActiveInline(a => {
                            const next = a === "rename" ? "none" : "rename";
                            if (next === "none") fetchNui("nui:inventory:unfocus");
                            return next;
                        });
                    }}
                >
                    <span className="inv-ctx-icon">✎</span>
                    <span className="inv-ctx-label">{t("inventory.actions.rename")}</span>
                    <span className="inv-ctx-chevron">{activeInline === "rename" ? "▾" : "▸"}</span>
                </button>
                {activeInline === "rename" && (
                    <div className="inv-ctx-inline">
                        <input
                            type="text"
                            autoFocus
                            placeholder={t("inventory.contextMenu.newName")}
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.currentTarget.value)}
                            onFocus={(e) => { e.currentTarget.select(); fetchNui("nui:inventory:focus"); }}
                            onBlur={() => fetchNui("nui:inventory:unfocus")}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") { e.preventDefault(); submitRename(); }
                                if (e.key === "Escape") { e.preventDefault(); setActiveInline("none"); fetchNui("nui:inventory:unfocus"); }
                            }}
                        />
                        <button className="inv-ctx-inline-apply" onClick={submitRename}>{t("inventory.contextMenu.ok")}</button>
                    </div>
                )}
            </div>

            <div className={`inv-ctx-row inv-ctx-row-input ${activeInline === "note" ? "is-open" : ""}`}>
                <button
                    className="inv-ctx-row-trigger"
                    onClick={() => {
                        if (item.metadatas?.note) {
                            setActiveInline(a => a === "note" ? "none" : "note");
                        } else {
                            handleNote();
                        }
                    }}
                >
                    <span className="inv-ctx-icon">✦</span>
                    <span className="inv-ctx-label">{item.metadatas?.note ? t("inventory.contextMenu.note") : t("inventory.contextMenu.addNote")}</span>
                    {item.metadatas?.note && <span className="inv-ctx-dot" title={t("inventory.contextMenu.notePresent")} />}
                    {item.metadatas?.note && (
                        <span className="inv-ctx-chevron">{activeInline === "note" ? "▾" : "▸"}</span>
                    )}
                </button>
                {activeInline === "note" && item.metadatas?.note && (
                    <div className="inv-ctx-note-view">
                        <div className="inv-ctx-note-body">{item.metadatas.note}</div>
                        <div className="inv-ctx-note-actions">
                            <button
                                className="inv-ctx-note-edit"
                                onClick={handleNote}
                            >
                                {t("common.edit")}
                            </button>
                        </div>
                    </div>
                )}
            </div>

            <div className={`inv-ctx-row inv-ctx-row-input ${activeInline === "quantity" ? "is-open" : ""}`}>
                <button
                    className="inv-ctx-row-trigger"
                    onClick={() => {
                        setActiveInline(a => {
                            const next = a === "quantity" ? "none" : "quantity";
                            if (next === "none") fetchNui("nui:inventory:unfocus");
                            return next;
                        });
                    }}
                >
                    <span className="inv-ctx-icon">#</span>
                    <span className="inv-ctx-label">{t("inventory.actions.quantity")}</span>
                    <span className="inv-ctx-quantity-badge">{quantity}</span>
                    <span className="inv-ctx-chevron">{activeInline === "quantity" ? "▾" : "▸"}</span>
                </button>
                {activeInline === "quantity" && (
                    <div className="inv-ctx-inline">
                        <input
                            type="number"
                            min={1}
                            max={count}
                            step={1}
                            autoFocus
                            value={quantity}
                            onChange={(e) => {
                                const v = Math.max(1, Math.min(count, Math.round(Number(String(e.currentTarget.value).replace(',', '.')) || 1)));
                                setQuantity(v);
                            }}
                            onFocus={(e) => { e.currentTarget.select(); fetchNui("nui:inventory:focus"); }}
                            onBlur={() => fetchNui("nui:inventory:unfocus")}
                            onKeyDown={(e) => {
                                if (['e', 'E', '+', '-'].includes(e.key)) { e.preventDefault(); return; }
                                if (e.key === "Enter") { e.preventDefault(); setActiveInline("none"); fetchNui("nui:inventory:unfocus"); }
                                if (e.key === "Escape") { e.preventDefault(); setActiveInline("none"); fetchNui("nui:inventory:unfocus"); }
                            }}
                        />
                        <button className="inv-ctx-inline-apply" onClick={() => setQuantity(count)}>{t("inventory.contextMenu.max")}</button>
                    </div>
                )}
            </div>

            <div className="inv-ctx-divider" />

            <button className="inv-ctx-row inv-ctx-row-danger" onClick={handleThrow}>
                <span className="inv-ctx-icon">✕</span>
                <span className="inv-ctx-label">{t("inventory.actions.throw")}</span>
                <span className="inv-ctx-shortcut">×{quantity}</span>
            </button>
        </div>,
        document.body
    );
};

export default ItemContextMenu;

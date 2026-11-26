import React, { useEffect, useMemo, useState } from "react";
import ReactDOM from "react-dom";
import { IInventoryItem } from "../types";
import { useItemImageSafe } from "@utils/misc";
import { useInventorySettings, buildThemeCssVars, buildStyle2CssVars } from "@/store/useInventorySettings";
import { useT } from "@/i18n";

interface Props {
    item: IInventoryItem;
    anchor: { x: number; y: number };
}

const PREVIEW_W = 260;
const PREVIEW_H_EST = 240;
const OFFSET = 14;

const ItemHoverPreview: React.FC<Props> = ({ item, anchor }) => {
    const t = useT();
    const [pos, setPos] = useState<{ x: number; y: number; flipped: boolean }>({
        x: anchor.x + OFFSET,
        y: anchor.y + OFFSET,
        flipped: false,
    });

    useEffect(() => {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        let x = anchor.x + OFFSET;
        let y = anchor.y + OFFSET;
        let flipped = false;
        if (x + PREVIEW_W + 8 > vw) {
            x = anchor.x - PREVIEW_W - OFFSET;
            flipped = true;
        }
        if (y + PREVIEW_H_EST + 8 > vh) {
            y = vh - PREVIEW_H_EST - 8;
        }
        if (x < 8) x = 8;
        if (y < 8) y = 8;
        setPos({ x, y, flipped });
    }, [anchor.x, anchor.y]);

    const url = useItemImageSafe(item.name, item.url);
    const label = item.metadatas?.renamed || item.label || item.name;
    const realLabel = item.metadatas?.renamed ? (item.label || item.name) : null;
    const count = item.count ?? 1;
    const weightUnit = item.weight ?? 0;
    const weightTotal = (weightUnit * count).toFixed(2);
    const durability = typeof item.durability === "number"
        ? Math.max(0, Math.min(100, item.durability))
        : null;
    const isWeapon = !!item.metadatas?.weaponId || (item.type === "weapons");
    const ammo = item.metadatas?.ammo;
    const note = item.metadatas?.note;
    const weaponId = item.metadatas?.weaponId;

    const durabilityColor = useMemo(() => {
        if (durability === null) return "";
        if (durability >= 70) return "linear-gradient(90deg, #2ecc71, #27ae60)";
        if (durability >= 35) return "linear-gradient(90deg, #f39c12, #e67e22)";
        return "linear-gradient(90deg, #e74c3c, #c0392b)";
    }, [durability]);

    const theme = useInventorySettings(s => s.theme);
    const style2 = useInventorySettings(s => s.style2);
    const inventoryStyle = useInventorySettings(s => s.inventoryStyle);
    const themeVars = useMemo(() => ({
        ...buildThemeCssVars(theme),
        ...(inventoryStyle === "modern" ? buildStyle2CssVars(style2) : {}),
    }), [theme, style2, inventoryStyle]);

    return ReactDOM.createPortal(
        <div
            className={`inv-hover-preview ${pos.flipped ? "is-flipped" : ""} ${item.premium ? "is-premium" : ""} ${isWeapon ? "is-weapon" : ""}`}
            style={{ left: pos.x, top: pos.y, ...themeVars }}
        >
            <div className="inv-hover-header">
                <div className="inv-hover-thumb">
                    <img src={url} alt={label} draggable={false} />
                    {item.premium && <span className="inv-hover-thumb-star">★</span>}
                </div>
                <div className="inv-hover-titles">
                    <div className="inv-hover-title">{label}</div>
                    {realLabel && <div className="inv-hover-real-label">({realLabel})</div>}
                    {item.type && <div className="inv-hover-type">{item.type}</div>}
                </div>
            </div>

            <div className="inv-hover-divider" />

            <div className="inv-hover-stats">
                <div className="inv-hover-stat">
                    <span className="inv-hover-stat-label">{t("inventory.hoverPreview.quantity")}</span>
                    <span className="inv-hover-stat-value">×{count}</span>
                </div>
                <div className="inv-hover-stat">
                    <span className="inv-hover-stat-label">{t("inventory.hoverPreview.weight")}</span>
                    <span className="inv-hover-stat-value">{weightTotal} kg</span>
                </div>
                {weightUnit > 0 && count > 1 && (
                    <div className="inv-hover-stat">
                        <span className="inv-hover-stat-label">{t("inventory.hoverPreview.unit")}</span>
                        <span className="inv-hover-stat-value">{weightUnit.toFixed(2)} kg</span>
                    </div>
                )}
            </div>

            {isWeapon && (weaponId || ammo !== undefined) && (
                <>
                    <div className="inv-hover-divider" />
                    <div className="inv-hover-weapon">
                        {weaponId && (
                            <div className="inv-hover-weapon-row">
                                <span className="inv-hover-stat-label">{t("inventory.hoverPreview.serial")}</span>
                                <span className="inv-hover-weapon-serial">{weaponId}</span>
                            </div>
                        )}
                        {ammo !== undefined && (
                            <div className="inv-hover-weapon-row">
                                <span className="inv-hover-stat-label">{t("inventory.hoverPreview.ammo")}</span>
                                <span className="inv-hover-stat-value">{ammo}</span>
                            </div>
                        )}
                    </div>
                </>
            )}

            {durability !== null && (
                <>
                    <div className="inv-hover-divider" />
                    <div className="inv-hover-durability">
                        <div className="inv-hover-dur-head">
                            <span className="inv-hover-stat-label">{t("inventory.hoverPreview.durability")}</span>
                            <span className="inv-hover-stat-value">{Math.round(durability)}%</span>
                        </div>
                        <div className="inv-hover-dur-track">
                            <div
                                className="inv-hover-dur-fill"
                                style={{ width: `${durability}%`, background: durabilityColor }}
                            />
                        </div>
                    </div>
                </>
            )}

            {note && (
                <>
                    <div className="inv-hover-divider" />
                    <div className="inv-hover-note">
                        <div className="inv-hover-note-head">📝 {t("inventory.hoverPreview.note")}</div>
                        <div className="inv-hover-note-body">{note}</div>
                    </div>
                </>
            )}

            <div className="inv-hover-divider" />
            <div className="inv-hover-hints">
                <span><kbd>2×</kbd> {t("inventory.hoverPreview.use")}</span>
                <span><kbd>RMB</kbd> {t("inventory.hoverPreview.actions")}</span>
            </div>
        </div>,
        document.body
    );
};

export default ItemHoverPreview;

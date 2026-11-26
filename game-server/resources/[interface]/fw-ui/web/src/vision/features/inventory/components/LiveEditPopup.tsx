import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useInventorySettings, CustomCssComponent, CUSTOM_CSS_COMPONENT_LABELS } from "@/store/useInventorySettings";
import { useT } from "@/i18n";

interface Props {
    onDone: () => void;
}

// Ordre IMPORTANT : du plus spécifique au plus général. closest() retourne le premier ancêtre
// matchant le sélecteur, mais on itère en ordre — donc si "panel" est testé avant "header",
// un clic sur le header matche aussi "panel" (le header est descendant du panel) → mauvaise
// catégorie sélectionnée. Mettre les composants imbriqués avant leurs conteneurs.
const COMPONENT_SELECTORS: [CustomCssComponent, string][] = [
    ["item", ".inventory-item"],
    ["cell", ".inventory-item:not([data-occupied])"],
    ["header", ".category-navigation .navigation.active, .inventory-target-header"],
    ["money", ".hud-money"],
    ["weight", ".inventory-weight, .weight-bar"],
    ["shortcut", ".weapon-slots, .weapon-slots > *"],
    ["hud", ".inventory-hud"],
    // panel = le container visible qui contient header + grille + actions (.inventory-main-container)
    ["panel", ".inventory-main-container"],
];

const parseCss = (css: string): Record<string, string> => {
    const out: Record<string, string> = {};
    if (!css) return out;
    css.split(";").forEach(decl => {
        const idx = decl.indexOf(":");
        if (idx <= 0) return;
        const prop = decl.slice(0, idx).trim().toLowerCase();
        const val = decl.slice(idx + 1).trim();
        if (prop && val) out[prop] = val;
    });
    return out;
};

const composeCss = (parts: Record<string, string>): string => {
    const entries = Object.entries(parts).filter(([, v]) => v && v.trim());
    if (entries.length === 0) return "";
    return entries.map(([k, v]) => `${k}: ${v}`).join("; ") + ";";
};

interface PopupState {
    component: CustomCssComponent;
    anchorX: number;
    anchorY: number;
}

const LiveEditPopup: React.FC<Props> = ({ onDone }) => {
    const t = useT();
    const { customCss, setCustomCss } = useInventorySettings();
    const [popup, setPopup] = useState<PopupState | null>(null);
    const [hovered, setHovered] = useState<{ component: CustomCssComponent; rect: DOMRect } | null>(null);
    const [advancedCss, setAdvancedCss] = useState("");

    useEffect(() => {
        if (popup) return;
        const onMouseMove = (e: MouseEvent) => {
            const target = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
            if (!target) { setHovered(null); return; }
            for (const [compRaw, selector] of COMPONENT_SELECTORS) {
                const matched = target.closest(selector);
                if (matched) {
                    const rect = (matched as HTMLElement).getBoundingClientRect();
                    setHovered({ component: compRaw as CustomCssComponent, rect });
                    return;
                }
            }
            setHovered(null);
        };
        document.addEventListener("mousemove", onMouseMove);
        return () => document.removeEventListener("mousemove", onMouseMove);
    }, [popup]);

    useEffect(() => {
        const onClick = (e: MouseEvent) => {
            if (popup) return;
            const target = e.target as HTMLElement | null;
            if (!target) return;
            if (target.closest(".live-edit-instructions") || target.closest(".live-edit-popup")) return;

            for (const [compRaw, selector] of COMPONENT_SELECTORS) {
                const matched = target.closest(selector);
                if (matched) {
                    e.preventDefault();
                    e.stopPropagation();
                    setPopup({ component: compRaw as CustomCssComponent, anchorX: e.clientX, anchorY: e.clientY });
                    return;
                }
            }
        };
        document.addEventListener("click", onClick, true);
        return () => document.removeEventListener("click", onClick, true);
    }, [popup]);

    // Quand on ouvre un popup, charge le CSS custom existant dans le textarea avancé
    useEffect(() => {
        if (popup) {
            setAdvancedCss(customCss[popup.component] ?? "");
        } else {
            setAdvancedCss("");
        }
    }, [popup, customCss]);

    const closePopup = useCallback(() => setPopup(null), []);

    const currentParts = useMemo(() => {
        if (!popup) return {} as Record<string, string>;
        return parseCss(customCss[popup.component] ?? "");
    }, [popup, customCss]);

    const updatePart = useCallback((key: string, value: string) => {
        if (!popup) return;
        const next = { ...currentParts };
        if (value && value.trim()) next[key] = value;
        else delete next[key];
        const composed = composeCss(next);
        setAdvancedCss(composed);
        setCustomCss(popup.component, composed);
    }, [popup, currentParts, setCustomCss]);

    const applyAdvancedCss = useCallback(() => {
        if (!popup) return;
        setCustomCss(popup.component, advancedCss);
    }, [popup, advancedCss, setCustomCss]);

    const resetComponent = useCallback(() => {
        if (!popup) return;
        setCustomCss(popup.component, "");
        closePopup();
    }, [popup, setCustomCss, closePopup]);

    // Helpers pour décomposer la valeur courante
    const getColorValue = (prop: string, fallback: string): string => {
        const v = currentParts[prop];
        if (v && /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(v)) return v.slice(0, 7);
        return fallback;
    };
    const opacityValue = parseFloat(currentParts["opacity"] || "1");
    const borderRadiusValue = parseInt(currentParts["border-radius"] || "0", 10);
    const borderWidthValue = parseInt(currentParts["border-width"] || "0", 10);
    const shadowMatch = (currentParts["box-shadow"] || "").match(/(\d+)px/);
    const shadowValue = shadowMatch ? parseInt(shadowMatch[1], 10) : 0;

    return (
        <>
            <div className="live-edit-instructions">
                <div className="live-edit-title">{t("inventory.liveEdit.title")}</div>
                <div className="live-edit-hint">{t("inventory.liveEdit.hint")}</div>
                <div className="live-edit-actions">
                    <button onClick={onDone} className="live-edit-done">{t("inventory.liveEdit.done")}</button>
                </div>
            </div>

            {hovered && !popup && (
                <div
                    className="live-edit-hover-frame"
                    style={{
                        left: hovered.rect.left,
                        top: hovered.rect.top,
                        width: hovered.rect.width,
                        height: hovered.rect.height,
                    }}
                >
                    <div className="live-edit-hover-tag">{CUSTOM_CSS_COMPONENT_LABELS[hovered.component].label}</div>
                </div>
            )}

            {popup && (
                <div
                    className="live-edit-popup"
                    style={{
                        left: Math.min(popup.anchorX + 12, window.innerWidth - 320),
                        top: Math.max(20, Math.min(popup.anchorY + 12, window.innerHeight - 520)),
                    }}
                    onClick={(e) => e.stopPropagation()}
                >
                    <div className="live-edit-popup-header">
                        <span>{CUSTOM_CSS_COMPONENT_LABELS[popup.component].label}</span>
                        <button onClick={closePopup} title={t("common.close")}>×</button>
                    </div>
                    <div className="live-edit-popup-body">
                        <label className="live-edit-field">
                            <span>{t("inventory.liveEdit.background")}</span>
                            <input
                                type="color"
                                value={getColorValue("background", "#000000")}
                                onChange={(e) => updatePart("background", e.target.value)}
                            />
                        </label>
                        <label className="live-edit-field">
                            <span>{t("inventory.liveEdit.text")}</span>
                            <input
                                type="color"
                                value={getColorValue("color", "#ffffff")}
                                onChange={(e) => updatePart("color", e.target.value)}
                            />
                        </label>
                        <label className="live-edit-field">
                            <span>{t("inventory.liveEdit.border")}</span>
                            <input
                                type="color"
                                value={getColorValue("border-color", "#5e6cb6")}
                                onChange={(e) => updatePart("border-color", e.target.value)}
                            />
                        </label>
                        <label className="live-edit-field">
                            <span>{t("inventory.liveEdit.borderWidth")}</span>
                            <input
                                type="range"
                                min={0}
                                max={5}
                                step={1}
                                value={borderWidthValue}
                                onChange={(e) => {
                                    const v = parseInt(e.target.value, 10);
                                    updatePart("border-width", v > 0 ? `${v}px` : "");
                                    if (v > 0) updatePart("border-style", "solid");
                                }}
                            />
                            <span className="live-edit-field-value">{borderWidthValue}px</span>
                        </label>
                        <label className="live-edit-field">
                            <span>{t("inventory.liveEdit.borderRadius")}</span>
                            <input
                                type="range"
                                min={0}
                                max={30}
                                step={1}
                                value={borderRadiusValue}
                                onChange={(e) => updatePart("border-radius", e.target.value === "0" ? "" : `${e.target.value}px`)}
                            />
                            <span className="live-edit-field-value">{borderRadiusValue}px</span>
                        </label>
                        <label className="live-edit-field">
                            <span>{t("inventory.liveEdit.shadow")}</span>
                            <input
                                type="range"
                                min={0}
                                max={30}
                                step={1}
                                value={shadowValue}
                                onChange={(e) => {
                                    const v = parseInt(e.target.value, 10);
                                    updatePart("box-shadow", v > 0 ? `0 0 ${v}px rgba(0,0,0,0.5)` : "");
                                }}
                            />
                            <span className="live-edit-field-value">{shadowValue}px</span>
                        </label>
                        <label className="live-edit-field">
                            <span>{t("inventory.liveEdit.opacity")}</span>
                            <input
                                type="number"
                                min={0}
                                max={1}
                                step={0.05}
                                value={opacityValue.toFixed(2)}
                                onChange={(e) => {
                                    const raw = parseFloat(e.target.value);
                                    if (Number.isNaN(raw)) return;
                                    const v = Math.max(0, Math.min(1, raw));
                                    updatePart("opacity", v < 1 ? v.toFixed(2) : "");
                                }}
                                className="live-edit-field-num"
                            />
                        </label>

                        <div className="live-edit-divider" />
                        <div className="live-edit-advanced-label">{t("inventory.liveEdit.advancedLabel")}</div>
                        <textarea
                            className="live-edit-advanced-textarea"
                            placeholder={t("inventory.liveEdit.advancedPlaceholder")}
                            value={advancedCss}
                            onChange={(e) => setAdvancedCss(e.currentTarget.value)}
                            rows={4}
                        />
                        <button
                            onClick={applyAdvancedCss}
                            className="live-edit-advanced-apply"
                        >{t("inventory.liveEdit.applyAdvanced")}</button>
                    </div>
                    <div className="live-edit-popup-footer">
                        <button onClick={resetComponent} className="live-edit-popup-reset">{t("inventory.liveEdit.reset")}</button>
                        <button onClick={closePopup} className="live-edit-popup-done">{t("inventory.liveEdit.ok")}</button>
                    </div>
                </div>
            )}
        </>
    );
};

export default LiveEditPopup;

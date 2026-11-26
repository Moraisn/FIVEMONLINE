import React, { useCallback, useEffect, useRef, useState } from "react";
import { useInventorySettings, PanelLayout } from "@/store/useInventorySettings";
import { useT } from "@/i18n";

type EditAction = "move" | null;
type Side = "player" | "target";

interface Props {
    onDone: () => void;
}

const LayoutEditOverlay: React.FC<Props> = ({ onDone }) => {
    const t = useT();
    const { playerLayout, targetLayout, setPlayerLayout, setTargetLayout, resetLayout } = useInventorySettings();

    const snapshotPlayer = useRef<PanelLayout>(playerLayout);
    const snapshotTarget = useRef<PanelLayout>(targetLayout);

    const action = useRef<{ side: Side; type: EditAction } | null>(null);
    const startMouse = useRef({ x: 0, y: 0 });
    const startLayout = useRef<PanelLayout>(playerLayout);

    const [tick, setTick] = useState(0);

    useEffect(() => {
        const rafId = requestAnimationFrame(() => setTick(n => n + 1));

        const selectors = [
            ".player-inventory:not(.layout-edit-fake-target) .inventory-main-container",
            ".target-inventory .inventory-main-container",
            ".layout-edit-fake-target .inventory-main-container",
            ".layout-edit-fake-target",
        ];
        const observed: Element[] = [];
        const ro = new ResizeObserver(() => setTick(n => n + 1));
        for (const sel of selectors) {
            const els = document.querySelectorAll(sel);
            els.forEach(el => {
                ro.observe(el);
                observed.push(el);
            });
        }
        return () => {
            cancelAnimationFrame(rafId);
            ro.disconnect();
        };
    }, [playerLayout, targetLayout]);

    const beginAction = useCallback((side: Side, type: EditAction) => (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        action.current = { side, type };
        startMouse.current = { x: e.clientX, y: e.clientY };
        startLayout.current = side === "player" ? playerLayout : targetLayout;
    }, [playerLayout, targetLayout]);

    useEffect(() => {
        const onMove = (e: MouseEvent) => {
            if (!action.current) return;
            const { side } = action.current;
            const dx = e.clientX - startMouse.current.x;
            const dy = e.clientY - startMouse.current.y;
            const base = startLayout.current;
            const next: PanelLayout = {
                ...base,
                offsetX: base.offsetX + dx,
                offsetY: base.offsetY + dy,
            };

            if (side === "player") setPlayerLayout(next);
            else setTargetLayout(next);
        };
        const onUp = () => { action.current = null; };
        window.addEventListener("mousemove", onMove);
        window.addEventListener("mouseup", onUp);
        return () => {
            window.removeEventListener("mousemove", onMove);
            window.removeEventListener("mouseup", onUp);
        };
    }, [setPlayerLayout, setTargetLayout]);

    const handleSave = useCallback(() => {
        onDone();
    }, [onDone]);

    const handleCancel = useCallback(() => {
        // Restore snapshots
        setPlayerLayout(snapshotPlayer.current);
        setTargetLayout(snapshotTarget.current);
        onDone();
    }, [onDone, setPlayerLayout, setTargetLayout]);

    const handleReset = useCallback(() => {
        resetLayout();
    }, [resetLayout]);

    const playerRect = (() => {
        const el = document.querySelector(".player-inventory:not(.layout-edit-fake-target) .inventory-main-container") as HTMLElement | null;
        return el ? el.getBoundingClientRect() : null;
    })();
    const targetRect = (() => {
        const el = document.querySelector(".target-inventory .inventory-main-container, .layout-edit-fake-target .inventory-main-container, .layout-edit-fake-target") as HTMLElement | null;
        return el ? el.getBoundingClientRect() : null;
    })();
    void tick;

    const renderHandles = (side: Side, rect: DOMRect | null) => {
        if (!rect) return null;
        return (
            <div
                key={side}
                className="layout-edit-frame"
                style={{
                    left: rect.left,
                    top: rect.top,
                    width: rect.width,
                    height: rect.height,
                }}
            >
                <div className="layout-edit-side-tag">{side === "player" ? t("inventory.layoutEdit.playerSide") : t("inventory.layoutEdit.targetSide")}</div>
                <div
                    className="layout-edit-move-handle"
                    onMouseDown={beginAction(side, "move")}
                    title={t("inventory.layoutEdit.moveTitle")}
                >
                    ⬌ {t("inventory.layoutEdit.move")}
                </div>
            </div>
        );
    };

    return (
        <>
            <div className="layout-edit-instructions">
                <div className="layout-edit-title">{t("inventory.layoutEdit.title")}</div>
                <div className="layout-edit-hint">
                    {t("inventory.layoutEdit.hint")}
                </div>
                <div className="layout-edit-actions">
                    <button onClick={handleCancel} className="layout-edit-cancel">{t("common.cancel")}</button>
                    <button onClick={handleReset} className="layout-edit-reset">{t("common.reset")}</button>
                    <button onClick={handleSave} className="layout-edit-save">{t("common.save")}</button>
                </div>
            </div>

            {renderHandles("player", playerRect)}
            {renderHandles("target", targetRect)}
        </>
    );
};

export default LayoutEditOverlay;

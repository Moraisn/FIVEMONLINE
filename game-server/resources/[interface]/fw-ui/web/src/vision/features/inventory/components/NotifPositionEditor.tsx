import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useInventorySettings } from "@/store/useInventorySettings";
import { ItemsList } from "@/features/ItemTrade/Components";
import { IItem } from "@/features/ItemTrade/types";
import { buildNotifColorVars } from "../utils/color";
import { useT } from "@/i18n";

interface Props {
    onDone: () => void;
}

// Vraie preview avec les composants ItemTrade utilisés en jeu — items fictifs.
// Les couleurs add/remove sont appliquées via CSS vars sur le container.
const FAKE_ADD: IItem[] = [
    { id: 1001, type: 1, item_number: 2, item_image: "bread.webp", time: 5 },
    { id: 1002, type: 1, item_number: 1, item_image: "phone.webp", time: 5 },
];

const FAKE_REMOVE: IItem[] = [
    { id: 1003, type: 0, item_number: 1, item_image: "water.webp", time: 5 },
];

const NotifPositionEditor: React.FC<Props> = ({ onDone }) => {
    const t = useT();
    const { notifPosition, notifDirection, notifColorAdd, notifColorRemove, setNotifPosition } = useInventorySettings();
    const colorVars = useMemo(() => buildNotifColorVars(notifColorAdd, notifColorRemove), [notifColorAdd, notifColorRemove]);
    const [right, setRight] = useState(notifPosition.right);
    const [bottom, setBottom] = useState(notifPosition.bottom);
    const dragging = useRef(false);
    const startMouse = useRef({ x: 0, y: 0 });
    const startPos = useRef({ right, bottom });

    const onMouseDown = useCallback((e: React.MouseEvent) => {
        dragging.current = true;
        startMouse.current = { x: e.clientX, y: e.clientY };
        startPos.current = { right, bottom };
    }, [right, bottom]);

    useEffect(() => {
        const onMove = (e: MouseEvent) => {
            if (!dragging.current) return;
            const dx = e.clientX - startMouse.current.x;
            const dy = e.clientY - startMouse.current.y;
            const newRight = Math.max(0, Math.min(window.innerWidth - 100, startPos.current.right - dx));
            const newBottom = Math.max(0, Math.min(window.innerHeight - 80, startPos.current.bottom - dy));
            setRight(newRight);
            setBottom(newBottom);
        };
        const onUp = () => { dragging.current = false; };
        window.addEventListener("mousemove", onMove);
        window.addEventListener("mouseup", onUp);
        return () => {
            window.removeEventListener("mousemove", onMove);
            window.removeEventListener("mouseup", onUp);
        };
    }, []);

    const handleSave = useCallback(() => {
        setNotifPosition({ right, bottom });
        onDone();
    }, [right, bottom, setNotifPosition, onDone]);

    const handleCancel = useCallback(() => {
        onDone();
    }, [onDone]);

    const handleResetDefault = useCallback(() => {
        setRight(33);
        setBottom(400);
    }, []);

    // Si la position chargée est aberrante (offscreen), force les défauts pour pas que la preview soit invisible
    useEffect(() => {
        if (right > window.innerWidth - 100 || bottom > window.innerHeight - 80) {
            setRight(33);
            setBottom(400);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <div className="notif-pos-editor-overlay">
            <div className="notif-pos-editor-instructions">
                <div className="notif-pos-editor-title">{t("inventory.notifEditor.title")}</div>
                <div className="notif-pos-editor-subtitle">{t("inventory.notifEditor.subtitle")}</div>
                <div className="notif-pos-editor-actions">
                    <button onClick={handleCancel} className="notif-pos-cancel">{t("common.cancel")}</button>
                    <button onClick={handleResetDefault} className="notif-pos-cancel">{t("inventory.notifEditor.defaultPosition")}</button>
                    <button onClick={handleSave} className="notif-pos-save">{t("common.save")}</button>
                </div>
            </div>
            <div
                className="notif-pos-real-preview"
                style={{
                    right: `${right}px`,
                    bottom: `${bottom}px`,
                    flexDirection: notifDirection === "horizontal" ? "row" : "column",
                    ...colorVars,
                } as React.CSSProperties}
                onMouseDown={onMouseDown}
            >
                <ItemsList items={FAKE_ADD} />
                <ItemsList items={FAKE_REMOVE} />
            </div>
        </div>
    );
};

export default NotifPositionEditor;

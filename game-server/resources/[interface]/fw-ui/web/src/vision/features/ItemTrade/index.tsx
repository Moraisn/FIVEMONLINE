import './index.scss';
import React, { useState, useMemo, useEffect } from "react";
import { useNuiEvent } from "@/hook";
import {ItemsList} from "@/features/ItemTrade/Components";
import {IItem} from "@/features/ItemTrade/types.ts";
import { useInventorySettings } from "@/store/useInventorySettings";
import { buildNotifColorVars } from "@/features/inventory/utils/color";


const ItemTrade: React.FC = () => {

    const [visible, setVisible] = useState(false);
    const [itemGiveList, setItemGiveList] = useState<IItem[]>([]);
    const [itemReceiveList, setItemReceiveList] = useState<IItem[]>([]);
    const [itemCraftList, setItemCraftList] = useState<IItem[]>([]);
    const [weaponSelectionList, setWeaponSelectionList] = useState<IItem[]>([]);
    const notifPosition = useInventorySettings(s => s.notifPosition);
    const notifDirection = useInventorySettings(s => s.notifDirection);
    const notifColorAdd = useInventorySettings(s => s.notifColorAdd);
    const notifColorRemove = useInventorySettings(s => s.notifColorRemove);
    const colorVars = useMemo(() => buildNotifColorVars(notifColorAdd, notifColorRemove), [notifColorAdd, notifColorRemove]);

    useNuiEvent('nui:itemTrade:visible', (status: boolean) => {
        setVisible(status);
    });

    useNuiEvent<IItem[]>('nui:itemTrade:weaponSelection', (items) => {
        const weaponImages = new Set(items.map(item => item.item_image));
        // Replace recent grant notifications for these weapons with their held state.
        setItemGiveList(list => list.filter(item => !weaponImages.has(item.item_image)));
        setItemReceiveList(list => list.filter(item => !weaponImages.has(item.item_image)));
        setWeaponSelectionList(items);
    });

    useEffect(() => {
        if (!weaponSelectionList.length) return;
        const timer = setTimeout(() => setWeaponSelectionList([]), 5000);
        return () => clearTimeout(timer);
    }, [weaponSelectionList]);

    useNuiEvent('nui:itemTrade:data', (data: IItem) => {
        // Traiter chaque message directement. Un state intermediaire `data` faisait
        // perdre les objets recus dans la meme frame (React ne conservait que le
        // dernier), ce qui masquait notamment l'argent du kit de depart.
        const mergeOrPush = (prevList: IItem[], newItem: IItem & { time: number }) => {
            // Merge si même nom + même meta (clé construite côté serveur en filtrant
            // les champs non-significatifs : ammo, durability, components, tint).
            // Fallback sur item_image si meta_key absent (compat).
            const matchKey = newItem.meta_key ?? newItem.item_image;
            const idx = prevList.findIndex(it => (it.meta_key ?? it.item_image) === matchKey);
            if (idx >= 0) {
                const merged = [...prevList];
                merged[idx] = {
                    ...merged[idx],
                    item_number: (merged[idx].item_number || 0) + (newItem.item_number || 0),
                };
                return merged;
            }
            const next = [...prevList, newItem];
            return next.length > 5 ? next.slice(next.length - 5) : next;
        };

        if (data.type === 1) {
            setItemGiveList(prevList => mergeOrPush(prevList, { ...data, time: 5 }));
            setTimeout(() => {
                setItemGiveList(prevList => prevList.filter(item => item.id !== data.id));
            }, 5000);
        } else if (data.type === 2) {
            setItemCraftList(prevList => {
                const next = [...prevList, data];
                return next.length > 5 ? next.slice(next.length - 5) : next;
            });
            setTimeout(() => {
                setItemCraftList(prevList => prevList.filter(item => item.id !== data.id));
            }, data.time * 1000);
        } else { // type 0
            setItemReceiveList(prevList => mergeOrPush(prevList, { ...data, time: 5 }));
            setTimeout(() => {
                setItemReceiveList(prevList => prevList.filter(item => item.id !== data.id));
            }, 5000);
        }
    });

    return (
        <div
            className="itemTrade_container"
            style={{
                opacity: visible ? 1 : 0,
                right: `${notifPosition.right}px`,
                bottom: `${notifPosition.bottom}px`,
                flexDirection: notifDirection === 'horizontal' ? 'row' : 'column',
                ...colorVars,
            }}
        >
            <ItemsList items={weaponSelectionList} />
            <ItemsList items={itemGiveList} />
            <ItemsList items={itemReceiveList} />
            <ItemsList items={itemCraftList} />
        </div>
    );
}

export default ItemTrade;

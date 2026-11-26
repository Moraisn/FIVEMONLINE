import './Item.scss';
import {fetchNui} from '@/hook';
import React, {useEffect, useState} from "react";
import { IItem } from "@/features/ItemTrade/types.ts";
import { ItemImage } from "@/components/ItemImage/ItemImage";

const Item: React.FC<IItem> = ({type, item_number, item_image, meta_key, time}) => {
    const itemName = (item_image || "").replace(/\.webp$/i, "");
    const [image,setImage] = useState<string | undefined>();
    useEffect(() => {
        let live=true;
        setImage(undefined);
        if (meta_key) fetchNui<{url?:string}>('vision:v3:notification-image',{key:meta_key},{data:{}}).then(result=>{if(live)setImage(result?.url)});
        return ()=>{live=false};
    },[meta_key]);
    return (
        <div className={"itemTrade_item" + (type == 0 ? " itemTrade_item_lost" : type == 2 ? " itemTrade_item_craft" : "")}
            style={{ '--animation-duration': `${time}s` } as React.CSSProperties}>
            <div className="progressbar">
                <div className="track"></div>
            </div>
            <div className="item-info">
                <p className="item_number">{item_number}</p>
                <ItemImage name={itemName} urlOverride={image} alt={itemName} />
            </div>
        </div>
    )
}

export default Item;
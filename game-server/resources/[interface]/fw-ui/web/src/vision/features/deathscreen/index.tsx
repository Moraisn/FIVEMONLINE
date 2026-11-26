import "./style/index.scss";
import React, { useEffect, useState } from "react";
import { useNuiEvent } from "@/hook";
import { DeathScreenComponents, DeathScreenV2, DeathScreenV3 } from "./components";
import { IDeathScreenData } from "@/features/deathscreen/types.ts";


const DeathScreen: React.FC = () => {
    const [visible, setVisible] = useState(false);
    const [deathscreenData, setDeathscreenData] = useState<IDeathScreenData | null>(null);
    const [type, setType] = useState<number>(1);

    useNuiEvent("nui:deathscreen:visible", (status: boolean) => {
        setVisible(status);
    });

    useNuiEvent("nui:deathscreen:data", (data: Partial<IDeathScreenData>) => {
        setDeathscreenData(prev => ({
            ...(prev ?? {}),
            ...(data as IDeathScreenData)
        }));
        if (typeof data?.type === 'number') setType(data.type === 3 ? 3 : data.type === 2 ? 2 : 1);
    });

    useNuiEvent("nui:deathscreen:type", (t: number) => {
        setType(t === 3 ? 3 : t === 2 ? 2 : 1);
    });

    useEffect(() => {
        if (deathscreenData?.type) {
            setType(deathscreenData.type === 3 ? 3 : deathscreenData.type === 2 ? 2 : 1);
        }
    }, [deathscreenData?.type]);

    if (!visible) return null;

    const safeData = deathscreenData ?? { timer: 0, id: 0 };

    if (type === 2) {
        return (
            <div className="DeathscreenContainer DeathscreenContainer--v2">
                <DeathScreenV2 data={safeData} />
            </div>
        );
    }

    if (type === 3) {
        return (
            <div className="DeathscreenContainer DeathscreenContainer--v3">
                <DeathScreenV3 data={safeData} />
            </div>
        );
    }

    return (
        <div className="DeathscreenContainer">
            <DeathScreenComponents data={safeData} />
        </div>
    );
};

export default DeathScreen;

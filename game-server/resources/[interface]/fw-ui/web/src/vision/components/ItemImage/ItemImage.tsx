import React, { useEffect, useState } from "react";
import { useItemImage, getCdnUrl2 } from "@utils/misc";

type Props = Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src"> & {
    name?: string | null;
    urlOverride?: string | null;
};

export const ItemImage: React.FC<Props> = ({ name, urlOverride, ...rest }) => {
    const primary = useItemImage(name, urlOverride);
    const conventionFallback = name ? getCdnUrl2(`assets/items/${name}.webp`) : null;
    const unknownFallback = getCdnUrl2("assets/items/unknown.webp");
    const [src, setSrc] = useState(primary);
    const [stage, setStage] = useState<"primary" | "convention" | "unknown">("primary");

    useEffect(() => {
        setSrc(primary);
        setStage("primary");
    }, [primary]);

    return (
        <img
            {...rest}
            src={src}
            onError={() => {
                if (stage === "primary" && conventionFallback && conventionFallback !== src) {
                    setSrc(conventionFallback);
                    setStage("convention");
                    return;
                }
                if (stage !== "unknown" && src !== unknownFallback) {
                    setSrc(unknownFallback);
                    setStage("unknown");
                }
            }}
        />
    );
};

export default ItemImage;

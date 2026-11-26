import { useEffect, useRef, useState } from "react";
import { getCdnUrl } from "@utils/misc";

const MAX_RETRIES = 3;
const RETRY_DELAYS_MS = [300, 1000, 2500];
const TRANSPARENT_PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

const MediaCdn: React.FC<{ path: string, name: string, props?: { [x: string]: any }; }> = ({
    path, name, props
}) => {
    const [attempt, setAttempt] = useState(0);
    const [failed, setFailed] = useState(false);
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        setAttempt(0);
        setFailed(false);
        return () => {
            if (timerRef.current) {
                clearTimeout(timerRef.current);
                timerRef.current = null;
            }
        };
    }, [path, name]);

    const directSource = /^(?:https?:|data:|blob:|\.\.?\/)/i.test(name);
    const baseUrl = directSource ? name : getCdnUrl(path, name);
    const src = failed
        ? TRANSPARENT_PIXEL
        : attempt === 0
            ? baseUrl
            : `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}r=${attempt}`;

    const handleError = () => {
        if (failed) return;
        // fw : un fichier local absent ne réapparaîtra pas — pas de nouvelle tentative.
        if (attempt >= MAX_RETRIES || baseUrl.startsWith("./")) {
            setFailed(true);
            return;
        }
        const delay = RETRY_DELAYS_MS[attempt] ?? 2500;
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => setAttempt(a => a + 1), delay);
    };

    return (
        <img
            loading="lazy"
            decoding="async"
            src={src}
            {...props}
            className={props?.className}
            draggable={props?.draggable}
            onError={handleError}
        />
    );
};

export default MediaCdn;

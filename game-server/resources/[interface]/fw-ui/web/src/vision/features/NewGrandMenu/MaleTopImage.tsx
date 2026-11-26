import {useState} from "react";
import measuredBounds from "./maleTopsBounds.json";

const boundsByUrl: Record<string, number[]> = measuredBounds;

// Display the original image inside its visible bounds; never stretch or rewrite it.
export default function MaleTopImage({src, fallback, alt}: {src: string; fallback?: string; alt: string}) {
    const [useFallback, setUseFallback] = useState(false);
    const currentSrc = useFallback && fallback ? fallback : src;
    const cleanSrc = currentSrc.split(/[?#]/, 1)[0];
    const baseSrc = cleanSrc.replace(/_\d+(\.webp)$/, '$1');
    const bounds = boundsByUrl[currentSrc] ?? boundsByUrl[cleanSrc] ?? boundsByUrl[baseSrc];
    const onError = () => { if (fallback && !useFallback) setUseFallback(true); };

    return bounds ? (
        <svg className="bincoMaleTopImage" viewBox={bounds.slice(0, 4).join(" ")}
             preserveAspectRatio="xMidYMid meet" role="img" aria-label={alt}>
            <image href={currentSrc} width={bounds[4]} height={bounds[5]} onError={onError}/>
        </svg>
    ) : <img className="bincoMaleTopImage" src={currentSrc} alt={alt} onError={onError}/>;
}

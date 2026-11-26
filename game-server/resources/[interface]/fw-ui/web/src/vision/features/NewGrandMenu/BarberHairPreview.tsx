import {useId, useState} from "react";

// Les coupes custom sans variations n'existent parfois qu'en vert sur le CDN.
// Le filtre isole les pixels où le canal vert domine, puis conserve leur
// lumière sous forme d'un noir texturé. La peau et les vêtements restent intacts.
export default function BarberHairPreview({src, fallback, alt}: {
    src: string;
    fallback?: string;
    alt: string;
}) {
    const filterId = useId();
    const [useFallback, setUseFallback] = useState(false);
    const current = useFallback && fallback ? fallback : src;
    const onError = () => {
        if (fallback && !useFallback) setUseFallback(true);
    };

    return <svg className="barberHairImage" viewBox="0 0 1 1"
                preserveAspectRatio="xMidYMid meet" role="img" aria-label={alt}>
        <defs>
            <filter id={filterId} x="-5%" y="-5%" width="110%" height="110%"
                    colorInterpolationFilters="sRGB">
                <feColorMatrix in="SourceGraphic" type="matrix" values={`
                    0 0 0 0 0
                    0 0 0 0 0
                    0 0 0 0 0
                    -0.75 1 -0.70 0 -0.08
                `} result="greenAmount"/>
                <feComponentTransfer in="greenAmount" result="greenMask">
                    <feFuncA type="linear" slope="5" intercept="-0.4"/>
                </feComponentTransfer>
                <feColorMatrix in="SourceGraphic" type="matrix" values={`
                    0.04 0.11 0.02 0 0.015
                    0.04 0.11 0.02 0 0.018
                    0.04 0.11 0.02 0 0.025
                    0 0 0 1 0
                `} result="darkHair"/>
                <feComposite in="darkHair" in2="greenMask" operator="in" result="recoloredHair"/>
                <feComposite in="SourceGraphic" in2="greenMask" operator="out" result="untouched"/>
                <feMerge>
                    <feMergeNode in="untouched"/>
                    <feMergeNode in="recoloredHair"/>
                </feMerge>
            </filter>
        </defs>
        <image href={current} width="1" height="1" preserveAspectRatio="xMidYMid meet"
               filter={`url(#${filterId})`} onError={onError}/>
    </svg>;
}

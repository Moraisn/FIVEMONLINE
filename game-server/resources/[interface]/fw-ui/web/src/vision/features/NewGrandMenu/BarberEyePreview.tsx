import React from "react";

interface BarberEyePreviewProps {
    color: string;
    number: string | number;
}

const BarberEyePreview: React.FC<BarberEyePreviewProps> = ({color, number}) => (
    <div className="barberEyePreview" aria-label={`Couleur des yeux ${number}`}>
        <svg viewBox="0 0 180 112" role="img" aria-hidden="true">
            <path className="eyeWhite" d="M14 57C35 27 59 17 90 17s55 10 76 40c-21 30-45 40-76 40S35 87 14 57Z"/>
            <path className="eyeLid" d="M14 57C35 27 59 17 90 17s55 10 76 40C142 37 118 29 90 29S38 37 14 57Z"/>
            <circle className="eyeIrisRing" cx="90" cy="57" r="29"/>
            <circle cx="90" cy="57" r="24" fill={color}/>
            <circle className="eyeIrisShade" cx="90" cy="57" r="19"/>
            <circle className="eyePupil" cx="90" cy="57" r="10"/>
            <circle className="eyeGlint" cx="81" cy="47" r="5"/>
        </svg>
    </div>
);

export default BarberEyePreview;

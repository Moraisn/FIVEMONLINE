import React, { useEffect, useState } from 'react';
import { useInventorySettings } from '@/store/useInventorySettings';

interface FoodDrinkProps {
    data: {
        visible: boolean;
        food: number;
        drink: number;
    };
}

interface GaugeProps {
    value: number;
    color: string;
    icon: React.ReactNode;
    modifier: 'food' | 'drink';
}

const SVG_SIZE = 40;
const CIRCLE_STROKE = 3;
const CIRCLE_RADIUS = (SVG_SIZE - CIRCLE_STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * CIRCLE_RADIUS;

const Gauge: React.FC<GaugeProps> = ({ value, color, icon, modifier }) => {
    const clamped = Math.max(0, Math.min(100, value));
    const dash = (clamped / 100) * CIRCUMFERENCE;

    return (
        <div className={`foodDrink__gauge foodDrink__gauge--${modifier}`}>
            <svg className="foodDrink__ring" viewBox={`0 0 ${SVG_SIZE} ${SVG_SIZE}`}>
                <circle
                    className="foodDrink__ringTrack"
                    cx={SVG_SIZE / 2}
                    cy={SVG_SIZE / 2}
                    r={CIRCLE_RADIUS}
                    strokeWidth={CIRCLE_STROKE}
                    fill="none"
                />
                <circle
                    className="foodDrink__ringProgress"
                    cx={SVG_SIZE / 2}
                    cy={SVG_SIZE / 2}
                    r={CIRCLE_RADIUS}
                    strokeWidth={CIRCLE_STROKE}
                    fill="none"
                    stroke={color}
                    strokeDasharray={`${dash} ${CIRCUMFERENCE - dash}`}
                    strokeDashoffset={CIRCUMFERENCE * 0.25}
                    strokeLinecap="round"
                    transform={`rotate(-90 ${SVG_SIZE / 2} ${SVG_SIZE / 2})`}
                />
            </svg>
            <div className="foodDrink__icon" aria-hidden>{icon}</div>
        </div>
    );
};

const FoodIcon = (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M4 11h16a2 2 0 0 1 2 2v1H2v-1a2 2 0 0 1 2-2Z" fill="white" />
        <path d="M3 10c0-3.3 4-6 9-6s9 2.7 9 6H3Z" fill="white" />
        <path d="M2 16h20l-1.2 2.4a2 2 0 0 1-1.8 1.1H5a2 2 0 0 1-1.8-1.1L2 16Z" fill="white" />
    </svg>
);

const DrinkIcon = (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path
            d="M12 3.3c-.4 0-.7.2-.9.5-.8 1.4-4.1 7.2-4.1 10.2a5 5 0 1 0 10 0c0-3-3.3-8.8-4.1-10.2a1 1 0 0 0-.9-.5Z"
            fill="white"
        />
    </svg>
);

const FoodDrinkComponent: React.FC<FoodDrinkProps> = ({ data }) => {
    const { hudColorHunger, hudColorThirst } = useInventorySettings();
    const [isVisible, setIsVisible] = useState(data.visible);

    useEffect(() => {
        setIsVisible(data.visible);
    }, [data.visible]);

    if (!isVisible) return null;

    return (
        <div className="foodDrink">
            <Gauge value={data.food} color={hudColorHunger} icon={FoodIcon} modifier="food" />
            <Gauge value={data.drink} color={hudColorThirst} icon={DrinkIcon} modifier="drink" />
        </div>
    );
};

export default FoodDrinkComponent;

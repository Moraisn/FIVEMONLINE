// Helpers de conversion couleur pour propager les hex de settings dans les gradients SCSS.

export const hexToRgba = (hex: string, alpha: number): string => {
    const m = hex.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    if (!m) return hex;
    const r = parseInt(m[1], 16);
    const g = parseInt(m[2], 16);
    const b = parseInt(m[3], 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

// Construit le set de CSS vars consommé par les notifs ItemTrade pour personnaliser
// les couleurs add/remove. À spread sur l'inline style du conteneur parent.
export const buildNotifColorVars = (colorAdd: string, colorRemove: string): React.CSSProperties => {
    return {
        "--notif-add-bg": `linear-gradient(180deg, ${hexToRgba(colorAdd, 0.25)} 0%, ${hexToRgba(colorAdd, 0.25)} 97%)`,
        "--notif-add-track": `linear-gradient(179.69deg, ${hexToRgba(colorAdd, 0.4)} 1.34%, ${hexToRgba(colorAdd, 0.4)} 99.73%)`,
        "--notif-remove-bg": `linear-gradient(180deg, ${hexToRgba(colorRemove, 0.25)} 0%, ${hexToRgba(colorRemove, 0.25)} 97%)`,
        "--notif-remove-track": `linear-gradient(179.69deg, ${hexToRgba(colorRemove, 0.4)} 1.34%, ${hexToRgba(colorRemove, 0.4)} 99.73%)`,
    } as React.CSSProperties;
};

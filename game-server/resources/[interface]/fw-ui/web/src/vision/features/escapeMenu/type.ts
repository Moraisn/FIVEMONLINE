export type EscapeMenuData = {
    premium: boolean,
    premiumEndDate: number,
    credit: number,
    unique_id: string,
    serverType: 'FA' | 'WL',
    cfx: BoutiqueProps['cfx'],
    isFa?: boolean
    isAdmin?: boolean
    /** Mode store (visiteur showcase) : onglet Personnage → STORE, Boutique masquée. */
    store?: boolean
    /** Ouvre directement le choix boutique (landing) au lieu du menu échap principal. */
    pageBoutique?: boolean
}

export type BoutiqueProps = {
    cfx: string,
}

export interface PackItem {
    id?: string;
    type: "vehicle" | "money" | "item" | "vcoins" | "weapon";
    label?: string;
    image?: string;
    quantity?: string;
    model?: string;
}

export interface PackDef {
    id?:      string;
    category: string;
    name:     string;
    price:    number;
    image?:   string;
    items:    PackItem[];
}

export type RGB = { r: number; g: number; b: number; a: number };
export type HSV = { h: number; s: number; v: number; a: number };
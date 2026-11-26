import { create } from "zustand";

interface SaveToastState {
    visible: boolean;
    message: string;
    show: (message?: string) => void;
    hide: () => void;
}

let hideTimer: ReturnType<typeof setTimeout> | null = null;

export const useSaveToastStore = create<SaveToastState>((set) => ({
    visible: false,
    message: "",
    show: (message?: string) => {
        if (hideTimer) clearTimeout(hideTimer);
        set({ visible: true, message: message || "Sauvegardé" });
        hideTimer = setTimeout(() => set({ visible: false }), 2000);
    },
    hide: () => {
        if (hideTimer) clearTimeout(hideTimer);
        hideTimer = null;
        set({ visible: false });
    },
}));

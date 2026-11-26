import { createContext } from 'react';

// Each retained frame owns its action target, including in inactive tabs.
export const GestionActionsContext = createContext<HTMLDivElement | null | undefined>(undefined);
export const GestionActionsVisibleContext = createContext(true);

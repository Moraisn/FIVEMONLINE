import { createContext } from 'react';

// Interfaces outside a multi-tab workspace keep their existing event behavior.
export const InterfaceActivityContext = createContext(true);

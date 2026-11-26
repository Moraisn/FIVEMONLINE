import React, { createContext, useContext, useState, useCallback } from 'react';
import ConfirmPopup from './ConfirmPopup';
import { InterfaceActivityContext } from '@/hook/InterfaceActivityContext';

interface ConfirmOptions {
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    variant?: 'danger' | 'save';
    initialFocus?: 'confirm' | 'cancel';
    onConfirm: () => void;
    onCancel?: () => void;
}

interface ConfirmContextType {
    showConfirm: (options: ConfirmOptions) => void;
}

const ConfirmContext = createContext<ConfirmContextType>({ showConfirm: () => {} });

export const useConfirm = () => useContext(ConfirmContext);

export const ConfirmProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const isActive = useContext(InterfaceActivityContext);
    const [options, setOptions] = useState<ConfirmOptions | null>(null);

    const showConfirm = useCallback((opts: ConfirmOptions) => {
        setOptions(opts);
    }, []);

    const handleCancel = () => { options?.onCancel?.(); setOptions(null); };
    const handleConfirm = () => {
        options?.onConfirm();
        setOptions(null);
    };

    return (
        <ConfirmContext.Provider value={{ showConfirm }}>
            {children}
            {options && isActive && (
                <ConfirmPopup
                    title={options.title}
                    message={options.message}
                    confirmLabel={options.confirmLabel}
                    cancelLabel={options.cancelLabel}
                    variant={options.variant}
                    initialFocus={options.initialFocus}
                    onConfirm={handleConfirm}
                    onCancel={handleCancel}
                />
            )}
        </ConfirmContext.Provider>
    );
};

import React from 'react';
import { LuPlus } from 'react-icons/lu';
import styles from './Button.module.scss';
import { useSaveToastStore } from '@/store/useSaveToastStore';

interface ButtonProps {
    label: string;
    onClick: () => void;
    variant?: 'default' | 'save' | 'saved' | 'danger' | 'warning' | 'info';
    className?: string;
    disabled?: boolean;
    suppressToast?: boolean;
    icon?: React.ReactNode;
}

const dotStyles: Record<string, string> = {
    save: styles.dotSave,
    saved: styles.dotSaved,
    danger: styles.dotDanger,
    warning: styles.dotWarning,
    info: styles.dotInfo,
};

const SAVE_LABELS = ["sauvegarder", "enregistrer"];

const Button: React.FC<ButtonProps> = ({ label, onClick, variant = 'default', className, disabled, suppressToast, icon }) => {
    const classNames = [
        styles.button,
        variant !== 'default' ? styles[variant] : '',
        disabled ? styles.disabled : '',
        className ?? '',
    ].filter(Boolean).join(' ');

    const isAddAction = /^\+?\s*(ajouter|add)\b/i.test(label);
    const displayLabel = isAddAction ? label.replace(/^\+\s*/, '') : label;
    const showDot = variant !== 'default' && !isAddAction;

    const handleClick = () => {
        onClick();
        if (!suppressToast && variant === 'save') {
            const lower = (label || '').toLowerCase();
            if (SAVE_LABELS.some((kw) => lower.includes(kw))) {
                useSaveToastStore.getState().show();
            }
        }
    };

    return (
        <button type="button" className={classNames} onClick={disabled ? undefined : handleClick} disabled={disabled} data-gestion-button data-gestion-variant={variant}>
            {icon ?? (isAddAction ? <LuPlus aria-hidden="true" /> : null)}
            {showDot && <span className={`${styles.dot} ${dotStyles[variant]}`} />}
            <span className={styles.label}>
                <span className={styles.labelText}>{displayLabel}</span>
                <span className={styles.labelSpace} aria-hidden="true">{displayLabel}</span>
            </span>
        </button>
    );
};

export default Button;

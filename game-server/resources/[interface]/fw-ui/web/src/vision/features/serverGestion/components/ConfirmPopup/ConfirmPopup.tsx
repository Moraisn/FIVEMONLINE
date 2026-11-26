import React, { useEffect, useRef } from 'react';
import { FaTriangleExclamation, FaFloppyDisk } from 'react-icons/fa6';
import Button from '../Button/Button';
import styles from './ConfirmPopup.module.scss';
import { useT } from '@/i18n';

type ConfirmVariant = 'danger' | 'save';

interface ConfirmPopupProps {
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    variant?: ConfirmVariant;
    initialFocus?: 'confirm' | 'cancel';
    onConfirm: () => void;
    onCancel: () => void;
}

const variantIcons: Record<ConfirmVariant, React.ReactNode> = {
    danger: <FaTriangleExclamation />,
    save: <FaFloppyDisk />,
};

const iconStyles: Record<ConfirmVariant, string> = {
    danger: styles.iconDanger,
    save: styles.iconSave,
};

const ConfirmPopup: React.FC<ConfirmPopupProps> = ({
    title,
    message,
    confirmLabel,
    cancelLabel,
    variant = 'danger',
    initialFocus = 'confirm',
    onConfirm,
    onCancel,
}) => {
    const t = useT();
    const actionsRef = useRef<HTMLDivElement>(null);
    const finalConfirm = confirmLabel ?? t("common.confirm");
    const finalCancel = cancelLabel ?? t("common.cancel");

    // Les actions destructives peuvent privilégier Annuler ; Tab reste dans la popup.
    useEffect(() => {
        const buttons = actionsRef.current?.querySelectorAll('button');
        buttons?.[initialFocus === 'cancel' ? 0 : buttons.length - 1]?.focus();
    }, []);

    // Échap ferme la popup sans fermer le panneau de gestion derrière
    useEffect(() => {
        const onKeyUp = (e: KeyboardEvent) => {
            if (e.key !== 'Escape' && e.key !== 'Enter') return;
            e.stopImmediatePropagation();
            if (e.key === 'Escape') onCancel();
        };
        document.addEventListener('keyup', onKeyUp, true);
        return () => document.removeEventListener('keyup', onKeyUp, true);
    }, [onCancel]);

    return (
        <div className={styles.overlay} onClick={onCancel}>
            <div
                className={styles.popup}
                onClick={(e) => e.stopPropagation()}
                role="alertdialog"
                aria-modal="true"
                aria-label={title}
            >
                <div className={styles.header}>
                    <span className={`${styles.icon} ${iconStyles[variant]}`}>{variantIcons[variant]}</span>
                    <span className={styles.title}>{title}</span>
                </div>
                <div className={styles.message}>{message}</div>
                <div className={styles.actions} ref={actionsRef}>
                    <Button label={finalCancel} onClick={onCancel} className={styles.btn} />
                    <Button label={finalConfirm} onClick={onConfirm} variant={variant} className={styles.btn} />
                </div>
            </div>
        </div>
    );
};

export default ConfirmPopup;

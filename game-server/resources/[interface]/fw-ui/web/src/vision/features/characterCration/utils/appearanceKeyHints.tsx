import { useEffect } from 'react';
import { useT } from '@/i18n';

interface Props {
  onConfirm: () => void;
  onBack: () => void;
  disabled?: boolean;
}

export default function AppearanceKeyHints({ onConfirm, onBack, disabled = false }: Props) {
  const t = useT();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && target.closest('input:not([type="range"]), textarea, select, [contenteditable="true"], .xmlImportOverlay, .devtool')) return;
      if (event.key === 'Enter' && target instanceof HTMLElement && target.closest('button')) return;
      if (event.key === 'Enter' && !disabled) {
        event.preventDefault();
        onConfirm();
      } else if (event.key === 'Delete') {
        event.preventDefault();
        onBack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onConfirm, onBack, disabled]);

  return (
    <div className="appearanceKeyHints">
      <button type="button" onClick={onConfirm} disabled={disabled} aria-keyshortcuts="Enter">
        <span>{t('common.validate')}</span><kbd>ENTER</kbd>
      </button>
      <button type="button" onClick={onBack} aria-keyshortcuts="Delete">
        <span>{t('common.back')}</span><kbd>SUPR</kbd>
      </button>
    </div>
  );
}

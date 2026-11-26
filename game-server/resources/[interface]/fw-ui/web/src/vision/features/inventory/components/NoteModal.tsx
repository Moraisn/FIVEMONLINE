import React, { useMemo, useState } from 'react';
import { fetchNui } from '@hooks/fetchNui';
import { useInventorySettings, buildThemeCssVars, buildStyle2CssVars } from "@/store/useInventorySettings";
import { useT } from "@/i18n";

const MAX_LENGTH = 100;

interface NoteModalProps {
  initialNote: string;
  onSave: (note: string) => void;
  onCancel: () => void;
}

const NoteModal: React.FC<NoteModalProps> = ({ initialNote, onSave, onCancel }) => {
  const t = useT();
  const [note, setNote] = useState(initialNote ?? '');

  const theme = useInventorySettings(s => s.theme);
  const style2 = useInventorySettings(s => s.style2);
  const inventoryStyle = useInventorySettings(s => s.inventoryStyle);
  const themeVars = useMemo(() => ({
    ...buildThemeCssVars(theme),
    ...(inventoryStyle === "modern" ? buildStyle2CssVars(style2) : {}),
  }), [theme, style2, inventoryStyle]);

  const handleFocus = () => {
    fetchNui('nui:inventory:focus');
  };

  const handleBlur = () => {
    fetchNui('nui:inventory:unfocus');
  };

  const handleCancel = () => {
    fetchNui('nui:inventory:unfocus');
    onCancel();
  };

  const handleSave = () => {
    fetchNui('nui:inventory:unfocus');
    onSave(note.slice(0, MAX_LENGTH));
  };

  return (
    <div className="note-modal-overlay" style={themeVars} onClick={handleCancel}>
      <div className="note-modal" onClick={(e) => e.stopPropagation()}>
        <div className="note-modal-title">{t("inventory.noteModal.title")}</div>
        <textarea
          className="note-modal-textarea"
          value={note}
          autoFocus
          onFocus={handleFocus}
          onBlur={handleBlur}
          onChange={(e) => setNote(e.currentTarget.value.slice(0, MAX_LENGTH))}
          placeholder={t("inventory.noteModal.placeholder")}
          maxLength={MAX_LENGTH}
        />
        <div className="note-modal-counter">{note.length}/{MAX_LENGTH}</div>
        <div className="note-modal-buttons">
          <button className="note-modal-button cancel" onClick={handleCancel}>{t("common.cancel")}</button>
          <button className="note-modal-button save" onClick={handleSave}>{t("inventory.noteModal.save")}</button>
        </div>
      </div>
    </div>
  );
};

export default NoteModal;

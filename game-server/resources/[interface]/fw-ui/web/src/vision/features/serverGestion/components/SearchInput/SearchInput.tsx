import React from 'react';
import styles from './SearchInput.module.scss';
import { useT } from '@/i18n';

interface SearchInputProps {
    value: string;
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    placeholder?: string;
    className?: string;
    onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}

const SearchInput: React.FC<SearchInputProps> = ({ value, onChange, placeholder, className, onKeyDown }) => {
    const t = useT();
    const finalPlaceholder = placeholder ?? t("serverGestion.components.searchInput.placeholder");
    return (
        <input
            className={`${styles.searchInput} ${className ?? ''}`}
            type="text"
            placeholder={finalPlaceholder}
            value={value}
            onChange={onChange}
            onKeyDown={onKeyDown}
        />
    );
};

export default SearchInput;

import { useState } from 'react';
import { fetchNui } from "@/hook";
import { getCdnUrl2 } from "@/utils/misc";
import { useT } from "@/i18n";

interface TransferProps {
    data: {
        visible: boolean;
    };
}

const TransferComponent: React.FC<TransferProps> = ({ data }) => {
    const t = useT();
    const [isVisible] = useState(data.visible);
    const [dataTransfer, setDataTransfer] = useState<{ iban: string; montant: string; message: string }>({ iban: '', montant: '', message: '' });

    const handleChange = (key: 'iban' | 'montant' | 'message', value: string) => {
        setDataTransfer(prev => ({ ...prev, [key]: value }));
    };

    const handleSubmit = () => {
        const n = Number(dataTransfer.montant);
        if (dataTransfer.iban.length > 7 && Number.isFinite(n) && n > 0) {
            fetchNui("nui:banking:transfer", { ...dataTransfer, montant: String(n) });
            setDataTransfer({ iban: '', montant: '', message: '' });
        }
    };

    return isVisible ? (
        <div className="banking__component__transfer">
            <div className="banking__component__transfer__label">{t('banking.transfer.title')}</div>

            <div className="banking__component__transfer__field">
                <div className="banking__component__transfer__field__label">{t('banking.transfer.iban')}</div>
                <div className="banking__component__transfer__field__iban">
                    <input
                        type="text"
                        className="banking__component__transfer__field__input"
                        value={dataTransfer.iban}
                        onChange={(e) => handleChange("iban", e.target.value)}
                    />
                    {dataTransfer.iban.length > 7 && (
                        <img className="banking__component__transfer__field__iban__check" src={getCdnUrl2("assets/icons/check_invoice.svg")} alt="" />
                    )}
                </div>
            </div>

            <div className="banking__component__transfer__field">
                <div className="banking__component__transfer__field__label">{t('banking.transfer.amount')}</div>
                <input
                    type="number"
                    min={1}
                    step={1}
                    className="banking__component__transfer__field__input"
                    value={dataTransfer.montant}
                    onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') return handleChange("montant", '');
                        const n = Number(raw);
                        if (!Number.isFinite(n) || n < 0) return;
                        handleChange("montant", String(n));
                    }}
                />
            </div>

            <div className="banking__component__transfer__field">
                <div className="banking__component__transfer__field__label">{t('banking.transfer.message')}</div>
                <textarea
                    className="banking__component__transfer__field__textarea"
                    value={dataTransfer.message}
                    onChange={(e) => handleChange("message", e.target.value)}
                />
            </div>

            <div className="banking__component__transfer__submit" onClick={handleSubmit}>{t('banking.transfer.payment')}</div>
        </div>
    ) : null;
};

export default TransferComponent;

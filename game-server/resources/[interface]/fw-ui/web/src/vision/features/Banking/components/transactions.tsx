import { useState } from 'react';
import { getCurrencySymbol } from "@/utils/currency";
import { useT } from "@/i18n";

interface TransactionsProps {
    data: {
        visible: boolean;
        history: any;
    };
}

const TransactionsComponent: React.FC<TransactionsProps> = ({ data }) => {
    const t = useT();
    const [isVisible] = useState(data.visible);
    const history = Array.isArray(data.history) ? data.history : [];

    const LabelFromType: Record<string, string> = {
        withdraw: t('banking.transactions.types.withdraw'),
        deposit: t('banking.transactions.types.deposit'),
        transfer: t('banking.transactions.types.transfer'),
        payment: t('banking.transactions.types.payment'),
    };

    const getAmountDisplay = (amount: string) => {
        const isPositive = amount.includes('GREEN') || amount.includes('~g~');
        const cleanAmount = amount
            .replace(/~HUD_COLOUR_GREEN~/g, '')
            .replace(/~HUD_COLOUR_RED~/g, '')
            .replace(/~[a-zA-Z]~/g, '');
        return {
            text: isPositive ? `+\u00A0${cleanAmount}${getCurrencySymbol()}` : `-\u00A0${cleanAmount}${getCurrencySymbol()}`,
            className: isPositive ? 'banking__component__transactions__list_item__montant--positive' : 'banking__component__transactions__list_item__montant--negative',
        };
    };

    return isVisible ? (
        <div className="banking__component__transactions">
            <div className="banking__component__transactions__label">{t('banking.transactions.title')}</div>
            <div className="banking__component__transactions__nav">
                <div className="banking__component__transactions__nav__nom">{t('banking.transactions.columns.name')}</div>
                <div className="banking__component__transactions__nav__date">{t('banking.transactions.columns.date')}</div>
                <div className="banking__component__transactions__nav__montant">{t('banking.transactions.columns.amount')}</div>
                <div className="banking__component__transactions__nav__statut">{t('banking.transactions.columns.status')}</div>
            </div>

            <div className="banking__component__transactions__list">
                {history
                    .sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime())
                    .map((transaction: any, index: number) => {
                        const amount = getAmountDisplay(transaction.amount);
                        return (
                            <div key={index} className="banking__component__transactions__list_item">
                                {transaction.img ? <img src={transaction.img} alt="" /> : <span />}{/* fw : pas d’icône par transaction */}
                                <div className="banking__component__transactions__list_item__name">{transaction.label}</div>
                                <div className="banking__component__transactions__list_item__date">{transaction.date}</div>
                                <div className={`banking__component__transactions__list_item__montant ${amount.className}`}>{amount.text}</div>
                                <div className="banking__component__transactions__list_item__status">{LabelFromType[transaction.status] ?? transaction.status}</div>
                            </div>
                        );
                    })}
            </div>
        </div>
    ) : null;
};

export default TransactionsComponent;

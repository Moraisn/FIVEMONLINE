import { useState } from 'react';
import { fetchNui, useImageUrl } from '@/hook';
import { getCdnUrl2 } from "@/utils/misc";
import { getCurrencySymbol } from "@/utils/currency";
import { useT } from "@/i18n";

interface MyAccountProps {
    data: {
        visible: boolean;
        type: 'account' | 'deposit' | 'withdraw';
        society: boolean;
        bank: number;
        limit: number;
        card: {
            number: string;
            date: string;
            name: string;
        };
        maxAmount: string;
        isPremium: boolean;
        isPremiumPlus: boolean;
    };
}

const CardDisplay: React.FC<{ card: { number: string; date: string; name: string }; society: boolean; isPremium: boolean; isPremiumPlus: boolean }> = ({ card, society, isPremium, isPremiumPlus }) => {
    const t = useT();
    const cardStandard = useImageUrl('banking_card', getCdnUrl2("assets/banking/card.png"));
    const cardPremium = useImageUrl('banking_card_premium', getCdnUrl2("assets/banking/card_premium.png"));
    const cardPremiumPlus = useImageUrl('banking_card_premiumplus', getCdnUrl2("assets/banking/card_premiumplus.png"));
    const cardSociety = useImageUrl('banking_card_society', getCdnUrl2("assets/banking/card_society.png"));

    const getCardImage = () => {
        if (society) return cardSociety;
        if (isPremiumPlus) return cardPremiumPlus;
        if (isPremium) return cardPremium;
        return cardStandard;
    };

    const getCardAlt = () => {
        if (society) return t('banking.card.altSociety');
        if (isPremiumPlus) return t('banking.card.altPremiumPlus');
        if (isPremium) return t('banking.card.altPremium');
        return t('banking.card.altStandard');
    };

    return (
        <div className="banking__card">
            <img src={getCardImage()} alt={getCardAlt()} className="banking__card__img" />
            <div className="banking__card__number">{card.number}</div>
            <div className="banking__card__expire">
                <span className="banking__card__expire__label">{t('banking.card.expire')}</span>
                <span className="banking__card__expire__date">{card.date}</span>
            </div>
            <div className="banking__card__name">{card.name}</div>
        </div>
    );
};

const formatMoney = (amount: number) => Math.round(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

const MyAccountComponent: React.FC<MyAccountProps> = ({ data }) => {
    const t = useT();
    const [activeTab, setActiveTab] = useState<'account' | 'deposit' | 'withdraw'>(data.type);
    const [isVisible] = useState(data.visible);
    const [withdrawAmount, setWithdrawAmount] = useState<number>(0);
    const [depositAmount, setDepositAmount] = useState<number>(0);

    const handlePresetAmount = (amount: number) => {
        setWithdrawAmount(amount);
    };

    if (!isVisible) return null;

    return (
        <>
            {activeTab === 'account' && (
                <div className="banking__component__myaccount">
                    <div className="banking__component__myaccount__label">{t('banking.myAccount.title')}</div>
                    <div className="banking__component__myaccount__balance">
                        <span className="banking__component__myaccount__balance__label">{t('banking.myAccount.balance')}</span>
                        <span className="banking__component__myaccount__balance__amount">{formatMoney(data.bank)}{getCurrencySymbol()}</span>
                    </div>
                    <CardDisplay card={data.card} society={data.society} isPremium={data.isPremium} isPremiumPlus={data.isPremiumPlus} />
                    <div className="banking__component__myaccount__actions">
                        <div className="banking__component__myaccount__actions__btn" onClick={() => setActiveTab('withdraw')}>{t('banking.myAccount.withdraw')}</div>
                        <div className="banking__component__myaccount__actions__btn" onClick={() => setActiveTab('deposit')}>{t('banking.myAccount.deposit')}</div>
                    </div>
                </div>
            )}

            {activeTab === 'deposit' && (
                <div className="banking__component__myaccount banking__component__myaccount--deposit">
                    <div className="banking__component__myaccount__header">
                        <img className="banking__component__myaccount__header__back" src={getCdnUrl2("assets/banking/back.png")} alt="" onClick={() => setActiveTab('account')} />
                        <div className="banking__component__myaccount__header__title" onClick={() => setActiveTab('account')}>{t('banking.myAccount.deposit')}</div>
                    </div>
                    <div className="banking__component__myaccount__balance">
                        <span className="banking__component__myaccount__balance__label">{t('banking.myAccount.balance')}</span>
                        <span className="banking__component__myaccount__balance__amount">{formatMoney(data.bank)}{getCurrencySymbol()}</span>
                    </div>
                    <CardDisplay card={data.card} society={data.society} isPremium={data.isPremium} isPremiumPlus={data.isPremiumPlus} />
                    <div className="banking__component__myaccount__form">
                        <div className="banking__component__myaccount__form__limit">{t('banking.myAccount.depositLimit', `${data.maxAmount ?? "2000"}${getCurrencySymbol()}`)}</div>
                        <div className="banking__component__myaccount__form__progress">
                            <div className="banking__component__myaccount__form__progress__bar" style={{ width: `${data.limit}%` }} />
                        </div>
                        <input
                            type="number"
                            placeholder={t('banking.myAccount.amountPlaceholder')}
                            value={depositAmount || ''}
                            min={1}
                            step={1}
                            onChange={(e) => {
                                const n = Number(e.target.value);
                                setDepositAmount(!Number.isFinite(n) || n < 0 ? 0 : n);
                            }}
                            className="banking__component__myaccount__form__input"
                        />
                    </div>
                    <div
                        className="banking__component__myaccount__submit"
                        onClick={() => {
                            if (!Number.isFinite(depositAmount) || depositAmount <= 0) return;
                            fetchNui("nui:banking:deposit", depositAmount);
                        }}
                    >
                        {t('banking.myAccount.depositAction')}
                    </div>
                </div>
            )}

            {activeTab === 'withdraw' && (
                <div className="banking__component__myaccount banking__component__myaccount--withdraw">
                    <div className="banking__component__myaccount__header">
                        <img className="banking__component__myaccount__header__back" src={getCdnUrl2("assets/banking/back.png")} alt="" onClick={() => setActiveTab('account')} />
                        <div className="banking__component__myaccount__header__title" onClick={() => setActiveTab('account')}>{t('banking.myAccount.withdraw')}</div>
                    </div>
                    <div className="banking__component__myaccount__balance">
                        <span className="banking__component__myaccount__balance__label">{t('banking.myAccount.balance')}</span>
                        <span className="banking__component__myaccount__balance__amount">{formatMoney(data.bank)}{getCurrencySymbol()}</span>
                    </div>
                    <CardDisplay card={data.card} society={data.society} isPremium={data.isPremium} isPremiumPlus={data.isPremiumPlus} />
                    <div className="banking__component__myaccount__form">
                        <input
                            type="number"
                            min={1}
                            step={1}
                            placeholder={t('banking.myAccount.amountPlaceholder')}
                            value={withdrawAmount || ''}
                            onChange={(e) => {
                                const n = Number(e.target.value);
                                setWithdrawAmount(!Number.isFinite(n) || n < 0 ? 0 : n);
                            }}
                            className="banking__component__myaccount__form__input"
                        />
                    </div>
                    <div className="banking__component__myaccount__presets">
                        <div className="banking__component__myaccount__presets__btn" onClick={() => handlePresetAmount(100)}>100 {getCurrencySymbol()}</div>
                        <div className="banking__component__myaccount__presets__btn" onClick={() => handlePresetAmount(500)}>500 {getCurrencySymbol()}</div>
                        <div className="banking__component__myaccount__presets__btn" onClick={() => handlePresetAmount(1000)}>1000 {getCurrencySymbol()}</div>
                        <div className="banking__component__myaccount__presets__btn" onClick={() => handlePresetAmount(2000)}>2000 {getCurrencySymbol()}</div>
                    </div>
                    <div
                        className="banking__component__myaccount__submit"
                        onClick={() => {
                            if (!Number.isFinite(withdrawAmount) || withdrawAmount <= 0) return;
                            fetchNui("nui:banking:withdraw", withdrawAmount);
                        }}
                    >
                        {t('banking.myAccount.withdrawAction')}
                    </div>
                </div>
            )}
        </>
    );
};

export default MyAccountComponent;

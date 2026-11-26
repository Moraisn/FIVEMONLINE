import Portrait from "@/components/Portrait";
import { useState } from 'react';
import { fetchNui, useImageUrl } from "@/hook";
import { getCdnUrl2 } from "@/utils/misc";
import { useT } from "@/i18n";

interface NavbarProps {
    data: {
        visible: boolean;
        name: string;
        current: string;
        type: string;
        accounts: { iban: string; label: string; type: string }[];
        isBoss: boolean;
        mugshot: string;
    };
}

const NavbarComponent: React.FC<NavbarProps> = ({ data }) => {
    const t = useT();
    const [isVisible] = useState(data.visible);
    const logo = useImageUrl('banking_logo', getCdnUrl2("assets/banking/logo.png"));

    return isVisible ? (
        <div className="banking__navbar">
            <img src={logo} alt="" className="banking__navbar__img" />

            <div className="banking__navbar__item">
                <div className="banking__navbar__item_global">{t('banking.navbar.global')}</div>
                <div className="banking__navbar__item_transactions">{t('banking.navbar.accounts')}</div>

                <div className='banking__navbar__item__accountslist'>
                    <div
                        className={"banking__navbar__item_perso" + (data.type === "player" ? " active" : "")}
                        onClick={() => fetchNui("nui:banking:account", "player")}
                    >
                        {data.name}
                    </div>
                    {data.accounts.map((account) => (
                        <div
                            key={account.iban}
                            className={"banking__navbar__item_accounts" + (data.current === account.iban ? " active" : "")}
                            onClick={() => fetchNui("nui:banking:account", account.type)}
                        >
                            {account.label}
                        </div>
                    ))}
                </div>

                <div className="banking__navbar__item_profile">
                    <div className="banking__navbar__item_profile_top">
                        <Portrait src={data.mugshot} alt="" className="banking__navbar__item_profile_img" />
                        <div className="banking__navbar__item_profile_name">{data.name}</div>
                    </div>
                    <div className="banking__navbar__item_profile_type">{t('banking.navbar.personalAccount')}</div>
                </div>
            </div>
        </div>
    ) : null;
};

export default NavbarComponent;

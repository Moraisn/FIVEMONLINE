import styles from "./orgaNavigation.module.scss"
import { useT } from "@/i18n";

type Props = {
    currentNavigation: string,
    setCurrentNavigation: (navigation: string) => void,
    showInvoices?: boolean,
}

const OrgaNavigation = ({currentNavigation, setCurrentNavigation, showInvoices}: Props) => {
    const t = useT();
    const NAVIGATIONS = [
        {label: t("orgaManagement.navigation.info"), id: 'info'},
        {label: t("orgaManagement.navigation.management"), id: 'management'},
        {label: t("orgaManagement.navigation.members"), id: 'members'},
        {label: t("orgaManagement.navigation.properties"), id: 'properties'},
        ...(showInvoices ? [{label: t("orgaManagement.navigation.invoices"), id: 'invoices'}] : []),
    ];
    return (
        <div className={styles.navigation}>
            {
                NAVIGATIONS.map((e, i) => (
                    <div
                        key={'navigation' + i}
                        className={`${styles.buttonElement} ${currentNavigation == e.id ? styles.selected : ""}`}
                        onClick={() => {
                            setCurrentNavigation(e.id);
                        }}
                    >{e.label}</div>
                ))
            }
        </div>
    );
};

export default OrgaNavigation;
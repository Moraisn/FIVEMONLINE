import styles from "./invoiceContainer.module.scss";
import React from "react";
import { fetchNui } from "@/hook";
import { useT } from "@/i18n";

type TInvoice = {
    id: number;
    senderName: string;
    receiverName: string;
    total: number;
    itemsCount: number;
    createdAt: string;
};

type ListResponse = {
    ok: boolean;
    reason?: string;
    invoices?: TInvoice[];
    truncated?: boolean;
};

// Les dates arrivent au format SQL ("2026-08-02 04:17:33") : on les rend
// lisibles sans dépendre du fuseau interprété par le navigateur.
const fmtDate = (raw: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(raw || "");
    if (!m) return raw || "—";
    return `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}`;
};

const InvoiceContainer = () => {
    const t = useT();
    const [invoices, setInvoices] = React.useState<TInvoice[] | null>(null);
    const [denied, setDenied] = React.useState(false);
    const [confirmId, setConfirmId] = React.useState<number | null>(null);

    const load = React.useCallback(() => {
        fetchNui<ListResponse>("nui:orgaManagement:invoices:list")
            .then((res) => {
                if (!res || !res.ok) {
                    setDenied(true);
                    setInvoices([]);
                    return;
                }
                setDenied(false);
                setInvoices(res.invoices ?? []);
            })
            .catch(() => setInvoices([]));
    }, []);

    React.useEffect(() => { load(); }, [load]);

    // Double clic volontaire : la suppression est définitive et le destinataire
    // perd la facture de son côté.
    const remove = (id: number) => {
        if (confirmId !== id) {
            setConfirmId(id);
            setTimeout(() => setConfirmId((cur) => (cur === id ? null : cur)), 4000);
            return;
        }
        setConfirmId(null);
        fetchNui<{ ok: boolean }>("nui:orgaManagement:invoices:delete", { id })
            .then((res) => {
                if (res && res.ok) {
                    setInvoices((prev) => (prev ? prev.filter((i) => i.id !== id) : prev));
                }
            })
            .catch(() => { });
    };

    const total = (invoices ?? []).reduce((acc, i) => acc + (i.total || 0), 0);

    return (
        <div className={`${styles.subContainer} ${styles.invoices}`}>
            <div className={styles.title} style={{ marginTop: -13, transform: "translateX(-3px)" }}>
                {t("orgaManagement.invoices.title")}
            </div>

            <div className={styles.summary}>
                <div className={styles.card}>
                    <p className={styles.cardValue}>{(invoices ?? []).length}</p>
                    <p className={styles.cardLabel}>{t("orgaManagement.invoices.unpaidCount")}</p>
                </div>
                <div className={styles.card}>
                    <p className={styles.cardValue}>{total.toLocaleString("fr-FR")} $</p>
                    <p className={styles.cardLabel}>{t("orgaManagement.invoices.unpaidTotal")}</p>
                </div>
            </div>

            <div className={styles.label}>{t("orgaManagement.invoices.listLabel")}</div>

            {invoices === null ? (
                <div className={styles.empty}>{t("orgaManagement.invoices.loading")}</div>
            ) : denied ? (
                <div className={styles.empty}>{t("orgaManagement.invoices.denied")}</div>
            ) : invoices.length === 0 ? (
                <div className={styles.empty}>{t("orgaManagement.invoices.empty")}</div>
            ) : (
                <div className={styles.list}>
                    {invoices.map((invoice) => (
                        <div key={invoice.id} className={styles.row}>
                            <span className={styles.rowId}>#{invoice.id}</span>
                            <div className={styles.rowMain}>
                                <span className={styles.rowName}>{invoice.receiverName}</span>
                                <span className={styles.rowSub}>
                                    {t("orgaManagement.invoices.issuedBy", invoice.senderName)} · {fmtDate(invoice.createdAt)}
                                </span>
                            </div>
                            <span className={styles.rowTotal}>{(invoice.total || 0).toLocaleString("fr-FR")} $</span>
                            <span
                                className={`${styles.rowAction} ${confirmId === invoice.id ? styles.rowConfirm : ""}`}
                                onClick={() => remove(invoice.id)}
                            >
                                {confirmId === invoice.id
                                    ? t("orgaManagement.invoices.confirm")
                                    : t("orgaManagement.invoices.delete")}
                            </span>
                        </div>
                    ))}
                </div>
            )}

            <span className={styles.refresh} onClick={load}>{t("orgaManagement.invoices.refresh")}</span>
        </div>
    );
};

export default InvoiceContainer;

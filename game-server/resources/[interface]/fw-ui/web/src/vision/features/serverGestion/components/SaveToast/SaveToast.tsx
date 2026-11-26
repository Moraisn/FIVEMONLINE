import React from "react";
import { useSaveToastStore } from "@/store/useSaveToastStore";
import styles from "./SaveToast.module.scss";

const SaveToast: React.FC = () => {
    const visible = useSaveToastStore((s) => s.visible);
    const message = useSaveToastStore((s) => s.message);

    return (
        <div className={`${styles.toast} ${visible ? styles.visible : ""}`}>
            <span className={styles.dot} />
            <span className={styles.label}>{message}</span>
        </div>
    );
};

export default SaveToast;

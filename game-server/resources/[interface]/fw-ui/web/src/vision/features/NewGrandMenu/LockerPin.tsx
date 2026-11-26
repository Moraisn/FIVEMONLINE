import { useEffect, useRef, useState } from "react";
import { FiCheck, FiKey, FiTrash2 } from "react-icons/fi";
import { fetchNui } from "@/hook";
import LockerKeypad from "./LockerKeypad";
import "./locker-pin.scss";

type Mode = "create" | "change" | "open" | "status";

const messages: Record<string, string> = {
    saved: "Code PIN enregistré.",
    free: "Ce casier est accessible sans code.",
    invalid: "Code incorrect.",
    occupied: "Le casier doit être vide et vous devez être seul à le consulter.",
    alreadySet: "Ce casier a déjà un code.",
    wait: "Trop de tentatives. Réessayez dans une minute.",
    denied: "Accès refusé.",
    unavailable: "Le casier est indisponible.",
};

async function access(number: number, mode: Mode, pin?: string, previousPin?: string) {
    const result = await fetchNui<{status?: string}>(mode === "status" ? "nui:jobcasier:status" : "nui:jobcasier:access", { number, mode, pin, previousPin });
    return result?.status || "unavailable";
}

export function LockerPinControls({number, pin, empty, onSaved}: {number: number; pin: string; empty: boolean; onSaved: (value: string) => void}) {
    const [digits, setDigits] = useState(pin || "0000");
    const [creating, setCreating] = useState(false);
    const [message, setMessage] = useState("");
    const [busy, setBusy] = useState(false);
    const sending = useRef(false);
    async function save(value: string) {
        if (sending.current || !empty) return;
        sending.current = true;
        setBusy(true);
        try {
            const status = await access(number, pin ? "change" : "create", value, pin || undefined);
            if (status === "saved" || status === "free") {
                onSaved(value);
                setCreating(false);
                setDigits(value || "0000");
                setMessage(status === "free" ? "PIN supprimé" : "PIN enregistré");
            } else setMessage(messages[status] ?? messages.unavailable);
        } catch { setMessage(messages.unavailable); }
        finally { sending.current = false; setBusy(false); }
    }
    useEffect(() => {
        if (!message) return;
        const timer = window.setTimeout(() => setMessage(""), 2500);
        return () => window.clearTimeout(timer);
    }, [message]);

    if (!empty || (!pin && !creating)) return (
        <button className="navigation locker-add-pin" type="button" disabled={!empty}
            title={empty ? "Définir un code PIN" : "Videz le casier pour configurer son PIN"}
            aria-label="Définir un code PIN" onClick={()=>{setDigits("0000"); setMessage(""); setCreating(true);}}>
            <FiKey aria-hidden="true"/>
        </button>
    );
    return <form className="locker-controls" aria-label="Code du casier" onSubmit={e=>{e.preventDefault(); if (digits) void save(digits);}}>
        <input className="navigation locker-pin-value" aria-label="Code PIN du casier" title="Code PIN" inputMode="numeric" maxLength={4} value={digits}
            onChange={e=>setDigits(e.target.value.replace(/\D/g, ""))}/>
        <button className="navigation locker-pin-save" type="submit" disabled={busy || !digits} aria-label="Valider le PIN" title="Valider le PIN"><FiCheck aria-hidden="true" /></button>
        <button className="navigation locker-pin-delete" type="button" disabled={busy} aria-label="Supprimer le PIN" title="Supprimer le PIN"
            onClick={()=>{if (pin) void save(""); else setCreating(false);}}><FiTrash2 aria-hidden="true" /></button>
        {message && <span role="status">{message}</span>}
    </form>;
}

type AccessProps = {
    number: number;
    actionRef: React.RefObject<HTMLButtonElement>;
    onCancel: () => void;
    onError: (message: string) => void;
};

export function LockerAccess({number, actionRef, onCancel, onError}: AccessProps) {
    const [resolved, setResolved] = useState({slot: NaN, status: "loading"});
    const [padSlot, setPadSlot] = useState<number | null>(null);
    const sending = useRef(false);
    const selected = Number.isInteger(number);
    const locked = selected && resolved.status === "pin";
    const ready = selected && number === resolved.slot;

    function resolve(slot: number, status: string) {
        if (status === "pin") setPadSlot(slot);
        setResolved({slot, status});
    }
    useEffect(() => {
        if (!Number.isInteger(number)) {
            setResolved({slot: NaN, status: "loading"});
            setPadSlot(null);
            return;
        }
        let current = true;
        access(number, "status").then(value => {
            if (current) resolve(number, value);
        }).catch(() => { if (current) resolve(number, "unavailable"); });
        return () => { current = false; };
    }, [number]);

    async function open() {
        if (!ready || sending.current) return;
        sending.current = true;
        try { resolve(number, await access(number, "open")); }
        catch { resolve(number, "unavailable"); }
        finally { sending.current = false; }
    }

    return <div className="locker-access" data-locked={locked}>
        <button ref={actionRef} type="button" className="newgrandcatalogue__navbar__button__buyType2"
            aria-hidden={locked} disabled={locked || !ready || resolved.status === "open"} onClick={open}>Ouvrir</button>
        <div className="locker-access__pad" aria-hidden={!locked} ref={el => { if (el) el.inert = !locked || !ready; }}>
            <div className="locker-access__clip">
                {padSlot !== null && <LockerKeypad key={padSlot} active={locked && ready} submit={pin=>access(padSlot, "open", pin)} onCancel={onCancel} onError={onError}/>}
            </div>
        </div>
        {ready && ["denied", "unavailable"].includes(resolved.status) && <span role="status">{messages[resolved.status]}</span>}
    </div>;
}

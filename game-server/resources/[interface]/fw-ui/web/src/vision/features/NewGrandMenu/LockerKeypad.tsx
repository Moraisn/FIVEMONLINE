import { useEffect, useRef, useState } from "react";
import { FiDelete } from "react-icons/fi";
import tap from "@assets/sounds/keypadTap.wav";
import unlock from "@assets/sounds/keypadUnlock.wav";
import denied from "@assets/sounds/lockerDenied.wav";

function sound(url: string, volume: number) {
    const audio = new Audio(url);
    audio.volume = volume;
    void audio.play().catch(() => {});
}

type Props = {
    active?: boolean;
    submit: (pin: string) => Promise<string>;
    onCancel: () => void;
    onError?: (message: string) => void;
};

export default function LockerKeypad({active = true, submit, onCancel, onError}: Props) {
    const [digits, setDigits] = useState("");
    const [state, setState] = useState<"ready" | "pending" | "accepted">("ready");
    const [error, setError] = useState("");
    const root = useRef<HTMLDivElement>(null);
    const lastHover = useRef(0);
    const sending = useRef(false);
    const generation = useRef(0);
    useEffect(() => {
        if (active) {
            root.current?.focus({preventScroll:true});
        } else {
            setDigits("");
            sending.current = false;
            setState("ready");
            setError("");
        }
        return () => {
            generation.current++;
        };
    }, [active]);
    function digit(n: string) {
        if (sending.current || digits.length >= 4) return;
        const next = digits + n;
        setDigits(next);
        setError("");
        sound(tap, .08);
        if (next.length === 4) void validate(next);
    }
    function erase() {
        if (sending.current) return;
        setDigits(prev => prev.slice(0, -1));
        setError("");
    }
    async function validate(value = digits) {
        if (sending.current || !value) return;
        const attempt = generation.current;
        sending.current = true;
        setState("pending");
        let result: string;
        try {
            [result] = await Promise.all([submit(value), new Promise(resolve => window.setTimeout(resolve, 180))]);
        } catch { result = "unavailable"; }
        if (attempt !== generation.current) return;
        if (result === "open") {
            setState("accepted");
            sound(unlock, .11);
            return;
        }
        sending.current = false;
        setState("ready");
        setDigits("");
        const message = result === "invalid" ? "Code incorrect" : result === "wait" ? "Réessaie dans une minute" : result === "occupied" ? "Casier occupé" : "Accès indisponible";
        if (onError) onError(message);
        else setError(message);
        sound(denied, .07);
        if (active) root.current?.focus({preventScroll:true});
    }
    const hover = (event: React.PointerEvent) => {
        if (event.pointerType !== "mouse" || sending.current || performance.now() - lastHover.current < 110) return;
        lastHover.current = performance.now();
        sound(tap, .024);
    };
    return <div className="locker-keypad" role="group" aria-label="Digicode du casier" tabIndex={-1} ref={root}
        data-state={state}
        onKeyDown={event => {
            const number = /^Numpad[0-9]$/.test(event.code);
            if (!number && !["Backspace", "Escape", "Delete", "Enter"].includes(event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            if (event.repeat || sending.current) return;
            if (number) digit(event.code.slice(-1));
            else if (event.key === "Enter") void validate();
            else if (event.key === "Backspace") erase();
        }}
        onKeyUp={event => {
            if (["Escape", "Delete", "Backspace", "Enter"].includes(event.key)) {
                event.preventDefault();
                event.stopPropagation();
                if (!sending.current && (event.key === "Escape" || event.key === "Delete")) onCancel();
            }
        }}>
        <div className="locker-keypad__display">
            <div aria-label={`${digits.length} chiffres saisis`} className="locker-keypad__slots">
                {[0,1,2,3].map(i => <i key={i} data-filled={i < digits.length}/>)}
            </div>
            <span role="status">{error || (state === "accepted" ? "Validé" : state === "pending" ? "Vérification…" : "")}</span>
            <button type="button" aria-label="Effacer le dernier chiffre" onClick={erase} disabled={!digits || sending.current}><FiDelete/></button>
        </div>
        <div className="locker-keypad__keys">
            {["1","2","3","4","5","6","7","8","9","0"].map(n =>
                <button type="button" key={n} disabled={state !== "ready"} onPointerEnter={hover} onClick={() => digit(n)}>{n}</button>)}
            <button className="locker-keypad__validate" type="button" title="Valider" aria-label="Valider le code PIN" aria-disabled={!digits || state !== "ready"}
                onPointerEnter={hover} onClick={() => void validate()}><i/></button>
        </div>
    </div>;
}

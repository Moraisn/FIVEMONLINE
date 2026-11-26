// fw : Serveur (D-116) — ressources (démarrer / arrêter / redémarrer) et redémarrage programmé. Pas de console libre.
import { useEffect, useMemo, useState } from 'react';
import Button from '../components/Button/Button';
import { SectionHeader } from '../components/ListGroup';
import { errorText, rpc } from './api';
import styles from './fw.module.scss';

interface Res { name: string; state: string; protected: boolean }
const MOCK: Res[] = [
    { name: 'fw-core', state: 'started', protected: true }, { name: 'fw-ui', state: 'started', protected: true },
    { name: 'fw-loadscreen', state: 'started', protected: false }, { name: 'pma-voice', state: 'stopped', protected: false },
];
const STATE: Record<string, string> = { started: 'Démarrée', stopped: 'Arrêtée', starting: 'Démarrage…', stopping: 'Arrêt…' };

export default function ServerFrame() {
    const [list, setList] = useState<Res[]>([]);
    const [query, setQuery] = useState('');
    const [minutes, setMinutes] = useState(10);
    const [msg, setMsg] = useState<string | null>(null);
    const load = async () => { const r = await rpc<Res[]>('gestion.resources', {}, MOCK); if (r.ok) setList(r.data); else setMsg(errorText(r.data)); };
    useEffect(() => { void load(); }, []);
    const filtered = useMemo(() => list.filter(r => r.name.toLowerCase().includes(query.toLowerCase())), [list, query]);
    const act = async (name: string, action: 'start' | 'stop' | 'restart') => {
        const r = await rpc('gestion.resourceAction', { name, action }, { name, state: action === 'stop' ? 'stopped' : 'started' });
        setMsg(r.ok ? `${name} : ${action === 'start' ? 'démarrée' : action === 'stop' ? 'arrêtée' : 'redémarrée'}.` : errorText(r.data));
        await load();
    };
    const restart = async (m: number | null) => {
        const r = await rpc('gestion.scheduleRestart', m === null ? {} : { minutes: m }, { scheduled: m !== null });
        setMsg(r.ok ? (m === null ? 'Redémarrage annulé.' : `Redémarrage programmé dans ${m} min (annonces automatiques).`) : errorText(r.data));
    };
    return <div className={styles.frame}>
        <SectionHeader title="Serveur" /><p className={styles.help}>Ressources et redémarrage. Les ressources critiques ne peuvent pas être arrêtées d’ici.</p>
        <div className={styles.scroll}>
            <div className={styles.listRow}>
                <span>Redémarrer dans</span>
                <input className={styles.input} style={{ width: 80 }} type="number" min={1} max={120} value={minutes} onChange={e => setMinutes(Number(e.target.value))} />
                <span className={styles.unit}>min</span>
                <Button label="Programmer" variant="warning" suppressToast onClick={() => void restart(minutes)} />
                <Button label="Annuler" suppressToast onClick={() => void restart(null)} />
            </div>
            {msg && <p className={styles.help}>{msg}</p>}
            <input className={styles.input} placeholder="Filtrer les ressources…" value={query} onChange={e => setQuery(e.target.value)} />
            <div className={styles.table}>
                {filtered.map(r => <div key={r.name} className={styles.tableRow}>
                    <span className={styles.mono}>{r.name}</span>
                    <span className={r.state === 'started' ? styles.ok : styles.muted}>{STATE[r.state] ?? r.state}</span>
                    <span className={styles.actionsRow}>
                        {r.state !== 'started' && <Button label="Démarrer" suppressToast onClick={() => void act(r.name, 'start')} />}
                        {r.state === 'started' && !r.protected && <Button label="Redémarrer" suppressToast onClick={() => void act(r.name, 'restart')} />}
                        {r.state === 'started' && !r.protected && <Button label="Arrêter" variant="danger" suppressToast onClick={() => void act(r.name, 'stop')} />}
                        {r.protected && <span className={styles.muted}>protégée</span>}
                    </span>
                </div>)}
            </div>
        </div>
    </div>;
}

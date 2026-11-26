// fw : éditeur générique d'un module de configuration (D-116), dans le style de la Gestion Vision.
// Le formulaire est généré depuis le schéma partagé avec le serveur (packages/domain/src/config) :
// une variable ajoutée au schéma apparaît ici sans autre code. Le serveur revalide tout à l'enregistrement.
import { useEffect, useMemo, useState } from 'react';
import type { ConfigModule } from '../../../../../../../../../../packages/domain/src/config/modules.ts';
import type { Field } from '../../../../../../../../../../packages/domain/src/config/fields.ts';
import { defaultOf } from '../../../../../../../../../../packages/domain/src/config/fields.ts';
import FieldRow from '../components/FieldRow/FieldRow';
import Toggle from '../components/Toggle/Toggle';
import Button from '../components/Button/Button';
import CustomSelect from '../components/CustomSelect/CustomSelect';
import { SectionHeader } from '../components/ListGroup';
import { myPosition, teleport, type Pos } from './api';
import styles from './fw.module.scss';

type Obj = Record<string, unknown>;

/** « un braquage » / « une mission ». */
const art = (f: { itemLabel: string; feminine?: boolean }, kind: 'un' | 'ce' | 'aucun') =>
    `${{ un: f.feminine ? 'une' : 'un', ce: f.feminine ? 'cette' : 'ce', aucun: f.feminine ? 'Aucune' : 'Aucun' }[kind]} ${f.itemLabel}`;

const fmt = (p: Pos | null | undefined) => p ? `${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}${p.w !== undefined ? ` · ${p.w.toFixed(0)}°` : ''}` : 'Non définie';

function PositionInput({ value, heading, optional, onChange }: { value: Pos | null; heading?: boolean; optional?: boolean; onChange: (p: Pos | null) => void }) {
    return <div className={styles.posInput}>
        <span className={value ? styles.posSet : styles.posUnset}>{fmt(value)}</span>
        <Button label="Ma position" suppressToast onClick={async () => {
            const p = await myPosition();
            if (p) onChange(heading ? p : { x: p.x, y: p.y, z: p.z });
        }} />
        {value && <Button label="Y aller" suppressToast onClick={() => teleport(value)} />}
        {value && optional && <Button label="Retirer" variant="danger" suppressToast onClick={() => onChange(null)} />}
    </div>;
}

function ListOfStrings({ value, onChange, placeholder, max }: { value: string[]; onChange: (v: string[]) => void; placeholder: string; max: number }) {
    const [draft, setDraft] = useState('');
    return <div className={styles.stack}>
        {value.map((item, i) => <div key={i} className={styles.listRow}>
            <input className={styles.input} value={item} onChange={e => onChange(value.map((v, j) => j === i ? e.target.value : v))} />
            <Button label="Retirer" variant="danger" suppressToast onClick={() => onChange(value.filter((_, j) => j !== i))} />
        </div>)}
        {value.length < max && <div className={styles.listRow}>
            <input className={styles.input} value={draft} placeholder={placeholder} onChange={e => setDraft(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && draft.trim()) { onChange([...value, draft.trim()]); setDraft(''); } }} />
            <Button label="Ajouter" suppressToast disabled={!draft.trim()} onClick={() => { onChange([...value, draft.trim()]); setDraft(''); }} />
        </div>}
    </div>;
}

function FieldInput({ field, value, onChange }: { field: Field; value: unknown; onChange: (v: unknown) => void }) {
    switch (field.type) {
        case 'bool': return <Toggle checked={value === true} onChange={onChange} />;
        case 'int': case 'number': return <div className={styles.numberRow}>
            <input className={styles.input} type="number" min={field.min} max={field.max} step={field.type === 'int' ? 1 : field.step ?? 0.1}
                value={typeof value === 'number' ? value : ''} onChange={e => onChange(e.target.value === '' ? field.min : Number(e.target.value))} />
            {field.unit && <span className={styles.unit}>{field.unit}</span>}
            <span className={styles.bounds}>{field.min} – {field.max}</span>
        </div>;
        case 'text': return field.multiline
            ? <textarea className={styles.input} maxLength={field.max} value={String(value ?? '')} onChange={e => onChange(e.target.value)} />
            : <input className={styles.input} maxLength={field.max} value={String(value ?? '')} onChange={e => onChange(e.target.value)} />;
        case 'url': case 'snowflake':
            return <input className={styles.input} value={String(value ?? '')} placeholder={field.type === 'url' ? 'https://…' : '123456789012345678'} onChange={e => onChange(e.target.value.trim())} />;
        case 'color': return <div className={styles.colorRow}>
            <input type="color" value={String(value ?? '#FFFFFF')} onChange={e => onChange(e.target.value.toUpperCase())} />
            <span className={styles.unit}>{String(value ?? '')}</span>
        </div>;
        case 'select': return <CustomSelect options={field.options.map(o => ({ value: o.value, label: o.label }))} value={String(value)} onChange={(v: string) => onChange(v)} />;
        case 'position': return <PositionInput value={(value as Pos) ?? null} heading={field.heading} optional={field.optional} onChange={onChange} />;
        case 'textList': return <ListOfStrings value={(value as string[]) ?? []} onChange={onChange} placeholder="Nouvelle ligne…" max={field.maxItems} />;
        case 'urlList': return <ListOfStrings value={(value as string[]) ?? []} onChange={onChange} placeholder="https://…" max={field.maxItems} />;
        case 'positionList': {
            const list = (value as Pos[]) ?? [];
            return <div className={styles.stack}>
                {list.map((p, i) => <div key={i} className={styles.listRow}>
                    <span className={styles.posSet}>#{i + 1} · {fmt(p)}</span>
                    <Button label="Y aller" suppressToast onClick={() => teleport(p)} />
                    <Button label="Retirer" variant="danger" suppressToast onClick={() => onChange(list.filter((_, j) => j !== i))} />
                </div>)}
                {list.length < field.maxItems && <Button label="Ajouter ma position" suppressToast onClick={async () => {
                    const p = await myPosition();
                    if (p) onChange([...list, field.heading ? p : { x: p.x, y: p.y, z: p.z }]);
                }} />}
            </div>;
        }
        case 'list': return null; // rendu par ListEditor
    }
}

function Fields({ fields, value, onChange }: { fields: Record<string, Field>; value: Obj; onChange: (v: Obj) => void }) {
    return <div className={styles.fields}>
        {Object.entries(fields).filter(([, f]) => f.type !== 'list').map(([key, f]) => <div key={key} id={`field-${key}`}>
            <FieldRow iconText={undefined} label={f.label}>
                <FieldInput field={f} value={value[key]} onChange={v => onChange({ ...value, [key]: v })} />
            </FieldRow>
            {f.help && <p className={styles.help}>{f.help}</p>}
        </div>)}
    </div>;
}

/** Liste imbriquée (ex. étapes d'une mission) : éléments repliables, ordre modifiable. */
function NestedList({ field, value, onChange }: { field: Extract<Field, { type: 'list' }>; value: Obj[]; onChange: (v: Obj[]) => void }) {
    const [open, setOpen] = useState<number | null>(null);
    const move = (i: number, d: -1 | 1) => {
        const j = i + d;
        if (j < 0 || j >= value.length) return;
        const next = [...value];
        [next[i], next[j]] = [next[j], next[i]];
        onChange(next);
        setOpen(j);
    };
    const add = async () => {
        const base: Obj = {};
        for (const [k, f] of Object.entries(field.fields)) base[k] = defaultOf(f);
        const p = await myPosition();
        for (const [k, f] of Object.entries(field.fields)) if (f.type === 'position' && !f.optional && p) base[k] = f.heading ? p : { x: p.x, y: p.y, z: p.z };
        onChange([...value, base]);
        setOpen(value.length);
    };
    return <div className={styles.stack}>
        <SectionHeader title={field.label} count={value.length} />
        {value.map((it, i) => <div key={i} className={styles.nested}>
            <div className={styles.listRow}>
                <button type="button" className={`${styles.listItem} ${open === i ? styles.selected : ''}`} onClick={() => setOpen(open === i ? null : i)}>
                    <span className={styles.badge}>{i + 1}</span><span>{String(it[field.titleField] ?? '—')}</span>
                </button>
                <Button label="↑" suppressToast disabled={i === 0} onClick={() => move(i, -1)} />
                <Button label="↓" suppressToast disabled={i === value.length - 1} onClick={() => move(i, 1)} />
                <Button label="Retirer" variant="danger" suppressToast onClick={() => { onChange(value.filter((_, j) => j !== i)); setOpen(null); }} />
            </div>
            {open === i && <Fields fields={field.fields} value={it} onChange={v => onChange(value.map((x, j) => j === i ? v : x))} />}
        </div>)}
        {value.length < field.maxItems && <Button label={`Ajouter ${art(field, 'un')} (à ma position)`} suppressToast onClick={() => void add()} />}
    </div>;
}

function ListEditor({ field, value, onChange }: { field: Extract<Field, { type: 'list' }>; value: Obj[]; onChange: (v: Obj[]) => void }) {
    const [selected, setSelected] = useState(0);
    const item = value[selected];
    const add = async () => {
        const base: Obj = {};
        for (const [k, f] of Object.entries(field.fields)) base[k] = defaultOf(f);
        const p = await myPosition();
        for (const [k, f] of Object.entries(field.fields)) if (f.type === 'position' && !f.optional && p) base[k] = f.heading ? p : { x: p.x, y: p.y, z: p.z };
        base.id = `${String(base.id)}-${value.length + 1}`;
        onChange([...value, base]);
        setSelected(value.length);
    };
    return <div className={styles.listEditor}>
        <aside className={styles.listColumn}>
            <SectionHeader title={field.label} count={value.length} />
            <div className={styles.listItems}>
                {value.map((it, i) => <button key={i} type="button" className={`${styles.listItem} ${i === selected ? styles.selected : ''}`} onClick={() => setSelected(i)}>
                    <span className={styles.badge}>{String(it.type ?? '')}</span>
                    <span>{String(it[field.titleField] ?? '—')}</span>
                    {it.enabled === false && <span className={styles.muted}>inactif</span>}
                </button>)}
            </div>
            {value.length < field.maxItems && <Button label={`Ajouter ${art(field, 'un')}`} suppressToast onClick={() => void add()} />}
        </aside>
        <section className={styles.itemColumn}>
            {item ? <>
                <Fields fields={field.fields} value={item} onChange={v => onChange(value.map((x, i) => i === selected ? v : x))} />
                {Object.entries(field.fields).filter(([, f]) => f.type === 'list').map(([k, f]) =>
                    <NestedList key={k} field={f as Extract<Field, { type: 'list' }>} value={(item[k] as Obj[]) ?? []}
                        onChange={v => onChange(value.map((x, i) => i === selected ? { ...x, [k]: v } : x))} />)}
                <div className={styles.actionsRow}>
                    <Button label={`Supprimer ${art(field, 'ce')}`} variant="danger" suppressToast onClick={() => { onChange(value.filter((_, i) => i !== selected)); setSelected(Math.max(0, selected - 1)); }} />
                </div>
            </> : <p className={styles.muted}>{art(field, 'aucun')}. Placez-vous sur les lieux puis « Ajouter » : votre position est reprise.</p>}
        </section>
    </div>;
}

interface Props {
    module: ConfigModule;
    entry: { allowed: boolean; value: Obj | null; version: number } | undefined;
    onSave: (key: string, value: Obj, version: number) => Promise<string | null>;
}

export default function ConfigModuleFrame({ module, entry, onSave }: Props) {
    const [draft, setDraft] = useState<Obj | null>(entry?.value ?? null);
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    useEffect(() => { setDraft(entry?.value ?? null); setError(null); }, [entry]);
    const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(entry?.value ?? null), [draft, entry]);
    if (!entry?.allowed) return <div className={styles.frame}><SectionHeader title={module.label} /><p className={styles.muted}>Accès restreint (permission gestion.{module.key}).</p></div>;
    if (!draft) return <div className={styles.frame}><p className={styles.muted}>Chargement…</p></div>;
    const lists = Object.entries(module.fields).filter(([, f]) => f.type === 'list') as [string, Extract<Field, { type: 'list' }>][];
    return <div className={styles.frame}>
        <SectionHeader title={module.label} /><p className={styles.help}>{module.description}</p>
        <div className={styles.scroll}>
            <Fields fields={module.fields} value={draft} onChange={setDraft} />
            {lists.map(([key, f]) => <ListEditor key={key} field={f} value={(draft[key] as Obj[]) ?? []} onChange={v => setDraft({ ...draft, [key]: v })} />)}
        </div>
        <footer className={styles.footer}>
            {error && <span className={styles.error}>{error}</span>}
            <span className={styles.muted}>Version {entry.version}{dirty ? ' · modifications non enregistrées' : ''}</span>
            <Button label="Annuler" suppressToast disabled={!dirty || saving} onClick={() => setDraft(entry.value)} />
            <Button label="Enregistrer" variant="save" suppressToast disabled={!dirty || saving} onClick={async () => {
                setSaving(true);
                setError(await onSave(module.key, draft, entry.version));
                setSaving(false);
            }} />
        </footer>
    </div>;
}

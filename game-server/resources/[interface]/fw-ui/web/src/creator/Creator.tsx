// Créateur de personnage. Le ped est affiché par le jeu derrière l'interface (côté droit laissé libre).
import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { Section, Slider, Stepper } from './controls';
import { creatorAction, submit, updateAppearance, useCreator } from './creatorStore';
import type { Appearance } from '../../../../../../../packages/domain/src/character/appearance.ts';

type Step = 'identity' | 'heritage' | 'face' | 'hair' | 'outfit';
const STEPS: { id: Step; label: string; camera: 'face' | 'body' }[] = [
  { id: 'identity', label: 'Identité', camera: 'body' },
  { id: 'heritage', label: 'Hérédité', camera: 'face' },
  { id: 'face', label: 'Visage', camera: 'face' },
  { id: 'hair', label: 'Pilosité & yeux', camera: 'face' },
  { id: 'outfit', label: 'Tenue', camera: 'body' },
];

const FACE_GROUPS: { title: string; features: [number, string, string, string][] }[] = [
  { title: 'Nez', features: [[0, 'Largeur', 'Fin', 'Large'], [1, 'Hauteur', 'Bas', 'Haut'], [2, 'Longueur', 'Court', 'Long'], [3, 'Arête', 'Creuse', 'Saillante'], [4, 'Pointe', 'Haute', 'Basse'], [5, 'Déviation', 'Gauche', 'Droite']] },
  { title: 'Sourcils & pommettes', features: [[6, 'Sourcils — hauteur', 'Bas', 'Haut'], [7, 'Sourcils — profondeur', 'Creux', 'Proéminent'], [8, 'Pommettes — hauteur', 'Basses', 'Hautes'], [9, 'Pommettes — largeur', 'Étroites', 'Larges'], [10, 'Joues', 'Creusées', 'Pleines']] },
  { title: 'Yeux & lèvres', features: [[11, 'Ouverture des yeux', 'Ouverts', 'Plissés'], [12, 'Épaisseur des lèvres', 'Fines', 'Épaisses']] },
  { title: 'Mâchoire, menton & cou', features: [[13, 'Mâchoire — largeur', 'Étroite', 'Large'], [14, 'Mâchoire — forme', 'Ronde', 'Carrée'], [15, 'Menton — hauteur', 'Haut', 'Bas'], [16, 'Menton — longueur', 'Court', 'Long'], [17, 'Menton — largeur', 'Pointu', 'Large'], [18, 'Fossette', 'Aucune', 'Marquée'], [19, 'Cou', 'Fin', 'Épais']] },
];

const CLOTHES: [number, string][] = [[11, 'Haut'], [8, 'Sous-haut'], [3, 'Bras / gants'], [4, 'Bas'], [6, 'Chaussures']];
const OVERLAYS: [number, string, ('m' | 'f')[]][] = [[2, 'Sourcils', ['m', 'f']], [1, 'Barbe', ['m']], [8, 'Rouge à lèvres', ['f', 'm']]];

const NAME_RE = /^[A-Za-zÀ-ÖØ-öø-ÿ' -]{2,32}$/;
const ERRORS: Record<string, string> = {
  NAME_TAKEN: 'Ce nom est déjà porté par un autre personnage.',
  SLOT_LIMIT: 'Vous avez atteint le nombre maximal de personnages.',
  INVALID_PAYLOAD: 'Certaines informations sont invalides.',
  RATE_LIMITED: 'Trop de tentatives, patientez quelques secondes.',
  TIMEOUT: 'Le serveur ne répond pas. Réessayez.',
};

function setFace(i: number, v: number) {
  updateAppearance((a) => {
    const face = [...a.face];
    while (face.length < 20) face.push(0);
    face[i] = v;
    return { ...a, face };
  });
}

function getCloth(a: Appearance, component: number) {
  return a.clothes.find((c) => c.component === component) ?? { component, drawable: 0, texture: 0 };
}

function setCloth(component: number, patch: { drawable?: number; texture?: number }) {
  updateAppearance((a) => {
    const current = getCloth(a, component);
    const next = { ...current, ...patch };
    if (patch.drawable !== undefined) next.texture = 0;
    return { ...a, clothes: [...a.clothes.filter((c) => c.component !== component), next] };
  });
}

function getOverlay(a: Appearance, id: number) {
  return a.overlays.find((o) => o.id === id);
}

function setOverlay(id: number, patch: { style?: number; opacity?: number; color?: number } | null) {
  updateAppearance((a) => {
    const rest = a.overlays.filter((o) => o.id !== id);
    if (patch === null) return { ...a, overlays: rest };
    const current = getOverlay(a, id) ?? { id, style: 0, opacity: 1, color: 0 };
    return { ...a, overlays: [...rest, { ...current, ...patch }] };
  });
}

export function Creator() {
  const open = useCreator((s) => s.open);
  const a = useCreator((s) => s.appearance);
  const limits = useCreator((s) => s.limits);
  const submitting = useCreator((s) => s.submitting);
  const error = useCreator((s) => s.error);
  const [step, setStep] = useState(0);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');

  const go = (i: number) => {
    setStep(i);
    creatorAction('camera', { preset: STEPS[i].camera });
  };
  const namesValid = NAME_RE.test(firstName.trim()) && NAME_RE.test(lastName.trim());
  const isLast = step === STEPS.length - 1;
  const current = STEPS[step].id;

  return (
    <AnimatePresence>
      {open && (
        <motion.div key="creator" className="pointer-events-auto absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          {/* Voile latéral pour la lisibilité ; la droite reste claire pour voir le personnage. */}
          <div className="absolute inset-y-0 left-0 w-[46%] bg-gradient-to-r from-ink-950/85 via-ink-950/55 to-transparent" />

          <div className="absolute left-[4%] top-[7%] flex h-[86%] w-[400px] flex-col">
            <header className="mb-5">
              <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-crew">Nouvelle arrivée · Los Santos</p>
              <h1 className="mt-1 font-display text-[40px] font-semibold leading-[0.95] tracking-tight">Qui débarque<br />en ville&nbsp;?</h1>
            </header>

            <nav className="mb-4 flex gap-1" aria-label="Étapes">
              {STEPS.map((s, i) => (
                <button key={s.id} type="button" onClick={() => go(i)}
                  className={`group flex-1 text-left ${i === step ? 'text-paper' : 'text-muted hover:text-paper/80'}`}>
                  <span className={`block h-[2px] ${i <= step ? 'bg-crew' : 'bg-white/15'}`} />
                  <span className="mt-1.5 block font-display text-[10px] uppercase tracking-[0.14em]">{s.label}</span>
                </button>
              ))}
            </nav>

            <motion.div key={current} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.22 }}
              className="glass min-h-0 flex-1 overflow-y-auto rounded-card p-4 [scrollbar-width:thin]">
              {current === 'identity' && (
                <div className="space-y-4">
                  <Section title="Silhouette">
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {(['m', 'f'] as const).map((m) => (
                        <button key={m} type="button" onClick={() => updateAppearance((x) => ({ ...x, model: m, overlays: [], clothes: [], props: [], hair: { ...x.hair, style: 0 } }))}
                          className={`rounded-data border px-3 py-3 text-left font-display text-[15px] ${a.model === m ? 'border-crew bg-crew/10 text-paper' : 'border-white/10 text-paper/70 hover:border-white/30'}`}>
                          {m === 'm' ? 'Masculine' : 'Féminine'}
                        </button>
                      ))}
                    </div>
                  </Section>
                  <Section title="État civil">
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {[[firstName, setFirstName, 'Prénom'], [lastName, setLastName, 'Nom']].map(([v, setV, ph]) => (
                        <input key={ph as string} value={v as string} maxLength={32} placeholder={ph as string}
                          onChange={(e) => (setV as (s: string) => void)(e.target.value)}
                          className="rounded-data border border-white/10 bg-ink-950/60 px-3 py-2 text-[14px] text-paper outline-none placeholder:text-muted focus:border-crew" />
                      ))}
                    </div>
                    <p className="mt-2 text-[12px] text-muted">Lettres, espaces, apostrophes et tirets · 2 à 32 caractères · nom unique sur le serveur.</p>
                  </Section>
                </div>
              )}

              {current === 'heritage' && (
                <>
                  <Section title="Parents">
                    <Stepper label="Visage A" value={a.heritage.mother} count={46} onChange={(v) => updateAppearance((x) => ({ ...x, heritage: { ...x.heritage, mother: v } }))} />
                    <Stepper label="Visage B" value={a.heritage.father} count={46} onChange={(v) => updateAppearance((x) => ({ ...x, heritage: { ...x.heritage, father: v } }))} />
                  </Section>
                  <Section title="Mélange">
                    <Slider label="Traits" left="Visage A" right="Visage B" value={a.heritage.shapeMix} min={0} max={1} onChange={(v) => updateAppearance((x) => ({ ...x, heritage: { ...x.heritage, shapeMix: v } }))} />
                    <Slider label="Teint" left="Visage A" right="Visage B" value={a.heritage.skinMix} min={0} max={1} onChange={(v) => updateAppearance((x) => ({ ...x, heritage: { ...x.heritage, skinMix: v } }))} />
                  </Section>
                </>
              )}

              {current === 'face' && (
                <div className="space-y-3">
                  {FACE_GROUPS.map((g) => (
                    <Section key={g.title} title={g.title}>
                      {g.features.map(([i, label, l, r]) => (
                        <Slider key={i} label={label} left={l} right={r} value={a.face[i] ?? 0} min={-1} max={1} onChange={(v) => setFace(i, v)} />
                      ))}
                    </Section>
                  ))}
                </div>
              )}

              {current === 'hair' && (
                <div className="space-y-3">
                  <Section title="Cheveux">
                    <Stepper label="Coupe" value={a.hair.style} count={limits.hairStyles} onChange={(v) => updateAppearance((x) => ({ ...x, hair: { ...x.hair, style: v } }))} />
                    <Stepper label="Couleur" value={a.hair.color} count={64} onChange={(v) => updateAppearance((x) => ({ ...x, hair: { ...x.hair, color: v } }))} />
                    <Stepper label="Reflets" value={a.hair.highlight} count={64} onChange={(v) => updateAppearance((x) => ({ ...x, hair: { ...x.hair, highlight: v } }))} />
                  </Section>
                  <Section title="Yeux">
                    <Stepper label="Couleur" value={a.eyeColor} count={32} onChange={(v) => updateAppearance((x) => ({ ...x, eyeColor: v }))} />
                  </Section>
                  {OVERLAYS.filter(([, , models]) => models.includes(a.model)).map(([id, label]) => {
                    const o = getOverlay(a, id);
                    const styles = limits.overlays.find((l) => l.id === id)?.styles ?? 1;
                    return (
                      <Section key={id} title={label}>
                        <Stepper label="Style" value={o ? o.style + 1 : 0} count={styles + 1}
                          format={(v) => (v === 0 ? 'Aucun' : `${v} / ${styles}`)}
                          onChange={(v) => setOverlay(id, v === 0 ? null : { style: v - 1 })} />
                        {o && (
                          <>
                            <Slider label="Intensité" value={o.opacity} min={0} max={1} onChange={(v) => setOverlay(id, { opacity: v })} />
                            <Stepper label="Couleur" value={o.color} count={64} onChange={(v) => setOverlay(id, { color: v })} />
                          </>
                        )}
                      </Section>
                    );
                  })}
                </div>
              )}

              {current === 'outfit' && (
                <div className="space-y-3">
                  {CLOTHES.map(([component, label]) => {
                    const c = getCloth(a, component);
                    const lim = limits.clothes.find((l) => l.component === component);
                    return (
                      <Section key={component} title={label}>
                        <Stepper label="Modèle" value={c.drawable} count={lim?.drawables ?? 1} onChange={(v) => setCloth(component, { drawable: v })} />
                        <Stepper label="Variante" value={c.texture} count={lim?.textures ?? 1} onChange={(v) => setCloth(component, { texture: v })} />
                      </Section>
                    );
                  })}                </div>
              )}
            </motion.div>

            <footer className="mt-4 flex items-center gap-3">
              <button type="button" disabled={step === 0} onClick={() => go(step - 1)}
                className="rounded-data border border-white/10 px-4 py-2.5 font-display text-[13px] uppercase tracking-[0.14em] text-paper/80 hover:border-white/30 disabled:opacity-30">
                Retour
              </button>
              {!isLast ? (
                <button type="button" onClick={() => go(step + 1)}
                  className="flex-1 rounded-data bg-paper px-4 py-2.5 font-display text-[13px] font-semibold uppercase tracking-[0.14em] text-ink-950 hover:bg-white">
                  Continuer
                </button>
              ) : (
                <button type="button" disabled={!namesValid || submitting} onClick={() => submit(firstName.trim(), lastName.trim())}
                  className="flex-1 rounded-data bg-crew px-4 py-2.5 font-display text-[13px] font-semibold uppercase tracking-[0.14em] text-ink-950 disabled:opacity-40">
                  {submitting ? 'Enregistrement…' : 'Entrer à Los Santos'}
                </button>
              )}
            </footer>
            {isLast && !namesValid && <p className="mt-2 text-[12px] text-heat">Renseignez un prénom et un nom valides à l'étape « Identité ».</p>}
            {error && <p role="alert" className="mt-2 text-[12px] text-signal">{ERRORS[error] ?? `Erreur : ${error}`}</p>}
          </div>

          {/* Caméra et rotation (à droite, sous le personnage). */}
          <div className="absolute bottom-[6%] right-[6%] flex items-center gap-2">
            {([['face', 'Visage'], ['body', 'Silhouette']] as const).map(([preset, label]) => (
              <button key={preset} type="button" onClick={() => creatorAction('camera', { preset })}
                className="glass rounded-data px-3 py-2 font-display text-[11px] uppercase tracking-[0.16em] text-paper/80 hover:text-paper">{label}</button>
            ))}
            <span className="mx-1 h-5 w-px bg-white/15" />
            {([[-1, '↺'], [1, '↻']] as const).map(([dir, glyph]) => (
              <button key={dir} type="button" aria-label={dir < 0 ? 'Pivoter à gauche' : 'Pivoter à droite'}
                onClick={() => creatorAction('rotate', { delta: dir * 30 })}
                className="glass grid h-9 w-9 place-items-center rounded-data text-[16px] text-paper/80 hover:text-paper">{glyph}</button>
            ))}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

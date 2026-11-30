// Panneau d'information de mission en bas à droite — repris de Vision (features/interimInfo) : étapes en icônes,
// étape courante dépliée, objectif, compteur, son et animation de validation. Ajouts fw (D-123) : temps restant
// (chrono + barre), ennemis restants, réduction / affichage avec la touche I (fw-ui/client/missioninfo.lua).
// Données envoyées par le client depuis l'état serveur (fw:mission:update) ; l'écran ne décide de rien.
import { useEffect, useRef, useState } from 'react';
import { FiFlag, FiKey, FiPackage, FiCrosshair, FiMapPin, FiTruck, FiNavigation } from 'react-icons/fi';
import stepSound from '@/assets/sounds/onSelect.wav';
import { useNuiEvent } from '@/hook';
import styles from './missionInfo.module.scss';

export interface MissionInfoStep { titre: string; label?: string; icon?: 'goto' | 'interact' | 'eliminate' | 'goods' | 'vehicle' | 'escape'; validate: boolean; inProgress: boolean }
export interface MissionInfoData {
  title: string;
  steps: MissionInfoStep[];
  timeLeft?: number;      // secondes restantes à la réception
  timeTotal?: number;     // secondes
  counter?: string;       // ex. « 3 / 7 » (ennemis restants)
  counterLabel?: string;
}

const ICONS = { goto: FiMapPin, interact: FiKey, eliminate: FiCrosshair, goods: FiPackage, vehicle: FiTruck, escape: FiNavigation } as const;
const compact = (text: string) => {
  const t = text.trim().replace(/\s+/g, ' ');
  if (t.length <= 44) return t;
  const cut = t.slice(0, 43);
  const sp = cut.lastIndexOf(' ');
  return `${sp > 0 ? cut.slice(0, sp) : cut}…`;
};
const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

export default function MissionInfo() {
  const [data, setData] = useState<MissionInfoData | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [left, setLeft] = useState<number | null>(null);
  const deadline = useRef<number | null>(null);
  const [validated, setValidated] = useState<number | null>(null);
  const prevStep = useRef<{ title: string; index: number } | null>(null);

  useNuiEvent<MissionInfoData | null>('fw:missioninfo:data', (d) => {
    setData(d && d.steps?.length ? d : null);
    if (d && typeof d.timeLeft === 'number') deadline.current = Date.now() + d.timeLeft * 1000;
    if (!d) { deadline.current = null; setLeft(null); prevStep.current = null; }
  });
  useNuiEvent<boolean | null>('fw:missioninfo:collapse', (v) => setCollapsed((c) => (typeof v === 'boolean' ? v : !c)));

  useEffect(() => {
    if (!data) return;
    const tick = () => setLeft(deadline.current === null ? null : Math.max(0, Math.round((deadline.current - Date.now()) / 1000)));
    tick();
    const t = window.setInterval(tick, 500);
    return () => window.clearInterval(t);
  }, [data]);

  // Validation d'étape : animation + son (comme Vision).
  const activeIndex = data ? data.steps.findIndex((s) => s.inProgress) : -1;
  useEffect(() => {
    if (!data) return;
    const prev = prevStep.current;
    prevStep.current = { title: data.title, index: activeIndex };
    if (!prev || prev.title !== data.title || activeIndex <= prev.index) return;
    setValidated(prev.index);
    const audio = new Audio(stepSound);
    audio.volume = 0.18;
    void audio.play().catch(() => { /* audio facultatif */ });
    const t = window.setTimeout(() => setValidated(null), 950);
    return () => window.clearTimeout(t);
  }, [data, activeIndex]);

  if (!data) return null;
  const steps = data.steps;
  const complete = activeIndex < 0 && steps.every((s) => s.validate);
  const current = complete ? steps.length - 1 : Math.max(0, activeIndex);
  const celebrating = validated !== null;
  const shown = celebrating ? validated : current;
  const objective = celebrating ? 'Étape terminée' : complete ? 'Mission terminée' : data.counterLabel ?? steps[current]?.titre ?? 'Mission';
  const count = data.counter ?? (complete ? '✓' : `${current + 1}/${steps.length}`);
  const progress = left !== null && data.timeTotal ? Math.min(100, Math.max(0, (left / data.timeTotal) * 100)) : null;

  return (
    <section className={`${styles.interimInfoContainer} ${collapsed ? styles.collapsed : ''}`} aria-label={`Mission : ${data.title}`}>
      <div className={styles.keyHint}><kbd>I</kbd>{collapsed ? 'Afficher' : 'Réduire'}</div>
      <div className={styles.header}>
        <ol className={styles.steps} aria-label="Étapes de la mission">
          {steps.map((step, i) => {
            const Icon = ICONS[step.icon ?? 'goto'] ?? FiFlag;
            const expanded = i === shown;
            const done = step.validate || i < current;
            return (
              <li key={i} title={`Étape ${i + 1} : ${step.titre}`}
                className={`${styles.step} ${validated === i ? styles.justValidated : ''} ${expanded ? styles.expanded : ''} ${!complete && i === current ? (step.icon === 'eliminate' ? styles.danger : styles.current) : done ? styles.done : ''}`}>
                <Icon />{expanded && <span>{celebrating ? 'Étape terminée' : complete ? 'Terminée' : step.label ?? data.title}</span>}
              </li>
            );
          })}
        </ol>
      </div>
      <div className={`${styles.objective} ${progress === null ? '' : styles.objectiveProgress}`} role="status" aria-live="polite">
        <strong>{celebrating ? <span className={styles.completionCheck}>✓</span> : count}</strong>
        <span key={objective} title={objective}>{compact(objective)}</span>
        {left !== null && <div className={`${styles.timer} ${left <= 60 ? styles.timerUrgent : ''}`}>{clock(left)}</div>}
        {progress !== null && (
          <div className={styles.progressTrack} role="progressbar" aria-label="Temps restant" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}>
            <span style={{ width: `${progress}%`, background: left !== null && left <= 60 ? '#ff5a5a' : undefined }} />
          </div>
        )}
      </div>
    </section>
  );
}

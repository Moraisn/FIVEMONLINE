// Point d'entrée des applications téléphone (D-125) : une seule page, l'application affichée dépend de
// l'identifiant donné par LB Phone (globalThis.appIdentifier ; `?app=` hors téléphone pour l'aperçu).
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { appId, onTheme, themeOf } from './lib/phone';
import Heists from './apps/Heists';
import Mechanic from './apps/Mechanic';
import CrewApp from './apps/Crew';

function Root() {
  const [theme, setTheme] = useState(themeOf());
  useEffect(() => { onTheme(setTheme); }, []);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const id = appId();
  return id === 'fw-mechanic' ? <Mechanic /> : id === 'fw-crew' ? <CrewApp /> : <Heists />;
}

createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>);

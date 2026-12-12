import './rafGuard'; // en premier : garantit que les animations avancent toujours
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

// Quand une nouvelle version du site s'installe, la page se recharge une fois
// pour l'afficher (téléphone compris), au lieu de garder l'ancienne en mémoire.
if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  let done = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had || done) return; // première installation : rien à recharger
    done = true;
    location.reload();
  });
  // l'appli installée sur l'écran d'accueil reste ouverte des jours : on vérifie au retour
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

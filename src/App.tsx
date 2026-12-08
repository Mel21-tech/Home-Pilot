import { useEffect } from 'react';
import { HashRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuth } from './lib/auth';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import { Classic, Missing, ModulePage, Settings, SimpleModule } from './pages/Pages';
import { AppShell } from './components/AppShell';
import { LogoMark } from './brand/Logo';
import './app.css';

export default function App() {
  const { user, ready, init } = useAuth();
  useEffect(() => { init(); }, [init]);

  if (!ready) return <div className="boot"><LogoMark size={72} animate /></div>;

  return (
    <HashRouter>
      <AnimatePresence mode="wait">
        {!user ? (
          <motion.div key="login" exit={{ opacity: 0, scale: 1.03, filter: 'blur(6px)' }} transition={{ duration: 0.6 }}>
            <Login />
          </motion.div>
        ) : (
          <motion.div key="app" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8 }}>
            <AppShell>
              <AnimatedRoutes />
            </AppShell>
          </motion.div>
        )}
      </AnimatePresence>
    </HashRouter>
  );
}

/** Transitions fluides entre modules : la route sortante garde son propre `location`. */
function AnimatedRoutes() {
  const loc = useLocation();
  return (
    <AnimatePresence mode="wait">
      <motion.div key={loc.pathname} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}>
      <Routes location={loc}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/classique" element={<Classic />} />
        <Route path="/espace/:slug" element={<ModulePage />} />
        <Route path="/finances" element={<SimpleModule eyebrow="Finances" title="Budget & dépenses" phase={2} features={['Revenus et dépenses (saisie manuelle)', 'Dépenses communes / personnelles', 'Loyers, factures, abonnements', 'Répartition et remboursements au choix', 'Budgets mensuels', 'Objectifs d’épargne', 'Prévision de fin de mois', 'Graphiques et alertes de dépassement', 'Confirmation des actions importantes']} />} />
        <Route path="/notifications" element={<SimpleModule eyebrow="Centre de notifications" title="Notifications" phase={3} features={['Finances, calendrier, maison, messages, tâches, projets', 'Lu / archivé / filtres / recherche', 'Boîte « À traiter » et priorités', 'Préférences par utilisateur (fréquence, moment, canal)', 'In-app, push et e-mail si configurés']} />} />
        <Route path="/reglages" element={<Settings />} />
        <Route path="*" element={<Missing />} />
      </Routes>
      </motion.div>
    </AnimatePresence>
  );
}

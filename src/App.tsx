import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { AnimatePresence, MotionConfig, MotionGlobalConfig, motion } from 'framer-motion';
import { startPerfWatch, usePerf } from './lib/perf';
import { useAuth } from './lib/auth';
import { refreshPush } from './lib/notifications';
import { useData } from './lib/data';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Onboarding, { DataError } from './pages/Onboarding';
import { Missing, Settings, Trash } from './pages/Pages';
import { AppShell } from './components/AppShell';
import { LogoMark } from './brand/Logo';
import './app.css';
import './modules.css';

const Calendar = lazy(() => import('./modules/Calendar'));
const Finance = lazy(() => import('./modules/Finance'));
const Admin = lazy(() => import('./modules/Admin'));
const Vehicles = lazy(() => import('./modules/Vehicles'));
const Activities = lazy(() => import('./modules/Activities'));
const Travel = lazy(() => import('./modules/Travel'));
const Projects = lazy(() => import('./modules/Projects'));
const Personal = lazy(() => import('./modules/Personal'));
const Couple = lazy(() => import('./modules/Couple'));
const Messages = lazy(() => import('./modules/Messages'));
const Notifications = lazy(() => import('./modules/Notifications'));
const Room = lazy(() => import('./pages/Rooms'));
const Living = lazy(() => import('./modules/Home').then((m) => ({ default: m.LivingPage })));
const Kitchen = lazy(() => import('./modules/Home').then((m) => ({ default: m.KitchenPage })));

/** Espace de la maison → module. */
const SPACES: Record<string, ReactNode> = {
  calendrier: <Calendar />, quotidien: <Living />, cuisine: <Kitchen />, administration: <Admin />,
  vehicules: <Vehicles />, activites: <Activities />, vacances: <Travel />, personnel: <Personal />, 'nous-deux': <Couple />,
};
function Space() { const { slug = '' } = useParams(); return <>{SPACES[slug] ?? <Missing />}</>; }

const Boot = () => <div className="boot"><LogoMark size={72} animate /></div>;

export default function App() {
  const { user, ready, init } = useAuth();
  const lite = usePerf((s) => s.lite);
  useEffect(() => { startPerfWatch(); }, []);
  // animations désactivées (réglage du téléphone, choix dans Home Pilot ou mode économie) : tout s'affiche immédiatement
  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => { MotionGlobalConfig.skipAnimations = mq.matches || lite || document.documentElement.dataset.reduceMotion === 'true'; };
    apply(); mq.addEventListener?.('change', apply);
    const mo = new MutationObserver(apply); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-reduce-motion'] });
    return () => { mq.removeEventListener?.('change', apply); mo.disconnect(); };
  }, [lite]);
  useEffect(() => { if (user) refreshPush(); }, [user?.id]);
  // pièces préchargées en arrière-plan : entrer dans une pièce n'attend plus le réseau
  useEffect(() => { if (user) { const t = setTimeout(() => import('./pages/Rooms').then((m) => m.preloadRooms()).catch(() => {}), 1200); return () => clearTimeout(t); } }, [user?.id]);
  const { status, error, load, reset } = useData();
  useEffect(() => { init(); }, [init]);
  useEffect(() => { if (user) load(); else reset(); }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ready) return <Boot />;

  return (
    <MotionConfig reducedMotion={lite ? 'always' : 'user'}>
    <HashRouter>
      <AnimatePresence mode="wait">
        {!user ? (
          <motion.div key="login" exit={{ opacity: 0, scale: 1.03, filter: 'blur(6px)' }} transition={{ duration: 0.6 }}>
            <Login />
          </motion.div>
        ) : status === 'no-household' ? (
          <motion.div key="onboard" initial={{ opacity: 0 }} animate={{ opacity: 1 }}><Onboarding /></motion.div>
        ) : status === 'error' ? (
          <DataError key="err" message={error} />
        ) : status !== 'ready' ? (
          <Boot key="boot" />
        ) : (
          <motion.div key="app" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8 }}>
            <AppShell>
              <AnimatedRoutes />
            </AppShell>
          </motion.div>
        )}
      </AnimatePresence>
    </HashRouter>
    </MotionConfig>
  );
}

/** Transitions fluides entre modules : la route sortante garde son propre `location`. */
function AnimatedRoutes() {
  const loc = useLocation();
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.div key={loc.pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] } }} exit={{ opacity: 0, transition: { duration: 0.1 } }}>
        <Suspense fallback={<Boot />}>
          <Routes location={loc}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/piece/:room" element={<Room />} />
            <Route path="/voiture" element={<Room />} />
            {/* l'ancienne « vue classique » est remplacée par le tableau de bord de l'accueil */}
            <Route path="/classique" element={<Navigate to="/" replace />} />
            <Route path="/espace/:slug" element={<Space />} />
            <Route path="/finances" element={<Finance />} />
            <Route path="/projets" element={<Projects />} />
            <Route path="/notifications" element={<Notifications />} />
            <Route path="/messages" element={<Messages />} />
            <Route path="/reglages" element={<Settings />} />
            <Route path="/corbeille" element={<Trash />} />
            <Route path="*" element={<Missing />} />
          </Routes>
        </Suspense>
      </motion.div>
    </AnimatePresence>
  );
}

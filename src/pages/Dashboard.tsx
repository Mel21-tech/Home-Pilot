import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../lib/auth';
import { WidgetBoard } from '../components/Widgets';
import { useScene } from '../scene/store';
import { openRoom, usePinInfo } from '../scene/SceneLayer';
import { ROOMS } from '../scene/rooms';

/* La vue globale : la maison entière, fixe (jour ou nuit selon l'heure),
 * avec ses points d'accès ; le tableau de bord personnalisable en dessous. */
export default function Dashboard() {
  const { user } = useAuth();
  const arrived = useScene((s) => s.arrived);
  const night = useScene((s) => s.night);
  const inHub = arrived === 'hub';
  const info = usePinInfo();
  const h = new Date().getHours();
  const hello = h < 5 || h >= 18 ? 'Bonsoir' : 'Bonjour';
  return (
    <div className="hub">
      <section className="hub__stage">
        <AnimatePresence>
          {inHub && (
            <motion.div className="hub__intro" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}>
              <span className="eyebrow">{night ? 'La maison, ce soir' : 'La maison'}</span>
              <h1 className="display">{hello}, <span className="gold-text">{user?.name}</span></h1>
              <p className="muted">Touchez un lieu pour y entrer.</p>
            </motion.div>
          )}
        </AnimatePresence>
        <AnimatePresence>
          {inHub && (
            <motion.nav className="dock" aria-label="Lieux de la maison" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0, transition: { delay: 0.25, duration: 0.7 } }} exit={{ opacity: 0, y: 10 }}>
              {ROOMS.map((r) => {
                const x = info[r.view];
                return (
                  <button key={r.view} onClick={() => openRoom(r.view)}>
                    <span>{r.label}{x?.alert ? <b className="dock__alert">{x.alert}</b> : null}</span><small>{x?.text ?? r.module}</small>
                  </button>
                );
              })}
            </motion.nav>
          )}
        </AnimatePresence>
        {inHub && (
          <motion.div className="hub__today" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0, transition: { delay: 0.45 } }}>
            {([['living', '📅', 'Prochain rendez-vous'], ['kitchen', '✅', 'Tâches'], ['hall', '💬', 'Messages'], ['car', '🚗', 'Voiture']] as const).map(([v, icon, label]) => (
              <button key={v} onClick={() => openRoom(v)}>
                <span>{icon}</span><div><small>{label}</small><strong>{info[v]?.text}</strong></div>{info[v]?.alert ? <b className="dock__alert">{info[v]!.alert}</b> : null}
              </button>
            ))}
          </motion.div>
        )}
        {inHub && <div className="hub__scroll" aria-hidden>Tableau de bord ↓</div>}
      </section>
      <section className="hub__board"><WidgetBoard /></section>
    </div>
  );
}

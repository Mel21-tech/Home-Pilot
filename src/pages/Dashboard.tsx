import { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ZONES } from '../config/zones';
import { useAuth } from '../lib/auth';
import { useHouse } from '../three/houseStore';
import { WidgetBoard } from '../components/Widgets';
import { useScene } from '../scene/store';
import { openZone } from '../scene/SceneLayer';

/* Le Hall : la maison 3D (rendue derrière par WorldLayer) + l'accès aux espaces,
 * puis le tableau de bord personnalisable en dessous. */
export default function Dashboard() {
  const { user } = useAuth();
  const hovered = useHouse((s) => s.hovered);
  const view = useScene((s) => s.view);
  const arrived = useScene((s) => s.arrived);
  const inHub = view === 'hub' && arrived === 'hub';

  useEffect(() => () => useHouse.getState().setHovered(null), []);

  const h = new Date().getHours();
  const hello = h < 5 || h >= 18 ? 'Bonsoir' : 'Bonjour';
  return (
    <div className="hub">
      <section className="hub__stage">
        <AnimatePresence>
          {inHub && (
            <motion.div className="hub__intro" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}>
              <span className="eyebrow">Le Hall</span>
              <h1 className="display">{hello}, <span className="gold-text">{user?.name}</span></h1>
              <p className="muted">Touchez une porte pour entrer dans la pièce.</p>
            </motion.div>
          )}
        </AnimatePresence>
        <AnimatePresence>
          {inHub && (
            <motion.nav className="dock" aria-label="Pièces de la maison" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0, transition: { delay: 0.25, duration: 0.7 } }} exit={{ opacity: 0, y: 10 }}>
              {ZONES.map((z) => (
                <button key={z.id} className={hovered === z.id ? 'is-on' : ''}
                  onMouseEnter={() => useHouse.getState().setHovered(z.id)} onMouseLeave={() => useHouse.getState().setHovered(null)}
                  onFocus={() => useHouse.getState().setHovered(z.id)} onBlur={() => useHouse.getState().setHovered(null)}
                  onClick={() => openZone(z)}>
                  <span>{z.label}</span><small>{z.module}</small>
                </button>
              ))}
            </motion.nav>
          )}
        </AnimatePresence>
        {inHub && <div className="hub__scroll" aria-hidden>Tableau de bord ↓</div>}
      </section>
      <section className="hub__board"><WidgetBoard /></section>
    </div>
  );
}

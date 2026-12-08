import { lazy, Suspense, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, useScroll, useTransform } from 'framer-motion';
import { ZONES, type ZoneDef } from '../config/zones';
import { useAuth } from '../lib/auth';
import { useUserPrefs, prefersReducedMotion } from '../lib/prefs';
import { useHouse } from '../three/houseStore';
import { WidgetBoard } from '../components/Widgets';
import { LogoMark } from '../brand/Logo';

const HouseScene = lazy(() => import('../three/HouseScene'));

function webglOk() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

export default function Dashboard() {
  const nav = useNavigate();
  const { user } = useAuth();
  const prefs = useUserPrefs(user?.id);
  const { hovered, active, setHovered, setActive, setLabelEl } = useHouse();
  const [gl] = useState(webglOk);
  const { scrollY } = useScroll();
  const houseY = useTransform(scrollY, [0, 600], [0, 120]);
  const houseFade = useTransform(scrollY, [0, 500], [1, 0.35]);
  const motionPref = prefersReducedMotion() && prefs.motion === 'full' ? 'reduced' : prefs.motion;

  useEffect(() => () => { setHovered(null); setActive(null); }, [setHovered, setActive]);

  const open = (z: ZoneDef) => {
    // on retire d'abord les étiquettes 3D, puis on navigue (évite un démontage concurrent)
    setActive(null); setHovered(null);
    requestAnimationFrame(() => requestAnimationFrame(() => nav(z.route)));
  };
  const focus = hovered ?? active;
  const focused = ZONES.find((z) => z.id === focus);

  return (
    <div className="dash">
      <section className="hero">
        <motion.div className="hero__canvas" style={{ y: houseY, opacity: houseFade }}>
          {gl ? (
            <Suspense fallback={<div className="hero__loading"><LogoMark size={64} animate /><span className="eyebrow">Construction de la maison…</span></div>}>
              <HouseScene onOpen={open} motion={motionPref} quality={prefs.quality} />
            </Suspense>
          ) : (
            <div className="hero__loading"><p>Votre navigateur ne prend pas en charge la 3D (WebGL). Utilisez la vue classique.</p></div>
          )}
          {/* étiquette flottante de la zone survolée / touchée */}
          <div ref={setLabelEl} className="zone-label" style={{ opacity: 0 }}>
            {focused && (
              <div className="zone-tag" key={focused.id}>
                <span className="zone-tag__eyebrow">{focused.label}</span>
                <span className="zone-tag__title">{focused.module}</span>
                {active === focused.id && <button className="zone-tag__open" onClick={() => open(focused)}>Ouvrir →</button>}
              </div>
            )}
          </div>
        </motion.div>

        <div className="hero__overlay">
          <motion.div className="hero__intro" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6, duration: 1 }}>
            <span className="eyebrow">Votre maison</span>
            <h1 className="display">Bienvenue chez vous, <span className="gold-text">{user?.name}</span></h1>
            <p className="muted">Survolez ou touchez un espace pour l’animer, puis ouvrez-le.</p>
          </motion.div>

          <motion.div className="hero__focus card" animate={{ opacity: focused ? 1 : 0, y: focused ? 0 : 10 }} transition={{ duration: 0.35 }} aria-live="polite">
            {focused && (<>
              <span className="eyebrow">{focused.label}</span>
              <h3 className="display">{focused.module}</h3>
              <p className="muted">{focused.tagline}</p>
            </>)}
          </motion.div>

          {/* Accès direct aux espaces (accessibilité, clavier, tactile) */}
          <nav className="dock" aria-label="Espaces de la maison">
            {ZONES.map((z) => (
              <button
                key={z.id} className={focus === z.id ? 'is-on' : ''}
                onMouseEnter={() => setHovered(z.id)} onMouseLeave={() => setHovered(null)}
                onFocus={() => setHovered(z.id)} onBlur={() => setHovered(null)}
                onClick={() => open(z)}
              >
                <span>{z.label}</span><small>{z.module}</small>
              </button>
            ))}
          </nav>
        </div>
      </section>

      <WidgetBoard />
    </div>
  );
}

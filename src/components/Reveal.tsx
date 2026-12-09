import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { LogoMark } from '../brand/Logo';

/* =====================================================================
 * Transition « cercle » : un disque grandit depuis le point cliqué et
 * recouvre l'écran, la page change dessous, puis un cercle s'ouvre au
 * centre pour révéler la nouvelle scène. Moteur : requestAnimationFrame
 * + performance.now(), rayon interpolé en échelle logarithmique.
 * ===================================================================== */

type Phase = 'idle' | 'cover' | 'open';
const useRevealStore = create<{ phase: Phase; x: number; y: number; then?: () => void }>(() => ({ phase: 'idle', x: 0, y: 0 }));

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.reduceMotion === 'true';

/** Lance la transition. `then` est appelé quand l'écran est recouvert (changement de page). */
export function reveal(origin: { x: number; y: number } | null, then: () => void) {
  if (reduced()) { then(); return; }
  if (useRevealStore.getState().phase !== 'idle') { then(); return; }
  const o = origin ?? { x: innerWidth / 2, y: innerHeight / 2 };
  useRevealStore.setState({ phase: 'cover', x: o.x, y: o.y, then });
}

/* table rayon (relatif) ← temps (relatif) : départ en point, accélération, ouverture large */
const TABLE: [number, number][] = [[0, 0.02], [0.18, 0.06], [0.4, 0.2], [0.6, 0.42], [0.8, 0.72], [1, 1]];
function radiusAt(t: number) {
  for (let i = 1; i < TABLE.length; i++) {
    if (t <= TABLE[i][0]) {
      const [t0, r0] = TABLE[i - 1], [t1, r1] = TABLE[i];
      const k = (t - t0) / (t1 - t0);
      return Math.exp(Math.log(r0) + (Math.log(r1) - Math.log(r0)) * k);
    }
  }
  return 1;
}
function tween(dur: number, step: (t: number) => void, done: () => void) {
  const start = performance.now();
  const f = (now: number) => {
    const t = Math.min(1, (now - start) / dur);
    step(t);
    if (t < 1) requestAnimationFrame(f); else done();
  };
  requestAnimationFrame(f);
}

export function RevealHost() {
  const { phase, x, y, then } = useRevealStore();
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const d = el.current;
    if (!d || phase === 'idle') return;
    const far = (cx: number, cy: number) => Math.hypot(Math.max(cx, innerWidth - cx), Math.max(cy, innerHeight - cy)) + 4;
    if (phase === 'cover') {
      const R = far(x, y);
      d.style.webkitMaskImage = d.style.maskImage = 'none';
      tween(480, (t) => { d.style.clipPath = `circle(${(radiusAt(t) * R).toFixed(1)}px at ${x}px ${y}px)`; }, () => {
        then?.();
        // laisse une image à la nouvelle page pour se dessiner, puis ouvre
        requestAnimationFrame(() => requestAnimationFrame(() => useRevealStore.setState({ phase: 'open', x: innerWidth / 2, y: innerHeight / 2, then: undefined })));
      });
    } else if (phase === 'open') {
      const R = far(innerWidth / 2, innerHeight / 2);
      d.style.clipPath = 'none';
      tween(620, (t) => {
        const r = (radiusAt(t) * R).toFixed(1);
        const m = `radial-gradient(circle at 50% 50%, transparent ${r}px, #000 ${(+r + 1.5).toFixed(1)}px)`;
        d.style.webkitMaskImage = m; d.style.maskImage = m;
      }, () => useRevealStore.setState({ phase: 'idle' }));
    }
  }, [phase, x, y, then]);
  return (
    <div ref={el} className={`reveal ${phase !== 'idle' ? 'is-on' : ''}`} aria-hidden>
      <div className="reveal__mark"><LogoMark size={54} glow /></div>
    </div>
  );
}

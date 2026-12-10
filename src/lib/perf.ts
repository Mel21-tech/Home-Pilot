/* Détection d'un appareil qui tourne au ralenti (mode économie d'énergie de l'iPhone,
 * téléphone ancien, batterie faible…). On ne peut pas lire ce mode directement :
 * on mesure la fluidité réelle (images par seconde) et, si elle tombe sous ~40 i/s,
 * l'application passe en « mode léger » (transitions courtes, plus d'animations décoratives).
 * La mesure est refaite au retour dans l'app et toutes les 30 s. */
import { create } from 'zustand';

export const usePerf = create<{ lite: boolean }>(() => ({ lite: false }));

function sample(frames = 40): Promise<number> {
  return new Promise((res) => {
    const dts: number[] = []; let last = performance.now(), n = 0;
    const f = (t: number) => { dts.push(t - last); last = t; if (++n < frames) requestAnimationFrame(f); else { dts.sort((a, b) => a - b); res(dts[Math.floor(dts.length / 2)]); } };
    requestAnimationFrame(f);
  });
}
let busy = false;
async function measure() {
  if (busy || document.hidden) return;
  busy = true;
  try {
    const median = await sample();
    // ~16,7 ms = 60 i/s ; ~33 ms = 30 i/s (mode économie). Hystérésis pour ne pas clignoter.
    const lite = usePerf.getState().lite ? median > 20 : median > 24;
    if (lite !== usePerf.getState().lite) {
      usePerf.setState({ lite });
      document.documentElement.classList.toggle('lite', lite);
    }
  } finally { busy = false; }
}
export function startPerfWatch() {
  setTimeout(measure, 1500); // après le premier affichage
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(measure, 600); });
  setInterval(measure, 30000);
}

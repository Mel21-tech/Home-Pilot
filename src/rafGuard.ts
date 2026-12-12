/**
 * Filet de sécurité pour les animations : certains navigateurs ne déclenchent plus
 * requestAnimationFrame (onglet en arrière-plan, navigateurs d'audit, économie d'énergie…).
 * Les animations (framer-motion, caméra de la maison) attendaient alors indéfiniment,
 * et le contenu restait invisible ou l'écran noir.
 * Ici, chaque image demandée est garantie : si le navigateur ne la donne pas sous 120 ms,
 * un minuteur la donne à sa place. En temps normal, rien ne change (le rAF arrive en ~16 ms).
 * Doit être importé AVANT tout le reste (framer-motion mémorise requestAnimationFrame au chargement).
 */
if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function' && !(window as unknown as { __rafGuard?: boolean }).__rafGuard) {
  const nativeRaf = window.requestAnimationFrame.bind(window);
  const nativeCancel = window.cancelAnimationFrame.bind(window);
  let seq = 0;
  const pending = new Map<number, { r: number; t: ReturnType<typeof setTimeout> }>();
  window.requestAnimationFrame = (cb: FrameRequestCallback): number => {
    const id = ++seq;
    const fire = (ts: number) => {
      const p = pending.get(id); if (!p) return;
      pending.delete(id); nativeCancel(p.r); clearTimeout(p.t);
      cb(ts);
    };
    pending.set(id, { r: nativeRaf(fire), t: setTimeout(() => fire(performance.now()), 120) });
    return id;
  };
  window.cancelAnimationFrame = (id: number) => {
    const p = pending.get(id); if (!p) return;
    pending.delete(id); nativeCancel(p.r); clearTimeout(p.t);
  };
  (window as unknown as { __rafGuard?: boolean }).__rafGuard = true;
}
export {};

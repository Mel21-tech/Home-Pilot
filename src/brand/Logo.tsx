import { motion } from 'framer-motion';
import { useId } from 'react';

/**
 * Logo Home Pilot — version vectorielle du logo fourni (maison + orbite + signal).
 * L'original raster est conservé dans /public/logo-original.png.
 */
export function LogoMark({ size = 64, animate = false, glow = true }: { size?: number; animate?: boolean; glow?: boolean }) {
  const id = useId().replace(/:/g, '');
  const draw = animate
    ? { initial: { pathLength: 0, opacity: 0 }, animate: { pathLength: 1, opacity: 1 } }
    : {};
  const t = (delay: number, duration = 1.4) => ({ duration, delay, ease: [0.22, 1, 0.36, 1] as const });

  return (
    <svg width={size} height={size} viewBox="0 0 120 120" fill="none" aria-label="Home Pilot">
      <defs>
        <linearGradient id={`g${id}`} x1="10" y1="10" x2="110" y2="110" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#f6e0b8" />
          <stop offset="0.45" stopColor="#d7a96a" />
          <stop offset="0.75" stopColor="#f0cf98" />
          <stop offset="1" stopColor="#a7743b" />
        </linearGradient>
        {glow && (
          <filter id={`f${id}`} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="2.2" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        )}
      </defs>
      <g filter={glow ? `url(#f${id})` : undefined} stroke={`url(#g${id})`} strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round">
        {/* Maison : mur gauche, toit, mur droit qui s'arrondit vers la base */}
        <motion.path d="M38 84 V58 L62 37 L86 58 V76 Q86 86 76 86 H60" {...draw} transition={t(0.2)} />
        {/* Orbite elliptique qui traverse la maison */}
        <motion.path d="M30 74 C14 84 18 94 44 92 C70 90 100 76 104 64 C107 55 96 52 82 55" {...draw} transition={t(0.7, 1.6)} />
        {/* Signal */}
        <motion.path d="M84 30 Q92 23 100 30" {...draw} transition={t(1.3, 0.6)} />
        <motion.path d="M78 22 Q92 11 106 22" {...draw} transition={t(1.45, 0.6)} />
      </g>
      {/* Fenêtre lumineuse */}
      <motion.g
        fill={`url(#g${id})`}
        initial={animate ? { opacity: 0, scale: 0.6 } : undefined}
        animate={animate ? { opacity: 1, scale: 1 } : undefined}
        transition={t(1.1, 0.8)}
        style={{ transformOrigin: '62px 64px' }}
      >
        <rect x="54" y="56" width="7" height="7" rx="1.4" />
        <rect x="63" y="56" width="7" height="7" rx="1.4" />
        <rect x="54" y="65" width="7" height="7" rx="1.4" />
        <rect x="63" y="65" width="7" height="7" rx="1.4" />
      </motion.g>
      <motion.circle cx="92" cy="37" r="3" fill={`url(#g${id})`} initial={animate ? { opacity: 0 } : undefined} animate={animate ? { opacity: 1 } : undefined} transition={t(1.2, 0.5)} />
    </svg>
  );
}

export function Wordmark({ size = 1 }: { size?: number }) {
  return (
    <span style={{ fontFamily: 'var(--font-ui)', fontWeight: 500, fontSize: `${1.4 * size}rem`, letterSpacing: '-0.01em', whiteSpace: 'nowrap' }}>
      <span style={{ color: 'var(--text)' }}>Home </span>
      <span className="gold-text">Pilot</span>
    </span>
  );
}

export function LogoLockup({ size = 40 }: { size?: number }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
      <LogoMark size={size} glow={false} />
      <Wordmark size={size / 48} />
    </span>
  );
}

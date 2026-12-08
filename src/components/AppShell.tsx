import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { LogoLockup } from '../brand/Logo';
import { useAuth } from '../lib/auth';
import { useUserPrefs } from '../lib/prefs';
import { Assistant } from './Assistant';
import { Avatar } from './Avatar';
import { ConfirmHost, ToastHost } from './ui';

const NAV = [
  { to: '/', label: 'Maison', icon: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z' },
  { to: '/classique', label: 'Vue classique', icon: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z' },
  { to: '/finances', label: 'Finances', icon: 'M4 19h16M7 15V9M12 15V5M17 15v-4' },
  { to: '/projets', label: 'Projets', icon: 'M4 6h16M4 12h10M4 18h6M18 14l2 2-4 4-2-2z' },
  { to: '/notifications', label: 'Notifications', icon: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0' },
];

export function Icon({ d, size = 20 }: { d: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, signOut } = useAuth();
  const prefs = useUserPrefs(user?.id);
  const [menu, setMenu] = useState(false);
  const nav = useNavigate();
  const loc = useLocation();

  // Applique les préférences d'affichage de l'utilisateur connecté
  useEffect(() => {
    const r = document.documentElement;
    r.dataset.theme = prefs.theme;
    r.dataset.reduceMotion = String(prefs.motion === 'off');
    r.style.setProperty('--text-scale', String(prefs.textScale));
  }, [prefs.theme, prefs.motion, prefs.textScale]);

  useEffect(() => setMenu(false), [loc.pathname]);

  return (
    <div className="shell">
      <header className="topbar">
        <button className="topbar__brand" onClick={() => nav('/')} aria-label="Accueil"><LogoLockup size={34} /></button>
        <nav className="topbar__nav">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end className={({ isActive }) => (isActive ? 'is-on' : '')}>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="topbar__right">
          <button className="me" onClick={() => setMenu((v) => !v)} aria-expanded={menu}>
            {user && <Avatar user={user} size={34} />}
            <span className="me__name">{user?.name}</span>
          </button>
          <AnimatePresence>
            {menu && (
              <motion.div className="card menu" initial={{ opacity: 0, y: -8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }}>
                <div className="menu__head">
                  <strong>{user?.name}</strong>
                  <small>{user?.email}</small>
                  <span className="pill" style={{ marginTop: 6 }}><i className="dot" style={{ background: user?.color }} />{user?.status}</span>
                </div>
                <button onClick={() => nav('/reglages')}>Profil & personnalisation</button>
                <button onClick={() => signOut()}>Se déconnecter</button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </header>

      <main className="shell__main">{children}</main>

      {/* barre d'onglets mobile */}
      <nav className="tabbar">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end className={({ isActive }) => (isActive ? 'is-on' : '')}>
            <Icon d={n.icon} /><span>{n.label.replace('Vue ', '')}</span>
          </NavLink>
        ))}
      </nav>

      <Assistant />
      <ConfirmHost />
      <ToastHost />
    </div>
  );
}

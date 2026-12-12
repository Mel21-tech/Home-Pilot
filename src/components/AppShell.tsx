import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { LogoLockup } from '../brand/Logo';
import { useAuth } from '../lib/auth';
import { useUserPrefs } from '../lib/prefs';
import { Assistant } from './Assistant';
import { Avatar } from './Avatar';
import { ConfirmHost, ToastHost, toast } from './ui';
import { SearchHost, useSearch } from './Search';
import { QuickCaptureHost, useCapture } from './QuickCapture';
import { RecoveryModal, SyncBadge, useOnlineToasts } from './Sync';
import { unreadCount, useAutomationRunner, useNotifications, useNotifPrefs, useSystemNotifications } from '../lib/notifications';
import { onRemote, useData } from '../lib/data';
import { SceneLayer } from '../scene/SceneLayer';
import { RevealHost } from './Reveal';

const WORLD_ROUTES = /^\/($|piece\/|voiture)/;

const NAV = [
  { to: '/', label: 'Maison', icon: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z' },
  { to: '/messages', label: 'Messages', icon: 'M4 5h16v11H8l-4 4zM8 9h8M8 12h5' },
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
  const inWorld = WORLD_ROUTES.test(loc.pathname);

  // Phase 3 : notifications, automatisations, messages entrants
  const notifs = useNotifications();
  const [nprefs] = useNotifPrefs();
  const badge = unreadCount(notifs);
  useAutomationRunner();
  useSystemNotifications(notifs, nprefs);
  useOnlineToasts();
  useEffect(() => onRemote((row, type) => {
    if (type !== 'INSERT' || row.owner_id === user?.id || (row.kind !== 'message' && row.kind !== 'comment')) return;
    if (loc.pathname === '/messages') return;
    const who = useData.getState().members.find((m) => m.id === row.owner_id)?.name ?? 'Nouveau message';
    toast(`${who} : ${String((row.data as { body?: string }).body ?? 'pièce jointe').slice(0, 60)}`);
  }), [user?.id, loc.pathname]);

  // à chaque changement de page on repart du haut (sinon le tableau de bord peut recouvrir la maison)
  useEffect(() => { window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior }); }, [loc.pathname]);

  return (
    <div className={`shell ${inWorld ? 'shell--world' : 'shell--panel'} ${inWorld && loc.pathname !== '/' ? 'shell--room' : ''}`}>
      <SceneLayer />
      <header className="topbar">
        <button className="topbar__brand" onClick={() => nav('/')} aria-label="Accueil"><LogoLockup size={34} /></button>
        <nav className="topbar__nav">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end className={({ isActive }) => (isActive || (n.to === '/' && inWorld) ? 'is-on' : '')}>
              {n.label}{n.to === '/notifications' && badge > 0 && <span className="nav-badge">{badge}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="topbar__right">
          <SyncBadge />
          <button className="icon-btn icon-btn--add" onClick={() => useCapture.getState().setOpen(true)} aria-label="Capture rapide (N)" title="Ajouter vite (N)"><Icon d="M12 5v14M5 12h14" size={20} /></button>
          <button className="icon-btn" onClick={() => useSearch.getState().setOpen(true)} aria-label="Rechercher (Ctrl+K)" title="Rechercher (Ctrl+K)"><Icon d="M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14zM20 20l-4-4" size={18} /></button>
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
                <button onClick={() => nav('/reglages')}>Profil, sauvegardes & sécurité</button>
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
          <NavLink key={n.to} to={n.to} end className={({ isActive }) => (isActive || (n.to === '/' && inWorld) ? 'is-on' : '')}>
            <span style={{ position: 'relative' }}><Icon d={n.icon} />{n.to === '/notifications' && badge > 0 && <span className="nav-badge nav-badge--dot">{badge}</span>}</span><span>{n.label}</span>
          </NavLink>
        ))}
      </nav>

      <Assistant />
      <ConfirmHost />
      <ToastHost />
      <SearchHost />
      <QuickCaptureHost />
      <RecoveryModal />
      <RevealHost />
    </div>
  );
}

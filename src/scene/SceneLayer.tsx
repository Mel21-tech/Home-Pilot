import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { prefersReducedMotion, useUserPrefs } from '../lib/prefs';
import { useKind, useMe } from '../lib/data';
import { useDeadlines, expandEvents } from '../lib/deadlines';
import { addDays, fShort, fTime, relDay, sameDay, startOfWeek, today, ymd } from '../lib/dates';
import { taskSummary } from '../lib/summary';
import { unreadCount, useNotifications } from '../lib/notifications';
import type { EventData, ProjectData, ReminderData, SessionData, TaskData, TripData, TransactionData } from '../lib/types';
import { useCarLook } from '../world/carLook';
import { HOTSPOTS, carKey, nightSrc, src } from './scenes';
import { stage, toScreen } from './engine';
import { useScene, type ViewId } from './store';
import { ROOMS, isNightHour, panelSceneFor, roomByRoute, roomByView } from './rooms';
import '../world/world.css';
import './scene.css';
import { usePerf } from '../lib/perf';

const openRef: { fn: (view: string) => void } = { fn: () => {} };
/** Ouvre un lieu de la maison (points de la vue globale, dock…) avec la même mise en scène. */
export const openRoom = (view: string) => openRef.fn(view);

/** Couche photo de la maison, derrière toute l'application. */
export function SceneLayer() {
  const loc = useLocation();
  const nav = useNavigate();
  const { user } = useAuth();
  const prefs = useUserPrefs(user?.id);
  const view = useScene((s) => s.view);
  const arrived = useScene((s) => s.arrived);
  const rootRef = useRef<HTMLDivElement>(null);
  const lite = usePerf((s) => s.lite);
  const reduced = prefs.motion === 'off' || prefersReducedMotion() || lite;
  const night = useNight(prefs.ambiance);
  const { look, look2 } = useCarLook();

  useEffect(() => stage.mount(rootRef.current!), []);
  useEffect(() => stage.setReduced(reduced), [reduced]);
  useEffect(() => { stage.setNight(night); useScene.setState({ night }); }, [night]);
  useEffect(() => stage.setCar(carKey(look.body, look.color), look2 ? carKey(look2.body, look2.color) : ''), [look.body, look.color, look2?.body, look2?.color]);

  // La route décide de la vue : vue globale, pièce, ou module en panneau sur une photo
  useEffect(() => {
    const room = roomByRoute(loc.pathname);
    const v: ViewId = loc.pathname === '/' ? 'hub' : room ? room.view : 'panel';
    useScene.setState({ view: v, panelScene: panelSceneFor(loc.pathname) });
    stage.go(v);
  }, [loc.pathname]);

  openRef.fn = (id: string) => {
    const r = roomByView(id); if (!r) return;
    const hp = HOTSPOTS.find((h) => h.id === id);
    if (hp && useScene.getState().view === 'hub') stage.from(hp.at);
    nav(r.route);
  };

  // Défilement de l'accueil : sur téléphone la maison (et ses points) défile avec la page ;
  // sur grand écran, les points s'effacent dès qu'on descend vers le tableau de bord (jamais en surimpression sur les cartes)
  const outerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = outerRef.current; if (!el) return;
    if (view !== 'hub') { el.style.removeProperty('--sy'); el.classList.remove('is-scrolled'); return; }
    let raf = 0;
    const f = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => {
      const compact = innerWidth < 760 || innerWidth / innerHeight < 0.8;
      el.style.setProperty('--sy', String(compact ? Math.round(scrollY) : 0));
      el.classList.toggle('is-scrolled', !compact && scrollY > 60);
    }); };
    f(); addEventListener('scroll', f, { passive: true }); addEventListener('resize', f);
    return () => { cancelAnimationFrame(raf); removeEventListener('scroll', f); removeEventListener('resize', f); el.style.removeProperty('--sy'); el.classList.remove('is-scrolled'); };
  }, [view]);

  // Téléphone : glisser pour parcourir la vue globale et le hall
  const drag = useRef<{ x: number } | null>(null);
  const canDrag = view === 'hall' && arrived === view;

  return (
    <div ref={outerRef} className={`stage stage--${view} ${night ? 'is-night' : ''}`}
      onPointerDown={(e) => { if (canDrag && e.pointerType !== 'mouse') drag.current = { x: e.clientX }; }}
      onPointerMove={(e) => { if (drag.current) { stage.drag(e.clientX - drag.current.x); drag.current.x = e.clientX; } }}
      onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
      <div className="stage__backdrop" aria-hidden><i style={{ backgroundImage: `url(${src('global')})` }} /><i className="is-n" style={night ? { backgroundImage: `url(${nightSrc('global')})` } : undefined} /></div>
      <div ref={rootRef} className="stage__layers" />
      <div className="stage__tint" />
      <div id="surface-root" className="stage__surfaces" />
      <Pins show={view === 'hub' && arrived === 'hub'} />
    </div>
  );
}

/** Nuit de 20 h 00 à 7 h 59 (réglage « Lumière de la maison » prioritaire). */
function useNight(pref: string) {
  const [n, setN] = useState(isNightHour);
  useEffect(() => {
    const f = () => setN(isNightHour());
    const i = setInterval(f, 20000);
    document.addEventListener('visibilitychange', f);
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', f); };
  }, []);
  if (pref === 'night') return true;
  if (pref === 'day' || pref === 'golden') return false;
  return n;
}

/** Points cliquables accrochés à la vue globale, avec les vraies infos du foyer et un voyant quand quelque chose attend. */
function Pins({ show }: { show: boolean }) {
  const info = usePinInfo();
  const [hover, setHover] = useState<string | null>(null);
  return (
    <div className={`pins ${show ? 'is-on' : ''}`}>
      {HOTSPOTS.map((h, i) => {
        const r = roomByView(h.id)!;
        const x = info[h.id] ?? { text: r.module };
        return (
          <div key={h.id} ref={stage.pin(h.id)} className={`pin ${hover === h.id ? 'is-hover' : ''}`} style={{ ['--i' as string]: i }}>
            <button className="pin__btn" onClick={() => openRoom(h.id)} onPointerEnter={() => setHover(h.id)} onPointerLeave={() => setHover((v) => (v === h.id ? null : v))} onFocus={() => setHover(h.id)} onBlur={() => setHover(null)}
              aria-label={`${r.label} — ${x.text}${x.alert ? ` (${x.alert})` : ''}`}>
              <span className={`pin__dot ${x.alert ? 'has-alert' : ''}`}>{x.alert ? <b>{x.alert}</b> : null}</span>
              <span className="pin__label">{r.label}</span>
            </button>
            {/* info au survol : bulle au-dessus du point, ne bloque jamais un clic */}
            <span className="pin__tip" aria-hidden>{x.text}</span>
          </div>
        );
      })}
    </div>
  );
}

export type PinInfo = { text: string; alert?: number };
/** Infos vivantes de chaque lieu (texte court + voyant). */
export function usePinInfo(): Record<string, PinInfo> {
  const me = useMe();
  const tasks = useKind<TaskData>('task');
  const events = useKind<EventData>('event');
  const trips = useKind<TripData>('trip');
  const sessions = useKind<SessionData>('session');
  const reminders = useKind<ReminderData>('reminder');
  const projects = useKind<ProjectData>('project');
  const tx = useKind<TransactionData>('transaction');
  const notifs = useNotifications();
  const { vehicle } = useCarLook();
  const deadlines = useDeadlines(30);
  return useMemo(() => {
    const t0 = today();
    const ts = taskSummary(tasks, t0);
    const s = new Date(); s.setHours(0, 0, 0, 0);
    const soon = expandEvents(events, s, addDays(s, 30)).filter((o) => o.end > new Date());
    const next = soon[0];
    const todayEv = soon.filter((o) => sameDay(o.start, new Date()) || sameDay(o.start, addDays(new Date(), 1))).length;
    const trip = trips.filter((t) => t.data.start && t.data.start >= t0 && t.data.status !== 'terminé').sort((a, b) => (a.data.start! < b.data.start! ? -1 : 1))[0];
    const wk = ymd(startOfWeek(new Date()));
    const sess = sessions.filter((x) => x.data.date >= wk && x.data.by.includes(me.id)).length;
    const rem = reminders.filter((r) => !r.data.done && r.visibility === 'private');
    const remDue = rem.filter((r) => r.data.at && r.data.at.slice(0, 10) <= t0).length;
    const veh = deadlines.filter((d) => d.source === 'Véhicule');
    const admin = deadlines.filter((d) => d.source !== 'Tâche' && d.source !== 'Véhicule');
    const adminSoon = admin.filter((d) => d.date <= ymd(addDays(new Date(), 7))).length;
    const unread = unreadCount(notifs);
    const act = projects.filter((p) => p.data.status !== 'terminé');
    const projLate = act.filter((p) => p.data.due && p.data.due < t0).length;
    const month = t0.slice(0, 7);
    const spent = tx.filter((t) => t.data.type === 'expense' && t.data.date.startsWith(month)).reduce((a, t) => a + t.data.amount, 0);
    return {
      hall: { text: unread ? `${unread} non lu${unread > 1 ? 's' : ''}` : 'Messages & notifications', alert: unread || undefined },
      kitchen: { text: ts.open ? `${ts.open} tâche${ts.open > 1 ? 's' : ''}${ts.late ? ` · ${ts.late} en retard` : ts.dueToday ? ` · ${ts.dueToday} aujourd’hui` : ''}` : 'Tout est fait', alert: ts.urgent || undefined },
      living: { text: next ? `${next.item.data.title} · ${sameDay(next.start, new Date()) ? fTime(next.start) : fShort(next.start)}` : 'Aucun événement prévu', alert: todayEv || undefined },
      office: { text: admin.length ? `${admin.length} échéance${admin.length > 1 ? 's' : ''} sous 30 j` : 'Aucune échéance proche', alert: adminSoon || undefined },
      bedroom: { text: rem.length ? `${rem.length} rappel${rem.length > 1 ? 's' : ''} perso` : 'Notes & espace perso', alert: remDue || undefined },
      library: { text: spent ? `${Math.round(spent).toLocaleString('fr-FR')} € dépensés ce mois` : 'Finances du foyer' },
      shed: { text: act.length ? `${act.length} projet${act.length > 1 ? 's' : ''} en cours` : 'Projets à long terme', alert: projLate || undefined },
      car: { text: veh[0] ? `${veh[0].title.split(' — ')[0]} ${relDay(veh[0].date)}` : vehicle ? 'Tout est à jour' : 'Ajouter ma voiture', alert: veh.filter((d) => d.date <= ymd(addDays(new Date(), 15))).length || undefined },
      pool: { text: trip ? `${trip.data.destination} · ${relDay(trip.data.start!)}` : 'Rêver au prochain voyage' },
      garden: { text: `${sess} séance${sess > 1 ? 's' : ''} cette semaine` },
    };
  }, [tasks, events, trips, sessions, reminders, projects, tx, notifs, vehicle, deadlines, me.id]);
}

export { toScreen, ROOMS };

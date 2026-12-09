import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ZONES, type ZoneDef } from '../config/zones';
import { useAuth } from '../lib/auth';
import { prefersReducedMotion, useUserPrefs } from '../lib/prefs';
import { useKind, useMe } from '../lib/data';
import { useDeadlines, expandEvents } from '../lib/deadlines';
import { addDays, fShort, fTime, relDay, sameDay, startOfWeek, today, ymd } from '../lib/dates';
import type { EventData, ReminderData, SessionData, TaskData, TripData, VehicleData } from '../lib/types';
import { useHouse } from '../three/houseStore';
import { reveal } from '../components/Reveal';
import { HOTSPOTS, type SceneId } from './scenes';
import { stage, toScreen } from './engine';
import { useScene, type ViewId } from './store';
import '../world/world.css';
import './scene.css';

const ROOM_OF: Record<string, ViewId> = { '/piece/bureau': 'office', '/piece/cuisine': 'kitchen', '/piece/salon': 'living', '/piece/chambre': 'bedroom', '/voiture': 'car' };
const PEEK: Record<string, SceneId> = { pool: 'pool', garden: 'garden' };

const openRef: { fn: (z: ZoneDef) => void } = { fn: () => {} };
/** Ouvre une pièce depuis l'interface (dock, points du hall), avec la même mise en scène. */
export const openZone = (z: ZoneDef) => openRef.fn(z);

/** Couche photo de la maison, derrière toutes les pages « maison ». */
export function SceneLayer() {
  const loc = useLocation();
  const nav = useNavigate();
  const { user } = useAuth();
  const prefs = useUserPrefs(user?.id);
  const view = useScene((s) => s.view);
  const arrived = useScene((s) => s.arrived);
  const introPlayed = useScene((s) => s.introPlayed);
  const rootRef = useRef<HTMLDivElement>(null);
  const occRef = useRef<HTMLDivElement>(null);
  const reduced = prefs.motion === 'off' || prefersReducedMotion();
  const night = useNight(prefs.ambiance);

  useEffect(() => stage.mount(rootRef.current!, occRef.current!), []);
  useEffect(() => stage.setReduced(reduced), [reduced]);

  // La route décide de la vue
  useEffect(() => {
    const room = ROOM_OF[loc.pathname];
    const v: ViewId = room ?? (loc.pathname === '/' ? (!useScene.getState().introPlayed && !reduced ? 'intro' : 'hub') : 'away');
    useScene.setState({ view: v });
    stage.go(v);
  }, [loc.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  openRef.fn = (z: ZoneDef) => {
    useHouse.getState().setHovered(null);
    const hp = HOTSPOTS.find((h) => h.zone === z.id);
    if (z.id === 'entrance') { useScene.setState({ view: 'intro', introPlayed: false }); stage.go('intro'); return; }
    if (hp) stage.from(hp.at);
    const peek = PEEK[z.id];
    if (peek && hp) {
      // on traverse la baie vitrée, le lieu apparaît, puis sa page s'ouvre dans un cercle
      stage.peek(peek, hp.at).then((ok) => { if (ok) setTimeout(() => reveal(null, () => nav(z.route)), reduced ? 0 : 650); });
      return;
    }
    nav(z.route);
  };

  // Téléphone : glisser pour regarder dans le hall
  const drag = useRef<{ x: number } | null>(null);
  const inHub = view === 'hub' && arrived === 'hub';

  return (
    <div className={`stage ${view === 'away' ? 'is-away' : ''} ${night ? 'is-night' : ''}`} aria-hidden={view === 'away'}
      onPointerDown={(e) => { if (inHub && e.pointerType !== 'mouse') drag.current = { x: e.clientX }; }}
      onPointerMove={(e) => { if (drag.current) { stage.drag(e.clientX - drag.current.x); drag.current.x = e.clientX; } }}
      onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
      <div ref={rootRef} className="stage__layers" />
      <div className="stage__tint" />
      <div id="surface-root" className="stage__surfaces" />
      <div ref={occRef} className="stage__occ" />
      <Pins show={inHub} />
      <AnimatePresence>
        {view === 'intro' && !introPlayed && (
          <motion.button className="stage__skip" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.8 } }} exit={{ opacity: 0 }}
            onClick={() => { try { sessionStorage.setItem('hp.intro', '1'); } catch { /* */ } useScene.setState({ introPlayed: true, view: 'hub' }); stage.go('hub'); }}>
            Entrer directement →
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

function useNight(pref: string) {
  const [h, setH] = useState(new Date().getHours());
  useEffect(() => { const i = setInterval(() => setH(new Date().getHours()), 60000); return () => clearInterval(i); }, []);
  if (pref === 'night') return true;
  if (pref === 'day' || pref === 'golden') return false;
  return h >= 21 || h < 6;
}

/** Points cliquables accrochés à la photo du hall, avec les vraies infos du foyer. */
function Pins({ show }: { show: boolean }) {
  const info = usePinInfo();
  const hovered = useHouse((s) => s.hovered);
  return (
    <div className={`pins ${show ? 'is-on' : ''}`}>
      {HOTSPOTS.map((h, i) => {
        const z = ZONES.find((x) => x.id === h.zone)!;
        return (
          <div key={h.id} ref={stage.pin(h.id)} className={`pin ${hovered === z.id ? 'is-hover' : ''} ${h.at[0] > 0.8 ? 'pin--left' : ''}`} style={{ ['--i' as string]: i }}>
            <button className="pin__btn" onClick={() => openZone(z)} onMouseEnter={() => useHouse.getState().setHovered(z.id)} onMouseLeave={() => useHouse.getState().setHovered(null)} aria-label={`${z.label} — ${info[z.id] ?? z.module}`}>
              <span className="pin__dot" />
              <span className="pin__card">
                <span className="pin__name">{z.label}</span>
                <span className="pin__info">{info[z.id] ?? z.module}</span>
              </span>
            </button>
          </div>
        );
      })}
    </div>
  );
}

function usePinInfo(): Record<string, string> {
  const me = useMe();
  const tasks = useKind<TaskData>('task');
  const events = useKind<EventData>('event');
  const trips = useKind<TripData>('trip');
  const sessions = useKind<SessionData>('session');
  const reminders = useKind<ReminderData>('reminder');
  const vehicles = useKind<VehicleData>('vehicle');
  const deadlines = useDeadlines(30);
  return useMemo(() => {
    const open = tasks.filter((t) => !t.data.done);
    const late = open.filter((t) => t.data.due && t.data.due < today()).length;
    const s = new Date(); s.setHours(0, 0, 0, 0);
    const next = expandEvents(events, s, addDays(s, 30)).find((o) => o.end > new Date());
    const trip = trips.filter((t) => t.data.start && t.data.start >= today() && t.data.status !== 'terminé').sort((a, b) => (a.data.start! < b.data.start! ? -1 : 1))[0];
    const wk = ymd(startOfWeek(new Date()));
    const sess = sessions.filter((x) => x.data.date >= wk && x.data.by.includes(me.id)).length;
    const rem = reminders.filter((r) => !r.data.done && r.visibility === 'private').length;
    const veh = deadlines.find((d) => d.source === 'Véhicule');
    const admin = deadlines.filter((d) => d.source !== 'Tâche' && d.source !== 'Véhicule').length;
    return {
      kitchen: open.length ? `${open.length} tâche${open.length > 1 ? 's' : ''}${late ? ` · ${late} en retard` : ''}` : 'Tout est fait',
      living: next ? `${next.item.data.title} · ${sameDay(next.start, new Date()) ? fTime(next.start) : fShort(next.start)}` : 'Aucun événement prévu',
      office: admin ? `${admin} échéance${admin > 1 ? 's' : ''} sous 30 j` : 'Aucune échéance proche',
      bedroom: rem ? `${rem} rappel${rem > 1 ? 's' : ''} perso` : 'Votre espace',
      garage: veh ? `${veh.title.split(' — ')[0]} ${relDay(veh.date)}` : vehicles.length ? 'Tout est à jour' : 'Ajouter ma voiture',
      pool: trip ? `${trip.data.destination} · ${relDay(trip.data.start!)}` : 'Rêver au prochain voyage',
      garden: `${sess} séance${sess > 1 ? 's' : ''} cette semaine`,
    } as Record<string, string>;
  }, [tasks, events, trips, sessions, reminders, vehicles, deadlines, me.id]);
}

export { toScreen };

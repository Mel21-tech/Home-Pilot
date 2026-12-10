import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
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
import { useWorld, type ViewId } from './store';
import { beaconRef } from './beacons';
import { useCarLook } from './carLook';
import type { Ambiance } from './Atmosphere';
import './world.css';

/* Chargé dès que possible (en tâche de fond) pour que la maison soit prête au bon moment. */
const loadWorld = () => import('./World');
const World = lazy(loadWorld);
export const preloadWorld = () => { loadWorld(); };

const ROOM_OF: Record<string, ViewId> = { '/piece/bureau': 'office', '/piece/cuisine': 'kitchen', '/piece/salon': 'living', '/piece/chambre': 'bedroom', '/voiture': 'car' };
export const ROOM_ROUTE: Partial<Record<ViewId, string>> = Object.fromEntries(Object.entries(ROOM_OF).map(([k, v]) => [v, k]));

function webglOk() { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } }

/** Couche du monde 3D, présente derrière toutes les pages de la maison. */
export function WorldLayer() {
  const loc = useLocation();
  const nav = useNavigate();
  const { user } = useAuth();
  const prefs = useUserPrefs(user?.id);
  const { look } = useCarLook();
  const setView = useWorld((s) => s.setView);
  const ready = useWorld((s) => s.ready);
  const view = useWorld((s) => s.view);
  const introPlayed = useWorld((s) => s.introPlayed);
  const [gl] = useState(webglOk);
  const car = useMemo(() => ({ body: look.body, color: look.color }), [look.body, look.color]);
  // mouvements réduits demandés par le système : pas de travelling, on coupe directement au plan
  const motionPref = prefersReducedMotion() ? 'off' : prefs.motion;
  const reduced = motionPref === 'off' || prefersReducedMotion();

  // La route décide de la vue
  useEffect(() => {
    const room = ROOM_OF[loc.pathname];
    if (room) setView(room);
    else if (loc.pathname === '/') setView(!introPlayed && !reduced ? 'intro' : 'hub');
    else setView('away');
    if (loc.pathname !== '/') useWorld.getState().set({ dive: null });
  }, [loc.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const onOpen = openRef.fn = (z: ZoneDef) => {
    useHouse.getState().setActive(null); useHouse.getState().setHovered(null);
    if (z.id === 'entrance') { setView('intro'); return; }
    if (z.route.startsWith('/piece') || z.route === '/voiture') { nav(z.route); return; }
    // pièces « pages » : la caméra plonge vers la zone, puis le cercle révèle la page
    useWorld.getState().set({ dive: z.hit.center });
    const p = lastPointer;
    setTimeout(() => reveal(p, () => nav(z.route)), reduced ? 0 : 260);
  };

  const showPoster = !ready;
  return (
    <div className={`world ${view === 'away' ? 'is-away' : ''}`} aria-hidden={view === 'away'}>
      <div className="world__poster" style={{ opacity: showPoster ? 1 : 0 }} />
      {gl ? (
        <Suspense fallback={null}>
          <World onOpen={openZone} motion={motionPref} quality={prefs.quality} ambiance={prefs.ambiance as Ambiance} car={car} />
        </Suspense>
      ) : <p className="world__nogl">Votre navigateur ne prend pas en charge la 3D (WebGL) : utilisez la vue classique.</p>}
      <Beacons onOpen={onOpen} />
      <div id="surface-root" />
      <AnimatePresence>
        {view === 'intro' && !reduced && (
          <motion.button className="world__skip" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.8 } }} exit={{ opacity: 0 }}
            onClick={() => { useWorld.getState().set({ introPlayed: true }); try { sessionStorage.setItem('hp.intro', '1'); } catch { /* */ } setView('hub'); }}>
            Passer l’arrivée →
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

const openRef: { fn: (z: ZoneDef) => void } = { fn: () => {} };
/** Ouvre une pièce depuis l'interface (dock, repères…), avec la même mise en scène qu'un clic 3D. */
export const openZone = (z: ZoneDef) => openRef.fn(z);

let lastPointer: { x: number; y: number } | null = null;
if (typeof window !== 'undefined') addEventListener('pointerdown', (e) => { lastPointer = { x: e.clientX, y: e.clientY }; }, { capture: true, passive: true });

/** Repères vivants accrochés aux pièces (vue d'ensemble). */
function Beacons({ onOpen }: { onOpen: (z: ZoneDef) => void }) {
  const info = useBeaconInfo();
  const hovered = useHouse((s) => s.hovered);
  return (
    <div className="beacons">
      {ZONES.map((z) => (
        <div key={z.id} ref={beaconRef(z.id)} className={`beacon ${hovered === z.id ? 'is-hover' : ''}`}>
          <button className="beacon__pin" onClick={() => onOpen(z)} onMouseEnter={() => useHouse.getState().setHovered(z.id)} onMouseLeave={() => useHouse.getState().setHovered(null)}>
            <span className="beacon__dot" />
            <span className="beacon__text">
              <span className="beacon__name">{z.label}</span>
              <span className="beacon__info">{info[z.id] ?? z.module}</span>
              <span className="beacon__more">{z.tagline} <b>Entrer →</b></span>
            </span>
          </button>
        </div>
      ))}
    </div>
  );
}

function useBeaconInfo(): Record<string, string> {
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
      garage: veh ? `${veh.title.split(' — ')[0]} ${relDay(veh.date)}` : vehicles.length ? 'Tout est à jour' : 'Configurer ma voiture',
      pool: trip ? `${trip.data.destination} · ${relDay(trip.data.start!)}` : 'Rêver au prochain voyage',
      garden: `${sess} séance${sess > 1 ? 's' : ''} cette semaine`,
      entrance: 'Rejouer l’arrivée',
    };
  }, [tasks, events, trips, sessions, reminders, vehicles, deadlines, me.id]);
}

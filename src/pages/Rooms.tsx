import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useCapture } from '../components/QuickCapture';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useKind, useMe, type Item } from '../lib/data';
import { fShort, relDay, today } from '../lib/dates';
import { eur } from '../lib/money';
import type { TaskArea, TaskData, VehicleData, VehicleEventData } from '../lib/types';
import { AREAS, TaskModal, TaskRow, toggleTask } from '../modules/shared';
import { VehicleModal } from '../modules/Vehicles';
import { Tabs } from '../components/ui';
import { useScene, type ViewId } from '../scene/store';
import type { CarShot } from '../scene/scenes';
import { stage } from '../scene/engine';
import { CAR_BODIES, CAR_COLORS, SCENES, SURFACES, type SurfaceId } from '../scene/scenes';
import { roomByRoute } from '../scene/rooms';
import { useCarLook } from '../world/carLook';
import type { CarBody } from '../world/Car';

const AdminPage = lazy(() => import('../modules/Admin'));
const MessagesPage = lazy(() => import('../modules/Messages'));
const NotificationsPage = lazy(() => import('../modules/Notifications'));
const TravelPage = lazy(() => import('../modules/Travel'));
const ActivitiesPage = lazy(() => import('../modules/Activities'));
const CalendarPage = lazy(() => import('../modules/Calendar'));
const PersonalPage = lazy(() => import('../modules/Personal'));
const FinancePage = lazy(() => import('../modules/Finance'));
const ProjectsPage = lazy(() => import('../modules/Projects'));
const CouplePage = lazy(() => import('../modules/Couple'));
/** Précharge le code des pièces quand la maison est au repos : l'entrée dans une pièce n'attend plus le réseau. */
export function preloadRooms() {
  const load = () => { [() => import('../modules/Admin'), () => import('../modules/Messages'), () => import('../modules/Notifications'), () => import('../modules/Calendar'), () => import('../modules/Finance'), () => import('../modules/Personal'), () => import('../modules/Projects'), () => import('../modules/Travel'), () => import('../modules/Couple'), () => import('../modules/Activities')].forEach((f) => f().catch(() => {})); };
  const ric = (window as unknown as { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback;
  if (ric) ric(load); else setTimeout(load, 1500);
}

/* =====================================================================
 * Pièces immersives : la caméra entre dans la pièce, puis les widgets
 * apparaissent SUR le décor (écran, placards, mur, tête de lit…).
 * Sur téléphone, les mêmes widgets s'affichent dans un panneau en verre.
 * ===================================================================== */

/** Comment on entre dans chaque lieu :
 *  - full : vue d'ensemble de la pièce, puis l'espace complet arrive en panneau (la pièce reste visible à côté)
 *  - surfaces : vue d'ensemble, puis zoom sur le décor où sont posés les widgets (cuisine)
 *  - glass : panneau tout de suite (jardin, qui plaît tel quel)
 *  - car : garage façon VANTA R */
type Entry = 'full' | 'surfaces' | 'glass' | 'car';
const ENTRY: Record<string, Entry> = { kitchen: 'surfaces', garden: 'glass', car: 'car' };
const entryOf = (v: string): Entry => ENTRY[v] ?? 'full';
/** Largeur du panneau sur grand écran (la pièce reste visible à gauche). */
const panelWidth = () => Math.round(Math.min(1080, Math.max(620, innerWidth * 0.6)));

function useCompact() {
  const q = () => innerWidth < 760 || innerWidth / innerHeight < 0.8;
  const [c, setC] = useState(q);
  useEffect(() => { const f = () => setC(q()); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  return c;
}

export default function Room() {
  const { pathname } = useLocation();
  const meta = roomByRoute(pathname);
  const nav = useNavigate();
  const arrived = useScene((s) => s.arrived);
  const here = arrived === meta?.view;
  const compact = useCompact();
  const [sheet, setSheet] = useState(true);
  const [open, setOpen] = useState(false);
  const entry = meta ? entryOf(meta.view) : 'full';
    useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.modal-back') && nav('/'); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [nav]);
  // Le panneau s'ouvre dès le clic (titre + squelette) ; la caméra finit son mouvement derrière.
  // Seuls les widgets posés sur le décor (cuisine sur grand écran, garage) attendent d'être arrivés.
  const onDecor = (entry === 'surfaces' && !compact) || entry === 'car';
  useEffect(() => {
    if (!onDecor) { setOpen(true); return; }
    setOpen(false);
    if (!here) return;
    if (entry === 'car') { setOpen(true); return; }
    // les widgets suivent la caméra image par image : ils s'affichent dès l'arrivée, pendant le zoom sur le décor
    setOpen(true);
    stage.room('focus');
  }, [here, entry, onDecor]); // eslint-disable-line react-hooks/exhaustive-deps
  // arrivé dans la pièce : la photo se décale à côté du panneau (grand écran) ou se cadre (téléphone)
  useEffect(() => {
    if (!here || onDecor || entry === 'glass') return;
    stage.room('dock', compact ? 0 : panelWidth() + 24);
  }, [here]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!meta) return null;

  const content = <RoomContent view={meta.view} compact={compact} />;
  const showFull = entry === 'car' || entry === 'glass';
  return (
    <div className={`room ${entry === 'full' && here && !compact ? 'room--docked' : ''} ${compact ? 'room--compact' : ''}`} style={{ ['--free' as string]: `${innerWidth - panelWidth() - 24}px` }}>
      {compact && (
        // téléphone : retour + nom de la pièce posés sur la photo, en haut (plus de barre en bas)
        <motion.header className="room__hero" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.2 } }}>
          <button className="room__back" onClick={() => nav('/')} aria-label="Retour à la maison">←</button>
          <div><span className="eyebrow">{meta.label}</span><strong className="display">{meta.module}</strong></div>
          <button className="room__full room__add" onClick={() => useCapture.getState().setOpen(true)} aria-label="Capture rapide">＋</button>
          {meta.full && entry !== 'full' && <Link className="room__full" to={meta.full} aria-label={meta.fullLabel}>↗</Link>}
        </motion.header>
      )}
      <motion.header className="room__bar" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.2 } }}>
        <button className="btn btn-glass" onClick={() => nav('/')}>← Maison</button>
        <div className="room__title"><span className="eyebrow">{meta.label}</span><strong className="display">{meta.module}</strong></div>
        {meta.full && (showFull || entry === 'surfaces') && <Link className="btn btn-glass" to={meta.full}>{meta.fullLabel} ↗</Link>}
      </motion.header>
      <AnimatePresence>
        {onDecor && !open && entry !== 'car' && (
          <motion.div className="room__splash" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.25, ease: [0.22, 1, 0.36, 1] } }} exit={{ opacity: 0, y: -8, transition: { duration: 0.35 } }}>
            <span className="eyebrow">{meta.module}</span><strong className="display">{meta.label}</strong>
          </motion.div>
        )}
      </AnimatePresence>
      {entry === 'surfaces' && !compact
        ? createPortal(<div className={`surfaces ${here && open ? 'is-on' : ''}`}>{here && open && content}</div>, document.getElementById('surface-root') ?? document.body)
        : entry === 'car' && !compact
          ? createPortal(<div className={`surfaces ${here ? 'is-on' : ''}`}>{here && content}</div>, document.getElementById('surface-root') ?? document.body)
          : compact && entry !== 'glass' ? (
            <AnimatePresence>
              {open && (
                <motion.section className={`sheet ${entry === 'full' || entry === 'surfaces' ? 'sheet--full' : ''} ${sheet ? '' : 'is-min'}`} initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: '100%' }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
                  <button className="sheet__grip" onClick={() => setSheet((x) => !x)} aria-label={sheet ? 'Réduire' : 'Agrandir'}><span /></button>
                  <div className="sheet__body"><Deferred title={meta.module}>{content}</Deferred></div>
                </motion.section>
              )}
            </AnimatePresence>
          ) : (
            <AnimatePresence>
              {open && (
                <motion.section className={`glass-room glass-room--${meta.view} ${entry === 'full' ? 'glass-room--full' : 'glass-room--wide'}`} style={entry === 'full' && !compact ? { width: panelWidth() } : undefined}
                  initial={{ opacity: 0, x: compact ? 0 : 24, y: compact ? 24 : 0 }} animate={{ opacity: 1, x: 0, y: 0 }} exit={{ opacity: 0, x: compact ? 0 : 30 }} transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}>
                  <Deferred title={meta.module}>{content}</Deferred>
                </motion.section>
              )}
            </AnimatePresence>
          )}
    </div>
  );
}

/** Un widget posé sur le décor (ou une carte dans le panneau mobile). */
function Surface({ id, compact, className = '', children, delay = 0 }: { id: SurfaceId; compact: boolean; className?: string; children: ReactNode; delay?: number }) {
  const s = SURFACES[id];
  if (compact) return <div className={`sface sface--flat ${className}`}>{children}</div>;
  const r = s.rect, h = Math.round((s.w * (r[3] - r[1])) / ((r[2] - r[0]) * SCENES[s.scene].aspect));
  return (
    <div ref={stage.surface(id)} className={`sface ${className}`} style={{ width: s.w, height: h, ['--d' as string]: `${delay}ms` }}>
      <div className="sface__in">{children}</div>
    </div>
  );
}

function RoomContent({ view, compact }: { view: ViewId; compact: boolean }) {
  switch (view) {
    case 'kitchen': return <Kitchen compact={compact} />;
    case 'car': return <CarPanel compact={compact} />;
    case 'garden': return <Garden />;
    case 'hall': return <Hall />;
    case 'office': return <Glass><AdminPage /></Glass>;
    case 'living': return <Living />;
    case 'bedroom': return <Glass><PersonalPage /></Glass>;
    case 'library': return <Glass><FinancePage /></Glass>;
    case 'shed': return <Glass><ProjectsPage /></Glass>;
    case 'pool': return <Glass><TravelPage /></Glass>;
    default: return null;
  }
}

/* ------------------------------ CUISINE ----------------------------- */
function Kitchen({ compact }: { compact: boolean }) {
  const me = useMe();
  const tasks = useKind<TaskData>('task');
  const [area, setArea] = useState<TaskArea | null>(null);
  const [open, setOpen] = useState<Item<TaskData> | 'new' | null>(null);
  const todo = tasks.filter((t) => !t.data.done && (!area || t.data.area === area)).sort((a, b) => ((a.data.due ?? '9') < (b.data.due ?? '9') ? -1 : 1));
  const done = tasks.filter((t) => t.data.done || (t.data.log?.length && t.data.log[t.data.log.length - 1].at.slice(0, 10) === today()))
    .filter((t) => !area || t.data.area === area)
    .sort((a, b) => ((b.data.log?.at(-1)?.at ?? b.updated_at) < (a.data.log?.at(-1)?.at ?? a.updated_at) ? -1 : 1)).slice(0, 12);
  const counts = useMemo(() => Object.fromEntries(AREAS.map((a) => [a, tasks.filter((t) => !t.data.done && t.data.area === a).length])), [tasks]);
  const late = todo.filter((t) => t.data.due && t.data.due < today()).length;
  return (
    <>
      <Surface id="cab1" compact={compact} className="cab" delay={0}>
        <h4 className="cab__h">Catégories</h4>
        <div className="cab__cats">
          <button className={!area ? 'is-on' : ''} onClick={() => setArea(null)}>Tout<b>{tasks.filter((t) => !t.data.done).length}</b></button>
          {AREAS.map((a) => <button key={a} className={area === a ? 'is-on' : ''} onClick={() => setArea(area === a ? null : a)}>{a}<b>{counts[a] || ''}</b></button>)}
        </div>
      </Surface>
      <Surface id="cab2" compact={compact} className="cab" delay={90}>
        <div className="cab__head"><h4 className="cab__h">À faire{late ? <span className="tag tag--danger">{late} en retard</span> : null}</h4><button className="cab__add" onClick={() => setOpen('new')} aria-label="Ajouter une tâche">＋</button></div>
        <div className="list cab__list scroll-y">{todo.map((t) => <TaskRow key={t.id} t={t} onOpen={() => setOpen(t)} />)}</div>
        {!todo.length && <p className="cab__empty">Tout est fait ✨</p>}
      </Surface>
      <Surface id="cab3" compact={compact} className="cab" delay={180}>
        <h4 className="cab__h">Fait</h4>
        <div className="list cab__list scroll-y">{done.map((t) => (
          <div key={t.id} className="li is-done"><button className="tick is-on" onClick={() => t.data.done && toggleTask(t, me.id)} aria-label="Rouvrir">✓</button>
            <div className="li__main"><strong>{t.data.title}</strong><small>{t.data.area}{t.data.log?.length ? ` · ${relDay(t.data.log.at(-1)!.at.slice(0, 10))}` : ''}</small></div></div>
        ))}</div>
        {!done.length && <p className="cab__empty">Rien de terminé aujourd’hui</p>}
        <Link className="cab__link" to="/espace/cuisine">Courses & stock →</Link>
      </Surface>
      {open && <TaskModal item={open === 'new' ? undefined : open} defaultArea={area ?? 'ménage'} onClose={() => setOpen(null)} />}
    </>
  );
}

/* ------------------------------ VOITURE ----------------------------- */
const STEPS: { id: CarShot; label: string }[] = [{ id: 'profil', label: 'Profil' }, { id: 'entretien', label: 'Entretien' }, { id: 'style', label: 'Style' }];
function CarPanel({ compact }: { compact: boolean }) {
  const { vehicle, vehicles, select, look, save } = useCarLook();
  const shot = useScene((s) => s.carShot);
  const busy = useScene((s) => s.busy);
  const [modal, setModal] = useState<Item<VehicleData> | 'new' | null>(null);
  const evs = useKind<VehicleEventData>('vehicle_event', vehicle?.id ?? '__none');
  const year = today().slice(0, 4);
  const spent = evs.filter((e) => e.data.date.startsWith(year)).reduce((s, e) => s + (e.data.cost ?? 0), 0);
  const last = [...evs].sort((a, b) => (a.data.date < b.data.date ? 1 : -1)).slice(0, 4);
  const d = vehicle?.data;
  const i = STEPS.findIndex((x) => x.id === shot);
  const go = (id: CarShot) => { if (!busy) stage.car(id); };
  useEffect(() => () => { useScene.setState({ carShot: 'profil' }); }, []);
  const due = (label: string, date?: string) => (
    <div className="vcard" key={label}><span className="vcard__k">{label}</span><strong className={date && date < today() ? 'is-late' : ''}>{date ? relDay(date) : '—'}</strong><small>{date ? fShort(new Date(date)) : 'Non renseigné'}</small></div>
  );
  return (
    <>
      <div className={`garage ${compact ? 'garage--flat' : ''}`}>
        <div className="garage__id">
          <h2 className="garage__name">{d?.name ?? 'Ma voiture'}</h2>
          {vehicles.length > 0 && (
            <div className="garage__cars" role="tablist" aria-label="Voitures du foyer">
              {vehicles.map((v) => <button key={v.id} role="tab" aria-selected={v.id === vehicle?.id} className={v.id === vehicle?.id ? 'is-on' : ''} onClick={() => select(v.id)}>{v.data.name}</button>)}
              <button className="garage__add" onClick={() => setModal('new')}>＋ {vehicles.length === 1 ? '2e voiture' : 'Voiture'}</button>
            </div>
          )}
          <p className="garage__sub">{d ? [d.brand, d.model, d.year, d.plate].filter(Boolean).join(' · ') || 'Fiche à compléter' : 'Aucun véhicule enregistré'}{d?.mileage ? ` · ${d.mileage.toLocaleString('fr-FR')} km` : ''}</p>
        </div>
        <AnimatePresence mode="wait">
          <motion.div key={shot + (vehicle?.id ?? '')} className="garage__cards" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0, transition: { delay: compact ? 0 : 0.35, duration: 0.5 } }} exit={{ opacity: 0, x: -12, transition: { duration: 0.2 } }}>
            {shot === 'style' ? (<>
              <div className="vcard vcard--wide carstyle"><span className="vcard__k">Silhouette</span>
                <div className="carstyle__bodies">{CAR_BODIES.map((b) => <button key={b.id} className={look.body === b.id ? 'is-on' : ''} onClick={() => save({ body: b.id as CarBody })}>{b.label}</button>)}</div>
                <span className="vcard__k">Teinte · {CAR_COLORS.find((c) => c.id === look.color)?.label ?? 'Noir mat'}</span>
                <div className="carstyle__colors">{CAR_COLORS.map((c) => <button key={c.id} className={look.color === c.id ? 'is-on' : ''} style={{ background: c.hex }} onClick={() => save({ color: c.id })} aria-label={c.label} title={c.label} />)}</div>
                <small>{vehicle ? `Enregistré pour « ${vehicle.data.name} » : c’est elle qui est garée devant la maison.` : 'Enregistré pour le foyer : c’est la voiture garée devant la maison.'}</small>
              </div>
            </>) : !vehicle ? (
              <div className="vcard vcard--wide"><span className="vcard__k">Garage</span><p>Ajoutez votre voiture pour suivre l’entretien, le contrôle technique, l’assurance et les dépenses.</p><button className="btn btn-gold" onClick={() => setModal('new')}>＋ Ajouter un véhicule</button></div>
            ) : shot === 'profil' ? (<>
              <div className="vcard"><span className="vcard__k">Dépensé en {year}</span><strong>{eur(spent, false)}</strong><small>{evs.length} intervention{evs.length > 1 ? 's' : ''} au carnet</small></div>
              <div className="vcard"><span className="vcard__k">Kilométrage</span><strong>{d?.mileage ? d.mileage.toLocaleString('fr-FR') : '—'}</strong><small>km</small></div>
              <div className="vcard"><span className="vcard__k">Énergie</span><strong>{d?.energy || '—'}</strong><small>{d?.insurer ? `Assuré chez ${d.insurer}` : 'Assureur non renseigné'}</small></div>
            </>) : (<>
              {due('Contrôle technique', d?.ct_due)}{due('Révision', d?.service_due)}{due('Assurance', d?.insurance_due)}
              <div className="vcard vcard--wide"><span className="vcard__k">Dernières interventions</span>
                {last.length ? last.map((e) => <div key={e.id} className="vrow"><span>{e.data.type}{e.data.garage ? ` · ${e.data.garage}` : ''}</span><span>{relDay(e.data.date)}</span>{e.data.cost != null && <b>{eur(e.data.cost)}</b>}</div>) : <p>Le carnet est vide.</p>}
                <div className="garage__actions"><button className="btn btn-gold" onClick={() => setModal(vehicle)}>Ouvrir le carnet</button></div>
              </div>
            </>)}
          </motion.div>
        </AnimatePresence>
        <nav className="garage__steps" aria-label="Vues de la voiture">
          {STEPS.map((x, k) => <button key={x.id} className={x.id === shot ? 'is-on' : ''} onClick={() => go(x.id)}><i>0{k + 1}</i>{x.label}</button>)}
          <button className="garage__next" onClick={() => go(STEPS[(i + 1) % STEPS.length].id)} aria-label="Vue suivante">→</button>
        </nav>
      </div>
      {modal && <VehicleModal item={modal === 'new' ? undefined : modal} onClose={() => setModal(null)} />}
    </>
  );
}

/* ------------------- HALL, PISCINE, JARDIN (verre) ------------------- */
/** Squelette aux couleurs du thème : on voit tout de suite où l'on arrive. */
function Skeleton({ title }: { title?: string }) {
  return (
    <div className="skel" aria-busy="true" aria-label="Chargement">
      {title && <div className="skel__title">{title}</div>}
      <div className="skel__row" style={{ width: '42%' }} />
      <div className="skel__card" /><div className="skel__card" /><div className="skel__card skel__card--short" />
    </div>
  );
}
/** Affiche le squelette le temps d'une image, puis le contenu (l'animation reste fluide, le contenu arrive en < 300 ms). */
function Deferred({ title, children }: { title?: string; children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => { const r = requestAnimationFrame(() => setReady(true)); return () => cancelAnimationFrame(r); }, []);
  return ready ? <>{children}</> : <Skeleton title={title} />;
}

function Glass({ children, fill }: { children: ReactNode; fill?: boolean }) {
  return <div className={`glass-room__body ${fill ? 'glass-room__body--fill' : ''}`}><Suspense fallback={<Skeleton />}>{children}</Suspense></div>;
}
function Hall() {
  const [tab, setTab] = useState<'msg' | 'notif'>('msg');
  return (
    <>
      <div className="glass-room__tabs"><Tabs value={tab} onChange={setTab} tabs={[{ id: 'msg', label: 'Messages' }, { id: 'notif', label: 'Notifications' }]} /></div>
      {tab === 'msg' ? <Glass fill><MessagesPage /></Glass> : <Glass><NotificationsPage /></Glass>}
    </>
  );
}
function Garden() {
  return (
    <>
      <div className="glass-room__tabs inline" style={{ justifyContent: 'space-between' }}>
        <span className="eyebrow">Jardin</span>
        <Link className="btn btn-sm btn-gold" to="/piece/cabane">Entrer dans la cabane à projets →</Link>
      </div>
      <Glass><ActivitiesPage /></Glass>
    </>
  );
}

/** Salon : le calendrier commun et l'espace « Nous deux ». */
function Living() {
  const [tab, setTab] = useState<'cal' | 'us'>('cal');
  return (
    <>
      <div className="glass-room__tabs"><Tabs value={tab} onChange={setTab} tabs={[{ id: 'cal', label: 'Calendrier' }, { id: 'us', label: 'Nous deux' }]} /></div>
      <Glass>{tab === 'cal' ? <CalendarPage /> : <CouplePage />}</Glass>
    </>
  );
}

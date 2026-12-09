import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useKind, useMe, type Item } from '../lib/data';
import { addDays, fShort, fTime, relDay, sameDay, startOfMonth, startOfWeek, today, WEEKDAYS, ymd, fMonth } from '../lib/dates';
import { expandEvents, useDeadlines } from '../lib/deadlines';
import { eur } from '../lib/money';
import type { EventData, ProjectData, TaskArea, TaskData, TransactionData, VehicleData, VehicleEventData } from '../lib/types';
import { AREAS, GoalsPanel, HabitsPanel, RemindersPanel, TaskModal, TaskRow, toggleTask } from '../modules/shared';
import { EventModal, DeadlineList } from '../modules/Calendar';
import { VehicleModal } from '../modules/Vehicles';
import { Tabs } from '../components/ui';
import { useScene, type ViewId } from '../scene/store';
import type { CarShot } from '../scene/scenes';
import { stage } from '../scene/engine';
import { CAR_BODIES, CAR_COLORS, SCENES, SURFACES, type SurfaceId } from '../scene/scenes';
import { roomByRoute } from '../scene/rooms';
import { useCarLook } from '../world/carLook';
import type { CarBody } from '../world/Car';
import { NotesBoard } from '../modules/NotesBoard';
import { TxModal } from '../modules/Finance';
import { ProjectModal, projectProgress } from '../modules/Projects';
import { useData } from '../lib/data';

const AdminPage = lazy(() => import('../modules/Admin'));
const MessagesPage = lazy(() => import('../modules/Messages'));
const NotificationsPage = lazy(() => import('../modules/Notifications'));
const TravelPage = lazy(() => import('../modules/Travel'));
const ActivitiesPage = lazy(() => import('../modules/Activities'));

/* =====================================================================
 * Pièces immersives : la caméra entre dans la pièce, puis les widgets
 * apparaissent SUR le décor (écran, placards, mur, tête de lit…).
 * Sur téléphone, les mêmes widgets s'affichent dans un panneau en verre.
 * ===================================================================== */

/** Lieux affichés en panneau de verre sur la photo (pas de surface dans le décor). */
const GLASS: ViewId[] = ['hall', 'pool', 'garden'];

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
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.modal-back') && nav('/'); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [nav]);
  if (!meta) return null;

  const content = <RoomContent view={meta.view} compact={compact} />;
  const glass = GLASS.includes(meta.view);
  return (
    <div className="room">
      <motion.header className="room__bar" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0, transition: { delay: 0.3 } }}>
        <button className="btn btn-glass" onClick={() => nav('/')}>← Maison</button>
        <div className="room__title"><span className="eyebrow">{meta.label}</span><strong className="display">{meta.module}</strong></div>
        {meta.full && <Link className="btn btn-glass" to={meta.full}>{meta.fullLabel} ↗</Link>}
      </motion.header>
      {glass ? (
        <AnimatePresence>
          {here && <motion.section className={`glass-room glass-room--wide glass-room--${meta.view}`} initial={{ opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 16 }} transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}>{content}</motion.section>}
        </AnimatePresence>
      ) : compact ? (
        <AnimatePresence>
          {here && (
            <motion.section className={`sheet ${sheet ? '' : 'is-min'}`} initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', damping: 30, stiffness: 260 }}>
              <button className="sheet__grip" onClick={() => setSheet((s) => !s)} aria-label={sheet ? 'Réduire' : 'Agrandir'}><span /></button>
              <div className="sheet__body">{content}</div>
            </motion.section>
          )}
        </AnimatePresence>
      ) : createPortal(<div className={`surfaces ${here ? 'is-on' : ''}`}>{here && content}</div>, document.getElementById('surface-root') ?? document.body)}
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
    case 'office': return <Office compact={compact} />;
    case 'kitchen': return <Kitchen compact={compact} />;
    case 'living': return <LivingRoom compact={compact} />;
    case 'bedroom': return <Bedroom compact={compact} />;
    case 'car': return <CarPanel compact={compact} />;
    case 'library': return <Library compact={compact} />;
    case 'shed': return <Shed compact={compact} />;
    case 'hall': return <Hall />;
    case 'pool': return <Glass><TravelPage /></Glass>;
    case 'garden': return <Garden />;
    default: return null;
  }
}

/* ------------------------------ BUREAU ------------------------------ */
function Office({ compact }: { compact: boolean }) {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const i = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(i); }, []);
  return (
    <Surface id="monitor" compact={compact} className="os">
      <div className="os__bar"><span className="os__dots"><i /><i /><i /></span><span>Home Pilot · Bureau</span><span>{fTime(now)}</span></div>
      <div className="os__screen scroll-y">
        <Suspense fallback={<p className="muted" style={{ padding: 24 }}>Ouverture…</p>}><AdminPage /></Suspense>
      </div>
    </Surface>
  );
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

/* ------------------------------- SALON ------------------------------ */
function LivingRoom({ compact }: { compact: boolean }) {
  const events = useKind<EventData>('event');
  const deadlines = useDeadlines(45);
  const [cursor, setCursor] = useState(() => startOfMonth(new Date()));
  const [modal, setModal] = useState<{ item?: Item<EventData>; date?: Date } | null>(null);
  const start = startOfWeek(cursor);
  const occs = useMemo(() => expandEvents(events, start, addDays(start, 42)), [events, start.getTime()]); // eslint-disable-line react-hooks/exhaustive-deps
  const s0 = new Date(); s0.setHours(0, 0, 0, 0);
  const upcoming = useMemo(() => expandEvents(events, s0, addDays(s0, 60)).filter((o) => o.end > new Date()).slice(0, 8), [events]); // eslint-disable-line react-hooks/exhaustive-deps
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const info = deadlines.filter((d) => d.source !== 'Tâche').slice(0, 5);
  return (
    <>
      <Surface id="living" compact={compact} className="tv">
        <div className="tv__grid">
          <div className="tv__cal">
            <div className="tv__head">
              <button onClick={() => setCursor((c) => new Date(c.getFullYear(), c.getMonth() - 1, 1))} aria-label="Mois précédent">‹</button>
              <strong className="display">{fMonth(cursor)}</strong>
              <button onClick={() => setCursor((c) => new Date(c.getFullYear(), c.getMonth() + 1, 1))} aria-label="Mois suivant">›</button>
            </div>
            <div className="mini">
              {WEEKDAYS.map((w) => <span key={w} className="mini__dow">{w[0]}</span>)}
              {days.map((d) => {
                const n = occs.filter((o) => sameDay(o.start, d)).length;
                return <button key={ymd(d)} className={`mini__d ${d.getMonth() !== cursor.getMonth() ? 'is-out' : ''} ${sameDay(d, new Date()) ? 'is-today' : ''}`} onClick={() => setModal({ date: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 19) })}>{d.getDate()}{n > 0 && <i>{Array.from({ length: Math.min(n, 3) }, (_, k) => <em key={k} />)}</i>}</button>;
              })}
            </div>
          </div>
          <div className="tv__side scroll-y">
            <div className="tv__row"><h4 className="eyebrow">À venir</h4><button className="btn btn-sm btn-gold" onClick={() => setModal({})}>＋ Événement</button></div>
            <div className="list">{upcoming.map((o) => (
              <div key={o.item.id + o.start.getTime()} className="li" onClick={() => setModal({ item: o.item })} style={{ cursor: 'pointer' }}>
                <span className="ev-dot" style={{ background: o.item.data.color ?? 'var(--gold)' }} />
                <div className="li__main"><strong>{o.item.data.title}</strong><small>{sameDay(o.start, new Date()) ? 'Aujourd’hui' : fShort(o.start)}{o.item.data.all_day ? '' : ' · ' + fTime(o.start)}{o.item.data.location ? ' · ' + o.item.data.location : ''}</small></div>
              </div>
            ))}</div>
            {!upcoming.length && <p className="muted">Rien de prévu : profitez-en.</p>}
            {info.length > 0 && <><h4 className="eyebrow" style={{ marginTop: 14 }}>Infos du foyer</h4><DeadlineList list={info} /></>}
          </div>
        </div>
      </Surface>
      {modal && <EventModal item={modal.item} date={modal.date} onClose={() => setModal(null)} />}
    </>
  );
}

/* ------------------------------ CHAMBRE ----------------------------- */
function Bedroom({ compact }: { compact: boolean }) {
  const me = useMe();
  const [tab, setTab] = useState<'notes' | 'tasks' | 'rem' | 'goals' | 'habits'>('notes');
  const mine = useKind<TaskData>('task').filter((t) => !t.data.done && t.data.assignee === me.id).sort((a, b) => ((a.data.due ?? '9') < (b.data.due ?? '9') ? -1 : 1));
  const [open, setOpen] = useState<Item<TaskData> | null>(null);
  return (
    <>
      <Surface id="bed" compact={compact} className="headboard">
        <div className="headboard__top"><span className="eyebrow">Bonsoir {me.name}</span>
          <Tabs value={tab} onChange={setTab} tabs={[{ id: 'notes', label: 'Notes' }, { id: 'tasks', label: 'Mes tâches', count: mine.length }, { id: 'rem', label: 'Rappels' }, { id: 'goals', label: 'Objectifs' }, { id: 'habits', label: 'Habitudes' }]} />
        </div>
        <div className={`headboard__body ${tab === 'notes' ? 'headboard__body--notes' : 'scroll-y'}`}>
          {tab === 'notes' && <NotesBoard />}
          {tab === 'tasks' && (mine.length ? <div className="list">{mine.map((t) => <TaskRow key={t.id} t={t} onOpen={() => setOpen(t)} />)}</div> : <p className="muted">Aucune tâche ne vous est attribuée.</p>)}
          {tab === 'rem' && <RemindersPanel scope="personal" title="Rappels personnels" />}
          {tab === 'goals' && <GoalsPanel scope="personal" title="Mes objectifs" />}
          {tab === 'habits' && <HabitsPanel scope="personal" title="Mes habitudes" />}
        </div>
      </Surface>
      {open && <TaskModal item={open} defaultArea="autre" onClose={() => setOpen(null)} />}
    </>
  );
}

/* ------------------------------ VOITURE ----------------------------- */
const STEPS: { id: CarShot; label: string }[] = [{ id: 'profil', label: 'Profil' }, { id: 'entretien', label: 'Entretien' }, { id: 'face', label: 'Face avant' }, { id: 'style', label: 'Style' }];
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
          {vehicles.length > 1
            ? <select className="garage__sel" value={vehicle?.id} onChange={(e) => select(e.target.value)}>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.data.name}</option>)}</select>
            : <h2 className="garage__name">{d?.name ?? 'Ma voiture'}</h2>}
          <p className="garage__sub">{d ? [d.brand, d.model, d.year, d.plate].filter(Boolean).join(' · ') || 'Fiche à compléter' : 'Aucun véhicule enregistré'}{d?.mileage ? ` · ${d.mileage.toLocaleString('fr-FR')} km` : ''}</p>
        </div>
        <AnimatePresence mode="wait">
          <motion.div key={shot + (vehicle?.id ?? '')} className="garage__cards" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0, transition: { delay: compact ? 0 : 0.35, duration: 0.5 } }} exit={{ opacity: 0, x: -12, transition: { duration: 0.2 } }}>
            {shot === 'style' ? (<>
              <div className="vcard vcard--wide carstyle"><span className="vcard__k">Silhouette</span>
                <div className="carstyle__bodies">{CAR_BODIES.map((b) => <button key={b.id} className={look.body === b.id ? 'is-on' : ''} onClick={() => save({ body: b.id as CarBody })}>{b.label}</button>)}</div>
                <span className="vcard__k">Teinte · {CAR_COLORS.find((c) => c.id === look.color)?.label ?? 'Noir mat'}</span>
                <div className="carstyle__colors">{CAR_COLORS.map((c) => <button key={c.id} className={look.color === c.id ? 'is-on' : ''} style={{ background: c.hex }} onClick={() => save({ color: c.id })} aria-label={c.label} title={c.label} />)}</div>
                <small>Enregistré pour tout le foyer : c’est la voiture garée devant la maison.</small>
              </div>
            </>) : !vehicle ? (
              <div className="vcard vcard--wide"><span className="vcard__k">Garage</span><p>Ajoutez votre voiture pour suivre l’entretien, le contrôle technique, l’assurance et les dépenses.</p><button className="btn btn-gold" onClick={() => setModal('new')}>＋ Ajouter un véhicule</button></div>
            ) : shot === 'profil' ? (<>
              <div className="vcard"><span className="vcard__k">Dépensé en {year}</span><strong>{eur(spent, false)}</strong><small>{evs.length} intervention{evs.length > 1 ? 's' : ''} au carnet</small></div>
              <div className="vcard"><span className="vcard__k">Kilométrage</span><strong>{d?.mileage ? d.mileage.toLocaleString('fr-FR') : '—'}</strong><small>km</small></div>
              <div className="vcard"><span className="vcard__k">Énergie</span><strong>{d?.energy || '—'}</strong><small>{d?.insurer ? `Assuré chez ${d.insurer}` : 'Assureur non renseigné'}</small></div>
            </>) : shot === 'entretien' ? (<>
              {due('Contrôle technique', d?.ct_due)}{due('Révision', d?.service_due)}{due('Assurance', d?.insurance_due)}
              <div className="vcard vcard--wide"><span className="vcard__k">Dernières interventions</span>
                {last.length ? last.map((e) => <div key={e.id} className="vrow"><span>{e.data.type}{e.data.garage ? ` · ${e.data.garage}` : ''}</span><span>{relDay(e.data.date)}</span>{e.data.cost != null && <b>{eur(e.data.cost)}</b>}</div>) : <p>Le carnet est vide.</p>}
              </div>
            </>) : (<>
              <div className="vcard vcard--wide"><span className="vcard__k">Carnet d’entretien</span><p>Interventions, réparations, contrôle technique, assurance, documents et historique.</p>
                <div className="garage__actions"><button className="btn btn-gold" onClick={() => setModal(vehicle)}>Ouvrir le carnet</button><button className="btn" onClick={() => setModal('new')}>＋ Véhicule</button></div></div>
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

/* --------------------------- BIBLIOTHÈQUE --------------------------- */
function Library({ compact }: { compact: boolean }) {
  const tx = useKind<TransactionData>('transaction');
  const [modal, setModal] = useState<Item<TransactionData> | 'new' | null>(null);
  const month = today().slice(0, 7);
  const cur = tx.filter((t) => t.data.date.startsWith(month));
  const out = cur.filter((t) => t.data.type === 'expense').reduce((a, t) => a + t.data.amount, 0);
  const inc = cur.filter((t) => t.data.type === 'income').reduce((a, t) => a + t.data.amount, 0);
  const cats = Object.entries(cur.filter((t) => t.data.type === 'expense').reduce<Record<string, number>>((m, t) => { m[t.data.category] = (m[t.data.category] ?? 0) + t.data.amount; return m; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const last = [...tx].sort((a, b) => (a.data.date < b.data.date ? 1 : -1)).slice(0, 7);
  return (
    <>
      <Surface id="shelf" compact={compact} className="shelf">
        <div className="sgrid">
          <div>
            <div className="shead"><h4>{fMonth(new Date())}</h4><button className="btn btn-sm btn-gold" onClick={() => setModal('new')}>＋ Dépense</button></div>
            <div className="kpis">
              <div className="kpi"><span>Dépenses</span><strong className="neg">{eur(out, false)}</strong></div>
              <div className="kpi"><span>Revenus</span><strong className="pos">{eur(inc, false)}</strong></div>
              <div className="kpi"><span>Solde</span><strong className={inc - out < 0 ? 'neg' : 'pos'}>{eur(inc - out, false)}</strong></div>
            </div>
            <div className="shead"><h4>Par catégorie</h4></div>
            {cats.length ? cats.map(([c, v]) => <div key={c} className="sbar"><span>{c}</span><i><em style={{ width: `${(v / cats[0][1]) * 100}%` }} /></i><b>{eur(v, false)}</b></div>) : <p className="muted">Aucune dépense ce mois-ci.</p>}
          </div>
          <div>
            <div className="shead"><h4>Derniers mouvements</h4><Link className="btn btn-sm" to="/finances">Budgets, épargne ↗</Link></div>
            <div className="list scroll-y" style={{ flex: 1 }}>{last.map((t) => (
              <div key={t.id} className="li" onClick={() => setModal(t)} style={{ cursor: 'pointer' }}>
                <div className="li__main"><strong>{t.data.description || t.data.category}</strong><small>{t.data.category} · {relDay(t.data.date)}</small></div>
                <span className="amount" style={{ color: t.data.type === 'income' ? '#9fd8b0' : undefined }}>{t.data.type === 'income' ? '+' : ''}{eur(t.data.amount)}</span>
              </div>
            ))}</div>
            {!last.length && <p className="muted">Les dépenses et revenus du foyer apparaîtront ici.</p>}
          </div>
        </div>
      </Surface>
      {modal && <TxModal item={modal === 'new' ? undefined : modal} preset={{ type: 'expense' }} onClose={() => setModal(null)} />}
    </>
  );
}

/* ------------------------------ CABANE ------------------------------ */
const PRIO: Record<string, number> = { haute: 0, moyenne: 1, basse: 2 };
function Shed({ compact }: { compact: boolean }) {
  const projects = useKind<ProjectData>('project');
  const members = useData((s) => s.members);
  const [modal, setModal] = useState<Item<ProjectData> | 'new' | null>(null);
  const [all, setAll] = useState(false);
  const list = projects.filter((p) => all || p.data.status !== 'terminé')
    .sort((a, b) => (PRIO[a.data.priority ?? 'basse'] - PRIO[b.data.priority ?? 'basse']) || ((a.data.due ?? '9') < (b.data.due ?? '9') ? -1 : 1));
  return (
    <>
      <Surface id="board" compact={compact} className="sboard">
        <div className="shead" style={{ marginBottom: 12 }}>
          <h4>Projets à long terme · {projects.filter((p) => p.data.status !== 'terminé').length} en cours</h4>
          <div className="inline" style={{ gap: 6 }}>
            <button className="btn btn-sm" onClick={() => setAll((v) => !v)}>{all ? 'En cours' : 'Tous'}</button>
            <button className="btn btn-sm btn-gold" onClick={() => setModal('new')}>＋ Projet</button>
          </div>
        </div>
        <div className="scroll-y" style={{ flex: 1, display: 'grid', gridTemplateColumns: compact ? '1fr' : '1fr 1fr', gap: 10, alignContent: 'start' }}>
          {list.map((p) => {
            const pr = projectProgress(p.data);
            const next = p.data.steps.find((x) => !x.done);
            const owner = members.find((m) => m.id === p.data.owner)?.name;
            const late = p.data.due && p.data.due < today() && pr < 1;
            return (
              <button key={p.id} className="pcard" onClick={() => setModal(p)}>
                <strong>{p.data.name}</strong>
                {p.data.priority ? <span className={`prio prio--${p.data.priority}`}>{p.data.priority}</span> : <span />}
                <small>{[p.data.status, owner, p.data.due ? (late ? `en retard (${relDay(p.data.due)})` : relDay(p.data.due)) : null].filter(Boolean).join(' · ')}</small>
                <small>{Math.round(pr * 100)} %</small>
                <span className="pbar"><em style={{ width: `${pr * 100}%` }} /></span>
                <small style={{ gridColumn: '1 / -1' }}>{next ? `Prochaine étape : ${next.label}` : p.data.steps.length ? 'Toutes les étapes sont faites' : 'Aucune étape définie'}{p.data.budget ? ` · budget ${eur(p.data.budget, false)}` : ''}</small>
              </button>
            );
          })}
          {!list.length && <p className="muted">Déménagement, travaux, achat… créez un projet pour suivre ses étapes, son budget et sa progression.</p>}
        </div>
      </Surface>
      {modal && <ProjectModal item={modal === 'new' ? undefined : modal} onClose={() => setModal(null)} />}
    </>
  );
}

/* ------------------- HALL, PISCINE, JARDIN (verre) ------------------- */
function Glass({ children, fill }: { children: ReactNode; fill?: boolean }) {
  return <div className={`glass-room__body ${fill ? 'glass-room__body--fill' : ''}`}><Suspense fallback={<p className="muted" style={{ padding: 24 }}>Ouverture…</p>}>{children}</Suspense></div>;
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

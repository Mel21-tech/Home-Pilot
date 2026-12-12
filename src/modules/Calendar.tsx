import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { db, useKind, useMe, useMembers, memberName, type Item } from '../lib/data';
import { addDays, addMonths, fDay, fMonth, fShort, fTime, FREQ_LABEL, parse, pad, relDay, sameDay, startOfMonth, startOfWeek, toLocalInput, WEEKDAYS, ymd, type Freq } from '../lib/dates';
import { conflictsOf, expandEvents, freeSlots, occKey, useDeadlines, type Occ } from '../lib/deadlines';
import type { AvailabilityData, CommentData, EventData, TaskData } from '../lib/types';
import { AvatarStack, confirmDialog, DeleteButton, Empty, F, FileButton, HistoryList, MemberPicker, ModHeader, Modal, run, Tabs, Thumb } from '../components/ui';
import { Avatar } from '../components/Avatar';
import { eur } from '../lib/money';
import { isExt, useExternalEvents, type ExtItem } from '../lib/extcal';
import { CalendarsPanel } from './Calendars';

const COLORS = ['#e2c497', '#8fb8ff', '#c9a0dc', '#8fc9a7', '#e8a07a', '#f08fa8', '#9fd8d8'];
const CATS = ['Personnel', 'Couple', 'Travail', 'Famille', 'Santé', 'Sortie', 'Sport', 'Administratif', 'Voyage', 'Autre'];
const REMINDERS: [number, string][] = [[0, 'À l’heure'], [15, '15 min avant'], [60, '1 h avant'], [1440, '1 jour avant'], [10080, '1 semaine avant']];
const EMOJIS = ['👍', '❤️', '🎉', '😂', '🙏'];
type View = 'month' | 'week' | 'agenda' | 'avail' | 'cals';

export default function CalendarPage() {
  const events = useKind<EventData>('event');
  const avail = useKind<AvailabilityData>('availability');
  const [view, setView] = useState<View>(() => (matchMedia('(max-width: 760px)').matches ? 'agenda' : 'month'));
  const [cursor, setCursor] = useState(new Date());
  const [edit, setEdit] = useState<{ item?: Item<EventData>; date?: Date } | null>(null);
  const deadlines = useDeadlines(30);

  const range = useMemo(() => {
    if (view === 'week') { const s = startOfWeek(cursor); return [s, addDays(s, 7)] as const; }
    if (view === 'agenda') { const s = new Date(); s.setHours(0, 0, 0, 0); return [s, addDays(s, 60)] as const; }
    const s = startOfWeek(startOfMonth(cursor)); return [s, addDays(s, 42)] as const;
  }, [view, cursor]);
  const own = useMemo(() => expandEvents(events, range[0], range[1]), [events, range]);
  const conflicts = useMemo(() => conflictsOf(own), [own]);
  // calendriers supplémentaires (fériés, heure, dates à retenir, abonnements .ics) en lecture seule
  const ext = useExternalEvents(range[0], range[1]);
  const occs = useMemo(() => [...own, ...ext.map((i) => ({ item: i, start: parse(i.data.start), end: parse(i.data.end) }))].sort((a, b) => a.start.getTime() - b.start.getTime()), [own, ext]);
  const [extOpen, setExtOpen] = useState<ExtItem | null>(null);
  const open = (i: Item<EventData>) => (isExt(i) ? setExtOpen(i) : setEdit({ item: i }));
  const move = (n: number) => setCursor((c) => (view === 'week' ? addDays(c, 7 * n) : addMonths(c, n)));

  return (
    <div className="mod">
      <ModHeader eyebrow="Salon" title="Calendrier" lead="Vos rendez-vous, ceux du foyer, et tout ce qui arrive."
        actions={<button className="btn btn-gold" onClick={() => setEdit({ date: new Date() })}>＋ Événement</button>} />
      <Tabs value={view} onChange={setView} tabs={[{ id: 'month', label: 'Mois' }, { id: 'week', label: 'Semaine' }, { id: 'agenda', label: 'Agenda' }, { id: 'avail', label: 'Disponibilités' }, { id: 'cals', label: 'Calendriers' }]} />
      {conflicts.size > 0 && view !== 'avail' && view !== 'cals' && <div className="warn-box" style={{ marginBottom: 14 }}>⚠ {conflicts.size / 2 >= 1 ? Math.ceil(conflicts.size / 2) : 1} conflit(s) d’agenda sur cette période : les événements concernés sont entourés en rouge.</div>}

      {(view === 'month' || view === 'week') && (
        <div className="cal-bar">
          <div className="row-actions"><button className="icon-btn" onClick={() => move(-1)} aria-label="Précédent">‹</button><button className="btn btn-sm" onClick={() => setCursor(new Date())}>Aujourd’hui</button><button className="icon-btn" onClick={() => move(1)} aria-label="Suivant">›</button></div>
          <h2 className="display">{view === 'week' ? `Semaine du ${fShort(range[0])}` : fMonth(cursor)}</h2>
        </div>
      )}
      {view === 'month' && <MonthView start={range[0]} cursor={cursor} occs={occs} conflicts={conflicts} onDay={(d) => setEdit({ date: d })} onOpen={open} />}
      {view === 'week' && <WeekView start={range[0]} occs={occs} conflicts={conflicts} onSlot={(d) => setEdit({ date: d })} onOpen={open} />}
      {view === 'agenda' && (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <Agenda occs={occs} conflicts={conflicts} onOpen={open} />
          <section className="card panel">
            <h3 className="eyebrow">Prochaines échéances</h3>
            {deadlines.length ? <DeadlineList list={deadlines.slice(0, 12)} /> : <Empty title="Rien à l’horizon" text="Les échéances des tâches, factures, documents et véhicules apparaîtront ici." />}
          </section>
        </div>
      )}
      {view === 'avail' && <Availability events={events} avail={avail} onCreate={(d) => setEdit({ date: d })} />}
      {view === 'cals' && <CalendarsPanel />}
      {extOpen && (
        <Modal open onClose={() => setExtOpen(null)} title={extOpen.data.title} footer={<button className="btn" onClick={() => setExtOpen(null)}>Fermer</button>}>
          <p className="muted" style={{ margin: 0 }}><span className="swatch" style={{ background: extOpen.ext.color, display: 'inline-block', marginRight: 8 }} />{extOpen.ext.source} · lecture seule</p>
          <p style={{ margin: '12px 0 0' }}><strong>{fDay(parse(extOpen.data.start))}</strong>{!extOpen.data.all_day && ` · ${fTime(parse(extOpen.data.start))} – ${fTime(parse(extOpen.data.end))}`}</p>
          {extOpen.data.location && <p className="muted">📍 {extOpen.data.location}</p>}
          {extOpen.ext.description && <p style={{ whiteSpace: 'pre-wrap' }}>{extOpen.ext.description}</p>}
          {extOpen.ext.url && /^https?:/.test(extOpen.ext.url) && <a className="btn btn-sm" href={extOpen.ext.url} target="_blank" rel="noreferrer noopener">Ouvrir le lien ↗</a>}
        </Modal>
      )}
      {edit && <EventModal item={edit.item} date={edit.date} onClose={() => setEdit(null)} />}
    </div>
  );
}

export function DeadlineList({ list }: { list: ReturnType<typeof useDeadlines> }) {
  const nav = useNavigate();
  return (
    <div className="list">
      {list.map((d) => (
        <div key={d.id} className="li" onClick={() => nav(d.route)} style={{ cursor: 'pointer' }}>
          <div className="li__main"><strong>{d.title}</strong><small>{d.source} · {fShort(parse(d.date))}</small></div>
          <div className="li__side">{d.amount != null && <span className="amount">{eur(d.amount)}</span>}<span className={`tag ${d.overdue ? 'tag--danger' : d.days <= 3 ? 'tag--gold' : ''}`}>{relDay(d.date)}</span></div>
        </div>
      ))}
    </div>
  );
}

function MonthView({ start, cursor, occs, conflicts, onDay, onOpen }: { start: Date; cursor: Date; occs: Occ[]; conflicts: Set<string>; onDay: (d: Date) => void; onOpen: (i: Item<EventData>) => void }) {
  const members = useMembers();
  const [sel, setSel] = useState<string>(ymd(new Date()));
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const dayList = (d: Date) => occs.filter((o) => sameDay(o.start, d) || (o.item.data.all_day && o.start <= d && o.end > d));
  const selDate = days.find((d) => ymd(d) === sel);
  const selList = selDate ? dayList(selDate) : [];
  return (
    <>
      <div className="month card">
        {WEEKDAYS.map((w) => <div key={w} className="month__dow">{w}</div>)}
        {days.map((d) => {
          const list = dayList(d);
          const holiday = list.some((o) => o.item.data.category === 'Jours fériés' && o.item.id.startsWith('x:'));
          const own = list.filter((o) => !o.item.id.startsWith('x:'));
          const load = own.length >= 4 ? 3 : own.length; // charge du jour (événements du foyer)
          const who = members.filter((m) => own.some((o) => (o.item.data.participants ?? []).includes(m.id)));
          const key = ymd(d);
          return (
            <button type="button" key={key}
              className={`month__day ${d.getMonth() !== cursor.getMonth() ? 'is-out' : ''} ${sameDay(d, new Date()) ? 'is-today' : ''} ${holiday ? 'is-holiday' : ''} ${sel === key ? 'is-sel' : ''} ${load ? `is-load-${load}` : ''}`}
              aria-label={`${d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}${sameDay(d, new Date()) ? ' (aujourd’hui)' : ''} : ${list.length ? `${list.length} événement${list.length > 1 ? 's' : ''}` : 'rien de prévu'}`}
              aria-pressed={sel === key}
              onClick={() => (sel === key ? onDay(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 9)) : setSel(key))}>
              <span className="month__top">
                <span className="month__num">{d.getDate()}</span>
                {who.length > 0 && <span className="month__who" aria-hidden>{who.map((m) => <i key={m.id} style={{ background: m.color }} />)}</span>}
              </span>
              {list.slice(0, 3).map((o) => (
                <span key={occKey(o)} className={`ev-pill ${o.item.id.startsWith('x:') ? 'ev-pill--ext' : ''}`} style={{ ['--c' as string]: o.item.data.color, outline: conflicts.has(occKey(o)) ? '1px solid var(--danger)' : undefined }} onClick={(e) => { e.stopPropagation(); onOpen(o.item); }}>
                  {!o.item.data.all_day && fTime(o.start) + ' '}{o.item.data.title}
                </span>
              ))}
              {list.length > 3 && <span className="month__more">+{list.length - 3}</span>}
            </button>
          );
        })}
      </div>
      {members.length > 1 && <div className="month__legend">{members.map((m) => <span key={m.id}><i style={{ background: m.color }} />{m.name.split(' ')[0]}</span>)}<span className="muted">· fond plus doré = journée chargée</span></div>}
      {selDate && (
        <section className="card panel month__daypanel">
          <div className="panel__head"><h3 className="eyebrow">{sameDay(selDate, new Date()) ? 'Aujourd’hui · ' : ''}{selDate.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
            <button className="btn btn-sm btn-gold" onClick={() => onDay(new Date(selDate.getFullYear(), selDate.getMonth(), selDate.getDate(), 9))}>＋ Ajouter ce jour</button></div>
          {selList.length ? <div className="list">{selList.map((o) => (
            <div key={occKey(o)} className="li" onClick={() => onOpen(o.item)} style={{ cursor: 'pointer' }}>
              <span className="swatch" style={{ background: o.item.data.color }} />
              <div className="li__main"><strong>{o.item.data.title}</strong><small>{o.item.data.all_day ? 'Toute la journée' : `${fTime(o.start)} – ${fTime(o.end)}`}{o.item.data.location ? ' · ' + o.item.data.location : ''}</small></div>
            </div>
          ))}</div> : <p className="muted" style={{ margin: 0 }}>Rien de prévu ce jour-là. Touchez à nouveau le jour ou « Ajouter » pour créer un événement.</p>}
        </section>
      )}
    </>
  );
}

const H0 = 7, H1 = 23, PX = 44;
function WeekView({ start, occs, conflicts, onSlot, onOpen }: { start: Date; occs: Occ[]; conflicts: Set<string>; onSlot: (d: Date) => void; onOpen: (i: Item<EventData>) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return (
    <div className="card" style={{ overflow: 'hidden' }}>
      <div className="week">
        <div />
        {days.map((d, i) => <div key={i} className={`week__head ${sameDay(d, new Date()) ? 'is-today' : ''}`}>{WEEKDAYS[i]} {d.getDate()}</div>)}
        <div className="week__hours">{Array.from({ length: H1 - H0 }, (_, h) => <div key={h} className="week__hour">{pad(h + H0)}h</div>)}</div>
        {days.map((d, i) => (
          <div key={i} className="week__col" style={{ height: (H1 - H0) * PX }} onClick={(e) => {
            const y = e.clientY - (e.currentTarget as HTMLElement).getBoundingClientRect().top;
            const mins = Math.floor((y / PX) * 2) * 30 + H0 * 60;
            onSlot(new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(mins / 60), mins % 60));
          }}>
            {occs.filter((o) => sameDay(o.start, d) && !o.item.data.all_day).map((o) => {
              const top = Math.max(0, (o.start.getHours() + o.start.getMinutes() / 60 - H0) * PX);
              const h = Math.max(22, ((o.end.getTime() - o.start.getTime()) / 3600000) * PX);
              return (
                <div key={occKey(o)} className={`week__ev ${conflicts.has(occKey(o)) ? 'is-conflict' : ''} ${o.item.id.startsWith('x:') ? 'week__ev--ext' : ''}`} style={{ top, height: h, ['--c' as string]: o.item.data.color ?? '#e2c497' }} onClick={(e) => { e.stopPropagation(); onOpen(o.item); }}>
                  <strong>{o.item.data.title}</strong><br />{fTime(o.start)}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function Agenda({ occs, conflicts, onOpen }: { occs: Occ[]; conflicts: Set<string>; onOpen: (i: Item<EventData>) => void }) {
  const byDay = new Map<string, Occ[]>();
  occs.forEach((o) => { const k = ymd(o.start); byDay.set(k, [...(byDay.get(k) ?? []), o]); });
  if (!occs.length) return <section className="card panel"><Empty title="Aucun événement dans les 60 prochains jours" text="Créez votre premier événement avec le bouton ＋ Événement." /></section>;
  return (
    <section className="card panel">
      {[...byDay.entries()].map(([k, list]) => (
        <div key={k} className="agenda__day">
          <h4>{fDay(parse(k))}</h4>
          <div className="list">
            {list.map((o) => (
              <div key={occKey(o)} className="li" onClick={() => onOpen(o.item)} style={{ cursor: 'pointer' }}>
                <span className="swatch" style={{ background: o.item.data.color }} />
                <div className="li__main"><strong>{o.item.data.title}</strong><small>{o.item.data.all_day ? 'Toute la journée' : `${fTime(o.start)} – ${fTime(o.end)}`}{o.item.data.location ? ' · ' + o.item.data.location : ''}</small></div>
                <div className="li__side">{conflicts.has(occKey(o)) && <span className="tag tag--danger">Conflit</span>}<AvatarStack ids={o.item.data.participants ?? []} /></div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

/* ---------------- Disponibilités + créneaux communs ---------------- */
function Availability({ events, avail, onCreate }: { events: Item<EventData>[]; avail: Item<AvailabilityData>[]; onCreate: (d: Date) => void }) {
  const me = useMe();
  const members = useMembers();
  const [who, setWho] = useState<string[]>(members.map((m) => m.id));
  const [dur, setDur] = useState(60);
  const [form, setForm] = useState<AvailabilityData>({ member: me.id, weekday: 0, start: '09:00', end: '18:00', label: 'Travail' });
  const occs = useMemo(() => expandEvents(events, new Date(), addDays(new Date(), 15)), [events]);
  const slots = useMemo(() => freeSlots(occs, avail, who, dur), [occs, avail, who, dur]);
  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <section className="card panel">
        <h3 className="eyebrow">Créneaux communs suggérés</h3>
        <div className="modal__body" style={{ padding: 0, marginBottom: 14 }}>
          <F label="Pour qui" full><MemberPicker value={who} onChange={setWho} /></F>
          <F label="Durée"><select className="input" value={dur} onChange={(e) => setDur(+e.target.value)}>{[30, 60, 90, 120, 180, 240].map((m) => <option key={m} value={m}>{m >= 60 ? `${m / 60} h` : `${m} min`}</option>)}</select></F>
        </div>
        {slots.length ? <div className="list" style={{ gap: 8 }}>{slots.map((s) => (
          <div key={s.start.getTime()} className="slot"><span><strong style={{ textTransform: 'capitalize' }}>{fDay(s.start)}</strong><br /><small className="muted">{fTime(s.start)} – {fTime(s.end)}</small></span><button className="btn btn-sm" onClick={() => onCreate(s.start)}>Planifier</button></div>
        ))}</div> : <Empty title="Aucun créneau libre trouvé" text="Essayez une durée plus courte." />}
        <p className="muted" style={{ fontSize: '0.78rem' }}>Calculé sur 14 jours, de 8 h à 22 h, en tenant compte des événements et des indisponibilités ci-contre.</p>
      </section>
      <section className="card panel">
        <h3 className="eyebrow">Indisponibilités habituelles</h3>
        <div className="list">
          {avail.map((a) => (
            <div key={a.id} className="li">
              <div className="li__main"><strong>{a.data.label}</strong><small>{memberName(members, a.data.member)} · {WEEKDAYS[a.data.weekday]} {a.data.start}–{a.data.end}</small></div>
              <button className="btn btn-ghost btn-sm" onClick={() => run(db.remove(a.id))}>Retirer</button>
            </div>
          ))}
          {!avail.length && <p className="muted">Ajoutez par exemple vos horaires de travail pour affiner les suggestions.</p>}
        </div>
        <div className="modal__body" style={{ padding: '14px 0 0' }}>
          <F label="Membre"><select className="input" value={form.member} onChange={(e) => setForm({ ...form, member: e.target.value })}>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></F>
          <F label="Jour"><select className="input" value={form.weekday} onChange={(e) => setForm({ ...form, weekday: +e.target.value })}>{WEEKDAYS.map((w, i) => <option key={w} value={i}>{w}</option>)}</select></F>
          <F label="De"><input className="input" type="time" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} /></F>
          <F label="À"><input className="input" type="time" value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} /></F>
          <F label="Libellé" full><input className="input" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} /></F>
          <button className="btn" onClick={() => form.start < form.end && run(db.create('availability', form), 'Indisponibilité ajoutée')}>＋ Ajouter</button>
        </div>
      </section>
    </div>
  );
}

/* ---------------- Création / édition d'un événement ---------------- */
export function EventModal({ item, date, onClose }: { item?: Item<EventData>; date?: Date; onClose: () => void }) {
  const me = useMe();
  const tasks = useKind<TaskData>('task');
  const events = useKind<EventData>('event');
  const start0 = date ?? new Date();
  const [tab, setTab] = useState<'details' | 'talk' | 'history'>('details');
  const [d, setD] = useState<EventData>(() => item?.data ?? {
    title: '', start: toLocalInput(start0), end: toLocalInput(new Date(start0.getTime() + 3600000)), all_day: false,
    color: COLORS[0], category: 'Couple', participants: [me.id], rsvp: {}, recurrence: { freq: 'none' }, reminders: [60], attachments: [], task_ids: [],
  });
  const [vis, setVis] = useState<'household' | 'members' | 'private'>(item?.visibility ?? 'household');
  const set = (p: Partial<EventData>) => setD((x) => ({ ...x, ...p }));

  const conflicts = useMemo(() => {
    if (!d.start || !d.end || d.all_day) return [];
    const s = parse(d.start), e = parse(d.end);
    return expandEvents(events.filter((x) => x.id !== item?.id), addDays(s, -1), addDays(e, 1))
      .filter((o) => !o.item.data.all_day && o.start < e && o.end > s && (o.item.data.participants ?? []).some((p) => d.participants.includes(p)));
  }, [d.start, d.end, d.all_day, d.participants, events, item?.id]);

  const save = async () => {
    if (!d.title.trim()) return;
    if (parse(d.end) < parse(d.start)) set({ end: d.start });
    const meta = { visibility: vis, shared_with: vis === 'members' ? d.participants : [] };
    if (item) await run(db.update(item.id, d, meta), 'Événement mis à jour');
    else await run(db.create('event', d, meta), 'Événement créé');
    onClose();
  };
  const toggleReaction = (emoji: string) => {
    if (!item) return;
    const r = { ...(item.data.reactions ?? {}) }; const l = r[emoji] ?? [];
    r[emoji] = l.includes(me.id) ? l.filter((x) => x !== me.id) : [...l, me.id];
    run(db.update(item.id, { reactions: r }));
  };
  const rsvp = (v: 'yes' | 'no' | 'maybe') => item && run(db.update(item.id, { rsvp: { ...(item.data.rsvp ?? {}), [me.id]: v } }), 'Réponse enregistrée');

  return (
    <Modal open onClose={onClose} wide title={item ? item.data.title || 'Événement' : 'Nouvel événement'}
      footer={<>{item && <span className="spacer"><DeleteButton id={item.id} label="cet événement (et toutes ses occurrences)" after={onClose} /></span>}<button className="btn" onClick={onClose}>Fermer</button>{tab === 'details' && <button className="btn btn-gold" onClick={save} disabled={!d.title.trim()}>Enregistrer</button>}</>}>
      {item && <Tabs value={tab} onChange={setTab} tabs={[{ id: 'details', label: 'Détails' }, { id: 'talk', label: 'Discussion' }, { id: 'history', label: 'Historique' }]} />}
      {tab === 'details' && <>
        {item && item.data.participants.includes(me.id) && (
          <div className="inline"><span className="muted">Ma présence :</span>{([['yes', 'Je viens'], ['maybe', 'Peut-être'], ['no', 'Absent']] as const).map(([v, l]) => <button key={v} className={`btn btn-sm ${item.data.rsvp?.[me.id] === v ? 'btn-gold' : ''}`} onClick={() => rsvp(v)}>{l}</button>)}</div>
        )}
        <F label="Titre" full><input className="input" value={d.title} onChange={(e) => set({ title: e.target.value })} autoFocus={!item} /></F>
        <F label="Début"><input className="input" type={d.all_day ? 'date' : 'datetime-local'} value={d.all_day ? d.start.slice(0, 10) : d.start} onChange={(e) => set({ start: d.all_day ? e.target.value + 'T00:00' : e.target.value })} /></F>
        <F label="Fin"><input className="input" type={d.all_day ? 'date' : 'datetime-local'} value={d.all_day ? d.end.slice(0, 10) : d.end} onChange={(e) => set({ end: d.all_day ? e.target.value + 'T23:59' : e.target.value })} /></F>
        <label className="switch"><input type="checkbox" checked={!!d.all_day} onChange={(e) => set({ all_day: e.target.checked, start: d.start.slice(0, 10) + 'T00:00', end: d.end.slice(0, 10) + 'T23:59' })} /> Toute la journée</label>
        {conflicts.length > 0 && <div className="warn-box">⚠ Conflit avec : {conflicts.slice(0, 3).map((o) => `« ${o.item.data.title} » (${fTime(o.start)})`).join(', ')}</div>}
        <F label="Lieu"><input className="input" value={d.location ?? ''} onChange={(e) => set({ location: e.target.value })} /></F>
        <F label="Catégorie"><select className="input" value={d.category} onChange={(e) => set({ category: e.target.value })}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></F>
        <F label="Participants" full><MemberPicker value={d.participants} onChange={(p) => set({ participants: p })} /></F>
        <F label="Visible par" full>
          <div className="seg">{([['household', 'Tout le foyer'], ['members', 'Participants seulement'], ['private', 'Moi seul']] as const).map(([v, l]) => <button key={v} type="button" className={vis === v ? 'is-on' : ''} onClick={() => setVis(v)}>{l}</button>)}</div>
        </F>
        <F label="Répétition"><select className="input" value={d.recurrence?.freq ?? 'none'} onChange={(e) => set({ recurrence: { ...d.recurrence, freq: e.target.value as Freq } })}>{Object.entries(FREQ_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></F>
        {d.recurrence?.freq !== 'none' && <F label="Jusqu’au (facultatif)"><input className="input" type="date" value={d.recurrence?.until ?? ''} onChange={(e) => set({ recurrence: { ...d.recurrence!, until: e.target.value || undefined } })} /></F>}
        <F label="Rappels" full hint="Enregistrés dès maintenant ; l’envoi des notifications arrive en Phase 3.">
          <div className="inline">{REMINDERS.map(([m, l]) => { const on = d.reminders?.includes(m); return <button type="button" key={m} className={`btn btn-sm ${on ? 'btn-gold' : ''}`} onClick={() => set({ reminders: on ? d.reminders!.filter((x) => x !== m) : [...(d.reminders ?? []), m] })}>{l}</button>; })}</div>
        </F>
        <F label="Couleur" full><div className="swatches">{COLORS.map((c) => <button type="button" key={c} className={d.color === c ? 'is-on' : ''} style={{ background: c }} onClick={() => set({ color: c })} aria-label={c} />)}</div></F>
        <F label="Description" full><textarea className="input" value={d.description ?? ''} onChange={(e) => set({ description: e.target.value })} /></F>
        <F label="Photo et pièces jointes" full>
          <div className="thumbs">
            {d.photo && <Thumb file={d.photo} onRemove={() => set({ photo: undefined })} />}
            {(d.attachments ?? []).map((f) => <Thumb key={f.path} file={f} onRemove={() => set({ attachments: d.attachments!.filter((x) => x.path !== f.path) })} />)}
          </div>
          <div className="inline">
            {!d.photo && <FileButton className="btn btn-sm" label="Photo" accept="image/*" folder="calendar" onFiles={([f]) => set({ photo: f })} />}
            <FileButton className="btn btn-sm" label="Pièce jointe" multiple folder="calendar" onFiles={(fs) => set({ attachments: [...(d.attachments ?? []), ...fs] })} />
          </div>
        </F>
        <F label="Tâches associées" full>
          <div className="checklist">
            {(d.task_ids ?? []).map((id) => { const t = tasks.find((x) => x.id === id); return t ? <div key={id} className={`check ${t.data.done ? 'is-done' : ''}`}><span className="check__l">{t.data.title}</span><button type="button" className="check__x" onClick={() => set({ task_ids: d.task_ids!.filter((x) => x !== id) })}>✕</button></div> : null; })}
          </div>
          <div className="inline">
            <select className="input" value="" onChange={(e) => e.target.value && set({ task_ids: [...(d.task_ids ?? []), e.target.value] })}>
              <option value="">Lier une tâche existante…</option>
              {tasks.filter((t) => !t.data.done && !d.task_ids?.includes(t.id)).map((t) => <option key={t.id} value={t.id}>{t.data.title}</option>)}
            </select>
            <button type="button" className="btn btn-sm" onClick={async () => {
              const title = d.title ? `Préparer : ${d.title}` : 'Nouvelle tâche';
              const t = await run(db.create<TaskData>('task', { title, area: 'autre', due: d.start.slice(0, 10), assignee: me.id, log: [] }), 'Tâche créée');
              if (t) set({ task_ids: [...(d.task_ids ?? []), t.id] });
            }}>＋ Nouvelle tâche</button>
          </div>
        </F>
      </>}
      {tab === 'talk' && item && <Discussion item={item} onReact={toggleReaction} />}
      {tab === 'history' && item && <HistoryList itemId={item.id} />}
    </Modal>
  );
}

function Discussion({ item, onReact }: { item: Item<EventData>; onReact: (e: string) => void }) {
  const me = useMe();
  const members = useMembers();
  const comments = useKind<CommentData>('comment', item.id);
  const [txt, setTxt] = useState('');
  const send = () => { if (!txt.trim()) return; run(db.create<CommentData>('comment', { body: txt.trim() }, { parent_id: item.id, visibility: item.visibility, shared_with: item.shared_with })); setTxt(''); };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="reactions">{EMOJIS.map((e) => { const l = item.data.reactions?.[e] ?? []; return <button key={e} className={l.includes(me.id) ? 'is-on' : ''} onClick={() => onReact(e)}>{e} {l.length || ''}</button>; })}</div>
      {item.data.participants.length > 0 && <div className="info-box">Présences : {item.data.participants.map((p) => `${memberName(members, p)} ${({ yes: '✓', no: '✗', maybe: '?' } as const)[item.data.rsvp?.[p] ?? 'maybe'] ?? '…'}`).join(' · ')}</div>}
      <div>{[...comments].reverse().map((c) => { const m = members.find((x) => x.id === c.owner_id); return (
        <div key={c.id} className="comment">{m && <Avatar user={m} size={30} />}<div style={{ flex: 1 }}><strong>{m?.name ?? 'Membre'}</strong> <small className="muted">{new Date(c.created_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</small><p>{c.data.body}</p></div>
          {c.owner_id === me.id && <button className="check__x" onClick={async () => (await confirmDialog({ title: 'Supprimer ce commentaire ?', confirm: 'Supprimer', danger: true })) && run(db.remove(c.id))}>✕</button>}</div>); })}
        {!comments.length && <p className="muted">Aucun commentaire pour l’instant.</p>}
      </div>
      <div className="checklist__add"><input className="input" placeholder="Écrire un commentaire…" value={txt} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} /><button className="btn btn-gold" onClick={send}>Envoyer</button></div>
    </div>
  );
}


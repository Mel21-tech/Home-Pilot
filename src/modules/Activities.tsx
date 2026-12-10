import { useState } from 'react';
import { db, useKind, useMe, useMembers, memberName, type Item } from '../lib/data';
import { addDays, fShort, startOfWeek, today, WEEKDAYS, ymd, parse } from '../lib/dates';
import type { ActivityData, SessionData } from '../lib/types';
import { AvatarStack, DeleteButton, Empty, F, HistoryList, MemberPicker, ModHeader, Modal, Progress, run, Stat, Tabs, num } from '../components/ui';
import { GoalsPanel, HabitsPanel, RemindersPanel } from './shared';

const SPORTS = ['Course à pied', 'Marche', 'Vélo', 'Football', 'Musculation', 'Pilates', 'Yoga', 'Natation', 'Fitness', 'Danse', 'Randonnée', 'Autre'];
const COLORS = ['#8fc9a7', '#e2c497', '#8fb8ff', '#c9a0dc', '#e8a07a', '#9fd8d8'];

const valueOf = (s: SessionData, unit: 'séances' | 'km' | 'min') => (unit === 'km' ? s.distance ?? 0 : unit === 'min' ? s.duration ?? 0 : 1);

export default function ActivitiesPage() {
  const acts = useKind<ActivityData>('activity');
  const sessions = useKind<SessionData>('session');
  const me = useMe();
  const [tab, setTab] = useState<'acts' | 'goals' | 'habits'>('acts');
  const [open, setOpen] = useState<Item<ActivityData> | 'new' | null>(null);
  const wk = ymd(startOfWeek(new Date()));
  const mine = sessions.filter((s) => s.data.by.includes(me.id));
  const weekCount = mine.filter((s) => s.data.date >= wk).length;
  const minutes = mine.filter((s) => s.data.date >= wk).reduce((t, s) => t + (s.data.duration ?? 0), 0);
  return (
    <div className="mod">
      <ModHeader eyebrow="Jardin" title="Sports & activités" lead="Entraînements, séances, objectifs et progrès — pour chacun et à deux."
        actions={<button className="btn btn-gold" onClick={() => setOpen('new')}>＋ Activité</button>} />
      <div className="stats">
        <Stat label="Mes séances cette semaine" value={weekCount} tone="warn" />
        <Stat label="Mon temps actif" value={`${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`} />
        <Stat label="Activités suivies" value={acts.length} />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'acts', label: 'Activités' }, { id: 'goals', label: 'Objectifs sportifs' }, { id: 'habits', label: 'Habitudes & rappels' }]} />
      {tab === 'acts' && (acts.length ? <div className="cards">{acts.map((a) => <ActivityCard key={a.id} a={a} sessions={sessions.filter((s) => s.parent_id === a.id)} onOpen={() => setOpen(a)} />)}</div>
        : <section className="card panel"><Empty title="Aucune activité" text="Créez « Course du dimanche », « Pilates », « Foot entre potes »… puis enregistrez vos séances." action={<button className="btn btn-gold" onClick={() => setOpen('new')}>＋ Créer une activité</button>} /></section>)}
      {tab === 'goals' && <GoalsPanel scope="all" title="Objectifs (sportifs ou non)" />}
      {tab === 'habits' && <div className="grid-2" style={{ alignItems: 'start' }}><HabitsPanel scope="all" /><RemindersPanel scope="common" title="Rappels d’entraînement" context="sport" /></div>}
      {open && <ActivityModal item={open === 'new' ? undefined : open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function weekly(sessions: Item<SessionData>[], unit: 'séances' | 'km' | 'min', n = 8) {
  const start = startOfWeek(new Date());
  return Array.from({ length: n }, (_, i) => {
    const s = addDays(start, -7 * (n - 1 - i)), e = addDays(s, 7);
    return { s, v: sessions.filter((x) => { const d = parse(x.data.date); return d >= s && d < e; }).reduce((t, x) => t + valueOf(x.data, unit), 0) };
  });
}

function ActivityCard({ a, sessions, onOpen }: { a: Item<ActivityData>; sessions: Item<SessionData>[]; onOpen: () => void }) {
  const unit = a.data.goal?.unit ?? 'séances';
  const w = weekly(sessions, unit);
  const cur = w.at(-1)!.v; const max = Math.max(1, ...w.map((x) => x.v), a.data.goal?.per_week ?? 0);
  return (
    <article className="card ecard" onClick={onOpen}>
      <div className="ecard__body">
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><h4>{a.data.name}</h4><AvatarStack ids={a.data.people} /></div>
        <div className="ecard__meta"><span className="tag" style={{ borderColor: a.data.color, color: a.data.color }}>{a.data.sport}</span><span className="tag">{a.data.scope === 'common' ? 'Commune' : 'Perso'}</span>
          {a.data.schedule?.days.length ? <span className="tag">{a.data.schedule.days.map((d) => WEEKDAYS[d]).join(' ')}{a.data.schedule.time ? ' · ' + a.data.schedule.time : ''}</span> : null}</div>
        {a.data.goal?.per_week ? <><small className="muted">Cette semaine : {cur} / {a.data.goal.per_week} {unit}</small><Progress value={cur} max={a.data.goal.per_week} tone={cur >= a.data.goal.per_week ? 'ok' : undefined} /></> : null}
        <div className="chart-bars" style={{ height: 70 }}>{w.map((x) => <div key={x.s.getTime()} className="chart-bars__col"><div className="chart-bars__pair"><div className="chart-bars__bar" style={{ height: `${(x.v / max) * 100}%`, background: a.data.color }} /></div></div>)}</div>
        <small className="muted">{sessions.length} séance(s) au total · 8 dernières semaines</small>
      </div>
    </article>
  );
}

function ActivityModal({ item, onClose }: { item?: Item<ActivityData>; onClose: () => void }) {
  const me = useMe();
  const [tab, setTab] = useState<'sessions' | 'settings' | 'h'>(item ? 'sessions' : 'settings');
  const [d, setD] = useState<ActivityData>(item?.data ?? { name: '', sport: 'Course à pied', scope: 'personal', people: [me.id], color: COLORS[0], goal: { unit: 'séances', per_week: 2 }, schedule: { days: [] } });
  const set = (p: Partial<ActivityData>) => setD((x) => ({ ...x, ...p }));
  const save = async () => {
    if (!d.name.trim()) return;
    const meta = { visibility: d.scope === 'personal' ? 'private' as const : 'household' as const, shared_with: [] };
    const data = d.scope === 'personal' ? { ...d, people: [me.id] } : d;
    if (item) await run(db.update(item.id, data, meta)); else await run(db.create('activity', data, meta), 'Activité créée');
    onClose();
  };
  return (
    <Modal open onClose={onClose} wide title={item ? d.name : 'Nouvelle activité'} footer={<>{item && <span className="spacer"><DeleteButton id={item.id} label="cette activité et ses séances" after={onClose} /></span>}<button className="btn" onClick={onClose}>Fermer</button>{tab === 'settings' && <button className="btn btn-gold" onClick={save}>Enregistrer</button>}</>}>
      {item && <Tabs value={tab} onChange={setTab} tabs={[{ id: 'sessions', label: 'Séances' }, { id: 'settings', label: 'Réglages' }, { id: 'h', label: 'Historique' }]} />}
      {tab === 'settings' && <>
        <F label="Nom" full><input className="input" autoFocus={!item} value={d.name} onChange={(e) => set({ name: e.target.value })} /></F>
        <F label="Sport"><select className="input" value={d.sport} onChange={(e) => set({ sport: e.target.value })}>{SPORTS.map((s) => <option key={s}>{s}</option>)}</select></F>
        <F label="Type"><div className="seg">{([['personal', 'Personnelle'], ['common', 'Commune']] as const).map(([v, l]) => <button type="button" key={v} className={d.scope === v ? 'is-on' : ''} onClick={() => set({ scope: v })}>{l}</button>)}</div></F>
        {d.scope === 'common' && <F label="Participants" full><MemberPicker value={d.people} onChange={(p) => set({ people: p })} /></F>}
        <F label="Objectif hebdo"><input className="input" inputMode="decimal" value={d.goal?.per_week ?? ''} onChange={(e) => set({ goal: { unit: d.goal?.unit ?? 'séances', ...d.goal, per_week: num(e.target.value) || undefined } })} /></F>
        <F label="Unité"><select className="input" value={d.goal?.unit ?? 'séances'} onChange={(e) => set({ goal: { ...d.goal, unit: e.target.value as 'séances' } })}>{['séances', 'km', 'min'].map((u) => <option key={u}>{u}</option>)}</select></F>
        <F label="Jours habituels" full><div className="inline">{WEEKDAYS.map((w, i) => { const on = d.schedule?.days.includes(i); return <button type="button" key={w} className={`btn btn-sm ${on ? 'btn-gold' : ''}`} onClick={() => set({ schedule: { ...d.schedule, days: on ? d.schedule!.days.filter((x) => x !== i) : [...(d.schedule?.days ?? []), i].sort() } })}>{w}</button>; })}</div></F>
        <F label="Heure"><input className="input" type="time" value={d.schedule?.time ?? ''} onChange={(e) => set({ schedule: { days: d.schedule?.days ?? [], time: e.target.value } })} /></F>
        <F label="Couleur"><div className="swatches">{COLORS.map((c) => <button type="button" key={c} className={d.color === c ? 'is-on' : ''} style={{ background: c }} onClick={() => set({ color: c })} />)}</div></F>
      </>}
      {tab === 'sessions' && item && <Sessions a={item} />}
      {tab === 'h' && item && <HistoryList itemId={item.id} />}
    </Modal>
  );
}

function Sessions({ a }: { a: Item<ActivityData> }) {
  const me = useMe(); const members = useMembers();
  const list = useKind<SessionData>('session', a.id).sort((x, y) => (x.data.date < y.data.date ? 1 : -1));
  const [f, setF] = useState<SessionData>({ date: today(), duration: 45, intensity: 'modérée', by: a.data.scope === 'common' ? a.data.people : [me.id] });
  const [dist, setDist] = useState('');
  const best = Math.max(0, ...list.map((s) => s.data.distance ?? 0));
  return (
    <>
      <div className="stats"><Stat label="Séances" value={list.length} /><Stat label="Durée totale" value={`${Math.round(list.reduce((t, s) => t + (s.data.duration ?? 0), 0) / 60)} h`} />{best > 0 && <Stat label="Record distance" value={`${best} km`} tone="warn" />}</div>
      <h4 className="eyebrow">Enregistrer une séance</h4>
      <F label="Date"><input className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></F>
      <F label="Durée (min)"><input className="input" inputMode="numeric" value={f.duration ?? ''} onChange={(e) => setF({ ...f, duration: num(e.target.value) || undefined })} /></F>
      <F label="Distance (km)"><input className="input" inputMode="decimal" value={dist} onChange={(e) => setDist(e.target.value)} /></F>
      <F label="Intensité"><select className="input" value={f.intensity} onChange={(e) => setF({ ...f, intensity: e.target.value as SessionData['intensity'] })}>{['douce', 'modérée', 'intense'].map((x) => <option key={x}>{x}</option>)}</select></F>
      {a.data.scope === 'common' && <F label="Qui était là" full><MemberPicker value={f.by} onChange={(by) => setF({ ...f, by })} /></F>}
      <F label="Notes" full><input className="input" value={f.notes ?? ''} onChange={(e) => setF({ ...f, notes: e.target.value })} /></F>
      <button className="btn btn-gold" onClick={async () => { await run(db.create<SessionData>('session', { ...f, distance: num(dist) || undefined }, { parent_id: a.id, visibility: a.visibility }), 'Séance enregistrée'); setDist(''); setF({ ...f, notes: '' }); }}>＋ Enregistrer la séance</button>
      <div className="list">{list.map((s) => (
        <div key={s.id} className="li"><div className="li__main"><strong>{fShort(parse(s.data.date))} · {s.data.duration ?? '?'} min{s.data.distance ? ` · ${s.data.distance} km` : ''}</strong><small>{s.data.intensity} · {s.data.by.map((b) => memberName(members, b)).join(', ')}{s.data.notes ? ` · ${s.data.notes}` : ''}</small></div>
          <button className="check__x" onClick={() => run(db.remove(s.id))}>✕</button></div>
      ))}</div>
      {!list.length && <p className="muted">Aucune séance pour l’instant.</p>}
    </>
  );
}

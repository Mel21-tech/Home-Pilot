import { useMemo, useState } from 'react';
import { db, useData, useKind, useMe, useMembers, memberName, type Item } from '../lib/data';
import { addDays, fDate, FREQ_LABEL, nextDate, parse, relDay, startOfWeek, today, ymd, type Freq } from '../lib/dates';
import type { GoalData, HabitData, ReminderData, TaskArea, TaskData } from '../lib/types';
import { Checklist, DeleteButton, Empty, F, HistoryList, MemberPicker, Modal, Progress, run, Tabs, toast, num } from '../components/ui';
import { Avatar } from '../components/Avatar';

/* =========================== TÂCHES =========================== */
export const AREAS: TaskArea[] = ['ménage', 'cuisine', 'courses', 'réparation', 'entretien', 'administratif', 'autre'];

export async function toggleTask(t: Item<TaskData>, me: string) {
  const log = [...(t.data.log ?? []), { by: me, at: new Date().toISOString() }];
  const rec = t.data.recurrence;
  if (!t.data.done && rec && rec.freq !== 'none') {
    const next = ymd(nextDate(parse(t.data.due ?? today()), rec));
    // chacun son tour : la prochaine fois, c'est l'autre membre (dans l'ordre du foyer)
    const members = useData.getState().members;
    let assignee = t.data.assignee;
    if (t.data.rotate && members.length > 1) { const i = members.findIndex((m) => m.id === (t.data.assignee ?? me)); assignee = members[(i + 1) % members.length].id; }
    await run(db.update<TaskData>(t.id, { log, due: next, assignee }));
    const who = t.data.rotate && assignee ? members.find((m) => m.id === assignee)?.name : null;
    toast(`Fait ! Prochaine fois : ${fDate(next)}${who ? ` — au tour de ${who}` : ''}`);
  } else await run(db.update<TaskData>(t.id, { done: !t.data.done, log: t.data.done ? t.data.log : log }));
}

export function TaskRow({ t, onOpen }: { t: Item<TaskData>; onOpen: () => void }) {
  const me = useMe();
  const members = useMembers();
  const who = members.find((m) => m.id === t.data.assignee);
  const late = !t.data.done && t.data.due && t.data.due < today();
  return (
    <div className={`li ${t.data.done ? 'is-done' : ''}`}>
      <button className={`tick ${t.data.done ? 'is-on' : ''}`} onClick={() => toggleTask(t, me.id)} aria-label="Terminer">{t.data.done ? '✓' : ''}</button>
      <div className="li__main" onClick={onOpen}>
        <strong>{t.data.title}</strong>
        <small>{t.data.area}{t.data.recurrence && t.data.recurrence.freq !== 'none' ? ' · ' + FREQ_LABEL[t.data.recurrence.freq].toLowerCase() : ''}{t.data.log?.length ? ` · fait ${t.data.log.length}×` : ''}</small>
      </div>
      <div className="li__side">
        {t.data.priority === 'haute' && <span className="tag tag--gold">Prioritaire</span>}
        {t.data.due && !t.data.done && <span className={`tag ${late ? 'tag--danger' : ''}`}>{relDay(t.data.due)}</span>}
        {who && <Avatar user={who} size={26} />}
      </div>
    </div>
  );
}

export function TaskBoard({ areas, defaultArea, title = 'Tâches' }: { areas?: TaskArea[]; defaultArea: TaskArea; title?: string }) {
  const all = useKind<TaskData>('task');
  const me = useMe();
  const [filter, setFilter] = useState<'todo' | 'mine' | 'done'>('todo');
  const [open, setOpen] = useState<Item<TaskData> | 'new' | null>(null);
  const list = all.filter((t) => !areas || areas.includes(t.data.area))
    .filter((t) => (filter === 'done' ? t.data.done : !t.data.done) && (filter !== 'mine' || t.data.assignee === me.id))
    .sort((a, b) => (a.data.due ?? '9999') < (b.data.due ?? '9999') ? -1 : 1);
  return (
    <section className="card panel">
      <div className="panel__head"><h3 className="eyebrow">{title}</h3><button className="btn btn-sm btn-gold" onClick={() => setOpen('new')}>＋ Tâche</button></div>
      <Tabs value={filter} onChange={setFilter} tabs={[{ id: 'todo', label: 'À faire', count: all.filter((t) => (!areas || areas.includes(t.data.area)) && !t.data.done).length }, { id: 'mine', label: 'Les miennes' }, { id: 'done', label: 'Terminées' }]} />
      <div className="list">{list.map((t) => <TaskRow key={t.id} t={t} onOpen={() => setOpen(t)} />)}</div>
      {!list.length && <Empty title={filter === 'done' ? 'Rien de terminé pour l’instant' : 'Tout est fait 🎉'} text="Ajoutez des tâches, attribuez-les et fixez une récurrence." />}
      {open && <TaskModal item={open === 'new' ? undefined : open} defaultArea={defaultArea} areas={areas} onClose={() => setOpen(null)} />}
    </section>
  );
}

export function TaskModal({ item, defaultArea, areas = AREAS, onClose }: { item?: Item<TaskData>; defaultArea: TaskArea; areas?: TaskArea[]; onClose: () => void }) {
  const me = useMe();
  const members = useMembers();
  const [tab, setTab] = useState<'d' | 'h'>('d');
  const [d, setD] = useState<TaskData>(item?.data ?? { title: '', area: defaultArea, assignee: me.id, priority: 'normale', recurrence: { freq: 'none' }, log: [] });
  const set = (p: Partial<TaskData>) => setD((x) => ({ ...x, ...p }));
  const save = async () => {
    if (!d.title.trim()) return;
    if (item) await run(db.update(item.id, d), 'Tâche mise à jour'); else await run(db.create('task', d), 'Tâche créée');
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={item ? 'Tâche' : 'Nouvelle tâche'} footer={<>{item && <span className="spacer"><DeleteButton id={item.id} label="cette tâche" after={onClose} /></span>}<button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-gold" onClick={save} disabled={!d.title.trim()}>Enregistrer</button></>}>
      {item && <Tabs value={tab} onChange={setTab} tabs={[{ id: 'd', label: 'Détails' }, { id: 'h', label: 'Suivi & historique' }]} />}
      {tab === 'd' ? <>
        <F label="Intitulé" full><input className="input" autoFocus={!item} value={d.title} onChange={(e) => set({ title: e.target.value })} /></F>
        <F label="Catégorie"><select className="input" value={d.area} onChange={(e) => set({ area: e.target.value as TaskArea })}>{[...new Set([...areas, d.area])].map((a) => <option key={a}>{a}</option>)}</select></F>
        <F label="Priorité"><select className="input" value={d.priority} onChange={(e) => set({ priority: e.target.value as TaskData['priority'] })}>{['basse', 'normale', 'haute'].map((p) => <option key={p}>{p}</option>)}</select></F>
        <F label="Attribuée à"><select className="input" value={d.assignee ?? ''} onChange={(e) => set({ assignee: e.target.value || null })}><option value="">Personne en particulier</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></F>
        <F label="Date limite"><input className="input" type="date" value={d.due ?? ''} onChange={(e) => set({ due: e.target.value || undefined })} /></F>
        <F label="Récurrence"><select className="input" value={d.recurrence?.freq ?? 'none'} onChange={(e) => set({ recurrence: { freq: e.target.value as Freq, interval: d.recurrence?.interval ?? 1 } })}>{Object.entries(FREQ_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></F>
        {d.recurrence?.freq !== 'none' && <F label="Chacun son tour"><label className="inline" style={{ gap: 8, cursor: 'pointer' }}><input type="checkbox" className="cal-check" checked={!!d.rotate} onChange={(e) => set({ rotate: e.target.checked })} /><span className="muted">Alterner automatiquement entre vous</span></label></F>}
        {d.recurrence?.freq !== 'none' && <F label="Tous les…"><input className="input" type="number" min={1} value={d.recurrence?.interval ?? 1} onChange={(e) => set({ recurrence: { ...d.recurrence!, interval: Math.max(1, +e.target.value) } })} /></F>}
        {(d.area === 'réparation' || d.area === 'entretien') && <F label="Coût estimé (€)"><input className="input" inputMode="decimal" value={d.cost ?? ''} onChange={(e) => set({ cost: num(e.target.value) || undefined })} /></F>}
        <F label="Notes" full><textarea className="input" value={d.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} /></F>
      </> : item && <>
        <div><h4 className="eyebrow">Réalisations</h4>
          {(item.data.log ?? []).length ? <ul className="history">{[...(item.data.log ?? [])].reverse().map((l, i) => <li key={i}><strong>{memberName(members, l.by)}</strong> · {new Date(l.at).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}</li>)}</ul> : <p className="muted">Pas encore réalisée.</p>}
        </div>
        <div><h4 className="eyebrow">Modifications</h4><HistoryList itemId={item.id} /></div>
      </>}
    </Modal>
  );
}

/* =========================== HABITUDES =========================== */
const periodKey = (d: Date, f: HabitData['frequency']) => (f === 'daily' ? ymd(d) : f === 'weekly' ? ymd(startOfWeek(d)) : ymd(d).slice(0, 7));
function countIn(h: HabitData, who: string, key: string) {
  return Object.entries(h.checks ?? {}).filter(([date, ids]) => periodKey(parse(date), h.frequency) === key && ids.includes(who)).length;
}
export function streakOf(h: HabitData, who: string) {
  let n = 0; let d = new Date();
  const back = (x: Date) => (h.frequency === 'daily' ? addDays(x, -1) : h.frequency === 'weekly' ? addDays(x, -7) : new Date(x.getFullYear(), x.getMonth() - 1, 1));
  if (countIn(h, who, periodKey(d, h.frequency)) < h.target) d = back(d); // la période en cours n'est pas encore finie
  for (let i = 0; i < 400 && countIn(h, who, periodKey(d, h.frequency)) >= h.target; i++) { n++; d = back(d); }
  return n;
}
const UNIT = { daily: 'jour', weekly: 'semaine', monthly: 'mois' };

export function HabitsPanel({ scope, title = 'Habitudes' }: { scope: 'personal' | 'common' | 'all'; title?: string }) {
  const all = useKind<HabitData>('habit');
  const me = useMe();
  const members = useMembers();
  const [open, setOpen] = useState<Item<HabitData> | 'new' | null>(null);
  const list = all.filter((h) => scope === 'all' || (scope === 'personal' ? h.visibility === 'private' : h.visibility !== 'private'));
  const t = today();
  const check = (h: Item<HabitData>) => {
    const ids = h.data.checks?.[t] ?? [];
    const next = ids.includes(me.id) ? ids.filter((x) => x !== me.id) : [...ids, me.id];
    run(db.update<HabitData>(h.id, { checks: { ...h.data.checks, [t]: next } }));
  };
  return (
    <section className="card panel">
      <div className="panel__head"><h3 className="eyebrow">{title}</h3><button className="btn btn-sm btn-gold" onClick={() => setOpen('new')}>＋ Habitude</button></div>
      <div className="list">
        {list.map((h) => {
          const done = (h.data.checks?.[t] ?? []).includes(me.id);
          const days = Array.from({ length: 14 }, (_, i) => ymd(addDays(new Date(), i - 13)));
          return (
            <div key={h.id} className="li">
              <button className={`tick ${done ? 'is-on' : ''}`} onClick={() => check(h)} aria-label="Valider aujourd’hui">{done ? '✓' : ''}</button>
              <div className="li__main" onClick={() => setOpen(h)}>
                <strong>{h.data.title}{h.data.challenge ? ' · défi' : ''}</strong>
                <small>{h.data.target}× par {UNIT[h.data.frequency]} · cette période : {countIn(h.data, me.id, periodKey(new Date(), h.data.frequency))}/{h.data.target}</small>
                <div className="heat" style={{ marginTop: 6 }}>{days.map((d) => <span key={d} title={d} className={(h.data.checks?.[d] ?? []).includes(me.id) ? 'is-on' : ''} />)}</div>
              </div>
              <div className="li__side" style={{ flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
                <span className="streak">{streakOf(h.data, me.id)}</span><small className="muted">{UNIT[h.data.frequency]}s de suite</small>
                {h.data.people.length > 1 && <small className="muted">{h.data.people.filter((p) => p !== me.id).map((p) => `${memberName(members, p)} : ${streakOf(h.data, p)}`).join(' · ')}</small>}
              </div>
            </div>
          );
        })}
      </div>
      {!list.length && <Empty title="Aucune habitude" text="Une habitude se valide d’un appui ; les séries se calculent toutes seules." />}
      {open && <HabitModal item={open === 'new' ? undefined : open} scope={scope} onClose={() => setOpen(null)} />}
    </section>
  );
}

function HabitModal({ item, scope, onClose }: { item?: Item<HabitData>; scope: 'personal' | 'common' | 'all'; onClose: () => void }) {
  const me = useMe();
  const [personal, setPersonal] = useState(item ? item.visibility === 'private' : scope === 'personal');
  const [d, setD] = useState<HabitData>(item?.data ?? { title: '', frequency: 'daily', target: 1, people: [me.id], checks: {} });
  const set = (p: Partial<HabitData>) => setD((x) => ({ ...x, ...p }));
  const save = async () => {
    if (!d.title.trim()) return;
    const meta = { visibility: personal ? 'private' as const : 'household' as const, shared_with: [] };
    const data = personal ? { ...d, people: [me.id] } : d;
    if (item) await run(db.update(item.id, data, meta)); else await run(db.create('habit', data, meta), 'Habitude créée');
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={item ? 'Habitude' : 'Nouvelle habitude'} footer={<>{item && <span className="spacer"><DeleteButton id={item.id} label="cette habitude" after={onClose} /></span>}<button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-gold" onClick={save}>Enregistrer</button></>}>
      <F label="Habitude" full><input className="input" autoFocus value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder="Ex. : 10 min de lecture" /></F>
      <F label="Fréquence"><select className="input" value={d.frequency} onChange={(e) => set({ frequency: e.target.value as HabitData['frequency'] })}><option value="daily">Quotidienne</option><option value="weekly">Hebdomadaire</option><option value="monthly">Mensuelle</option></select></F>
      <F label={`Objectif par ${UNIT[d.frequency]}`}><input className="input" type="number" min={1} value={d.target} onChange={(e) => set({ target: Math.max(1, +e.target.value) })} /></F>
      <label className="switch"><input type="checkbox" checked={personal} onChange={(e) => setPersonal(e.target.checked)} /> Habitude personnelle (privée)</label>
      {!personal && <F label="Qui participe" full><MemberPicker value={d.people} onChange={(p) => set({ people: p })} /></F>}
      <label className="switch"><input type="checkbox" checked={!!d.challenge} onChange={(e) => set({ challenge: e.target.checked })} /> C’est un défi {personal ? 'individuel' : 'commun'}</label>
      {d.challenge && <F label="Fin du défi"><input className="input" type="date" value={d.ends ?? ''} onChange={(e) => set({ ends: e.target.value })} /></F>}
      {item && <div><h4 className="eyebrow">Historique</h4><HistoryList itemId={item.id} /></div>}
    </Modal>
  );
}

/* =========================== RAPPELS =========================== */
export function RemindersPanel({ scope, title = 'Rappels', context }: { scope: 'personal' | 'common'; title?: string; context?: string }) {
  const all = useKind<ReminderData>('reminder');
  const me = useMe();
  const [txt, setTxt] = useState('');
  const [at, setAt] = useState(today() + 'T09:00');
  const list = all.filter((r) => (scope === 'personal' ? r.visibility === 'private' : r.visibility !== 'private') && (!context || r.data.context === context))
    .sort((a, b) => (a.data.done === b.data.done ? (a.data.at < b.data.at ? -1 : 1) : a.data.done ? 1 : -1));
  const add = () => {
    if (!txt.trim()) return;
    run(db.create<ReminderData>('reminder', { title: txt.trim(), at, for: [me.id], context }, { visibility: scope === 'personal' ? 'private' : 'household' }), 'Rappel ajouté');
    setTxt('');
  };
  return (
    <section className="card panel">
      <h3 className="eyebrow">{title}</h3>
      <div className="list">
        {list.map((r) => (
          <div key={r.id} className={`li ${r.data.done ? 'is-done' : ''}`}>
            <button className={`tick ${r.data.done ? 'is-on' : ''}`} onClick={() => run(db.update<ReminderData>(r.id, { done: !r.data.done }))}>{r.data.done ? '✓' : ''}</button>
            <div className="li__main"><strong>{r.data.title}</strong><small>{new Date(parse(r.data.at)).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}</small></div>
            <div className="li__side">{!r.data.done && r.data.at.slice(0, 10) < today() && <span className="tag tag--danger">En retard</span>}<button className="check__x" onClick={() => run(db.remove(r.id))} aria-label="Supprimer">✕</button></div>
          </div>
        ))}
      </div>
      {!list.length && <p className="muted">Aucun rappel.</p>}
      <div className="checklist__add" style={{ flexWrap: 'wrap' }}>
        <input className="input" placeholder="Me rappeler de…" value={txt} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <input className="input" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} style={{ flex: '0 1 210px' }} />
        <button className="btn" onClick={add}>＋</button>
      </div>
      <small className="muted">L’envoi de notifications (push, e-mail) arrive en Phase 3 ; les rappels s’affichent déjà dans l’accueil.</small>
    </section>
  );
}

/* =========================== OBJECTIFS =========================== */
export const goalProgress = (g: GoalData) =>
  g.metric.type === 'number' ? (g.metric.target ? Math.min(1, (g.metric.current ?? 0) / g.metric.target) : 0) : g.subgoals.length ? g.subgoals.filter((s) => s.done).length / g.subgoals.length : 0;

export function GoalsPanel({ scope, title = 'Objectifs' }: { scope: 'personal' | 'common' | 'all'; title?: string }) {
  const all = useKind<GoalData>('goal');
  const [open, setOpen] = useState<Item<GoalData> | 'new' | null>(null);
  const list = all.filter((g) => scope === 'all' || g.data.scope === scope);
  return (
    <section className="card panel">
      <div className="panel__head"><h3 className="eyebrow">{title}</h3><button className="btn btn-sm btn-gold" onClick={() => setOpen('new')}>＋ Objectif</button></div>
      <div className="list">
        {list.map((g) => {
          const p = goalProgress(g.data);
          const stale = (Date.now() - new Date(g.updated_at).getTime()) / 86400000 > 14 && p < 1;
          return (
            <div key={g.id} className="li" onClick={() => setOpen(g)} style={{ cursor: 'pointer', flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <strong>{g.data.title}</strong>
                <span className="row-actions">{stale && <span className="tag tag--gold">N’avance plus</span>}<span className="tag">{g.data.scope === 'common' ? 'Commun' : 'Perso'}</span><span className="amount">{Math.round(p * 100)} %</span></span>
              </div>
              <Progress value={p * 100} tone={p >= 1 ? 'ok' : undefined} />
              <small className="muted">{g.data.metric.type === 'number' ? `${g.data.metric.current ?? 0} / ${g.data.metric.target ?? '?'} ${g.data.metric.unit ?? ''}` : `${g.data.subgoals.filter((s) => s.done).length}/${g.data.subgoals.length} étapes`}{g.data.deadline ? ` · échéance ${fDate(g.data.deadline)}` : ''}</small>
            </div>
          );
        })}
      </div>
      {!list.length && <Empty title="Aucun objectif" text="Fixez un cap, découpez-le en sous-objectifs ou suivez une valeur chiffrée." />}
      {open && <GoalModal item={open === 'new' ? undefined : open} scope={scope === 'all' ? 'common' : scope} onClose={() => setOpen(null)} />}
    </section>
  );
}

function GoalModal({ item, scope, onClose }: { item?: Item<GoalData>; scope: 'personal' | 'common'; onClose: () => void }) {
  const [d, setD] = useState<GoalData>(item?.data ?? { title: '', scope, metric: { type: 'steps' }, subgoals: [], log: [] });
  const [add, setAdd] = useState('');
  const set = (p: Partial<GoalData>) => setD((x) => ({ ...x, ...p }));
  const history = useMemo(() => (d.log ?? []).slice(-12), [d.log]);
  const save = async () => {
    if (!d.title.trim()) return;
    const meta = { visibility: d.scope === 'personal' ? 'private' as const : 'household' as const, shared_with: [] };
    if (item) await run(db.update(item.id, d, meta)); else await run(db.create('goal', d, meta), 'Objectif créé');
    onClose();
  };
  const max = Math.max(1, ...history.map((h) => h.value), d.metric.target ?? 0);
  return (
    <Modal open onClose={onClose} title={item ? 'Objectif' : 'Nouvel objectif'} footer={<>{item && <span className="spacer"><DeleteButton id={item.id} label="cet objectif" after={onClose} /></span>}<button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-gold" onClick={save}>Enregistrer</button></>}>
      <F label="Objectif" full><input className="input" autoFocus={!item} value={d.title} onChange={(e) => set({ title: e.target.value })} /></F>
      <F label="Type"><div className="seg">{([['personal', 'Individuel'], ['common', 'Commun']] as const).map(([v, l]) => <button type="button" key={v} className={d.scope === v ? 'is-on' : ''} onClick={() => set({ scope: v })}>{l}</button>)}</div></F>
      <F label="Échéance"><input className="input" type="date" value={d.deadline ?? ''} onChange={(e) => set({ deadline: e.target.value || undefined })} /></F>
      <F label="Suivi" full><div className="seg">{([['steps', 'Par étapes'], ['number', 'Valeur chiffrée']] as const).map(([v, l]) => <button type="button" key={v} className={d.metric.type === v ? 'is-on' : ''} onClick={() => set({ metric: { ...d.metric, type: v } })}>{l}</button>)}</div></F>
      {d.metric.type === 'number' ? <>
        <F label="Cible"><input className="input" inputMode="decimal" value={d.metric.target ?? ''} onChange={(e) => set({ metric: { ...d.metric, target: num(e.target.value) } })} /></F>
        <F label="Unité"><input className="input" value={d.metric.unit ?? ''} placeholder="€, km, livres…" onChange={(e) => set({ metric: { ...d.metric, unit: e.target.value } })} /></F>
        <F label="Mettre à jour la valeur" full>
          <div className="checklist__add"><input className="input" inputMode="decimal" placeholder={`Actuel : ${d.metric.current ?? 0}`} value={add} onChange={(e) => setAdd(e.target.value)} />
            <button type="button" className="btn" onClick={() => { if (add === '') return; const v = num(add); set({ metric: { ...d.metric, current: v }, log: [...(d.log ?? []), { at: today(), value: v }] }); setAdd(''); }}>Enregistrer</button></div>
        </F>
        {history.length > 1 && <div className="chart-bars" style={{ height: 110 }}>{history.map((h, i) => <div key={i} className="chart-bars__col"><div className="chart-bars__pair"><div className="chart-bars__bar" style={{ height: `${(h.value / max) * 100}%` }} /></div><small>{h.at.slice(5)}</small></div>)}</div>}
      </> : <F label="Sous-objectifs" full><Checklist items={d.subgoals} onChange={(s) => set({ subgoals: s })} placeholder="Ajouter un sous-objectif" /></F>}
      <F label="Description" full><textarea className="input" value={d.description ?? ''} onChange={(e) => set({ description: e.target.value })} /></F>
      <Progress value={goalProgress(d) * 100} />
    </Modal>
  );
}

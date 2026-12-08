import { useState } from 'react';
import { db, useKind, useMe } from '../lib/data';
import { today } from '../lib/dates';
import type { TaskData } from '../lib/types';
import { ModHeader, run, Tabs } from '../components/ui';
import { GoalsPanel, HabitsPanel, RemindersPanel, TaskRow, TaskModal } from './shared';
import type { Item } from '../lib/data';

interface NoteData { title: string; body: string }

/** Chambre — espace personnel : tout est privé par défaut. */
export default function PersonalPage() {
  const [tab, setTab] = useState<'today' | 'goals' | 'habits' | 'notes'>('today');
  return (
    <div className="mod">
      <ModHeader eyebrow="Chambre" title="Espace personnel" lead="Vos objectifs, habitudes, rappels et notes. Privés : l’autre membre ne les voit pas." />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'today', label: 'Mon organisation' }, { id: 'goals', label: 'Objectifs' }, { id: 'habits', label: 'Habitudes' }, { id: 'notes', label: 'Notes privées' }]} />
      {tab === 'today' && <div className="grid-2" style={{ alignItems: 'start' }}><MyTasks /><RemindersPanel scope="personal" title="Rappels personnels" /></div>}
      {tab === 'goals' && <GoalsPanel scope="personal" title="Objectifs personnels" />}
      {tab === 'habits' && <HabitsPanel scope="personal" title="Mes habitudes & défis" />}
      {tab === 'notes' && <Notes />}
    </div>
  );
}

function MyTasks() {
  const me = useMe();
  const tasks = useKind<TaskData>('task').filter((t) => !t.data.done && t.data.assignee === me.id).sort((a, b) => ((a.data.due ?? '9') < (b.data.due ?? '9') ? -1 : 1));
  const [open, setOpen] = useState<Item<TaskData> | null>(null);
  const t0 = today();
  return (
    <section className="card panel">
      <h3 className="eyebrow">Mes tâches</h3>
      <div className="list">{tasks.map((t) => <TaskRow key={t.id} t={t} onOpen={() => setOpen(t)} />)}</div>
      {!tasks.length && <p className="muted">Aucune tâche ne vous est attribuée.</p>}
      {tasks.some((t) => t.data.due && t.data.due < t0) && <div className="warn-box" style={{ marginTop: 10 }}>Certaines tâches sont en retard.</div>}
      {open && <TaskModal item={open} defaultArea="autre" onClose={() => setOpen(null)} />}
    </section>
  );
}

function Notes() {
  const notes = useKind<NoteData>('note');
  const [sel, setSel] = useState<string | null>(null);
  const cur = notes.find((n) => n.id === sel);
  const [draft, setDraft] = useState<NoteData>({ title: '', body: '' });
  const open = (n?: Item<NoteData>) => { setSel(n?.id ?? null); setDraft(n?.data ?? { title: '', body: '' }); };
  const save = async () => {
    if (!draft.title.trim() && !draft.body.trim()) return;
    if (cur) await run(db.update(cur.id, draft), 'Note enregistrée');
    else { const n = await run(db.create('note', draft, { visibility: 'private' }), 'Note créée'); if (n) setSel(n.id); }
  };
  return (
    <div className="grid-3" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,2fr)', alignItems: 'start' }}>
      <section className="card panel">
        <div className="panel__head"><h3 className="eyebrow">Notes</h3><button className="btn btn-sm" onClick={() => open()}>＋</button></div>
        <div className="list">{notes.map((n) => <button key={n.id} className={`li folder-btn ${sel === n.id ? 'is-on' : ''}`} onClick={() => open(n)}><span className="li__main"><strong>{n.data.title || 'Sans titre'}</strong><small>{new Date(n.updated_at).toLocaleDateString('fr-FR')}</small></span></button>)}</div>
        {!notes.length && <p className="muted">Codes, idées, listes : visibles par vous seul.</p>}
      </section>
      <section className="card panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <input className="input" placeholder="Titre" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        <textarea className="input" style={{ minHeight: 260 }} placeholder="Écrire…" value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
        <div className="row-actions">
          <button className="btn btn-gold" onClick={save}>Enregistrer</button>
          {cur && <button className="btn btn-ghost danger-text" onClick={async () => { await run(db.remove(cur.id), 'Note supprimée (corbeille)'); open(); }}>Supprimer</button>}
        </div>
        <small className="muted">Note privée : stockée avec une règle d’accès qui la réserve à votre compte.</small>
      </section>
    </div>
  );
}

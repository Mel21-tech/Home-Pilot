import { useState } from 'react';
import { useKind, useMe } from '../lib/data';
import { today } from '../lib/dates';
import type { TaskData } from '../lib/types';
import { ModHeader, Tabs } from '../components/ui';
import { NotesBoard } from './NotesBoard';
import { GoalsPanel, HabitsPanel, RemindersPanel, TaskRow, TaskModal } from './shared';
import type { Item } from '../lib/data';


/** Chambre — espace personnel : tout est privé par défaut. */
export default function PersonalPage() {
  const [tab, setTab] = useState<'today' | 'goals' | 'habits' | 'notes'>('notes');
  return (
    <div className="mod">
      <ModHeader eyebrow="Chambre" title="Espace personnel" lead="Vos objectifs, habitudes, rappels et notes. Privés : l’autre membre ne les voit pas." />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'notes', label: 'Notes privées' }, { id: 'today', label: 'Mon organisation' }, { id: 'goals', label: 'Objectifs' }, { id: 'habits', label: 'Habitudes' }]} />
      {tab === 'today' && <div className="grid-2" style={{ alignItems: 'start' }}><MyTasks /><RemindersPanel scope="personal" title="Rappels personnels" /></div>}
      {tab === 'goals' && <GoalsPanel scope="personal" title="Objectifs personnels" />}
      {tab === 'habits' && <HabitsPanel scope="personal" title="Mes habitudes & défis" />}
      {tab === 'notes' && <div className="card notes-card"><NotesBoard /></div>}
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

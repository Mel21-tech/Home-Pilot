import { useState } from 'react';
import { db, useKind, useData, type Item } from '../lib/data';
import { fDate, relDay, today } from '../lib/dates';
import { eur } from '../lib/money';
import type { DocumentData, ProjectData, ProjectStep, TransactionData } from '../lib/types';
import { Checklist, Cover, DeleteButton, Empty, F, FileButton, HistoryList, ModHeader, Modal, Progress, run, Tabs, Thumb, num, uid } from '../components/ui';

const TYPES = ['Vacances', 'Déménagement', 'Achat voiture', 'Travaux', 'Mariage', 'Naissance', 'Projet perso', 'Autre'];
export const projectProgress = (p: ProjectData) => {
  const units = p.steps.flatMap((s) => (s.tasks.length ? s.tasks.map((t) => t.done) : [s.done]));
  return units.length ? units.filter(Boolean).length / units.length : 0;
};

export default function ProjectsPage() {
  const projects = useKind<ProjectData>('project');
  const tx = useKind<TransactionData>('transaction');
  const [status, setStatus] = useState<'active' | 'done' | 'all'>('active');
  const [open, setOpen] = useState<Item<ProjectData> | 'new' | null>(null);
  const list = projects.filter((p) => status === 'all' || (status === 'done' ? p.data.status === 'terminé' : p.data.status !== 'terminé'));
  return (
    <div className="mod">
      <ModHeader eyebrow="Projets" title="Projets à long terme" lead="Déménagement, travaux, achat d’une voiture… étapes, budget, documents et progression."
        actions={<button className="btn btn-gold" onClick={() => setOpen('new')}>＋ Projet</button>} />
      <Tabs value={status} onChange={setStatus} tabs={[{ id: 'active', label: 'En cours' }, { id: 'done', label: 'Terminés' }, { id: 'all', label: 'Tous' }]} />
      {list.length ? <div className="cards">{list.map((p) => {
        const pr = projectProgress(p.data);
        const spent = tx.filter((t) => t.data.project_id === p.id && t.data.type === 'expense').reduce((s, t) => s + t.data.amount, 0);
        const next = p.data.steps.find((s) => !s.done);
        return (
          <article key={p.id} className="card ecard" onClick={() => setOpen(p)}>
            <Cover file={p.data.cover ?? p.data.photos[0]} />
            <div className="ecard__body">
              <h4>{p.data.name}</h4>
              <div className="ecard__meta"><span className="tag tag--gold">{p.data.status}</span><span className="tag">{p.data.type}</span><span className="tag">{p.data.scope === 'common' ? 'Commun' : 'Perso'}</span>{p.data.priority && <span className={`tag ${p.data.priority === 'haute' ? 'tag--danger' : ''}`}>Priorité {p.data.priority}</span>}{p.data.due && <span className={`tag ${p.data.due < today() && pr < 1 ? 'tag--danger' : ''}`}>{relDay(p.data.due)}</span>}</div>
              <Progress value={pr * 100} tone={pr >= 1 ? 'ok' : undefined} />
              <small className="muted">{Math.round(pr * 100)} %{next ? ` · prochaine étape : ${next.label}` : ''}</small>
              {p.data.budget ? <small className="muted">{eur(spent, false)} / {eur(p.data.budget, false)}</small> : null}
            </div>
          </article>
        );
      })}</div> : <section className="card panel"><Empty title="Aucun projet" text="Un projet regroupe ses étapes, sous-tâches, budget, dépenses, documents et photos." action={<button className="btn btn-gold" onClick={() => setOpen('new')}>＋ Créer un projet</button>} /></section>}
      {open && <ProjectModal item={open === 'new' ? undefined : open} onClose={() => setOpen(null)} />}
    </div>
  );
}

export function ProjectModal({ item, onClose }: { item?: Item<ProjectData>; onClose: () => void }) {
  const tx = useKind<TransactionData>('transaction').filter((t) => item && t.data.project_id === item.id);
  const docs = useKind<DocumentData>('document').filter((x) => item && x.data.links?.project === item.id);
  const [tab, setTab] = useState<'steps' | 'info' | 'money' | 'files' | 'h'>(item ? 'steps' : 'info');
  const [d, setD] = useState<ProjectData>(item?.data ?? { name: '', type: 'Projet perso', status: 'en cours', scope: 'common', photos: [], steps: [], goals: [] });
  const [stepTxt, setStepTxt] = useState('');
  const members = useData((s) => s.members);
  const set = (p: Partial<ProjectData>) => setD((x) => ({ ...x, ...p }));
  const setStep = (id: string, p: Partial<ProjectStep>) => set({ steps: d.steps.map((s) => (s.id === id ? { ...s, ...p } : s)) });
  const spent = tx.filter((t) => t.data.type === 'expense').reduce((s, t) => s + t.data.amount, 0);
  const save = async () => {
    if (!d.name.trim()) return;
    const meta = { visibility: d.scope === 'personal' ? 'private' as const : 'household' as const, shared_with: [] };
    const status = d.steps.length && projectProgress(d) >= 1 && d.status === 'en cours' ? 'terminé' : d.status;
    if (item) await run(db.update(item.id, { ...d, status }, meta), 'Projet mis à jour'); else await run(db.create('project', { ...d, status }, meta), 'Projet créé');
    onClose();
  };
  return (
    <Modal open onClose={onClose} wide title={d.name || 'Nouveau projet'} footer={<>{item && <span className="spacer"><DeleteButton id={item.id} label="ce projet" after={onClose} /></span>}<button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-gold" onClick={save} disabled={!d.name.trim()}>Enregistrer</button></>}>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'steps', label: 'Étapes', count: d.steps.length }, { id: 'info', label: 'Description' }, ...(item ? [{ id: 'money' as const, label: 'Budget' }] : []), { id: 'files', label: 'Photos & docs' }, ...(item ? [{ id: 'h' as const, label: 'Historique' }] : [])]} />
      {tab === 'steps' && <>
        <Progress value={projectProgress(d) * 100} />
        {d.steps.map((s) => (
          <div key={s.id} className="card panel" style={{ padding: 14 }}>
            <div className="inline">
              <button type="button" className={`tick ${s.done ? 'is-on' : ''}`} onClick={() => setStep(s.id, { done: !s.done, tasks: s.tasks.map((t) => ({ ...t, done: !s.done })) })}>{s.done ? '✓' : ''}</button>
              <input className="input" value={s.label} onChange={(e) => setStep(s.id, { label: e.target.value })} />
              <input className="input" type="date" value={s.due ?? ''} onChange={(e) => setStep(s.id, { due: e.target.value || undefined })} style={{ flex: '0 1 170px' }} />
              <button type="button" className="check__x" onClick={() => set({ steps: d.steps.filter((x) => x.id !== s.id) })} aria-label="Supprimer l’étape">✕</button>
            </div>
            <div style={{ paddingLeft: 36, marginTop: 6 }}><Checklist items={s.tasks} onChange={(tasks) => setStep(s.id, { tasks, done: tasks.length > 0 && tasks.every((t) => t.done) })} placeholder="Ajouter une sous-tâche" /></div>
          </div>
        ))}
        <div className="checklist__add"><input className="input" placeholder="Nouvelle étape" value={stepTxt} onChange={(e) => setStepTxt(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && stepTxt.trim()) { set({ steps: [...d.steps, { id: uid(), label: stepTxt.trim(), done: false, tasks: [] }] }); setStepTxt(''); } }} />
          <button type="button" className="btn" onClick={() => { if (!stepTxt.trim()) return; set({ steps: [...d.steps, { id: uid(), label: stepTxt.trim(), done: false, tasks: [] }] }); setStepTxt(''); }}>＋ Étape</button></div>
      </>}
      {tab === 'info' && <>
        <F label="Nom" full><input className="input" autoFocus={!item} value={d.name} onChange={(e) => set({ name: e.target.value })} /></F>
        <F label="Type"><select className="input" value={d.type} onChange={(e) => set({ type: e.target.value })}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></F>
        <F label="Statut"><select className="input" value={d.status} onChange={(e) => set({ status: e.target.value as ProjectData['status'] })}>{['idée', 'en cours', 'en pause', 'terminé'].map((s) => <option key={s}>{s}</option>)}</select></F>
        <F label="Début"><input className="input" type="date" value={d.start ?? ''} onChange={(e) => set({ start: e.target.value || undefined })} /></F>
        <F label="Échéance"><input className="input" type="date" value={d.due ?? ''} onChange={(e) => set({ due: e.target.value || undefined })} /></F>
        <F label="Budget prévisionnel (€)"><input className="input" inputMode="decimal" value={d.budget ?? ''} onChange={(e) => set({ budget: num(e.target.value) || undefined })} /></F>
        <F label="Projet"><div className="seg">{([['common', 'Commun'], ['personal', 'Individuel']] as const).map(([v, l]) => <button type="button" key={v} className={d.scope === v ? 'is-on' : ''} onClick={() => set({ scope: v })}>{l}</button>)}</div></F>
        <F label="Priorité"><div className="seg">{(['basse', 'moyenne', 'haute'] as const).map((v) => <button type="button" key={v} className={d.priority === v ? 'is-on' : ''} onClick={() => set({ priority: d.priority === v ? undefined : v })}>{v}</button>)}</div></F>
        <F label="Responsable"><select className="input" value={d.owner ?? ''} onChange={(e) => set({ owner: e.target.value || undefined })}><option value="">—</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></F>
        {item && <F label="Créé le"><input className="input" value={fDate(item.created_at.slice(0, 10))} readOnly /></F>}
        <F label="Description" full><textarea className="input" value={d.description ?? ''} onChange={(e) => set({ description: e.target.value })} /></F>
        <F label="Notes" full><textarea className="input" value={d.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} placeholder="Idées, contacts, décisions…" /></F>
        <F label="Objectifs du projet" full><Checklist items={d.goals ?? []} onChange={(goals) => set({ goals })} placeholder="Ex. : rester sous 15 000 €" /></F>
      </>}
      {tab === 'money' && <>
        <div className="info-box">Dépensé : <strong>{eur(spent)}</strong>{d.budget ? ` sur ${eur(d.budget)}` : ''}. Pour ajouter une dépense, créez-la dans Finances et liez-la à ce projet.</div>
        {d.budget ? <Progress value={spent} max={d.budget} tone={spent > d.budget ? 'danger' : undefined} /> : null}
        <div className="list">{tx.map((t) => <div key={t.id} className="li"><div className="li__main"><strong>{t.data.description || t.data.category}</strong><small>{fDate(t.data.date)}</small></div><span className="amount">{eur(t.data.amount)}</span></div>)}</div>
      </>}
      {tab === 'files' && <>
        <div className="thumbs">{d.photos.map((p) => <Thumb key={p.path} file={p} size={110} onRemove={() => set({ photos: d.photos.filter((x) => x.path !== p.path) })} />)}</div>
        <div className="inline"><FileButton label="＋ Photos" accept="image/*" multiple folder="projects" onFiles={(fs) => set({ photos: [...d.photos, ...fs], cover: d.cover ?? fs[0] })} /></div>
        <h4 className="eyebrow">Documents liés</h4>
        {docs.length ? docs.map((x) => <div key={x.id} className="li"><Thumb file={x.data.file} size={40} /><div className="li__main"><strong>{x.data.title}</strong><small>{x.data.category}</small></div></div>) : <p className="muted">Liez des documents depuis le Bureau (devis, contrats, plans…).</p>}
      </>}
      {tab === 'h' && item && <HistoryList itemId={item.id} />}
    </Modal>
  );
}

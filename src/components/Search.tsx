import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { create } from 'zustand';
import { useData, useMe } from '../lib/data';
import { fullText, parseIntent, payables } from '../lib/search';
import { useDeadlines, expandEvents } from '../lib/deadlines';
import { eur } from '../lib/money';
import { fShort, fTime, parse, relDay, today } from '../lib/dates';
import type { EventData, TaskData, TransactionData } from '../lib/types';
import type { Item } from '../lib/data';
import { Modal } from './ui';
import { askAssistant } from './Assistant';

export const useSearch = create<{ open: boolean; setOpen: (o: boolean) => void }>((set) => ({ open: false, setOpen: (open) => set({ open }) }));

/** Recherche globale (Ctrl/⌘ + K) avec réponses directes aux questions courantes. */
export function SearchHost() {
  const { open, setOpen } = useSearch();
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(true); } };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [setOpen]);
  return <Modal open={open} onClose={() => setOpen(false)} wide title="Rechercher"><SearchBody close={() => setOpen(false)} /></Modal>;
}

function SearchBody({ close }: { close: () => void }) {
  const [q, setQ] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  const items = useData((s) => s.items);
  const me = useMe();
  const deadlines = useDeadlines(90);
  const nav = useNavigate();
  useEffect(() => { setTimeout(() => ref.current?.focus(), 200); }, []);
  const all = useMemo(() => Object.values(items), [items]);
  const intent = useMemo(() => (q.length > 3 ? parseIntent(q) : null), [q]);
  const hits = useMemo(() => fullText(all, q), [all, q]);
  const go = (route: string) => { close(); nav(route); };

  let answer: React.ReactNode = null;
  if (intent?.type === 'pay') {
    const list = payables(deadlines, intent.range);
    const late = deadlines.filter((d) => d.amount != null && d.overdue && d.source === 'Paiement');
    const total = [...list, ...late].reduce((s, d) => s + (d.amount ?? 0), 0);
    answer = <><strong className="stat__v">{eur(total)}</strong><p className="muted">à payer {intent.range.label}{late.length ? ` (dont ${late.length} en retard)` : ''}</p>
      <div className="list">{[...late, ...list].map((d) => <div key={d.id} className="li" onClick={() => go(d.route)} style={{ cursor: 'pointer' }}><div className="li__main"><strong>{d.title}</strong><small>{fShort(parse(d.date))}</small></div><span className="amount">{eur(d.amount!)}</span><span className={`tag ${d.overdue ? 'tag--danger' : ''}`}>{relDay(d.date)}</span></div>)}</div>
      {!list.length && !late.length && <p className="muted">Aucun paiement récurrent prévu sur cette période.</p>}</>;
  } else if (intent?.type === 'spent') {
    const tx = (all.filter((i) => i.kind === 'transaction') as unknown as Item<TransactionData>[]).filter((t) => t.data.type === 'expense' && t.data.date >= intent.range.from && t.data.date <= intent.range.to);
    answer = <><strong className="stat__v">{eur(tx.reduce((s, t) => s + t.data.amount, 0))}</strong><p className="muted">dépensés {intent.range.label} ({tx.length} opération{tx.length > 1 ? 's' : ''})</p></>;
  } else if (intent?.type === 'tasks') {
    const tasks = (all.filter((i) => i.kind === 'task') as unknown as Item<TaskData>[]).filter((t) => !t.data.done && (!intent.late || (t.data.due && t.data.due < today())));
    answer = <><strong className="stat__v">{tasks.length}</strong><p className="muted">tâche{tasks.length > 1 ? 's' : ''} {intent.late ? 'en retard' : 'en attente'}</p>
      <div className="list">{tasks.slice(0, 10).map((t) => <div key={t.id} className="li" onClick={() => go('/espace/quotidien')} style={{ cursor: 'pointer' }}><div className="li__main"><strong>{t.data.title}</strong><small>{t.data.assignee === me.id ? 'pour moi' : t.data.area}</small></div>{t.data.due && <span className={`tag ${t.data.due < today() ? 'tag--danger' : ''}`}>{relDay(t.data.due)}</span>}</div>)}</div></>;
  } else if (intent?.type === 'events') {
    const occ = expandEvents(all.filter((i) => i.kind === 'event') as unknown as Item<EventData>[], parse(intent.range.from), new Date(parse(intent.range.to).getTime() + 86400000));
    answer = <><strong className="stat__v">{occ.length}</strong><p className="muted">événement{occ.length > 1 ? 's' : ''} {intent.range.label}</p>
      <div className="list">{occ.map((o) => <div key={o.item.id + o.start.getTime()} className="li" onClick={() => go('/espace/calendrier')} style={{ cursor: 'pointer' }}><span className="swatch" style={{ background: o.item.data.color }} /><div className="li__main"><strong>{o.item.data.title}</strong><small>{fShort(o.start)} {o.item.data.all_day ? '' : fTime(o.start)}</small></div></div>)}</div></>;
  } else if (intent?.type === 'expiring') {
    const list = deadlines.filter((d) => d.source === 'Expiration' || d.source === 'Véhicule');
    answer = <div className="list">{list.map((d) => <div key={d.id} className="li" onClick={() => go(d.route)} style={{ cursor: 'pointer' }}><div className="li__main"><strong>{d.title}</strong></div><span className={`tag ${d.overdue ? 'tag--danger' : ''}`}>{relDay(d.date)}</span></div>)}{!list.length && <p className="muted">Rien n’expire dans les 90 jours.</p>}</div>;
  }

  return (
    <>
      <input ref={ref} className="input" style={{ gridColumn: '1 / -1' }} placeholder="Ex. : qu’est-ce que je dois payer cette semaine ? · assurance · Lisbonne" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && hits[0] && !intent) go(hits[0].route); }} />
      {answer && <section className="card panel">{answer}</section>}
      {q.length > 1 && (hits.length > 0 || !answer) && (
        <section>
          <h4 className="eyebrow" style={{ margin: '4px 0 8px' }}>{hits.length} résultat{hits.length > 1 ? 's' : ''}</h4>
          <div className="list">{hits.map((h) => (
            <div key={h.id} className="li" onClick={() => go(h.route)} style={{ cursor: 'pointer' }}>
              <span className="tag">{h.label}</span><div className="li__main"><strong>{h.title}</strong>{h.sub && <small>{h.sub}</small>}</div>
            </div>
          ))}</div>
        </section>
      )}
      {q.length > 3 && <button className="btn" onClick={() => { close(); askAssistant(q); }}>Demander à l’assistant : « {q} »</button>}
      {!q && <p className="muted">Recherche dans les événements, dépenses, documents, tâches, messages, rappels, projets, voyages et activités. Les questions comme « combien doit-on payer cette semaine ? » obtiennent une réponse directe.</p>}
    </>
  );
}

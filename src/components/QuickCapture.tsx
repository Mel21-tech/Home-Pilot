import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { db, useMe, useMembers } from '../lib/data';
import { addDays, today, ymd } from '../lib/dates';
import { EXPENSE_CATEGORIES } from '../lib/money';
import { guessRayon } from '../lib/rayons';
import type { EventData, ShoppingData, TaskData, TransactionData } from '../lib/types';
import type { NoteData } from '../modules/NotesBoard';
import { F, Modal, toast } from './ui';

/* Capture rapide : on écrit d'abord, on range ensuite.
 * Réutilise exactement les mêmes écritures (db.create) et les mêmes données que les écrans dédiés. */

export const useCapture = create<{ open: boolean; preset: Kind | null; setOpen: (v: boolean, preset?: Kind) => void }>((set) => ({ open: false, preset: null, setOpen: (open, preset) => set({ open, preset: preset ?? null }) }));

export type Kind = 'task' | 'event' | 'expense' | 'note' | 'shopping';
const KINDS: { id: Kind; label: string }[] = [
  { id: 'task', label: 'Tâche' }, { id: 'event', label: 'Événement' }, { id: 'expense', label: 'Dépense' }, { id: 'note', label: 'Note' }, { id: 'shopping', label: 'Course' },
];
const WHERE: Record<Kind, { msg: string; to: string }> = {
  task: { msg: 'Tâche ajoutée dans la Cuisine', to: '/piece/cuisine' },
  event: { msg: 'Événement ajouté au calendrier du Salon', to: '/piece/salon' },
  expense: { msg: 'Dépense ajoutée dans la Bibliothèque', to: '/piece/bibliotheque' },
  note: { msg: 'Note rangée dans la Chambre', to: '/piece/chambre' },
  shopping: { msg: 'Ajouté à la liste de courses', to: '/espace/cuisine' },
};

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Lit un texte libre : montant, date (aujourd'hui, demain, lundi…), heure (14h, 14h30, 9:15). */
export function parseCapture(text: string, now = new Date()) {
  const t = text.toLowerCase();
  const amount = t.match(/(\d+(?:[.,]\d{1,2})?)\s?(?:€|euros?\b|eur\b)/)?.[1] ?? t.match(/€\s?(\d+(?:[.,]\d{1,2})?)/)?.[1];
  const time = t.match(/\b(?:à\s)?([01]?\d|2[0-3])\s?(?:h|:)\s?([0-5]\d)?\b/);
  let date: string | undefined;
  if (/\bapr[eè]s[- ]demain\b/.test(t)) date = ymd(addDays(now, 2));
  else if (/\bdemain\b/.test(t)) date = ymd(addDays(now, 1));
  else if (/\baujourd['’]?hui\b|\bce soir\b|\bce midi\b/.test(t)) date = ymd(now);
  else {
    const d = DAYS.findIndex((x) => new RegExp(`\\b${x}\\b`).test(t));
    if (d >= 0) { const diff = (d - now.getDay() + 7) % 7 || 7; date = ymd(addDays(now, diff)); }
  }
  const hm = time ? `${time[1].padStart(2, '0')}:${time[2] ?? '00'}` : undefined;
  let kind: Kind = 'task';
  if (amount) kind = 'expense';
  else if (/^(acheter|racheter|prendre)\b|^courses?\s?:/.test(t)) kind = 'shopping';
  else if (hm) kind = 'event';
  // titre nettoyé des repères de date / montant
  const title = cap(text
    .replace(/(\d+(?:[.,]\d{1,2})?)\s?(?:€|euros?\b|eur\b)|€\s?\d+(?:[.,]\d{1,2})?/gi, '')
    .replace(/\b(?:à\s)?([01]?\d|2[0-3])\s?(?:h|:)\s?([0-5]\d)?\b/gi, '')
    .replace(/\b(apr[eè]s[- ]demain|demain|aujourd['’]?hui)\b/gi, '')
    .replace(new RegExp(`\\b(${DAYS.join('|')})\\b`, 'gi'), '')
    .replace(/^(acheter|racheter|prendre)\s+|^courses?\s?:\s*/i, '')
    .replace(/\s{2,}/g, ' ').replace(/\s+([,.;:])/g, '$1').trim().replace(/^[,.;:-]\s*|[,.;:-]$/g, ''));
  return { kind, title, amount: amount ? Number(amount.replace(',', '.')) : undefined, date, time: hm };
}

const CAT_HINTS: [RegExp, string][] = [
  [/courses|supermarch|carrefour|leclerc|lidl|auchan|intermarch|monoprix/i, 'Courses'], [/resto|restaurant|mcdo|burger|pizza|sushi|kebab/i, 'Restaurants'],
  [/essence|carburant|train|sncf|tcl|bus|uber|péage|parking/i, 'Transport'], [/netflix|spotify|abonnement|disney|prime/i, 'Abonnements'],
  [/loyer|électricité|edf|eau|internet|box|assurance/i, 'Factures'], [/pharmacie|médecin|docteur|dentiste/i, 'Santé'], [/cinéma|concert|sortie|bowling/i, 'Loisirs'],
  [/cadeau|anniv/i, 'Cadeaux'], [/ikea|leroy|castorama|bricolage/i, 'Maison'],
];
const guessCat = (s: string) => CAT_HINTS.find(([r]) => r.test(s))?.[1] ?? 'Autre';

export function QuickCaptureHost() {
  const { open, setOpen, preset } = useCapture();
  // raccourci : touche « N » (hors champ de saisie)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key.toLowerCase() !== 'n' || e.metaKey || e.ctrlKey || e.altKey || el.closest('input, textarea, select, [contenteditable="true"]') || document.querySelector('.modal-back')) return;
      e.preventDefault(); setOpen(true);
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [setOpen]);
  return open ? <Capture preset={preset} onClose={() => setOpen(false)} /> : null;
}

function Capture({ onClose, preset }: { onClose: () => void; preset: Kind | null }) {
  const me = useMe();
  const members = useMembers();
  const [text, setText] = useState('');
  const [manualKind, setManualKind] = useState<Kind | null>(preset); // type choisi à la main
  const [edits, setEdits] = useState<Partial<Record<'title' | 'date' | 'time' | 'amount' | 'cat', string>>>({});
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { setTimeout(() => ref.current?.focus(), 60); }, []);

  // le texte libre préremplit les champs ; ce qu'on corrige à la main reste prioritaire
  const parsed = useMemo(() => parseCapture(text), [text]);
  const kind = manualKind ?? parsed.kind;
  const title = edits.title ?? parsed.title;
  const date = edits.date ?? parsed.date ?? '';
  const time = edits.time ?? parsed.time ?? '';
  const amount = edits.amount ?? (parsed.amount != null ? String(parsed.amount).replace('.', ',') : '');
  const cat = edits.cat ?? guessCat(text);
  const edit = (k: keyof typeof edits) => (e: { target: { value: string } }) => setEdits((x) => ({ ...x, [k]: e.target.value }));
  const setKind = (k: Kind) => { setManualKind(k); ref.current?.focus(); };
  const amt = Number(amount.replace(',', '.'));
  const valid = kind === 'expense' ? amt > 0 && !!title.trim() : kind === 'event' ? !!title.trim() && !!date : kind === 'note' ? !!text.trim() : !!title.trim();

  const save = async () => {
    if (!valid || busy) return;
    setBusy(true);
    try {
      if (kind === 'task') await db.create<TaskData>('task', { title: title.trim(), area: 'autre', due: date || undefined, assignee: me.id, log: [] });
      else if (kind === 'event') {
        const allDay = !time;
        const start = allDay ? `${date}T00:00` : `${date}T${time}`;
        const endD = new Date(`${start}:00`); endD.setHours(endD.getHours() + (allDay ? 23 : 1), allDay ? 59 : endD.getMinutes());
        const end = `${ymd(endD)}T${String(endD.getHours()).padStart(2, '0')}:${String(endD.getMinutes()).padStart(2, '0')}`;
        await db.create<EventData>('event', { title: title.trim(), start, end, all_day: allDay, color: '#e2c497', category: 'Maison', participants: [me.id], rsvp: {}, recurrence: { freq: 'none' }, reminders: allDay ? [] : [60], attachments: [], task_ids: [] });
      } else if (kind === 'expense') {
        const participants = members.length ? members.map((m) => m.id) : [me.id];
        await db.create<TransactionData>('transaction', { type: 'expense', amount: Math.round(amt * 100) / 100, category: cat, date: date || today(), description: title.trim(), payer: me.id, scope: 'common', participants, split: participants.length > 1 ? { mode: 'equal', shares: {} } : undefined });
      } else if (kind === 'note') {
        const [first, ...rest] = text.trim().split('\n');
        await db.create<NoteData>('note', { title: first.slice(0, 80), body: rest.join('\n').trim() }, { visibility: 'private' });
      } else await db.create<ShoppingData>('shopping', { name: title.trim(), rayon: guessRayon(title), by: me.id });
      toast(WHERE[kind].msg, 'ok', { label: 'Ouvrir', to: WHERE[kind].to });
      onClose();
    } catch (e) { toast(`Pas enregistré : ${(e as Error).message}`, 'err'); setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title="Capture rapide"
      footer={<><button className="btn btn-ghost" onClick={onClose}>Annuler</button><button className="btn btn-gold" disabled={!valid || busy} onClick={save}>Ajouter</button></>}>
      <form className="capture" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <input ref={ref} className="input capture__text" value={text} onChange={(e) => setText(e.target.value)} placeholder="Ex. : Dentiste jeudi 14h · Courses 42,50 € · Acheter du lait" aria-label="Que veux-tu ajouter ?" />
        <div className="seg capture__kinds" role="radiogroup" aria-label="Type">
          {KINDS.map((k) => <button type="button" key={k.id} role="radio" aria-checked={kind === k.id} className={kind === k.id ? 'is-on' : ''} onClick={() => setKind(k.id)}>{k.label}</button>)}
        </div>
        {kind === 'task' && <div className="capture__row"><F label="Tâche"><input className="input" value={title} onChange={edit('title')} /></F><F label="Pour le (facultatif)"><input className="input" type="date" value={date} onChange={edit('date')} /></F></div>}
        {kind === 'event' && <div className="capture__row"><F label="Événement"><input className="input" value={title} onChange={edit('title')} /></F><F label="Date"><input className="input" type="date" value={date} onChange={edit('date')} /></F><F label="Heure (vide = journée)"><input className="input" type="time" value={time} onChange={edit('time')} /></F></div>}
        {kind === 'expense' && <div className="capture__row"><F label="Montant (€)"><input className="input" inputMode="decimal" value={amount} onChange={edit('amount')} placeholder="0,00" /></F><F label="Libellé"><input className="input" value={title} onChange={edit('title')} /></F><F label="Catégorie"><select className="input" value={cat} onChange={edit('cat')}>{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></F></div>}
        {kind === 'note' && <small className="muted">La première ligne devient le titre. Note privée, rangée dans la Chambre.</small>}
        {kind === 'shopping' && <div className="capture__row"><F label="Article"><input className="input" value={title} onChange={edit('title')} /></F></div>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

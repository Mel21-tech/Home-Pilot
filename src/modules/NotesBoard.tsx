import { useEffect, useMemo, useRef, useState } from 'react';
import { db, useKind, type Item } from '../lib/data';
import { run } from '../components/ui';

/** Note privée. `pinned`, `tag` et `color` sont optionnels (données existantes compatibles). */
export interface NoteData { title: string; body: string; pinned?: boolean; tag?: string }

/**
 * Notes personnelles en grand : créer, modifier (enregistrement automatique),
 * épingler, classer par étiquette, rechercher, supprimer (corbeille).
 */
export function NotesBoard() {
  const notes = useKind<NoteData>('note');
  const [q, setQ] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [draft, setDraft] = useState<NoteData>({ title: '', body: '' });
  const [saved, setSaved] = useState(true);
  const cur = notes.find((n) => n.id === sel);
  const timer = useRef<number>(0);
  const creating = useRef<Promise<string | null> | null>(null);
  const idRef = useRef<string | null>(null);
  idRef.current = sel;

  const tags = useMemo(() => [...new Set(notes.map((n) => n.data.tag).filter(Boolean) as string[])].sort(), [notes]);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return notes
      .filter((n) => (!tag || n.data.tag === tag) && (!s || `${n.data.title} ${n.data.body} ${n.data.tag ?? ''}`.toLowerCase().includes(s)))
      .sort((a, b) => (Number(!!b.data.pinned) - Number(!!a.data.pinned)) || (a.updated_at < b.updated_at ? 1 : -1));
  }, [notes, q, tag]);

  const open = (n?: Item<NoteData>) => { flush(); creating.current = null; idRef.current = n?.id ?? null; setSel(n?.id ?? null); setDraft(n?.data ?? { title: '', body: '', tag: tag ?? undefined }); setSaved(true); };
  const persist = async (d: NoteData, id: string | null) => {
    if (!d.title.trim() && !d.body.trim()) return;
    id = id ?? idRef.current;
    if (!id && creating.current) id = await creating.current; // évite les doublons pendant la création
    if (id) await db.update(id, d);
    else {
      creating.current = run(db.create('note', d, { visibility: 'private' })).then((n) => (n ? (n as Item<NoteData>).id : null));
      const nid = await creating.current; creating.current = null;
      if (nid) { idRef.current = nid; setSel(nid); }
    }
    setSaved(true);
  };
  const flush = () => { if (timer.current) { clearTimeout(timer.current); timer.current = 0; if (!saved) persist(draft, sel); } };
  const edit = (p: Partial<NoteData>) => {
    const d = { ...draft, ...p };
    setDraft(d); setSaved(false);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { timer.current = 0; persist(d, sel); }, 700);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  // première note sélectionnée par défaut
  useEffect(() => { if (!sel && list[0] && !draft.title && !draft.body) open(list[0]); }, [list.length]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="notes">
      <aside className="notes__side">
        <div className="inline" style={{ gap: 8 }}>
          <input className="input" placeholder="Rechercher une note…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher une note" />
          <button className="btn btn-gold" onClick={() => open()} aria-label="Nouvelle note">＋</button>
        </div>
        {tags.length > 0 && (
          <div className="notes__tags">
            <button className={!tag ? 'is-on' : ''} onClick={() => setTag(null)}>Toutes</button>
            {tags.map((t) => <button key={t} className={tag === t ? 'is-on' : ''} onClick={() => setTag(tag === t ? null : t)}>{t}</button>)}
          </div>
        )}
        <div className="notes__list">
          {list.map((n) => (
            <button key={n.id} className={`notes__item ${sel === n.id ? 'is-on' : ''}`} onClick={() => open(n)}>
              <strong>{n.data.pinned && <span aria-label="Épinglée">📌</span>}{n.data.title || 'Sans titre'}</strong>
              <small>{n.data.tag ? `${n.data.tag} · ` : ''}{new Date(n.updated_at).toLocaleDateString('fr-FR')} · {n.data.body.slice(0, 60) || '…'}</small>
            </button>
          ))}
          {!list.length && <p className="muted">{notes.length ? 'Aucune note ne correspond.' : 'Codes, idées, listes : visibles par vous seul.'}</p>}
        </div>
      </aside>
      <section className="notes__ed">
        <input className="input notes__title" placeholder="Titre" value={draft.title} onChange={(e) => edit({ title: e.target.value })} />
        <div className="notes__meta">
          <input className="input" style={{ maxWidth: 180, padding: '6px 10px' }} placeholder="Étiquette (ex. Idées)" list="note-tags" value={draft.tag ?? ''} onChange={(e) => edit({ tag: e.target.value || undefined })} />
          <datalist id="note-tags">{tags.map((t) => <option key={t} value={t} />)}</datalist>
          <button className={`btn btn-sm ${draft.pinned ? 'btn-gold' : ''}`} onClick={() => edit({ pinned: !draft.pinned })}>{draft.pinned ? 'Épinglée' : 'Épingler'}</button>
          <span>{saved ? (cur ? 'Enregistrée' : '') : 'Enregistrement…'}</span>
          {cur && <button className="btn btn-sm btn-ghost danger-text" style={{ marginLeft: 'auto' }} onClick={async () => { clearTimeout(timer.current); timer.current = 0; await run(db.remove(cur.id), 'Note supprimée (corbeille)'); setSel(null); setDraft({ title: '', body: '' }); setSaved(true); }}>Supprimer</button>}
        </div>
        <textarea className="input" placeholder="Écrire…" value={draft.body} onChange={(e) => edit({ body: e.target.value })} />
      </section>
    </div>
  );
}

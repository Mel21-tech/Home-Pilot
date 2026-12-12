import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { create } from 'zustand';
import { useNavigate } from 'react-router-dom';
import { db, files, useMembers, useMe, type FileRef, type HistoryEntry, type Visibility, type Member } from '../lib/data';
import { Avatar } from './Avatar';

const ease = [0.22, 1, 0.36, 1] as const;

/* ---------------- Modale ---------------- */
export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k); document.body.style.overflow = 'hidden';
    return () => { removeEventListener('keydown', k); document.body.style.overflow = ''; };
  }, [open, onClose]);
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="modal-back" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div className={`card modal ${wide ? 'modal--wide' : ''}`} role="dialog" aria-modal initial={{ opacity: 0, y: 30, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20 }} transition={{ duration: 0.35, ease }}>
            <header className="modal__head"><h3 className="display">{title}</h3><button className="icon-btn" onClick={onClose} aria-label="Fermer">✕</button></header>
            <div className="modal__body scroll-y">{children}</div>
            {footer && <footer className="modal__foot">{footer}</footer>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/* ---------------- Confirmation (actions importantes) ---------------- */
interface ConfirmReq { title: string; message?: ReactNode; confirm?: string; danger?: boolean; resolve: (v: boolean) => void }
const useConfirm = create<{ req: ConfirmReq | null }>(() => ({ req: null }));
export function confirmDialog(o: Omit<ConfirmReq, 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => useConfirm.setState({ req: { ...o, resolve } }));
}
export function ConfirmHost() {
  const req = useConfirm((s) => s.req);
  const close = (v: boolean) => { req?.resolve(v); useConfirm.setState({ req: null }); };
  return (
    <Modal open={!!req} onClose={() => close(false)} title={req?.title ?? ''}
      footer={<><button className="btn" onClick={() => close(false)}>Annuler</button><button className={`btn ${req?.danger ? 'btn-danger' : 'btn-gold'}`} onClick={() => close(true)} autoFocus>{req?.confirm ?? 'Confirmer'}</button></>}>
      <div className="muted">{req?.message}</div>
    </Modal>
  );
}

/* ---------------- Notifications éphémères ---------------- */
type ToastAction = { label: string; to: string };
const useToast = create<{ list: { id: number; text: string; kind: 'ok' | 'err'; action?: ToastAction }[] }>(() => ({ list: [] }));
export function toast(text: string, kind: 'ok' | 'err' = 'ok', action?: ToastAction) {
  const id = Date.now() + Math.random();
  useToast.setState((s) => ({ list: [...s.list, { id, text, kind, action }] }));
  setTimeout(() => useToast.setState((s) => ({ list: s.list.filter((t) => t.id !== id) })), action ? 5500 : 3600);
}
export function ToastHost() {
  const list = useToast((s) => s.list);
  return (
    <div className="toasts" aria-live="polite">
      <AnimatePresence>{list.map((t) => (
        <motion.div key={t.id} className={`toast toast--${t.kind}`} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}>{t.text}{t.action && <button className="toast__act" onClick={() => { location.hash = `#${t.action!.to}`; useToast.setState((s) => ({ list: s.list.filter((x) => x.id !== t.id) })); }}>{t.action.label}</button>}</motion.div>
      ))}</AnimatePresence>
    </div>
  );
}
/** Exécute une mutation et affiche l'erreur éventuelle. */
export async function run<T>(p: Promise<T>, ok?: string): Promise<T | undefined> {
  try { const r = await p; if (ok) toast(ok); return r; } catch (e) { toast((e as Error).message, 'err'); return undefined; }
}

/* ---------------- Mise en page de module ---------------- */
export function ModHeader({ eyebrow, title, lead, actions }: { eyebrow: string; title: string; lead?: string; actions?: ReactNode }) {
  const nav = useNavigate();
  return (
    <header className="mod-head">
      <button className="link" onClick={() => nav('/')}>← Maison</button>
      <div className="mod-head__row">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease }}>
          <span className="eyebrow">{eyebrow}</span>
          <h1 className="display">{title}</h1>
          {lead && <p className="muted">{lead}</p>}
        </motion.div>
        {actions && <div className="mod-head__actions">{actions}</div>}
      </div>
    </header>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="tabs scroll-x" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} className={value === t.id ? 'is-on' : ''} onClick={() => onChange(t.id)}>
          {t.label}{t.count ? <span className="tabs__n">{t.count}</span> : null}
          {value === t.id && <motion.span layoutId="mod-tab" className="tabs__ink" />}
        </button>
      ))}
    </div>
  );
}

export function Empty({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty__glyph" aria-hidden>◌</div>
      <strong>{title}</strong>
      {text && <p className="muted">{text}</p>}
      {action}
    </div>
  );
}

export function Progress({ value, max = 100, tone }: { value: number; max?: number; tone?: 'warn' | 'danger' | 'ok' }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return <div className={`progress ${tone ? 'progress--' + tone : ''}`}><motion.span initial={{ width: 0 }} animate={{ width: pct + '%' }} transition={{ duration: 0.9, ease }} /></div>;
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'ok' | 'danger' | 'warn' }) {
  return (
    <div className={`card stat ${tone ? 'stat--' + tone : ''}`}>
      <span className="eyebrow">{label}</span>
      <strong className="stat__v">{value}</strong>
      {hint && <small className="muted">{hint}</small>}
    </div>
  );
}

/* ---------------- Champs ---------------- */
export function F({ label, children, hint, full }: { label: string; children: ReactNode; hint?: ReactNode; full?: boolean }) {
  return <div className={`field ${full ? 'field--full' : ''}`} role="group" aria-label={label}><span className="field__l">{label}</span>{children}{hint && <small className="field__h">{hint}</small>}</div>;
}

export function MemberPicker({ value, onChange, single, label }: { value: string[]; onChange: (v: string[]) => void; single?: boolean; label?: string }) {
  const members = useMembers();
  return (
    <div className="member-pick" aria-label={label}>
      {members.map((m) => {
        const on = value.includes(m.id);
        return (
          <button type="button" key={m.id} className={on ? 'is-on' : ''} onClick={() => onChange(single ? (on ? [] : [m.id]) : on ? value.filter((x) => x !== m.id) : [...value, m.id])}>
            <Avatar user={m} size={24} /> {m.name}
          </button>
        );
      })}
    </div>
  );
}

export function VisibilityPicker({ value, shared, onChange }: { value: Visibility; shared: string[]; onChange: (v: Visibility, shared: string[]) => void }) {
  const me = useMe();
  const members = useMembers();
  const opts: [Visibility, string][] = [['household', 'Tous'], ['members', 'Certains membres'], ['private', 'Moi seul']];
  return (
    <div className="vis">
      <div className="seg">{opts.map(([v, l]) => <button type="button" key={v} className={value === v ? 'is-on' : ''} onClick={() => onChange(v, v === 'members' ? (shared.length ? shared : [me.id]) : [])}>{l}</button>)}</div>
      {value === 'members' && members.length > 1 && <MemberPicker value={shared} onChange={(s) => onChange('members', s.includes(me.id) ? s : [me.id, ...s])} />}
    </div>
  );
}

export function AvatarStack({ ids, size = 24 }: { ids: string[]; size?: number }) {
  const members = useMembers();
  const list = ids.map((id) => members.find((m) => m.id === id)).filter(Boolean) as Member[];
  return <span className="av-stack">{list.map((m) => <span key={m.id} title={m.name}><Avatar user={m} size={size} /></span>)}</span>;
}

/* ---------------- Fichiers ---------------- */
export function FileButton({ onFiles, accept, label = 'Ajouter un fichier', multiple, folder = 'files', className = 'btn' }: { onFiles: (f: FileRef[]) => void; accept?: string; label?: string; multiple?: boolean; folder?: string; className?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <label className={className} style={{ cursor: 'pointer' }} aria-busy={busy}>
      {busy ? 'Envoi…' : label}
      <input type="file" hidden accept={accept} multiple={multiple} onChange={async (e) => {
        const list = [...(e.target.files ?? [])]; e.target.value = '';
        if (!list.length) return;
        setBusy(true);
        const out: FileRef[] = [];
        for (const f of list) { const r = await run(files.upload(f, folder)); if (r) out.push(r); }
        setBusy(false);
        if (out.length) onFiles(out);
      }} />
    </label>
  );
}

export function useFileUrl(path?: string) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { let on = true; if (path) files.url(path).then((u) => on && setUrl(u)); else setUrl(null); return () => { on = false; }; }, [path]);
  return url;
}

export function Thumb({ file, size = 72, onRemove }: { file: FileRef; size?: number; onRemove?: () => void }) {
  const url = useFileUrl(file.path);
  const img = file.type.startsWith('image/');
  return (
    <span className="thumb" style={{ width: size, height: size }}>
      <a href={url ?? undefined} target="_blank" rel="noreferrer" title={file.name}>
        {img && url ? <img src={url} alt={file.name} /> : <span className="thumb__ext">{(file.name.split('.').pop() || 'doc').slice(0, 4).toUpperCase()}</span>}
      </a>
      {onRemove && <button type="button" className="thumb__x" onClick={onRemove} aria-label="Retirer">✕</button>}
    </span>
  );
}

export function Cover({ file, className }: { file?: FileRef; className?: string }) {
  const url = useFileUrl(file?.path);
  return <div className={`cover ${className ?? ''}`} style={url ? { backgroundImage: `url("${url}")` } : undefined} />;
}

/* ---------------- Historique ---------------- */
const ACTION: Record<string, string> = { created: 'a créé', updated: 'a modifié', deleted: 'a supprimé', restored: 'a restauré' };
export function HistoryList({ itemId }: { itemId: string }) {
  const [list, setList] = useState<HistoryEntry[] | null>(null);
  const members = useMembers();
  useEffect(() => { db.history(itemId).then(setList); }, [itemId]);
  if (!list) return <p className="muted">Chargement…</p>;
  if (!list.length) return <p className="muted">Aucun historique.</p>;
  return (
    <ul className="history">
      {list.map((h) => (
        <li key={h.id}><strong>{members.find((m) => m.id === h.actor)?.name ?? 'Quelqu’un'}</strong> {ACTION[h.action] ?? h.action} · <span className="muted">{new Date(h.at).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}</span></li>
      ))}
    </ul>
  );
}

/* ---------------- Liste de contrôle éditable ---------------- */
import type { CheckItem } from '../lib/model';
export type { CheckItem } from '../lib/model';
export function Checklist({ items, onChange, placeholder = 'Ajouter…' }: { items: CheckItem[]; onChange: (v: CheckItem[]) => void; placeholder?: string }) {
  const [txt, setTxt] = useState('');
  const add = () => { if (!txt.trim()) return; onChange([...items, { id: crypto.randomUUID(), label: txt.trim(), done: false }]); setTxt(''); };
  return (
    <div className="checklist">
      {items.map((c) => (
        <div key={c.id} className={`check ${c.done ? 'is-done' : ''}`}>
          <button type="button" className="check__box" aria-pressed={c.done} onClick={() => onChange(items.map((x) => (x.id === c.id ? { ...x, done: !x.done } : x)))}>{c.done ? '✓' : ''}</button>
          <span className="check__l">{c.label}</span>
          <button type="button" className="check__x" onClick={() => onChange(items.filter((x) => x.id !== c.id))} aria-label="Supprimer">✕</button>
        </div>
      ))}
      <div className="checklist__add">
        <input className="input" value={txt} placeholder={placeholder} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
        <button type="button" className="btn" onClick={add}>＋</button>
      </div>
    </div>
  );
}

/** Bouton de suppression avec confirmation (va dans la corbeille). */
export function DeleteButton({ id, label = 'cet élément', after }: { id: string; label?: string; after?: () => void }) {
  return (
    <button type="button" className="btn btn-ghost danger-text" onClick={async () => {
      if (await confirmDialog({ title: 'Supprimer ?', message: `${label[0].toUpperCase() + label.slice(1)} ira dans la corbeille (restaurable depuis Réglages).`, confirm: 'Supprimer', danger: true })) {
        await run(db.remove(id), 'Supprimé — restaurable depuis la corbeille'); after?.();
      }
    }}>Supprimer</button>
  );
}

export const uid = () => crypto.randomUUID();
export const num = (v: string) => (v === '' ? 0 : Number(v.replace(',', '.')));

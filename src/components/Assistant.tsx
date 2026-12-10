import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { LogoMark } from '../brand/Logo';
import { ask, describe, execute, useAssistant, type Action } from '../lib/assistant';
import { useNotifications } from '../lib/notifications';
import { useKind } from '../lib/data';
import type { AutomationData } from '../lib/notifyCore';
import type { RecurringData } from '../lib/types';
import { run } from './ui';

const QUICK = ['Résume ma journée', 'Fais-moi un résumé de la semaine', 'Combien doit-on payer cette semaine ?', 'Quelles tâches sont encore en attente ?', 'Propose-moi des automatisations utiles'];

/** Bulle de l'assistant — accessible depuis toutes les pages. */
export function Assistant() {
  const { open, setOpen, messages, busy, draft, configured } = useAssistant();
  const notifs = useNotifications().filter((n) => n.priority === 'high' && !n.archived && !n.done).slice(0, 4);
  const autos = useKind<AutomationData>('automation');
  const recurring = useKind<RecurringData>('recurring');
  const nav = useNavigate();
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, busy]);
  useEffect(() => { if (open) setTimeout(() => input.current?.focus(), 300); }, [open]);

  // suggestions d'automatisations sans IA (heuristiques simples)
  const suggestions: string[] = [];
  if (!autos.some((a) => a.data.type === 'weekly_recap')) suggestions.push('un récapitulatif chaque dimanche');
  if (recurring.length && !autos.some((a) => a.data.type === 'deadline_reminder')) suggestions.push('un rappel 3 jours avant chaque échéance');

  const send = (t: string) => { if (t.trim() && !busy) ask(t.trim()); };
  const act = async (m: number, a: Action, confirm: boolean) => {
    const upd = (p: Partial<Action>) => useAssistant.setState((s) => ({ messages: s.messages.map((x, i) => (i === m ? { ...x, actions: x.actions?.map((y) => (y.id === a.id ? { ...y, ...p } : y)) } : x)) }));
    if (!confirm) return upd({ status: 'cancelled' });
    try { await execute(a); upd({ status: 'done' }); } catch (e) { upd({ status: 'error', error: (e as Error).message }); }
  };

  return (
    <>
      <motion.button className="assistant-fab" onClick={() => setOpen(!open)} aria-label="Assistant Home Pilot" aria-expanded={open}
        whileHover={{ scale: 1.06 }} whileTap={{ scale: 0.95 }} initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1 }}>
        <span className="assistant-fab__ring" />
        <LogoMark size={30} glow={false} />
        {notifs.length > 0 && <span className="fab-badge">{notifs.length}</span>}
      </motion.button>
      <AnimatePresence>
        {open && (
          <motion.aside className="card assistant" initial={{ opacity: 0, y: 20, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 16 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}>
            <header>
              <div><span className="eyebrow">Assistant</span><h3 className="display" style={{ margin: '2px 0 0', fontSize: '1.5rem' }}>Pilote</h3></div>
              <div className="row-actions">
                {messages.length > 0 && <button className="btn btn-sm btn-ghost" onClick={() => useAssistant.setState({ messages: [] })}>Effacer</button>}
                <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Fermer">✕</button>
              </div>
            </header>
            <div className="assistant__body scroll-y">
              {!messages.length && <>
                {notifs.length > 0 && <div className="assistant__alerts">
                  <span className="eyebrow">À surveiller</span>
                  {notifs.map((n) => <button key={n.key} className="assistant__alert" onClick={() => { setOpen(false); nav(n.route); }}><strong>{n.title}</strong>{n.body && <small>{n.body}</small>}</button>)}
                </div>}
                {suggestions.length > 0 && <div className="info-box">💡 Je peux mettre en place {suggestions.join(' et ')}. <button className="link" onClick={() => send(`Crée ${suggestions[0]}`)}>Le faire</button></div>}
                <div className="assistant__quick">{QUICK.map((q) => <button key={q} className="chip pill" onClick={() => send(q)}>{q}</button>)}</div>
                {configured === false && <div className="warn-box">L’assistant n’est pas encore configuré : ajoutez ANTHROPIC_API_KEY dans Vercel (voir README).</div>}
              </>}
              {messages.map((m, i) => (
                <div key={i} className={`bubble bubble--${m.role}`}>
                  {m.content && <p>{m.content}</p>}
                  {m.actions?.map((a) => (
                    <div key={a.id} className={`action action--${a.status}`}>
                      <span>{describe(a)}</span>
                      {a.status === 'pending' ? <div className="row-actions"><button className="btn btn-sm btn-gold" onClick={() => act(i, a, true)}>Confirmer</button><button className="btn btn-sm" onClick={() => act(i, a, false)}>Ignorer</button></div>
                        : <small>{a.status === 'done' ? '✓ Fait' : a.status === 'cancelled' ? 'Ignoré' : `Erreur : ${a.error}`}</small>}
                    </div>
                  ))}
                </div>
              ))}
              {busy && <div className="bubble bubble--assistant"><span className="typing"><i /><i /><i /></span></div>}
              <div ref={end} />
            </div>
            <form className="assistant__input" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
              <input ref={input} className="input" placeholder="Ex. : ajoute un rendez-vous vendredi à 14 h" value={draft} onChange={(e) => useAssistant.setState({ draft: e.target.value })} />
              <button className="btn btn-gold" disabled={busy || !draft.trim()} style={{ height: 48 }} aria-label="Envoyer">→</button>
            </form>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}

export const askAssistant = (q: string) => { useAssistant.getState().setOpen(true); run(Promise.resolve(ask(q))); };

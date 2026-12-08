import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuth } from '../lib/auth';
import { usePrefs, useUserPrefs, WIDGET_META, type WidgetItem, type WidgetKind, type WidgetSize } from '../lib/prefs';

const SIZES: WidgetSize[] = ['s', 'm', 'l'];
const SIZE_LABEL: Record<WidgetSize, string> = { s: 'Petit', m: 'Moyen', l: 'Large' };

function greeting() {
  const h = new Date().getHours();
  return h < 6 ? 'Bonne nuit' : h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir';
}

function WidgetBody({ kind }: { kind: WidgetKind }) {
  const { user } = useAuth();
  if (kind === 'today') {
    const d = new Date();
    return (
      <div className="w-today">
        <p className="w-today__date">{d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h3 className="display w-today__hello">{greeting()}, <span className="gold-text">{user?.name}</span>.</h3>
        <p className="muted">Votre journée s’affichera ici dès que le calendrier, les tâches et les finances seront actifs (Phase 2). Le programme quotidien proposé par l’assistant arrivera en Phase 3.</p>
      </div>
    );
  }
  const empty: Record<Exclude<WidgetKind, 'today'>, string> = {
    events: 'Aucun événement à venir.',
    tasks: 'Aucune tâche urgente.',
    expenses: 'Aucune dépense programmée.',
    notifications: 'Vous êtes à jour.',
    goals: 'Aucun objectif défini.',
    activities: 'Aucune activité enregistrée.',
    reminders: 'Aucun rappel.',
  };
  return (
    <div className="w-empty">
      <p>{empty[kind]}</p>
      <span className="pill">Module en Phase {kind === 'notifications' ? 3 : 2}</span>
    </div>
  );
}

export function WidgetBoard() {
  const { user } = useAuth();
  const uid = user!.id;
  const { widgets } = useUserPrefs(uid);
  const setWidgets = usePrefs((s) => s.setWidgets);
  const [edit, setEdit] = useState(false);
  const [drag, setDrag] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const nav = useNavigate();

  const mutate = (fn: (w: WidgetItem[]) => WidgetItem[]) => setWidgets(uid, fn);
  const move = (id: string, dir: -1 | 1) => mutate((w) => {
    const i = w.findIndex((x) => x.id === id); const j = i + dir;
    if (j < 0 || j >= w.length) return w;
    const n = [...w]; [n[i], n[j]] = [n[j], n[i]]; return n;
  });
  const dropOn = (target: string) => {
    if (!drag || drag === target) return;
    mutate((w) => {
      const n = [...w]; const from = n.findIndex((x) => x.id === drag); const to = n.findIndex((x) => x.id === target);
      const [it] = n.splice(from, 1); n.splice(to, 0, it); return n;
    });
  };
  const visible = widgets.filter((w) => edit || !w.hidden);
  const available = (Object.keys(WIDGET_META) as WidgetKind[]);

  return (
    <section className="board">
      <div className="board__head">
        <div>
          <span className="eyebrow">Votre tableau de bord</span>
          <h2 className="display board__title">L’essentiel, en un regard</h2>
        </div>
        <div style={{ display: 'flex', gap: 8, position: 'relative' }}>
          {edit && <button className="btn" onClick={() => setAdding((v) => !v)}>＋ Ajouter</button>}
          <button className={`btn ${edit ? 'btn-gold' : ''}`} onClick={() => { setEdit((v) => !v); setAdding(false); }}>{edit ? 'Terminer' : 'Personnaliser'}</button>
          <AnimatePresence>
            {adding && (
              <motion.div className="card menu menu--add" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                {available.map((k) => (
                  <button key={k} onClick={() => { mutate((w) => [...w, { id: `w-${k}-${Date.now()}`, kind: k, size: 's' }]); setAdding(false); }}>
                    {WIDGET_META[k].title}
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <motion.div layout className={`board__grid ${edit ? 'is-edit' : ''}`}>
        <AnimatePresence>
          {visible.map((w, i) => (
            <motion.article
              layout key={w.id}
              className={`card widget widget--${w.size} ${w.hidden ? 'is-hidden' : ''} ${drag === w.id ? 'is-drag' : ''}`}
              initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-40px' }}
              exit={{ opacity: 0, scale: 0.95 }} transition={{ duration: 0.6, delay: (i % 4) * 0.06, ease: [0.22, 1, 0.36, 1] }}
              draggable={edit}
              onDragStart={() => setDrag(w.id)} onDragEnd={() => setDrag(null)}
              onDragOver={(e) => { if (edit) e.preventDefault(); }} onDrop={() => dropOn(w.id)}
              onClick={() => { if (!edit && WIDGET_META[w.kind].route !== '/') nav(WIDGET_META[w.kind].route); }}
              style={{ cursor: edit ? 'grab' : WIDGET_META[w.kind].route !== '/' ? 'pointer' : 'default' }}
            >
              <header className="widget__head">
                <span className="eyebrow">{WIDGET_META[w.kind].title}</span>
                {!edit && WIDGET_META[w.kind].route !== '/' && <span className="widget__go">→</span>}
              </header>
              <WidgetBody kind={w.kind} />
              {edit && (
                <div className="widget__tools" onClick={(e) => e.stopPropagation()}>
                  <button title="Avant" onClick={() => move(w.id, -1)}>←</button>
                  <button title="Après" onClick={() => move(w.id, 1)}>→</button>
                  <button title="Taille" onClick={() => mutate((ws) => ws.map((x) => x.id === w.id ? { ...x, size: SIZES[(SIZES.indexOf(x.size) + 1) % 3] } : x))}>{SIZE_LABEL[w.size]}</button>
                  <button title={w.hidden ? 'Afficher' : 'Masquer'} onClick={() => mutate((ws) => ws.map((x) => x.id === w.id ? { ...x, hidden: !x.hidden } : x))}>{w.hidden ? 'Afficher' : 'Masquer'}</button>
                  <button title="Supprimer" className="danger" onClick={() => mutate((ws) => ws.filter((x) => x.id !== w.id))}>✕</button>
                </div>
              )}
            </motion.article>
          ))}
        </AnimatePresence>
      </motion.div>
      {edit && <p className="muted" style={{ marginTop: 12 }}>Glissez-déposez les cartes (ordinateur) ou utilisez les flèches (mobile). Votre disposition n’affecte pas celle des autres membres.</p>}
    </section>
  );
}

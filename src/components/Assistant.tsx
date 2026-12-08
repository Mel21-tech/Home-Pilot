import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { LogoMark } from '../brand/Logo';

/**
 * Bulle de l'assistant — présente sur toutes les pages.
 * Phase 1 : interface uniquement, volontairement NON simulée (pas de fausses réponses).
 * Phase 3 : branchement sur la fonction serveur `supabase/functions/assistant`
 * (la clé API du modèle reste côté serveur, jamais dans le frontend).
 */
export function Assistant() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <motion.button
        className="assistant-fab" onClick={() => setOpen((v) => !v)} aria-label="Assistant Home Pilot"
        whileHover={{ scale: 1.06 }} whileTap={{ scale: 0.95 }}
        initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1 }}
      >
        <span className="assistant-fab__ring" />
        <LogoMark size={30} glow={false} />
      </motion.button>
      <AnimatePresence>
        {open && (
          <motion.aside className="card assistant" initial={{ opacity: 0, y: 20, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 16 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}>
            <header>
              <div>
                <span className="eyebrow">Assistant</span>
                <h3 className="display" style={{ margin: '2px 0 0', fontSize: '1.5rem' }}>Pilote</h3>
              </div>
              <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Fermer">✕</button>
            </header>
            <div className="assistant__body">
              <div className="assistant__notice">
                <span className="pill"><i className="dot dot--warn" />Non connecté — Phase 3</span>
                <p>L’assistant comprendra vos demandes en langage naturel et agira sur vos données, avec confirmation avant toute action importante.</p>
                <ul>
                  <li>« Ajoute un rendez-vous vendredi à 14 h. »</li>
                  <li>« Combien doit-on payer cette semaine ? »</li>
                  <li>« Quelles tâches sont encore en attente ? »</li>
                </ul>
                <p className="muted">Aucune réponse n’est simulée : il sera relié à un vrai modèle d’IA via une fonction serveur sécurisée.</p>
              </div>
            </div>
            <form className="assistant__input" onSubmit={(e) => e.preventDefault()}>
              <input className="input" placeholder="Disponible en Phase 3…" disabled />
              <button className="btn btn-gold" disabled style={{ height: 48 }}>→</button>
            </form>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}

import { useEffect, useState } from 'react';
import { useData, useMembers, memberName } from '../lib/data';
import { useAuth } from '../lib/auth';
import { Modal, run, toast } from './ui';

/** Indicateur de connexion / synchronisation dans la barre du haut. */
export function SyncBadge() {
  const { offline, pending, conflicts, sync } = useData();
  const [open, setOpen] = useState(false);
  if (!offline && !pending && !conflicts.length) return null;
  return (
    <>
      <button className={`sync-badge ${conflicts.length ? 'is-conflict' : offline ? 'is-off' : ''}`} onClick={() => (conflicts.length ? setOpen(true) : sync())} title="État de la synchronisation">
        <i />{conflicts.length ? `${conflicts.length} conflit${conflicts.length > 1 ? 's' : ''}` : offline ? `Hors connexion${pending ? ` · ${pending} en attente` : ''}` : `Synchronisation… (${pending})`}
      </button>
      {open && <Conflicts onClose={() => setOpen(false)} />}
    </>
  );
}

/** Résolution manuelle des conflits de modification. */
function Conflicts({ onClose }: { onClose: () => void }) {
  const { conflicts, resolveConflict } = useData();
  const members = useMembers();
  useEffect(() => { if (!conflicts.length) onClose(); }, [conflicts.length, onClose]);
  return (
    <Modal open onClose={onClose} wide title="Modifications en conflit">
      <div className="info-box">Ces éléments ont été modifiés hors connexion sur cet appareil <strong>et</strong> par ailleurs entre-temps. Choisissez la version à garder.</div>
      {conflicts.map((c) => {
        const keys = [...new Set([...Object.keys(c.local), ...Object.keys(c.server.data)])].filter((k) => JSON.stringify(c.local[k]) !== JSON.stringify((c.server.data as Record<string, unknown>)[k]));
        return (
          <section key={c.id} className="card panel">
            <h3 className="display" style={{ fontSize: '1.4rem' }}>{c.title}</h3>
            <div className="conflict-grid">
              <strong>Champ</strong><strong>Ma version</strong><strong>Autre version ({memberName(members, c.server.owner_id)} · {new Date(c.server.updated_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })})</strong>
              {keys.map((k) => <div key={k} style={{ display: 'contents' }}><span className="muted">{k}</span><code>{short(c.local[k])}</code><code>{short((c.server.data as Record<string, unknown>)[k])}</code></div>)}
            </div>
            <div className="row-actions" style={{ marginTop: 12 }}>
              <button className="btn btn-gold" onClick={() => run(resolveConflict(c, 'mine'), 'Votre version a été gardée')}>Garder ma version</button>
              <button className="btn" onClick={() => run(resolveConflict(c, 'theirs'), 'L’autre version a été gardée')}>Garder l’autre version</button>
            </div>
          </section>
        );
      })}
    </Modal>
  );
}
const short = (v: unknown) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s == null ? '—' : s.length > 120 ? s.slice(0, 120) + '…' : s; };

/** Écran « nouveau mot de passe » après un clic sur le lien de récupération. */
export function RecoveryModal() {
  const { recovery, changePassword } = useAuth();
  const [pw, setPw] = useState('');
  return (
    <Modal open={recovery} onClose={() => useAuth.setState({ recovery: false })} title="Nouveau mot de passe"
      footer={<button className="btn btn-gold" onClick={async () => { const ok = await run(changePassword(pw), 'Mot de passe modifié'); if (ok !== undefined) setPw(''); }}>Enregistrer</button>}>
      <div className="field field--full"><span className="field__l">Choisissez un nouveau mot de passe (8 caractères minimum)</span><input className="input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
    </Modal>
  );
}

/** Rappelle discrètement le passage hors connexion. */
export function useOnlineToasts() {
  useEffect(() => {
    const off = () => toast('Hors connexion : vos modifications seront synchronisées au retour du réseau.');
    const on = () => toast('Connexion rétablie — synchronisation…');
    addEventListener('offline', off); addEventListener('online', on);
    return () => { removeEventListener('offline', off); removeEventListener('online', on); };
  }, []);
}

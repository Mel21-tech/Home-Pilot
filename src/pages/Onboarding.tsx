import { useState } from 'react';
import { motion } from 'framer-motion';
import { useData } from '../lib/data';
import { useAuth } from '../lib/auth';
import { LogoMark } from '../brand/Logo';

/** Première connexion : créer la maison commune ou la rejoindre avec un code. */
export default function Onboarding() {
  const { createHousehold, joinHousehold } = useData();
  const { user, signOut } = useAuth();
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [name, setName] = useState('Notre maison');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true); setErr('');
    try { if (mode === 'create') await createHousehold(name); else await joinHousehold(code); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="onboard">
      <motion.div className="card onboard__card" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}>
        <LogoMark size={64} animate />
        <div><span className="eyebrow">Bienvenue {user?.name}</span><h1 className="display" style={{ margin: '6px 0 0', fontSize: '2.4rem' }}>Votre maison</h1></div>
        <div className="seg"><button className={mode === 'create' ? 'is-on' : ''} onClick={() => setMode('create')}>Créer la maison</button><button className={mode === 'join' ? 'is-on' : ''} onClick={() => setMode('join')}>J’ai un code</button></div>
        {mode === 'create' ? (
          <><div className="field"><label>Nom de la maison</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
            <p className="muted" style={{ margin: 0 }}>Vous recevrez un code à 6 caractères à partager avec votre partenaire.</p></>
        ) : (
          <div className="field"><label>Code d’invitation</label><input className="input" value={code} maxLength={6} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Ex. : 7F3A9C" style={{ letterSpacing: '0.3em', textTransform: 'uppercase' }} /></div>
        )}
        {err && <p className="login__msg err">{err}</p>}
        <button className="btn btn-gold" disabled={busy || (mode === 'join' && code.length < 6)} onClick={go}>{busy ? 'Un instant…' : mode === 'create' ? 'Créer et entrer' : 'Rejoindre la maison'}</button>
        <button className="link" onClick={() => signOut()}>Se déconnecter</button>
      </motion.div>
    </div>
  );
}

export function DataError({ message }: { message?: string }) {
  const load = useData((s) => s.load);
  const missing = /items|household_members|function|relation|schema cache/i.test(message ?? '');
  return (
    <div className="onboard">
      <div className="card onboard__card">
        <h2 className="display" style={{ margin: 0 }}>Connexion aux données impossible</h2>
        {missing && <p className="muted">La base n’est peut-être pas à jour : exécutez <strong>supabase/migrations/002_phase2.sql</strong> dans Supabase (SQL Editor → Run), puis réessayez.</p>}
        <p className="info-box" style={{ margin: 0 }}>Détail technique : {message || 'inconnu'}</p>
        <button className="btn btn-gold" onClick={() => load()}>Réessayer</button>
      </div>
    </div>
  );
}

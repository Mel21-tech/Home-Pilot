import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { LogoMark, Wordmark } from '../brand/Logo';
import { useAuth } from '../lib/auth';

type Tab = 'login' | 'signup' | 'forgot';

async function resizeImage(file: File, max = 256): Promise<string> {
  const img = await createImageBitmap(file);
  const s = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}

export default function Login() {
  const { signIn, signUp, resetPassword, mode } = useAuth();
  const [tab, setTab] = useState<Tab>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      if (tab === 'login') await signIn(email, password);
      else if (tab === 'signup') await signUp({ email, password, name: name.trim() || email.split('@')[0], avatar });
      else setMsg({ ok: true, text: await resetPassword(email) });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally { setBusy(false); }
  };

  const ease = [0.22, 1, 0.36, 1] as const;

  return (
    <div className="login">
      {/* 1. Apparition du fond */}
      <motion.div className="login__bg" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1.2 }}>
        <div className="orb orb--a" /><div className="orb orb--b" /><div className="orb orb--c" />
        <div className="login__grid" />
        <div className="grain" />
      </motion.div>

      <div className="login__inner">
        {/* 2. Logo progressif + 3. lueur dorée */}
        <motion.div className="login__brand" initial={{ y: 40 }} animate={{ y: 0 }} transition={{ delay: 2.2, duration: 1.2, ease }}>
          <motion.div className="login__glow" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: [0, 1, 0.55], scale: [0.6, 1.15, 1] }} transition={{ delay: 1.4, duration: 2, ease }} />
          <LogoMark size={128} animate />
          <motion.div initial={{ opacity: 0, y: 10, filter: 'blur(8px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} transition={{ delay: 1.6, duration: 1, ease }}>
            <Wordmark size={2.2} />
          </motion.div>
          <motion.p className="login__tagline" initial={{ opacity: 0, letterSpacing: '0.6em' }} animate={{ opacity: 1, letterSpacing: '0.38em' }} transition={{ delay: 2.0, duration: 1.4, ease }}>
            CONNECTEZ · CONTRÔLEZ · SIMPLIFIEZ
          </motion.p>
        </motion.div>

        {/* 4. Transition vers le formulaire */}
        <motion.form className="card login__card" onSubmit={submit} initial={{ opacity: 0, y: 30, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: 2.6, duration: 1, ease }}>
          <div className="login__tabs" role="tablist">
            {(['login', 'signup'] as const).map((t) => (
              <button type="button" key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'is-on' : ''} onClick={() => { setTab(t); setMsg(null); }}>
                {t === 'login' ? 'Connexion' : 'Créer un compte'}
                {tab === t && <motion.span layoutId="tab-ink" className="login__ink" />}
              </button>
            ))}
          </div>

          <AnimatePresence mode="wait">
            <motion.div key={tab} className="login__fields" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.35, ease }}>
              {tab === 'forgot' && <p className="login__hint">Saisissez votre e-mail : vous recevrez un lien sécurisé pour choisir un nouveau mot de passe.</p>}
              {tab === 'signup' && (
                <div className="login__row">
                  <label className="avatar-pick" title="Photo de profil (facultative)">
                    {avatar ? <img src={avatar} alt="" /> : <span>＋<small>Photo</small></span>}
                    <input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) setAvatar(await resizeImage(f)); }} />
                  </label>
                  <div className="field" style={{ flex: 1 }}>
                    <label htmlFor="name">Nom ou pseudonyme</label>
                    <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" required />
                  </div>
                </div>
              )}
              <div className="field">
                <label htmlFor="email">Adresse e-mail</label>
                <input id="email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
              </div>
              {tab !== 'forgot' && (
                <div className="field">
                  <label htmlFor="pw">Mot de passe</label>
                  <input id="pw" className="input" type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={tab === 'login' ? 'current-password' : 'new-password'} required />
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          {msg && <p className={`login__msg ${msg.ok ? 'ok' : 'err'}`} role="alert">{msg.text}</p>}

          <button className="btn btn-gold" disabled={busy} style={{ width: '100%' }}>
            {busy ? 'Un instant…' : tab === 'login' ? 'Entrer dans la maison' : tab === 'signup' ? 'Créer mon compte' : 'Envoyer le lien'}
          </button>

          <div className="login__foot">
            {tab === 'login' ? (
              <button type="button" className="link" onClick={() => { setTab('forgot'); setMsg(null); }}>Mot de passe oublié ?</button>
            ) : tab === 'forgot' ? (
              <button type="button" className="link" onClick={() => setTab('login')}>← Retour à la connexion</button>
            ) : <span />}
            <span className="pill" title={mode === 'local' ? 'Comptes stockés uniquement dans ce navigateur. Configurez Supabase pour la synchronisation.' : 'Authentification Supabase'}>
              <i className={`dot ${mode === 'local' ? 'dot--warn' : 'dot--ok'}`} />{mode === 'local' ? 'Mode local (test)' : 'Connecté au serveur'}
            </span>
          </div>
        </motion.form>
      </div>
    </div>
  );
}

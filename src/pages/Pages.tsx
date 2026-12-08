import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ZONES, zoneByRoute } from '../config/zones';
import { useAuth } from '../lib/auth';
import { usePrefs, useUserPrefs, WIDGET_META } from '../lib/prefs';
import { Avatar } from '../components/Avatar';
import { useRef } from 'react';

const ease = [0.22, 1, 0.36, 1] as const;

/** Page d'un espace : présente le module et ses fonctionnalités (développées en Phase 2). */
export function ModulePage() {
  const { slug = '' } = useParams();
  const z = zoneByRoute(slug);
  const nav = useNavigate();
  if (!z) return <Missing />;
  return (
    <div className="page">
      <button className="link" onClick={() => nav('/')}>← Retour à la maison</button>
      <motion.header className="page__hero" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease }}>
        <span className="eyebrow">{z.label}</span>
        <h1 className="display">{z.module}</h1>
        <p className="muted page__lead">{z.tagline}</p>
      </motion.header>
      <div className="card notice">
        <span className="pill"><i className="dot dot--warn" />Phase {z.phase}</span>
        <p>Cet espace est relié à la maison et à la navigation. Ses fonctionnalités sont développées en Phase {z.phase} avec une vraie base de données — rien n’est simulé ici.</p>
      </div>
      <h2 className="eyebrow" style={{ margin: '36px 0 14px' }}>Fonctionnalités prévues</h2>
      <div className="feature-grid">
        {z.features.map((f, i) => (
          <motion.div key={f} className="card feature" initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.05, duration: 0.6, ease }}>
            <span className="feature__n">{String(i + 1).padStart(2, '0')}</span>
            <span>{f}</span>
          </motion.div>
        ))}
      </div>
      <h2 className="eyebrow" style={{ margin: '40px 0 14px' }}>Autres espaces</h2>
      <div className="chips">
        {ZONES.filter((o) => o.id !== z.id).map((o) => <Link key={o.id} to={o.route} className="pill chip">{o.label} · {o.module}</Link>)}
      </div>
    </div>
  );
}

/** Tableau de bord classique, sans la maison 3D. */
export function Classic() {
  const { user } = useAuth();
  const { widgets } = useUserPrefs(user?.id);
  return (
    <div className="page">
      <header className="page__hero">
        <span className="eyebrow">Vue classique</span>
        <h1 className="display">Accès rapide</h1>
        <p className="muted page__lead">Toutes les informations, sans passer par la maison.</p>
      </header>
      <div className="classic">
        <div className="card classic__list">
          {ZONES.map((z) => (
            <Link key={z.id} to={z.route} className="classic__row">
              <div><strong>{z.module}</strong><small>{z.label}</small></div>
              <span className="pill">Phase {z.phase}</span>
            </Link>
          ))}
          <Link to="/finances" className="classic__row"><div><strong>Finances</strong><small>Budget, dépenses, épargne</small></div><span className="pill">Phase 2</span></Link>
          <Link to="/notifications" className="classic__row"><div><strong>Notifications</strong><small>Centre de notifications</small></div><span className="pill">Phase 3</span></Link>
        </div>
        <div className="classic__widgets">
          {widgets.filter((w) => !w.hidden).map((w) => (
            <div key={w.id} className="card classic__w"><span className="eyebrow">{WIDGET_META[w.kind].title}</span><p className="muted">Aucune donnée pour l’instant.</p></div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function SimpleModule({ title, eyebrow, phase, features }: { title: string; eyebrow: string; phase: number; features: string[] }) {
  return (
    <div className="page">
      <header className="page__hero"><span className="eyebrow">{eyebrow}</span><h1 className="display">{title}</h1></header>
      <div className="card notice"><span className="pill"><i className="dot dot--warn" />Phase {phase}</span><p>Module prévu en Phase {phase}. Aucune donnée fictive n’est affichée.</p></div>
      <div className="feature-grid" style={{ marginTop: 24 }}>
        {features.map((f, i) => <div key={f} className="card feature"><span className="feature__n">{String(i + 1).padStart(2, '0')}</span><span>{f}</span></div>)}
      </div>
    </div>
  );
}

const COLORS = ['#e2c497', '#8fb8ff', '#c9a0dc', '#8fc9a7', '#e8a07a', '#f0f0f0'];

/** Profil + personnalisation (fonctionnel, persistant par utilisateur). */
export function Settings() {
  const { user, updateProfile, mode } = useAuth();
  const prefs = useUserPrefs(user?.id);
  const update = usePrefs((s) => s.update);
  const file = useRef<HTMLInputElement>(null);
  if (!user) return null;
  const set = (p: Parameters<typeof update>[1]) => update(user.id, p);

  return (
    <div className="page">
      <header className="page__hero"><span className="eyebrow">Réglages</span><h1 className="display">Profil & personnalisation</h1></header>
      <div className="settings">
        <section className="card settings__block">
          <h3 className="eyebrow">Profil</h3>
          <div style={{ display: 'flex', gap: 18, alignItems: 'center' }}>
            <button className="avatar-btn" onClick={() => file.current?.click()} title="Changer la photo"><Avatar user={user} size={72} /></button>
            <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return;
              const img = await createImageBitmap(f); const s = Math.min(1, 256 / Math.max(img.width, img.height));
              const c = document.createElement('canvas'); c.width = img.width * s; c.height = img.height * s;
              c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); updateProfile({ avatar: c.toDataURL('image/jpeg', 0.85) });
            }} />
            <div className="field" style={{ flex: 1 }}>
              <label>Nom</label>
              <input className="input" defaultValue={user.name} onBlur={(e) => e.target.value.trim() && updateProfile({ name: e.target.value.trim() })} />
            </div>
          </div>
          <div className="field"><label>Statut</label>
            <select className="input" value={user.status} onChange={(e) => updateProfile({ status: e.target.value })}>
              {['Disponible', 'Occupé', 'En déplacement', 'Ne pas déranger', 'En vacances'].map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div className="field"><label>Couleur personnelle</label>
            <div className="swatches">{COLORS.map((c) => <button key={c} aria-label={c} className={user.color === c ? 'is-on' : ''} style={{ background: c }} onClick={() => updateProfile({ color: c })} />)}</div>
          </div>
          <p className="muted" style={{ fontSize: '0.8rem' }}>{mode === 'local' ? 'Mode local : profil enregistré dans ce navigateur uniquement.' : 'Profil synchronisé.'}</p>
        </section>

        <section className="card settings__block">
          <h3 className="eyebrow">Affichage</h3>
          <Seg label="Thème" value={prefs.theme} options={[['dark', 'Sombre'], ['light', 'Clair']]} onChange={(v) => set({ theme: v as 'dark' | 'light' })} />
          <Seg label="Animations" value={prefs.motion} options={[['full', 'Complètes'], ['reduced', 'Réduites'], ['off', 'Désactivées']]} onChange={(v) => set({ motion: v as 'full' })} />
          <Seg label="Qualité 3D" value={prefs.quality} options={[['auto', 'Auto'], ['high', 'Haute'], ['low', 'Économie']]} onChange={(v) => set({ quality: v as 'auto' })} />
          <div className="field"><label>Taille du texte — {Math.round(prefs.textScale * 100)} %</label>
            <input type="range" min={0.85} max={1.3} step={0.05} value={prefs.textScale} onChange={(e) => set({ textScale: Number(e.target.value) })} />
          </div>
          <p className="muted" style={{ fontSize: '0.8rem' }}>Palettes, fonds d’écran, icônes et profils d’affichage : Phase 2.</p>
        </section>
      </div>
    </div>
  );
}

function Seg({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div className="field"><label>{label}</label>
      <div className="seg">{options.map(([v, l]) => <button key={v} className={value === v ? 'is-on' : ''} onClick={() => onChange(v)}>{l}</button>)}</div>
    </div>
  );
}

export function Missing() {
  return <div className="page"><h1 className="display">Page introuvable</h1><Link to="/">Retour à la maison</Link></div>;
}

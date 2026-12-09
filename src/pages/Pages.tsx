import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ZONES } from '../config/zones';
import { useAuth } from '../lib/auth';
import { db, useData, useMembers, memberName, type Item } from '../lib/data';
import { usePrefs, useUserPrefs, WIDGET_META } from '../lib/prefs';
import { Avatar } from '../components/Avatar';
import { WidgetContent } from '../components/WidgetContent';
import { confirmDialog, Empty, Modal, run, toast } from '../components/ui';
import { supabase } from '../lib/supabase';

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
              <div><strong>{z.module}</strong><small>{z.label}</small></div><span className="widget__go">→</span>
            </Link>
          ))}
          <Link to="/finances" className="classic__row"><div><strong>Finances</strong><small>Budget, dépenses, épargne</small></div><span className="widget__go">→</span></Link>
          <Link to="/projets" className="classic__row"><div><strong>Projets</strong><small>Projets à long terme</small></div><span className="widget__go">→</span></Link>
          <Link to="/notifications" className="classic__row"><div><strong>Notifications</strong><small>Centre de notifications</small></div><span className="pill">Phase 3</span></Link>
        </div>
        <div className="classic__widgets">
          {widgets.filter((w) => !w.hidden).map((w) => (
            <div key={w.id} className="card classic__w"><span className="eyebrow">{WIDGET_META[w.kind].title}</span><WidgetContent kind={w.kind} /></div>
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

/** Profil, maison partagée, personnalisation (persistant par utilisateur). */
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

        <HouseholdBlock />

        <section className="card settings__block">
          <h3 className="eyebrow">Affichage</h3>
          <Seg label="Thème" value={prefs.theme} options={[['dark', 'Sombre'], ['light', 'Clair']]} onChange={(v) => set({ theme: v as 'dark' | 'light' })} />
          <Seg label="Animations" value={prefs.motion} options={[['full', 'Complètes'], ['reduced', 'Réduites'], ['off', 'Désactivées']]} onChange={(v) => set({ motion: v as 'full' })} />
          <Seg label="Qualité 3D" value={prefs.quality} options={[['auto', 'Auto'], ['high', 'Haute'], ['low', 'Économie']]} onChange={(v) => set({ quality: v as 'auto' })} />
          <Seg label="Lumière de la maison" value={prefs.ambiance} options={[['auto', 'Heure réelle'], ['day', 'Jour'], ['golden', 'Heure dorée'], ['night', 'Nuit']]} onChange={(v) => set({ ambiance: v as 'auto' })} />
          <div className="field"><label>Taille du texte — {Math.round(prefs.textScale * 100)} %</label>
            <input type="range" min={0.85} max={1.3} step={0.05} value={prefs.textScale} onChange={(e) => set({ textScale: Number(e.target.value) })} />
          </div>
        </section>

        <BackupsBlock />
        <SecurityBlock />

        <section className="card settings__block">
          <h3 className="eyebrow">Données</h3>
          <p className="muted" style={{ margin: 0 }}>Tout ce que vous supprimez part d’abord dans la corbeille et peut être restauré.</p>
          <Link className="btn" to="/corbeille">Ouvrir la corbeille</Link>
        </section>
      </div>
    </div>
  );
}

function HouseholdBlock() {
  const { household, renameHousehold, regenerateCode } = useData();
  const { mode } = useAuth();
  const members = useMembers();
  if (!household) return null;
  return (
    <section className="card settings__block">
      <h3 className="eyebrow">Maison partagée</h3>
      <div className="field"><label>Nom</label><input className="input" defaultValue={household.name} disabled={mode === 'local'} onBlur={(e) => e.target.value.trim() && e.target.value !== household.name && run(renameHousehold(e.target.value.trim()), 'Nom enregistré')} /></div>
      {mode === 'local' ? <p className="muted" style={{ margin: 0 }}>Le partage nécessite Supabase (mode local actif).</p> : <>
        <div className="field"><label>Code d’invitation</label>
          <div className="inline"><span className="code">{household.invite_code}</span>
            <button className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(household.invite_code).then(() => toast('Code copié'), () => toast('Copie impossible', 'err'))}>Copier</button>
            <button className="btn btn-sm" onClick={async () => { if (await confirmDialog({ title: 'Changer le code ?', message: 'L’ancien code ne fonctionnera plus. Les membres actuels restent dans la maison.', confirm: 'Changer' })) run(regenerateCode(), 'Nouveau code généré'); }}>Nouveau code</button>
          </div>
          <small className="muted">Votre partenaire crée son compte, choisit « J’ai un code » et saisit ce code.</small>
        </div>
      </>}
      <div className="field"><label>Membres ({members.length})</label>
        <div className="list">{members.map((m) => <div key={m.id} className="li"><Avatar user={m} size={32} /><div className="li__main"><strong>{m.name}</strong><small>{m.role === 'owner' ? 'Créateur' : 'Membre'} · {m.status}</small></div></div>)}</div>
      </div>
    </section>
  );
}

const KIND_LABEL: Record<string, string> = { event: 'Événement', task: 'Tâche', transaction: 'Opération', recurring: 'Paiement récurrent', budget: 'Budget', saving: 'Épargne', document: 'Document', folder: 'Dossier', procedure: 'Démarche', vehicle: 'Véhicule', vehicle_event: 'Intervention', activity: 'Activité', session: 'Séance', trip: 'Voyage', project: 'Projet', goal: 'Objectif', habit: 'Habitude', reminder: 'Rappel', shopping: 'Course', stock: 'Stock', note: 'Note', comment: 'Commentaire', availability: 'Indisponibilité' };
const titleOf = (i: Item) => { const d = i.data as Record<string, unknown>; return String(d.title ?? d.name ?? d.label ?? d.destination ?? d.description ?? d.category ?? d.body ?? '—'); };

/** Corbeille : protection contre les suppressions accidentelles. */
export function Trash() {
  const [list, setList] = useState<Item[] | null>(null);
  const members = useMembers();
  const reload = () => db.trash().then(setList);
  useEffect(() => { reload(); }, []);
  return (
    <div className="page">
      <header className="page__hero"><span className="eyebrow">Réglages</span><h1 className="display">Corbeille</h1><p className="muted page__lead">Restaurez un élément supprimé par erreur.</p></header>
      <section className="card panel">
        {!list ? <p className="muted">Chargement…</p> : list.length ? <div className="list">{list.map((i) => (
          <div key={i.id} className="li">
            <div className="li__main"><strong>{titleOf(i)}</strong><small>{KIND_LABEL[i.kind] ?? i.kind} · supprimé le {new Date(i.deleted_at!).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })} · créé par {memberName(members, i.owner_id)}</small></div>
            <div className="li__side">
              <button className="btn btn-sm" onClick={async () => { await run(db.restore(i), 'Restauré'); reload(); }}>Restaurer</button>
              <button className="btn btn-sm btn-ghost danger-text" onClick={async () => { if (await confirmDialog({ title: 'Supprimer définitivement ?', message: 'Cette action est irréversible.', confirm: 'Supprimer', danger: true })) { await run(db.purge(i)); reload(); } }}>Définitivement</button>
            </div>
          </div>
        ))}</div> : <Empty title="La corbeille est vide" />}
      </section>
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

/* ---------------- Sauvegardes ---------------- */
interface Backup { id: number; created_at: string; kind: 'auto' | 'manual'; item_count: number }
function BackupsBlock() {
  const { household, load } = useData();
  const [list, setList] = useState<Backup[] | null>(null);
  const [open, setOpen] = useState<Backup | null>(null);
  const refresh = () => { if (supabase && household) supabase.rpc('list_backups', { p_household: household.id }).then(({ data, error }) => setList(error ? [] : (data as Backup[]))); };
  useEffect(refresh, [household?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!supabase) return <section className="card settings__block"><h3 className="eyebrow">Sauvegardes</h3><p className="muted" style={{ margin: 0 }}>Les sauvegardes automatiques nécessitent Supabase (mode local actif).</p></section>;
  const full = async (b: Backup) => {
    if (!(await confirmDialog({ title: 'Restaurer toute la maison ?', message: `Les données reviendront à leur état du ${new Date(b.created_at).toLocaleString('fr-FR')}. L’état actuel est sauvegardé juste avant, et les éléments créés depuis partent dans la corbeille.`, confirm: 'Restaurer', danger: true }))) return;
    const { error } = await supabase!.rpc('restore_full', { p_backup: b.id });
    if (error) toast(error.message, 'err'); else { toast('Restauration effectuée'); await load(); refresh(); }
  };
  return (
    <section className="card settings__block">
      <h3 className="eyebrow">Sauvegardes</h3>
      <p className="muted" style={{ margin: 0 }}>Une sauvegarde automatique est faite chaque nuit (conservée 30 jours).</p>
      <button className="btn" onClick={async () => { const { error } = await supabase!.rpc('backup_now', { p_household: household!.id }); if (error) toast(error.message, 'err'); else { toast('Sauvegarde créée'); refresh(); } }}>Sauvegarder maintenant</button>
      {list === null ? <p className="muted">Chargement…</p> : list.length ? <div className="list">{list.slice(0, 12).map((b) => (
        <div key={b.id} className="li"><div className="li__main"><strong>{new Date(b.created_at).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}</strong><small>{b.kind === 'auto' ? 'Automatique' : 'Manuelle'} · {b.item_count} éléments</small></div>
          <div className="li__side"><button className="btn btn-sm" onClick={() => setOpen(b)}>Parcourir</button><button className="btn btn-sm btn-ghost danger-text" onClick={() => full(b)}>Tout restaurer</button></div></div>
      ))}</div> : <p className="muted" style={{ margin: 0 }}>Aucune sauvegarde pour l’instant{list ? '' : ''}. Si la liste reste vide après une nuit, vérifiez que le script 003 a bien été exécuté (pg_cron).</p>}
      {open && <BackupBrowser backup={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

function BackupBrowser({ backup, onClose }: { backup: Backup; onClose: () => void }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [q, setQ] = useState('');
  const live = useData((s) => s.items);
  useEffect(() => { supabase!.rpc('backup_items', { p_backup: backup.id }).then(({ data }) => setItems((data as Item[]) ?? [])); }, [backup.id]);
  const list = (items ?? []).filter((i) => KIND_LABEL[i.kind] && (!q || titleOf(i).toLowerCase().includes(q.toLowerCase())));
  return (
    <Modal open onClose={onClose} wide title={`Sauvegarde du ${new Date(backup.created_at).toLocaleDateString('fr-FR')}`}>
      <input className="input" placeholder="Rechercher un élément…" value={q} onChange={(e) => setQ(e.target.value)} style={{ gridColumn: '1 / -1' }} />
      {!items ? <p className="muted">Chargement…</p> : <div className="list">{list.slice(0, 200).map((i) => {
        const cur = live[i.id];
        const same = cur && JSON.stringify(cur.data) === JSON.stringify(i.data);
        return (
          <div key={i.id} className="li"><div className="li__main"><strong>{titleOf(i)}</strong><small>{KIND_LABEL[i.kind]} · {!cur ? 'supprimé ou absent aujourd’hui' : same ? 'identique à aujourd’hui' : 'modifié depuis'}</small></div>
            {!same && <button className="btn btn-sm" onClick={async () => { const { error } = await supabase!.rpc('restore_item', { p_backup: backup.id, p_item: i.id }); if (error) toast(error.message, 'err'); else toast('Élément restauré'); }}>Restaurer</button>}</div>
        );
      })}</div>}
    </Modal>
  );
}

/* ---------------- Sécurité ---------------- */
function SecurityBlock() {
  const { mode, changePassword, signOutEverywhere, user } = useAuth();
  const [pw, setPw] = useState('');
  return (
    <section className="card settings__block">
      <h3 className="eyebrow">Sécurité</h3>
      {mode === 'local' ? <p className="muted" style={{ margin: 0 }}>Mode local : configurez Supabase pour une authentification sécurisée.</p> : <>
        <div className="field"><label>Nouveau mot de passe</label><div className="inline"><input className="input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /><button className="btn" onClick={async () => { await run(changePassword(pw), 'Mot de passe modifié'); setPw(''); }}>Changer</button></div></div>
        <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>Connecté en tant que {user?.email}. Vos données sont protégées par des règles d’accès côté serveur : chaque membre ne voit que ce qui est partagé avec lui.</p>
        <button className="btn btn-ghost danger-text" onClick={async () => { if (await confirmDialog({ title: 'Se déconnecter de tous les appareils ?', confirm: 'Déconnecter partout', danger: true })) signOutEverywhere(); }}>Se déconnecter de tous les appareils</button>
      </>}
    </section>
  );
}

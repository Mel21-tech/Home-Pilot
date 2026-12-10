import { useState } from 'react';
import { db, useKind, useMe } from '../lib/data';
import { BUILTINS } from '../lib/calendars';
import { calErrors, newFeedToken, testICS, useBuiltins, type CalSubData, type FeedData } from '../lib/extcal';
import { confirmDialog, F, run } from '../components/ui';

const COLORS = ['#8fb8ff', '#8fc9a7', '#e8a07a', '#c9a0dc', '#f08fa8', '#9fd8d8', '#e2c497'];

/** Onglet « Calendriers » : intégrés, abonnements .ics, synchro vers l'iPhone. */
export function CalendarsPanel() {
  const on = useBuiltins((s) => s.on);
  const toggle = useBuiltins((s) => s.toggle);
  const subs = useKind<CalSubData>('calendar_sub');
  const errors = calErrors();
  const [form, setForm] = useState({ name: '', url: '', color: COLORS[0], shared: true });
  const [check, setCheck] = useState<{ busy?: boolean; msg?: string; ok?: boolean }>({});

  const add = async () => {
    setCheck({ busy: true });
    try {
      const n = await testICS(form.url);
      await run(db.create<CalSubData>('calendar_sub', { name: form.name.trim() || 'Calendrier', url: form.url.trim(), color: form.color, enabled: true }, { visibility: form.shared ? 'household' : 'private' }), 'Calendrier ajouté');
      setCheck({ ok: true, msg: `${n} événement${n > 1 ? 's' : ''} à venir importé${n > 1 ? 's' : ''}.` });
      setForm({ name: '', url: '', color: COLORS[(subs.length + 1) % COLORS.length], shared: true });
    } catch (e) { setCheck({ msg: (e as Error).message }); }
  };

  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <section className="card panel">
        <h3 className="eyebrow">Calendriers intégrés</h3>
        <div className="list">
          {BUILTINS.map((b) => (
            <label key={b.id} className="li" style={{ cursor: 'pointer' }}>
              <span className="swatch" style={{ background: b.color }} />
              <div className="li__main"><strong>{b.name}</strong><small>{b.id === 'holidays' ? 'Les 11 jours fériés, Pâques et Pentecôte calculés chaque année' : b.id === 'dst' ? 'Fin mars et fin octobre, avec l’heure exacte' : 'Saint-Valentin, fêtes des mères et des pères, soldes, réveillons…'}</small></div>
              <input type="checkbox" className="cal-check" checked={on[b.id]} onChange={() => toggle(b.id)} />
            </label>
          ))}
        </div>

        <h3 className="eyebrow" style={{ marginTop: 22 }}>Mes abonnements</h3>
        {subs.length ? (
          <div className="list">
            {subs.map((s) => (
              <div key={s.id} className="li">
                <span className="swatch" style={{ background: s.data.color }} />
                <div className="li__main"><strong>{s.data.name}</strong><small className={errors[s.id] ? 'danger-text' : ''}>{errors[s.id] ?? (s.visibility === 'private' ? 'Visible par vous seul' : 'Partagé avec le foyer')}</small></div>
                <input type="checkbox" className="cal-check" checked={s.data.enabled} onChange={() => db.update<CalSubData>(s.id, { enabled: !s.data.enabled })} aria-label="Afficher" />
                <button className="icon-btn" aria-label="Supprimer" onClick={async () => { if (await confirmDialog({ title: `Retirer « ${s.data.name} » ?`, message: 'Les événements de ce calendrier ne s’afficheront plus. Le calendrier d’origine n’est pas touché.', confirm: 'Retirer', danger: true })) run(db.remove(s.id), 'Calendrier retiré'); }}>✕</button>
              </div>
            ))}
          </div>
        ) : <p className="muted">Aucun abonnement pour l’instant.</p>}

        <div className="modal__body" style={{ padding: 0, marginTop: 14 }}>
          <F label="Nom"><input className="input" placeholder="ex. Matchs de l’OL" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></F>
          <F label="Couleur"><div className="inline" style={{ gap: 6 }}>{COLORS.map((c) => <button key={c} type="button" aria-label={`Couleur ${c}`} onClick={() => setForm({ ...form, color: c })} style={{ width: 24, height: 24, borderRadius: '50%', background: c, border: form.color === c ? '2px solid var(--text)' : '2px solid transparent', cursor: 'pointer' }} />)}</div></F>
          <F label="Lien du calendrier" full hint="Le lien « S’abonner » ou « Ajouter à mon calendrier » de ton club, de l’école ou du travail (webcal://… ou https://….ics)."><input className="input" placeholder="webcal://…" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} inputMode="url" /></F>
          <F label="Visible par" full><div className="seg"><button type="button" className={form.shared ? 'is-on' : ''} onClick={() => setForm({ ...form, shared: true })}>Tout le foyer</button><button type="button" className={!form.shared ? 'is-on' : ''} onClick={() => setForm({ ...form, shared: false })}>Moi seul</button></div></F>
        </div>
        <div className="inline" style={{ gap: 10, marginTop: 12 }}>
          <button className="btn btn-gold" disabled={!form.url.trim() || check.busy} onClick={add}>{check.busy ? 'Vérification…' : '＋ Ajouter le calendrier'}</button>
          {check.msg && <small className={check.ok ? '' : 'danger-text'}>{check.msg}</small>}
        </div>
      </section>
      <IphoneSync />
    </div>
  );
}

/** Lien à ajouter sur l'iPhone (ou Google Agenda) pour y voir les événements de Home Pilot. */
function IphoneSync() {
  const me = useMe();
  const feed = useKind<FeedData>('ics_feed').find((f) => f.owner_id === me.id);
  const [copied, setCopied] = useState(false);
  const https = feed ? `${location.origin}/api/feed?t=${feed.data.token}` : '';
  const webcal = https.replace(/^https?:/, 'webcal:');
  const create = () => run(db.create<FeedData>('ics_feed', { token: newFeedToken() }, { visibility: 'private' }), 'Lien créé');
  return (
    <section className="card panel">
      <h3 className="eyebrow">Voir Home Pilot dans le calendrier de l’iPhone</h3>
      {!feed ? (
        <>
          <p className="muted">Crée ton lien personnel : les événements du foyer (et les tiens) apparaîtront dans l’app Calendrier de l’iPhone, sur l’Apple Watch et dans Google Agenda. Ils se mettent à jour tout seuls.</p>
          <button className="btn btn-gold" onClick={create}>Créer mon lien</button>
        </>
      ) : (
        <>
          <a className="btn btn-gold" href={webcal}>S’abonner sur cet appareil</a>
          <p className="muted" style={{ marginTop: 12 }}>Sur iPhone, touche le bouton ci-dessus depuis Safari, puis « S’abonner ». Ou copie le lien : Réglages → Calendrier → Comptes → Ajouter un compte → Autre → Ajouter un calendrier avec abonnement.</p>
          <div className="inline" style={{ gap: 8 }}>
            <input className="input" readOnly value={https} onFocus={(e) => e.currentTarget.select()} aria-label="Lien du calendrier" />
            <button className="btn" onClick={async () => { try { await navigator.clipboard.writeText(https); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* */ } }}>{copied ? 'Copié ✓' : 'Copier'}</button>
          </div>
          <p className="muted" style={{ fontSize: '0.78rem', marginTop: 10 }}>Ce lien est secret : ne le partage pas. Si tu penses qu’il a fuité, régénère-le (l’ancien cessera de marcher).</p>
          <div className="inline" style={{ gap: 8 }}>
            <button className="btn btn-sm" onClick={async () => { if (await confirmDialog({ title: 'Régénérer le lien ?', message: 'L’ancien lien ne marchera plus : il faudra se réabonner sur l’iPhone.', confirm: 'Régénérer' })) run(db.update<FeedData>(feed.id, { token: newFeedToken() }), 'Nouveau lien créé'); }}>Régénérer</button>
            <button className="btn btn-sm btn-ghost danger-text" onClick={async () => { if (await confirmDialog({ title: 'Désactiver le lien ?', message: 'Le calendrier de l’iPhone ne se mettra plus à jour.', confirm: 'Désactiver', danger: true })) run(db.remove(feed.id), 'Lien désactivé'); }}>Désactiver</button>
          </div>
        </>
      )}
    </section>
  );
}

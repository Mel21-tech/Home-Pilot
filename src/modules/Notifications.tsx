import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { db, useKind, useMembers, type Item } from '../lib/data';
import { AUTOMATION_LABEL, CATEGORIES, type AutomationData, type AutomationType, type NotifCategory } from '../lib/notifyCore';
import { enablePush, pushDeviceStatus, testPush, useNotifications, useNotifPrefs, useNotifState, type NotifView } from '../lib/notifications';
import { EXPENSE_CATEGORIES, eur } from '../lib/money';
import { WEEKDAYS } from '../lib/dates';
import { confirmDialog, Empty, F, ModHeader, Modal, run, Tabs, toast, num } from '../components/ui';
import { AREAS } from './shared';

type Tab = 'todo' | 'all' | 'archived' | 'prefs' | 'auto';

export default function NotificationsPage() {
  const list = useNotifications();
  const { patch } = useNotifState();
  const nav = useNavigate();
  const [tab, setTab] = useState<Tab>('todo');
  const [cat, setCat] = useState<NotifCategory | 'all'>('all');
  const [q, setQ] = useState('');
  const shown = list.filter((n) => (tab === 'todo' ? n.actionable && !n.done && !n.archived : tab === 'archived' ? n.archived : !n.archived) && (cat === 'all' || n.category === cat) && (!q || `${n.title} ${n.body ?? ''}`.toLowerCase().includes(q.toLowerCase())));
  const todoCount = list.filter((n) => n.actionable && !n.done && !n.archived).length;
  const keys = (l: NotifView[]) => l.map((n) => n.key);
  return (
    <div className="mod">
      <ModHeader eyebrow="Hall" title="Notifications" lead="Tout ce qui demande votre attention, au même endroit."
        actions={tab !== 'prefs' && tab !== 'auto' && shown.length > 0 ? <button className="btn" onClick={() => patch((s) => ({ read: [...new Set([...s.read, ...keys(shown)])] }))}>Tout marquer comme lu</button> : undefined} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'todo', label: 'À traiter', count: todoCount }, { id: 'all', label: 'Toutes', count: list.filter((n) => !n.read && !n.archived).length }, { id: 'archived', label: 'Archivées' }, { id: 'auto', label: 'Automatisations' }, { id: 'prefs', label: 'Préférences' }]} />
      {tab === 'prefs' ? <Prefs /> : tab === 'auto' ? <Automations /> : <>
        <div className="inline" style={{ marginBottom: 14 }}>
          <input className="input" placeholder="Rechercher…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="seg scroll-x" style={{ flex: '2 1 420px' }}>{[{ id: 'all', label: 'Toutes' }, ...CATEGORIES].map((c) => <button key={c.id} className={cat === c.id ? 'is-on' : ''} onClick={() => setCat(c.id as NotifCategory | 'all')}>{c.label}</button>)}</div>
        </div>
        <section className="card panel">
          {shown.length ? <div className="list">{shown.map((n) => (
            <div key={n.key} className={`li notif ${n.read ? 'is-read' : ''}`}>
              <span className={`notif__dot ${n.priority === 'high' ? 'is-high' : ''}`} />
              <div className="li__main" onClick={() => { patch((s) => ({ read: [...s.read, n.key] })); nav(n.route); }}>
                <strong>{n.title}</strong><small>{CATEGORIES.find((c) => c.id === n.category)?.label}{n.body ? ' · ' + n.body : ''}</small>
              </div>
              <div className="li__side">
                {n.priority === 'high' && <span className="tag tag--danger">Important</span>}
                {n.actionable && !n.done && <button className="btn btn-sm" onClick={() => patch((s) => ({ done: [...s.done, n.key] }))}>Traité</button>}
                {!n.archived ? <button className="btn btn-sm btn-ghost" onClick={() => patch((s) => ({ archived: [...s.archived, n.key] }))}>Archiver</button>
                  : <button className="btn btn-sm btn-ghost" onClick={() => patch((s) => ({ archived: s.archived.filter((k) => k !== n.key) }))}>Restaurer</button>}
              </div>
            </div>
          ))}</div> : <Empty title={tab === 'todo' ? 'Rien à traiter 🎉' : 'Aucune notification'} text="Les factures proches, tâches en retard, conflits d’agenda, documents qui expirent et nouveaux messages apparaissent ici." />}
        </section>
      </>}
    </div>
  );
}

function Prefs() {
  const [p, save] = useNotifPrefs();
  const set = (x: Partial<typeof p>) => run(save(x));
  const perm = typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
  const [dev, setDev] = useState<'on' | 'off' | 'unsupported' | 'busy'>('off');
  const [pushErr, setPushErr] = useState('');
  useEffect(() => { pushDeviceStatus().then(setDev); }, []);
  const activate = async () => {
    setDev('busy'); setPushErr('');
    try { toast(await enablePush()); set({ channels: { ...p.channels, push: true } }); }
    catch (err) { setPushErr((err as Error).message); }
    setDev(await pushDeviceStatus());
  };
  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <section className="card panel" style={{ display: 'grid', gap: 16 }}>
        <label className="switch"><input type="checkbox" checked={p.enabled} onChange={(e) => set({ enabled: e.target.checked })} /> Recevoir des notifications</label>
        <F label="Catégories"><div className="inline">{CATEGORIES.map((c) => <label key={c.id} className="switch" style={{ minWidth: 140 }}><input type="checkbox" checked={p.categories[c.id]} onChange={(e) => set({ categories: { ...p.categories, [c.id]: e.target.checked } })} /> {c.label}</label>)}</div></F>
        <F label="Fréquence"><div className="seg">{([['instant', 'Au fil de l’eau'], ['daily', 'Récap quotidien'], ['weekly', 'Récap hebdo']] as const).map(([v, l]) => <button key={v} className={p.frequency === v ? 'is-on' : ''} onClick={() => set({ frequency: v })}>{l}</button>)}</div></F>
        <label className="switch"><input type="checkbox" checked={p.brief ?? true} onChange={(e) => set({ brief: e.target.checked })} /> Brief du matin : météo, rendez-vous, tâches et échéances du jour</label>
        <F label="Ville pour la météo" hint="Ex. : Lyon, Sain-Bel…"><input className="input" defaultValue={p.city ?? ''} placeholder="Ta ville" onBlur={(e) => e.target.value.trim() !== (p.city ?? '') && set({ city: e.target.value.trim() || undefined })} /></F>
        <F label="Moment des récapitulatifs" hint="Utilisé par l’envoi serveur (voir README : cron horaire pour un horaire précis)."><select className="input" value={p.hour} onChange={(e) => set({ hour: +e.target.value })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h} h</option>)}</select></F>
      </section>
      <section className="card panel" style={{ display: 'grid', gap: 16 }}>
        <h3 className="eyebrow" style={{ margin: 0 }}>Canaux</h3>
        <label className="switch"><input type="checkbox" checked={p.channels.inapp} onChange={(e) => set({ channels: { ...p.channels, inapp: e.target.checked } })} /> Dans l’application</label>
        <label className="switch"><input type="checkbox" checked={p.channels.push && dev === 'on'} disabled={dev === 'busy'} onChange={(e) => {
          if (e.target.checked) activate(); else set({ channels: { ...p.channels, push: false } });
        }} /> Notifications push sur cet appareil</label>
        <div className={`push-status push-status--${dev === 'on' && p.channels.push ? 'on' : pushErr ? 'err' : 'off'}`}>
          {dev === 'busy' ? '⏳ Activation en cours… (accepte la demande de l’iPhone)'
            : dev === 'on' && p.channels.push ? '✅ Cet appareil est bien enregistré : tu recevras les notifs même appli fermée.'
            : dev === 'unsupported' ? 'Non disponible ici. Sur iPhone : ouvre Home Pilot depuis l’icône de l’écran d’accueil.'
            : perm === 'denied' ? '⛔ Notifications refusées. Réglages iPhone → Notifications → Home Pilot → Autoriser.'
            : pushErr ? `❌ ${pushErr}`
            : 'Pas encore activé sur cet appareil.'}
        </div>
        {dev !== 'busy' && dev !== 'unsupported' && perm !== 'denied' && !(dev === 'on' && p.channels.push) && <button className="btn btn-sm btn-gold" onClick={activate}>Activer les notifications sur cet appareil</button>}
        <label className="switch"><input type="checkbox" checked={p.channels.email} onChange={(e) => set({ channels: { ...p.channels, email: e.target.checked } })} /> Récapitulatif par e-mail</label>
        <small className="muted">L’e-mail nécessite la configuration d’un service d’envoi (Resend) côté serveur — voir README. Aucune notification n’est envoyée sans votre accord.</small>
        {p.channels.push && dev === 'on' && <button className="btn btn-sm" onClick={async () => { try { await enablePush(); toast(await testPush()); } catch (err) { toast((err as Error).message, 'err'); } }}>Envoyer une notification de test sur mes appareils</button>}
      </section>
    </div>
  );
}

/* ---------------- Automatisations ---------------- */
function Automations() {
  const autos = useKind<AutomationData>('automation');
  const [open, setOpen] = useState<Item<AutomationData> | 'new' | null>(null);
  return (
    <section className="card panel">
      <div className="panel__head"><h3 className="eyebrow">Automatisations</h3><button className="btn btn-sm btn-gold" onClick={() => setOpen('new')}>＋ Automatisation</button></div>
      <div className="list">{autos.map((a) => (
        <div key={a.id} className="li" style={{ opacity: a.data.enabled ? 1 : 0.55 }}>
          <label className="switch" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={a.data.enabled} onChange={(e) => run(db.update<AutomationData>(a.id, { enabled: e.target.checked }))} /></label>
          <div className="li__main" onClick={() => setOpen(a)}><strong>{a.data.label || AUTOMATION_LABEL[a.data.type]}</strong><small>{summary(a.data)}</small></div>
        </div>
      ))}</div>
      {!autos.length && <Empty title="Aucune automatisation" text="Exemples : rappel 3 jours avant chaque facture, tâche « Sortir les poubelles » chaque semaine, récap le dimanche, alerte au-delà de 150 €." action={<button className="btn btn-gold" onClick={() => setOpen('new')}>Créer la première</button>} />}
      <p className="muted" style={{ fontSize: '0.8rem', marginTop: 12 }}>L’assistant peut aussi en proposer : ouvrez la bulle et demandez « propose-moi des automatisations ».</p>
      {open && <AutoModal item={open === 'new' ? undefined : open} onClose={() => setOpen(null)} />}
    </section>
  );
}
function summary(a: AutomationData) {
  const p = a.params;
  switch (a.type) {
    case 'deadline_reminder': return `${p.days ?? 3} jour(s) avant chaque paiement ou tâche`;
    case 'recurring_task': return `« ${p.title} » — ${({ daily: 'chaque jour', weekly: 'chaque semaine', monthly: 'chaque mois' } as const)[p.freq ?? 'weekly']}${a.last_run ? ` · dernière création ${a.last_run}` : ''}`;
    case 'goal_stale': return `Après ${p.days ?? 14} jours sans progrès`;
    case 'weekly_recap': return `Chaque ${['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'][p.weekday ?? 0]}`;
    case 'expense_threshold': return `Dépense ≥ ${eur(p.amount ?? 100, false)}${p.category ? ' en ' + p.category : ''}`;
  }
}

function AutoModal({ item, onClose }: { item?: Item<AutomationData>; onClose: () => void }) {
  const members = useMembers();
  const [d, setD] = useState<AutomationData>(item?.data ?? { type: 'deadline_reminder', enabled: true, params: { days: 3 } });
  const setP = (p: Partial<AutomationData['params']>) => setD({ ...d, params: { ...d.params, ...p } });
  const valid = useMemo(() => d.type !== 'recurring_task' || !!d.params.title?.trim(), [d]);
  const save = async () => { if (!valid) return; if (item) await run(db.update(item.id, d)); else await run(db.create('automation', d), 'Automatisation créée'); onClose(); };
  return (
    <Modal open onClose={onClose} title={item ? 'Automatisation' : 'Nouvelle automatisation'} footer={<>{item && <button className="btn btn-ghost danger-text spacer" onClick={async () => { if (await confirmDialog({ title: 'Supprimer cette automatisation ?', confirm: 'Supprimer', danger: true })) { await run(db.remove(item.id)); onClose(); } }}>Supprimer</button>}<button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-gold" disabled={!valid} onClick={save}>Enregistrer</button></>}>
      <F label="Quand / quoi" full><select className="input" value={d.type} onChange={(e) => setD({ ...d, type: e.target.value as AutomationType, params: {} })}>{Object.entries(AUTOMATION_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></F>
      {(d.type === 'deadline_reminder' || d.type === 'goal_stale') && <F label="Nombre de jours"><input className="input" inputMode="numeric" value={d.params.days ?? ''} onChange={(e) => setP({ days: num(e.target.value) || undefined })} /></F>}
      {d.type === 'recurring_task' && <>
        <F label="Tâche" full><input className="input" value={d.params.title ?? ''} onChange={(e) => setP({ title: e.target.value })} placeholder="Ex. : Sortir les poubelles" /></F>
        <F label="Fréquence"><select className="input" value={d.params.freq ?? 'weekly'} onChange={(e) => setP({ freq: e.target.value as 'weekly' })}><option value="daily">Chaque jour</option><option value="weekly">Chaque semaine</option><option value="monthly">Chaque mois</option></select></F>
        <F label="Catégorie"><select className="input" value={d.params.area ?? 'ménage'} onChange={(e) => setP({ area: e.target.value })}>{AREAS.map((a) => <option key={a}>{a}</option>)}</select></F>
        <F label="Pour"><select className="input" value={d.params.assignee ?? ''} onChange={(e) => setP({ assignee: e.target.value || null })}><option value="">Personne en particulier</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></F>
      </>}
      {d.type === 'weekly_recap' && <F label="Jour"><select className="input" value={d.params.weekday ?? 0} onChange={(e) => setP({ weekday: +e.target.value })}>{[0, 1, 2, 3, 4, 5, 6].map((w) => <option key={w} value={w}>{WEEKDAYS[(w + 6) % 7]}</option>)}</select></F>}
      {d.type === 'expense_threshold' && <>
        <F label="Seuil (€)"><input className="input" inputMode="decimal" value={d.params.amount ?? ''} onChange={(e) => setP({ amount: num(e.target.value) || undefined })} /></F>
        <F label="Catégorie (facultatif)"><select className="input" value={d.params.category ?? ''} onChange={(e) => setP({ category: e.target.value || undefined })}><option value="">Toutes</option>{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></F>
      </>}
      <F label="Nom (facultatif)" full><input className="input" value={d.label ?? ''} onChange={(e) => setD({ ...d, label: e.target.value || undefined })} /></F>
    </Modal>
  );
}

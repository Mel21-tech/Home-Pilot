import { useState } from 'react';
import { db, useKind, type Item } from '../lib/data';
import { daysBetween, fDate, parse, relDay, today } from '../lib/dates';
import { eur } from '../lib/money';
import type { DocumentData, TransactionData, TripData } from '../lib/types';
import { Checklist, Cover, DeleteButton, Empty, F, FileButton, HistoryList, ModHeader, Modal, Progress, run, Tabs, Thumb, num } from '../components/ui';

const STATUSES: TripData['status'][] = ['idée', 'envisagé', 'planifié', 'réservé', 'terminé'];

export default function TravelPage() {
  const trips = useKind<TripData>('trip');
  const tx = useKind<TransactionData>('transaction');
  const [status, setStatus] = useState<'all' | TripData['status']>('all');
  const [open, setOpen] = useState<Item<TripData> | 'new' | null>(null);
  const list = trips.filter((t) => status === 'all' || t.data.status === status).sort((a, b) => (a.data.start ?? '9999') < (b.data.start ?? '9999') ? -1 : 1);
  const next = trips.filter((t) => t.data.start && t.data.status !== 'terminé' && t.data.start >= today()).sort((a, b) => (a.data.start! < b.data.start! ? -1 : 1))[0];
  return (
    <div className="mod">
      <ModHeader eyebrow="Piscine" title="Vacances & voyages" lead="Rêver, comparer, budgéter, partir. Chaque voyage a son espace."
        actions={<button className="btn btn-gold" onClick={() => setOpen('new')}>＋ Voyage</button>} />
      {next && <div className="card panel" style={{ marginBottom: 16, cursor: 'pointer' }} onClick={() => setOpen(next)}><span className="eyebrow">Prochain départ</span><h2 className="display" style={{ margin: '4px 0' }}>{next.data.destination} — {relDay(next.data.start!)}</h2><small className="muted">{fDate(next.data.start)} → {fDate(next.data.end)}</small></div>}
      <Tabs value={status} onChange={setStatus} tabs={[{ id: 'all', label: 'Tous', count: trips.length }, ...STATUSES.map((s) => ({ id: s, label: s === 'idée' ? 'Idées' : s[0].toUpperCase() + s.slice(1), count: trips.filter((t) => t.data.status === s).length }))]} />
      {list.length ? <div className="cards">{list.map((t) => {
        const spent = tx.filter((x) => x.data.trip_id === t.id && x.data.type === 'expense').reduce((s, x) => s + x.data.amount, 0);
        const done = t.data.places.filter((p) => p.done).length;
        return (
          <article key={t.id} className="card ecard" onClick={() => setOpen(t)}>
            <Cover file={t.data.cover ?? t.data.photos[0]} />
            <div className="ecard__body">
              <h4>{t.data.destination}</h4>
              <div className="ecard__meta"><span className="tag tag--gold">{t.data.status}</span>{t.data.start && <span className="tag">{fDate(t.data.start)}{t.data.end ? ` → ${fDate(t.data.end)}` : ''}</span>}{!t.data.start && t.data.flexible && <span className="tag">{t.data.flexible}</span>}</div>
              {t.data.budget ? <><small className="muted">{eur(spent, false)} dépensés sur {eur(t.data.budget, false)}</small><Progress value={spent} max={t.data.budget} tone={spent > t.data.budget ? 'danger' : undefined} /></> : null}
              {t.data.places.length > 0 && <small className="muted">{done}/{t.data.places.length} lieux visités</small>}
            </div>
          </article>
        );
      })}</div> : <section className="card panel"><Empty title="Aucun voyage ici" text="Notez une idée de destination, même vague : vous la transformerez en projet plus tard." action={<button className="btn btn-gold" onClick={() => setOpen('new')}>＋ Ajouter une destination</button>} /></section>}
      {open && <TripModal item={open === 'new' ? undefined : open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function TripModal({ item, onClose }: { item?: Item<TripData>; onClose: () => void }) {
  const tx = useKind<TransactionData>('transaction').filter((x) => item && x.data.trip_id === item.id);
  const docs = useKind<DocumentData>('document').filter((x) => item && x.data.links?.trip === item.id);
  const [tab, setTab] = useState<'plan' | 'places' | 'photos' | 'info' | 'money' | 'h'>('plan');
  const [d, setD] = useState<TripData>(item?.data ?? { destination: '', status: 'idée', photos: [], places: [], packing: [], info: {} });
  const set = (p: Partial<TripData>) => setD((x) => ({ ...x, ...p }));
  const spent = tx.filter((x) => x.data.type === 'expense').reduce((s, x) => s + x.data.amount, 0);
  const nights = d.start && d.end ? Math.max(0, daysBetween(parse(d.start), parse(d.end))) : null;
  const save = async () => { if (!d.destination.trim()) return; if (item) await run(db.update(item.id, d), 'Voyage mis à jour'); else await run(db.create('trip', d), 'Voyage ajouté'); onClose(); };
  return (
    <Modal open onClose={onClose} wide title={d.destination || 'Nouveau voyage'} footer={<>{item && <span className="spacer"><DeleteButton id={item.id} label="ce voyage" after={onClose} /></span>}<button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-gold" onClick={save} disabled={!d.destination.trim()}>Enregistrer</button></>}>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'plan', label: 'Projet' }, { id: 'places', label: 'À visiter', count: d.places.length }, { id: 'photos', label: 'Inspiration', count: d.photos.length }, { id: 'info', label: 'Infos utiles' }, ...(item ? [{ id: 'money' as const, label: 'Dépenses' }, { id: 'h' as const, label: 'Historique' }] : [])]} />
      {tab === 'plan' && <>
        <F label="Destination" full><input className="input" autoFocus={!item} value={d.destination} onChange={(e) => set({ destination: e.target.value })} placeholder="Ex. : Lisbonne" /></F>
        <F label="Pays / région"><input className="input" value={d.country ?? ''} onChange={(e) => set({ country: e.target.value })} /></F>
        <F label="Statut"><select className="input" value={d.status} onChange={(e) => set({ status: e.target.value as TripData['status'] })}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></F>
        <F label="Départ"><input className="input" type="date" value={d.start ?? ''} onChange={(e) => set({ start: e.target.value || undefined })} /></F>
        <F label="Retour" hint={nights != null ? `${nights} nuit(s)` : undefined}><input className="input" type="date" value={d.end ?? ''} onChange={(e) => set({ end: e.target.value || undefined })} /></F>
        <F label="Dates envisagées (si floues)"><input className="input" value={d.flexible ?? ''} onChange={(e) => set({ flexible: e.target.value })} placeholder="Ex. : printemps 2027" /></F>
        <F label="Budget prévisionnel (€)"><input className="input" inputMode="decimal" value={d.budget ?? ''} onChange={(e) => set({ budget: num(e.target.value) || undefined })} /></F>
        <F label="Valise / à préparer" full><Checklist items={d.packing ?? []} onChange={(packing) => set({ packing })} placeholder="Passeport, adaptateur…" /></F>
      </>}
      {tab === 'places' && <F label="Lieux à visiter, restaurants, activités" full><Checklist items={d.places} onChange={(places) => set({ places })} placeholder="Ajouter un lieu" /></F>}
      {tab === 'photos' && <>
        <div className="thumbs">{d.photos.map((p) => (
          <span key={p.path} style={{ position: 'relative' }}><Thumb file={p} size={120} onRemove={() => set({ photos: d.photos.filter((x) => x.path !== p.path), cover: d.cover?.path === p.path ? undefined : d.cover })} />
            <button className={`tag ${d.cover?.path === p.path ? 'tag--gold' : ''}`} style={{ position: 'absolute', left: 6, bottom: 6, background: 'rgba(0,0,0,.6)', cursor: 'pointer' }} onClick={() => set({ cover: p })}>{d.cover?.path === p.path ? 'Couverture' : 'En couverture'}</button></span>
        ))}</div>
        <FileButton label="＋ Ajouter des photos d’inspiration" accept="image/*" multiple folder="travel" onFiles={(fs) => set({ photos: [...d.photos, ...fs] })} />
      </>}
      {tab === 'info' && <>
        <F label="Hébergement" full><textarea className="input" value={d.info.stay ?? ''} onChange={(e) => set({ info: { ...d.info, stay: e.target.value } })} placeholder="Adresse, réservation, horaires d’arrivée…" /></F>
        <F label="Transport" full><textarea className="input" value={d.info.transport ?? ''} onChange={(e) => set({ info: { ...d.info, transport: e.target.value } })} placeholder="Vols, trains, location…" /></F>
        <F label="Contacts" full><textarea className="input" value={d.info.contacts ?? ''} onChange={(e) => set({ info: { ...d.info, contacts: e.target.value } })} /></F>
        <F label="Notes" full><textarea className="input" value={d.info.notes ?? ''} onChange={(e) => set({ info: { ...d.info, notes: e.target.value } })} /></F>
        {docs.length > 0 && <div><h4 className="eyebrow">Documents liés</h4>{docs.map((x) => <div key={x.id} className="li"><Thumb file={x.data.file} size={40} /><div className="li__main"><strong>{x.data.title}</strong></div></div>)}</div>}
      </>}
      {tab === 'money' && <>
        <div className="info-box">Dépensé : <strong>{eur(spent)}</strong>{d.budget ? ` sur ${eur(d.budget)} prévus` : ''}. Ajoutez une dépense dans Finances et liez-la à ce voyage.</div>
        {d.budget ? <Progress value={spent} max={d.budget} tone={spent > d.budget ? 'danger' : undefined} /> : null}
        <div className="list">{tx.map((x) => <div key={x.id} className="li"><div className="li__main"><strong>{x.data.description || x.data.category}</strong><small>{fDate(x.data.date)}</small></div><span className="amount">{eur(x.data.amount)}</span></div>)}</div>
      </>}
      {tab === 'h' && item && <HistoryList itemId={item.id} />}
    </Modal>
  );
}

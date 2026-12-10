import { useState } from 'react';
import { db, useKind, useMe, useMembers, type Item } from '../lib/data';
import { fDate, relDay, today } from '../lib/dates';
import { eur } from '../lib/money';
import type { DocumentData, TransactionData, VehicleData, VehicleEventData } from '../lib/types';
import { confirmDialog, Cover, DeleteButton, Empty, F, FileButton, HistoryList, ModHeader, Modal, run, Stat, Tabs, num } from '../components/ui';

const EV_TYPES = ['Entretien', 'Révision', 'Réparation', 'Contrôle technique', 'Pneus', 'Assurance', 'Carburant / recharge', 'Autre'];

export default function VehiclesPage() {
  const vehicles = useKind<VehicleData>('vehicle');
  const [open, setOpen] = useState<Item<VehicleData> | 'new' | null>(null);
  return (
    <div className="mod">
      <ModHeader eyebrow="Voiture" title="Véhicules" lead="Entretien, contrôle technique, assurance et dépenses, avec leurs échéances."
        actions={<button className="btn btn-gold" onClick={() => setOpen('new')}>＋ Véhicule</button>} />
      {vehicles.length ? <div className="cards">{vehicles.map((v) => <VehicleCard key={v.id} v={v} onOpen={() => setOpen(v)} />)}</div>
        : <section className="card panel"><Empty title="Aucun véhicule" text="Ajoutez une voiture, une moto ou un vélo pour suivre son entretien et ses échéances." action={<button className="btn btn-gold" onClick={() => setOpen('new')}>＋ Ajouter un véhicule</button>} /></section>}
      {open && <VehicleModal item={open === 'new' ? undefined : open} onClose={() => setOpen(null)} />}
    </div>
  );
}

export function dueTag(label: string, date?: string) {
  if (!date) return null;
  const late = date < today();
  return <span key={label} className={`tag ${late ? 'tag--danger' : date <= soon() ? 'tag--gold' : ''}`}>{label} {relDay(date)}</span>;
}
const soon = () => { const d = new Date(); d.setDate(d.getDate() + 45); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function VehicleCard({ v, onOpen }: { v: Item<VehicleData>; onOpen: () => void }) {
  const events = useKind<VehicleEventData>('vehicle_event', v.id);
  const year = today().slice(0, 4);
  const spent = events.filter((e) => e.data.date.startsWith(year)).reduce((s, e) => s + (e.data.cost ?? 0), 0);
  return (
    <article className="card ecard" onClick={onOpen}>
      <Cover file={v.data.photo} />
      <div className="ecard__body">
        <h4>{v.data.name}</h4>
        <small className="muted">{[v.data.brand, v.data.model, v.data.year].filter(Boolean).join(' · ')}{v.data.plate ? ` · ${v.data.plate}` : ''}</small>
        <div className="ecard__meta">{dueTag('CT', v.data.ct_due)}{dueTag('Assurance', v.data.insurance_due)}{dueTag('Révision', v.data.service_due)}</div>
        <small className="muted">{v.data.mileage ? `${v.data.mileage.toLocaleString('fr-FR')} km · ` : ''}{eur(spent, false)} dépensés en {year}</small>
      </div>
    </article>
  );
}

export function VehicleModal({ item, onClose }: { item?: Item<VehicleData>; onClose: () => void }) {
  const [tab, setTab] = useState<'log' | 'info' | 'docs' | 'h'>(item ? 'log' : 'info');
  const [d, setD] = useState<VehicleData>(item?.data ?? { name: '' });
  const set = (p: Partial<VehicleData>) => setD((x) => ({ ...x, ...p }));
  const save = async () => { if (!d.name.trim()) return; if (item) await run(db.update(item.id, d), 'Véhicule mis à jour'); else await run(db.create('vehicle', d), 'Véhicule ajouté'); onClose(); };
  return (
    <Modal open onClose={onClose} wide title={item ? d.name : 'Nouveau véhicule'} footer={<>{item && <span className="spacer"><DeleteButton id={item.id} label="ce véhicule et son carnet" after={onClose} /></span>}<button className="btn" onClick={onClose}>Fermer</button>{tab === 'info' && <button className="btn btn-gold" onClick={save}>Enregistrer</button>}</>}>
      {item && <Tabs value={tab} onChange={setTab} tabs={[{ id: 'log', label: 'Carnet d’entretien' }, { id: 'info', label: 'Fiche & échéances' }, { id: 'docs', label: 'Documents' }, { id: 'h', label: 'Historique' }]} />}
      {tab === 'info' && <>
        <F label="Nom" full><input className="input" value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ex. : La Clio" autoFocus={!item} /></F>
        <F label="Marque"><input className="input" value={d.brand ?? ''} onChange={(e) => set({ brand: e.target.value })} /></F>
        <F label="Modèle"><input className="input" value={d.model ?? ''} onChange={(e) => set({ model: e.target.value })} /></F>
        <F label="Immatriculation"><input className="input" value={d.plate ?? ''} onChange={(e) => set({ plate: e.target.value.toUpperCase() })} /></F>
        <F label="Année"><input className="input" inputMode="numeric" value={d.year ?? ''} onChange={(e) => set({ year: num(e.target.value) || undefined })} /></F>
        <F label="Énergie"><select className="input" value={d.energy ?? ''} onChange={(e) => set({ energy: e.target.value })}><option value="">—</option>{['Essence', 'Diesel', 'Hybride', 'Électrique', 'GPL', 'Musculaire 🚲'].map((x) => <option key={x}>{x}</option>)}</select></F>
        <F label="Kilométrage actuel"><input className="input" inputMode="numeric" value={d.mileage ?? ''} onChange={(e) => set({ mileage: num(e.target.value) || undefined })} /></F>
        <F label="Prochain contrôle technique"><input className="input" type="date" value={d.ct_due ?? ''} onChange={(e) => set({ ct_due: e.target.value || undefined })} /></F>
        <F label="Échéance assurance"><input className="input" type="date" value={d.insurance_due ?? ''} onChange={(e) => set({ insurance_due: e.target.value || undefined })} /></F>
        <F label="Assureur"><input className="input" value={d.insurer ?? ''} onChange={(e) => set({ insurer: e.target.value })} /></F>
        <F label="Prochaine révision"><input className="input" type="date" value={d.service_due ?? ''} onChange={(e) => set({ service_due: e.target.value || undefined })} /></F>
        <F label="… ou à (km)"><input className="input" inputMode="numeric" value={d.service_km ?? ''} onChange={(e) => set({ service_km: num(e.target.value) || undefined })} /></F>
        <F label="Photo" full><div className="inline">{d.photo ? <><Cover file={d.photo} className="mini-cover" /><button className="btn btn-sm" onClick={() => set({ photo: undefined })}>Retirer</button></> : <FileButton className="btn btn-sm" label="Ajouter une photo" accept="image/*" folder="vehicles" onFiles={([f]) => set({ photo: f })} />}</div></F>
      </>}
      {tab === 'log' && item && <Log v={item} />}
      {tab === 'docs' && item && <VehicleDocs id={item.id} />}
      {tab === 'h' && item && <HistoryList itemId={item.id} />}
    </Modal>
  );
}

function Log({ v }: { v: Item<VehicleData> }) {
  const me = useMe(); const members = useMembers();
  const events = useKind<VehicleEventData>('vehicle_event', v.id).sort((a, b) => (a.data.date < b.data.date ? 1 : -1));
  const [f, setF] = useState<VehicleEventData>({ type: 'Entretien', date: today() });
  const [cost, setCost] = useState('');
  const [toFinance, setToFinance] = useState(true);
  const total = events.reduce((s, e) => s + (e.data.cost ?? 0), 0);
  const add = async () => {
    const c = num(cost);
    let transaction_id: string | undefined;
    if (c && toFinance) {
      if (!(await confirmDialog({ title: 'Ajouter aussi aux finances ?', message: `Une dépense de ${eur(c)} (Transport) sera enregistrée.`, confirm: 'Oui, enregistrer' }))) return;
      const t = await run(db.create<TransactionData>('transaction', { type: 'expense', amount: c, category: 'Transport', date: f.date, description: `${f.type} — ${v.data.name}`, payer: me.id, scope: 'common', participants: members.map((m) => m.id), vehicle_id: v.id }));
      transaction_id = t?.id;
    }
    await run(db.create<VehicleEventData>('vehicle_event', { ...f, cost: c || undefined, transaction_id }, { parent_id: v.id }), 'Intervention ajoutée');
    if (f.mileage && (!v.data.mileage || f.mileage > v.data.mileage)) await db.update<VehicleData>(v.id, { mileage: f.mileage });
    if (f.type === 'Contrôle technique') { const n = new Date(f.date); n.setFullYear(n.getFullYear() + 2); await db.update<VehicleData>(v.id, { ct_due: n.toISOString().slice(0, 10) }); }
    setF({ type: 'Entretien', date: today() }); setCost('');
  };
  return (
    <>
      <div className="stats"><Stat label="Interventions" value={events.length} /><Stat label="Coût total" value={eur(total, false)} /></div>
      <div className="list">{events.map((e) => (
        <div key={e.id} className="li"><div className="li__main"><strong>{e.data.type}{e.data.garage ? ` — ${e.data.garage}` : ''}</strong><small>{fDate(e.data.date)}{e.data.mileage ? ` · ${e.data.mileage.toLocaleString('fr-FR')} km` : ''}{e.data.notes ? ` · ${e.data.notes}` : ''}{e.data.transaction_id ? ' · dans les finances' : ''}</small></div>
          <div className="li__side">{e.data.cost != null && <span className="amount">{eur(e.data.cost)}</span>}<button className="check__x" onClick={() => run(db.remove(e.id))}>✕</button></div></div>
      ))}</div>
      {!events.length && <p className="muted">Le carnet est vide.</p>}
      <h4 className="eyebrow">Nouvelle intervention</h4>
      <F label="Type"><select className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{EV_TYPES.map((t) => <option key={t}>{t}</option>)}</select></F>
      <F label="Date"><input className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></F>
      <F label="Kilométrage"><input className="input" inputMode="numeric" value={f.mileage ?? ''} onChange={(e) => setF({ ...f, mileage: num(e.target.value) || undefined })} /></F>
      <F label="Coût (€)"><input className="input" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} /></F>
      <F label="Garage"><input className="input" value={f.garage ?? ''} onChange={(e) => setF({ ...f, garage: e.target.value })} /></F>
      <F label="Notes"><input className="input" value={f.notes ?? ''} onChange={(e) => setF({ ...f, notes: e.target.value })} /></F>
      <label className="switch"><input type="checkbox" checked={toFinance} onChange={(e) => setToFinance(e.target.checked)} /> Enregistrer le coût comme dépense commune</label>
      <button className="btn btn-gold" onClick={add}>＋ Ajouter au carnet</button>
    </>
  );
}

function VehicleDocs({ id }: { id: string }) {
  const docs = useKind<DocumentData>('document').filter((d) => d.data.links?.vehicle === id);
  return docs.length ? <div className="list">{docs.map((d) => <div key={d.id} className="li"><div className="li__main"><strong>{d.data.title}</strong><small>{d.data.category}{d.data.expires ? ` · expire ${relDay(d.data.expires)}` : ''}</small></div></div>)}</div>
    : <Empty title="Aucun document lié" text="Dans le Bureau, ouvrez un document (carte grise, assurance…) et liez-le à ce véhicule." />;
}

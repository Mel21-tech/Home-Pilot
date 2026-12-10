import { useState } from 'react';
import { db, useKind, type Item } from '../lib/data';
import { addMonths, daysBetween, fDate, parse, relDay, today, ymd } from '../lib/dates';
import type { FileRef } from '../lib/model';
import { eur } from '../lib/money';
import { DeleteButton, Empty, F, FileButton, Modal, run, Thumb } from '../components/ui';

/** Garantie / facture d'un achat (type `warranty`). */
export interface WarrantyData { name: string; store?: string; bought: string; until?: string; price?: number; files: FileRef[]; notes?: string }

/** Garanties et factures : photo du ticket, fin de garantie, alerte 30 jours avant. */
export function Warranties() {
  const list = useKind<WarrantyData>('warranty');
  const [edit, setEdit] = useState<Item<WarrantyData> | 'new' | null>(null);
  const sorted = [...list].sort((a, b) => ((a.data.until ?? '9999') < (b.data.until ?? '9999') ? -1 : 1));
  const active = sorted.filter((w) => !w.data.until || w.data.until >= today());
  const expired = sorted.filter((w) => w.data.until && w.data.until < today());
  return (
    <section className="card panel">
      <div className="inline" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <h3 className="eyebrow" style={{ margin: 0 }}>Garanties & factures</h3>
        <button className="btn btn-gold btn-sm" onClick={() => setEdit('new')}>＋ Achat</button>
      </div>
      {!list.length ? <Empty title="Aucun achat enregistré" text="Électroménager, téléphone, ordi : prends le ticket en photo, on te prévient avant la fin de la garantie." /> : (
        <div className="list">
          {[...active, ...expired].map((w) => {
            const d = w.data.until ? daysBetween(new Date(), parse(w.data.until)) : null;
            return (
              <div key={w.id} className={`li ${d != null && d < 0 ? 'is-done' : ''}`} onClick={() => setEdit(w)} style={{ cursor: 'pointer' }}>
                <div className="li__main"><strong>{w.data.name}</strong><small>{[w.data.store, `acheté le ${fDate(w.data.bought)}`, w.data.files.length ? `${w.data.files.length} justificatif${w.data.files.length > 1 ? 's' : ''}` : 'pas de justificatif'].filter(Boolean).join(' · ')}</small></div>
                <div className="li__side">
                  {w.data.price != null && <span className="amount">{eur(w.data.price)}</span>}
                  {w.data.until && <span className={`tag ${d! < 0 ? '' : d! <= 30 ? 'tag--gold' : ''}`}>{d! < 0 ? 'Expirée' : `Garantie ${relDay(w.data.until)}`}</span>}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {edit && <WarrantyModal item={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </section>
  );
}

function WarrantyModal({ item, onClose }: { item?: Item<WarrantyData>; onClose: () => void }) {
  const [d, setD] = useState<WarrantyData>(item?.data ?? { name: '', bought: today(), until: ymd(addMonths(new Date(), 24)), files: [] });
  const years = (n: number) => setD({ ...d, until: ymd(addMonths(parse(d.bought), 12 * n)) });
  const save = async () => { if (item) await run(db.update(item.id, d), 'Achat modifié'); else await run(db.create('warranty', d), 'Achat enregistré'); onClose(); };
  return (
    <Modal open onClose={onClose} title={item ? d.name : 'Nouvel achat'} footer={<>{item && <span className="spacer"><DeleteButton id={item.id} label="cet achat" after={onClose} /></span>}<button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-gold" disabled={!d.name.trim()} onClick={save}>Enregistrer</button></>}>
      <F label="Produit" full><input className="input" value={d.name} placeholder="ex. Lave-linge Bosch" onChange={(e) => setD({ ...d, name: e.target.value })} /></F>
      <F label="Magasin"><input className="input" value={d.store ?? ''} onChange={(e) => setD({ ...d, store: e.target.value })} /></F>
      <F label="Prix (€)"><input className="input" type="number" min={0} value={d.price ?? ''} onChange={(e) => setD({ ...d, price: e.target.value ? +e.target.value : undefined })} /></F>
      <F label="Date d’achat"><input className="input" type="date" value={d.bought} onChange={(e) => setD({ ...d, bought: e.target.value })} /></F>
      <F label="Fin de garantie" hint={<span className="inline" style={{ gap: 6 }}>{[1, 2, 3, 5].map((n) => <button type="button" key={n} className="btn btn-sm" onClick={() => years(n)}>{n} an{n > 1 ? 's' : ''}</button>)}</span>}><input className="input" type="date" value={d.until ?? ''} onChange={(e) => setD({ ...d, until: e.target.value || undefined })} /></F>
      <F label="Ticket, facture, notice" full>
        <div className="inline" style={{ gap: 8, flexWrap: 'wrap' }}>
          {d.files.map((f, i) => <Thumb key={f.path} file={f} onRemove={() => setD({ ...d, files: d.files.filter((_, j) => j !== i) })} />)}
          <FileButton accept="image/*,application/pdf" multiple folder="warranties" label="＋ Photo / PDF" onFiles={(f) => setD((x) => ({ ...x, files: [...x.files, ...f] }))} />
        </div>
      </F>
      <F label="Notes" full><textarea className="input" value={d.notes ?? ''} placeholder="N° de série, SAV, contact…" onChange={(e) => setD({ ...d, notes: e.target.value })} /></F>
    </Modal>
  );
}

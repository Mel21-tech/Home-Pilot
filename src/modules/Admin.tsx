import { Warranties } from './Warranties';
import { useMemo, useState } from 'react';
import { db, useKind, useMembers, memberName, type Item, type FileRef } from '../lib/data';
import { addMonths, fDate, relDay, today, ymd } from '../lib/dates';
import { useDeadlines } from '../lib/deadlines';
import type { DocumentData, EventData, FolderData, ProcedureData, ProjectData, TripData, VehicleData } from '../lib/types';
import { Checklist, DeleteButton, Empty, F, FileButton, HistoryList, ModHeader, Modal, Progress, run, Tabs, Thumb, useFileUrl } from '../components/ui';
import { DeadlineList } from './Calendar';

export const DOC_CATS = ['Identité', 'Contrat', 'Assurance', 'Facture', 'Logement', 'Banque', 'Impôts', 'Santé', 'Travail', 'Véhicule', 'Garantie', 'Autre'];
/** Classement automatique : suggère une catégorie d'après le nom du fichier ou le titre. */
const RULES: [RegExp, string][] = [
  [/carte.?(d.?)?identit|passeport|cni|permis|livret.?famille|acte.?naissance/i, 'Identité'],
  [/assuran|mutuelle|attestation.?d.?assurance|maif|macif|axa|allianz|matmut|groupama/i, 'Assurance'],
  [/factur|invoice|edf|engie|free|orange|sfr|bouygues|veolia|ticket/i, 'Facture'],
  [/bail|loyer|quittance|etat.?des.?lieux|copro|logement|habitation|syndic/i, 'Logement'],
  [/contrat|convention|avenant|abonnement|cgv/i, 'Contrat'],
  [/imp[oô]t|avis.?d.?imposition|taxe|urssaf|dgfip/i, 'Impôts'],
  [/rib|relev[eé]|banque|pr[eê]t|credit|cr[ée]dit/i, 'Banque'],
  [/ordonnance|m[ée]decin|sant[ée]|cpam|ameli|analyse|vaccin/i, 'Santé'],
  [/fiche.?de.?paie|bulletin|salaire|employeur|apprenti|attestation.?employeur/i, 'Travail'],
  [/carte.?grise|immatricul|contr[oô]le.?technique|v[ée]hicule|voiture|garage/i, 'Véhicule'],
  [/garantie|bon.?de.?garantie|notice/i, 'Garantie'],
];
export const guessCategory = (s: string) => RULES.find(([r]) => r.test(s))?.[1] ?? 'Autre';
const cleanTitle = (name: string) => name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();

export default function AdminPage() {
  const [tab, setTab] = useState<'docs' | 'deadlines' | 'procedures' | 'warranty'>('docs');
  const deadlines = useDeadlines(120);
  const procedures = useKind<ProcedureData>('procedure');
  return (
    <div className="mod">
      <ModHeader eyebrow="Bureau" title="Administration & documents" lead="Contrats, assurances, factures et démarches, classés et datés." />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'docs', label: 'Bibliothèque' }, { id: 'deadlines', label: 'Échéances', count: deadlines.filter((d) => d.days <= 30).length }, { id: 'procedures', label: 'Démarches', count: procedures.filter((p) => p.data.status !== 'terminée').length }, { id: 'warranty', label: 'Garanties' }]} />
      {tab === 'docs' && <Library />}
      {tab === 'deadlines' && <section className="card panel">{deadlines.length ? <DeadlineList list={deadlines} /> : <Empty title="Aucune échéance dans les 4 prochains mois" text="Ajoutez une date d’expiration à un document (passeport, assurance…) : elle apparaîtra ici et sur l’accueil avant qu’il soit trop tard." action={<button className="btn btn-gold" onClick={() => setTab('docs')}>Importer un document</button>} />}</section>}
      {tab === 'procedures' && <Procedures list={procedures} />}
      {tab === 'warranty' && <Warranties />}
    </div>
  );
}

function Library() {
  const docs = useKind<DocumentData>('document');
  const folders = useKind<FolderData>('folder');
  const [folder, setFolder] = useState<string | 'all' | 'fav' | 'expiring'>('all');
  const [cat, setCat] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Item<DocumentData> | { files: FileRef[] } | null>(null);
  const [newFolder, setNewFolder] = useState('');
  const list = useMemo(() => docs.filter((d) =>
    (folder === 'all' || (folder === 'fav' ? d.data.favorite : folder === 'expiring' ? d.data.expires && d.data.expires <= addMonthsStr(2) : d.data.folder_id === folder)) &&
    (!cat || d.data.category === cat) &&
    (!q || `${d.data.title} ${d.data.notes ?? ''} ${d.data.tags?.join(' ') ?? ''} ${d.data.file.name}`.toLowerCase().includes(q.toLowerCase()))), [docs, folder, cat, q]);

  return (
    <div className="grid-3 docs-layout" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,3fr)', alignItems: 'start' }}>
      <aside className="card panel">
        <h3 className="eyebrow">Dossiers</h3>
        <div className="list">
          {([['all', 'Tous les documents', docs.length], ['fav', '★ Favoris', docs.filter((d) => d.data.favorite).length], ['expiring', 'Expirent bientôt', docs.filter((d) => d.data.expires && d.data.expires <= addMonthsStr(2)).length]] as const).map(([id, l, n]) => (
            <button key={id} className={`li folder-btn ${folder === id ? 'is-on' : ''}`} onClick={() => setFolder(id)}><span className="li__main"><strong>{l}</strong></span><span className="tag">{n}</span></button>
          ))}
          {folders.map((f) => (
            <button key={f.id} className={`li folder-btn ${folder === f.id ? 'is-on' : ''}`} onClick={() => setFolder(f.id)}>
              <span className="swatch" style={{ background: f.data.color ?? '#e2c497' }} /><span className="li__main"><strong>{f.data.name}</strong></span><span className="tag">{docs.filter((d) => d.data.folder_id === f.id).length}</span>
            </button>
          ))}
        </div>
        <div className="checklist__add"><input className="input" placeholder="Nouveau dossier" value={newFolder} onChange={(e) => setNewFolder(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && newFolder.trim()) { run(db.create<FolderData>('folder', { name: newFolder.trim() })); setNewFolder(''); } }} />
          <button className="btn" onClick={() => { if (!newFolder.trim()) return; run(db.create<FolderData>('folder', { name: newFolder.trim() })); setNewFolder(''); }}>＋</button></div>
        {typeof folder === 'string' && !['all', 'fav', 'expiring'].includes(folder) && <div style={{ marginTop: 10 }}><DeleteButton id={folder} label="ce dossier (les documents restent dans la bibliothèque)" after={() => setFolder('all')} /></div>}
      </aside>
      <section className="card panel">
        <div className="inline docs-toolbar" style={{ marginBottom: 14 }}>
          <input className="input" placeholder="Rechercher un document…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="input" value={cat} onChange={(e) => setCat(e.target.value)} style={{ flex: '0 1 180px' }}><option value="">Toutes catégories</option>{DOC_CATS.map((c) => <option key={c}>{c}</option>)}</select>
          <FileButton className="btn btn-gold" label="＋ Importer" multiple folder="documents" onFiles={(fs) => setOpen({ files: fs })} />
        </div>
        {list.length ? <div className="list">{list.map((d) => (
          <div key={d.id} className="li" onClick={() => setOpen(d)} style={{ cursor: 'pointer' }}>
            <Thumb file={d.data.file} size={46} />
            <div className="li__main"><strong>{d.data.favorite ? '★ ' : ''}{d.data.title}</strong><small>{d.data.category} · {fDate(d.created_at.slice(0, 10))}{d.data.versions.length > 1 ? ` · v${d.data.versions.length}` : ''}</small></div>
            <div className="li__side">{d.data.expires && <span className={`tag ${d.data.expires < today() ? 'tag--danger' : d.data.expires <= addMonthsStr(1) ? 'tag--gold' : ''}`}>expire {relDay(d.data.expires)}</span>}</div>
          </div>
        ))}</div> : docs.length ? <Empty title="Aucun document ne correspond" text="Essayez un autre mot ou une autre catégorie." />
          : <Empty title="Rangez vos papiers une fois pour toutes" text="Importez un PDF ou une photo (bail, assurance, carte grise…) : la catégorie est proposée d’après le nom du fichier, et une date d’expiration vous prévient à temps."
            action={<FileButton className="btn btn-gold" label="Importer un premier document" multiple folder="documents" onFiles={(fs) => setOpen({ files: fs })} />} />}
      </section>
      {open && ('files' in open ? <ImportModal files={open.files} folder={typeof folder === 'string' && !['all', 'fav', 'expiring'].includes(folder) ? folder : null} onClose={() => setOpen(null)} /> : <DocModal item={open} onClose={() => setOpen(null)} />)}
    </div>
  );
}
const addMonthsStr = (n: number) => ymd(addMonths(new Date(), n));

function ImportModal({ files, folder, onClose }: { files: FileRef[]; folder: string | null; onClose: () => void }) {
  const [rows, setRows] = useState(files.map((f) => ({ file: f, title: cleanTitle(f.name), category: guessCategory(f.name) })));
  const save = async () => {
    for (const r of rows) await run(db.create<DocumentData>('document', { title: r.title || r.file.name, category: r.category, folder_id: folder, file: r.file, versions: [r.file] }));
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={`Importer ${files.length} document(s)`} footer={<><button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-gold" onClick={save}>Classer</button></>}>
      <div className="info-box">Catégorie proposée automatiquement d’après le nom du fichier — modifiable.</div>
      {rows.map((r, i) => (
        <div key={r.file.path} className="inline">
          <Thumb file={r.file} size={46} />
          <input className="input" value={r.title} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, title: e.target.value, category: x.category === guessCategory(x.title) ? guessCategory(e.target.value + ' ' + x.file.name) : x.category } : x)))} />
          <select className="input" value={r.category} style={{ flex: '0 1 150px' }} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, category: e.target.value } : x)))}>{DOC_CATS.map((c) => <option key={c}>{c}</option>)}</select>
        </div>
      ))}
    </Modal>
  );
}

function DocModal({ item, onClose }: { item: Item<DocumentData>; onClose: () => void }) {
  const folders = useKind<FolderData>('folder');
  const events = useKind<EventData>('event'), projects = useKind<ProjectData>('project'), vehicles = useKind<VehicleData>('vehicle'), trips = useKind<TripData>('trip');
  const members = useMembers();
  const [tab, setTab] = useState<'d' | 'v' | 'h'>('d');
  const [d, setD] = useState(item.data);
  const set = (p: Partial<DocumentData>) => setD((x) => ({ ...x, ...p }));
  const url = useFileUrl(d.file.path);
  const save = async () => { await run(db.update(item.id, d), 'Document mis à jour'); onClose(); };
  const isImg = d.file.type.startsWith('image/'), isPdf = d.file.type === 'application/pdf';
  return (
    <Modal open onClose={onClose} wide title={d.title} footer={<><span className="spacer"><DeleteButton id={item.id} label="ce document" after={onClose} /></span><button className="btn" onClick={onClose}>Fermer</button><button className="btn btn-gold" onClick={save}>Enregistrer</button></>}>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'd', label: 'Document' }, { id: 'v', label: 'Versions', count: d.versions.length }, { id: 'h', label: 'Historique' }]} />
      {tab === 'd' && <>
        <div className="doc-preview">
          {url && isImg && <img src={url} alt={d.title} />}
          {url && isPdf && <iframe src={url} title={d.title} />}
          {!isImg && !isPdf && <p className="muted">Aperçu non disponible pour ce format.</p>}
          {url && <a className="btn btn-sm" href={url} target="_blank" rel="noreferrer">Ouvrir le fichier ↗</a>}
        </div>
        <F label="Titre" full><input className="input" value={d.title} onChange={(e) => set({ title: e.target.value })} /></F>
        <F label="Catégorie"><select className="input" value={d.category} onChange={(e) => set({ category: e.target.value })}>{DOC_CATS.map((c) => <option key={c}>{c}</option>)}</select></F>
        <F label="Dossier"><select className="input" value={d.folder_id ?? ''} onChange={(e) => set({ folder_id: e.target.value || null })}><option value="">Aucun</option>{folders.map((f) => <option key={f.id} value={f.id}>{f.data.name}</option>)}</select></F>
        <F label="Date d’expiration"><input className="input" type="date" value={d.expires ?? ''} onChange={(e) => set({ expires: e.target.value || undefined })} /></F>
        <F label="Rappel avant expiration"><select className="input" value={d.remind_days ?? 30} onChange={(e) => set({ remind_days: +e.target.value })}>{[7, 15, 30, 60, 90].map((n) => <option key={n} value={n}>{n} jours avant</option>)}</select></F>
        <label className="switch"><input type="checkbox" checked={!!d.favorite} onChange={(e) => set({ favorite: e.target.checked })} /> Favori</label>
        <F label="Mots-clés" full><input className="input" value={d.tags?.join(', ') ?? ''} placeholder="séparés par des virgules" onChange={(e) => set({ tags: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} /></F>
        <F label="Lier à un événement"><select className="input" value={d.links?.event ?? ''} onChange={(e) => set({ links: { ...d.links, event: e.target.value || undefined } })}><option value="">—</option>{events.map((x) => <option key={x.id} value={x.id}>{x.data.title}</option>)}</select></F>
        <F label="Lier à un projet"><select className="input" value={d.links?.project ?? ''} onChange={(e) => set({ links: { ...d.links, project: e.target.value || undefined } })}><option value="">—</option>{projects.map((x) => <option key={x.id} value={x.id}>{x.data.name}</option>)}</select></F>
        <F label="Lier à un véhicule"><select className="input" value={d.links?.vehicle ?? ''} onChange={(e) => set({ links: { ...d.links, vehicle: e.target.value || undefined } })}><option value="">—</option>{vehicles.map((x) => <option key={x.id} value={x.id}>{x.data.name}</option>)}</select></F>
        <F label="Lier à un voyage"><select className="input" value={d.links?.trip ?? ''} onChange={(e) => set({ links: { ...d.links, trip: e.target.value || undefined } })}><option value="">—</option>{trips.map((x) => <option key={x.id} value={x.id}>{x.data.destination}</option>)}</select></F>
        <F label="Notes" full><textarea className="input" value={d.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} /></F>
      </>}
      {tab === 'v' && <>
        <div className="list">{[...d.versions].reverse().map((v, i) => (
          <div key={v.path} className="li"><Thumb file={v} size={42} /><div className="li__main"><strong>{i === 0 ? 'Version actuelle' : `Version ${d.versions.length - i}`}</strong><small>{v.name} · {v.at ? new Date(v.at).toLocaleDateString('fr-FR') : ''} · {memberName(members, v.by)}</small></div>
            {i > 0 && <button className="btn btn-sm" onClick={() => set({ file: v })}>Remettre en actuelle</button>}</div>
        ))}</div>
        <FileButton label="＋ Nouvelle version" folder="documents" onFiles={([f]) => set({ file: f, versions: [...d.versions, f] })} />
        <small className="muted">Pensez à enregistrer après l’ajout d’une version.</small>
      </>}
      {tab === 'h' && <HistoryList itemId={item.id} />}
    </Modal>
  );
}

function Procedures({ list }: { list: Item<ProcedureData>[] }) {
  const [open, setOpen] = useState<Item<ProcedureData> | 'new' | null>(null);
  return (
    <section className="card panel">
      <div className="panel__head"><h3 className="eyebrow">Démarches en cours</h3><button className="btn btn-sm btn-gold" onClick={() => setOpen('new')}>＋ Démarche</button></div>
      <div className="list">{list.map((p) => {
        const done = p.data.steps.filter((s) => s.done).length;
        return (
          <div key={p.id} className="li" onClick={() => setOpen(p)} style={{ cursor: 'pointer', flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><strong>{p.data.title}</strong><span className="row-actions"><span className="tag">{p.data.status}</span>{p.data.due && <span className={`tag ${p.data.due < today() && p.data.status !== 'terminée' ? 'tag--danger' : ''}`}>{relDay(p.data.due)}</span>}</span></div>
            <Progress value={done} max={Math.max(1, p.data.steps.length)} /><small className="muted">{done}/{p.data.steps.length} étapes</small>
          </div>
        );
      })}</div>
      {!list.length && <Empty title="Aucune démarche" text="Renouvellement de passeport, déclaration d’impôts, changement d’adresse… découpez-les en étapes." />}
      {open && <ProcModal item={open === 'new' ? undefined : open} onClose={() => setOpen(null)} />}
    </section>
  );
}
function ProcModal({ item, onClose }: { item?: Item<ProcedureData>; onClose: () => void }) {
  const [d, setD] = useState<ProcedureData>(item?.data ?? { title: '', steps: [], status: 'à faire' });
  const save = async () => { if (!d.title.trim()) return; const status = d.steps.length && d.steps.every((s) => s.done) ? 'terminée' : d.status; if (item) await run(db.update(item.id, { ...d, status })); else await run(db.create('procedure', { ...d, status }), 'Démarche créée'); onClose(); };
  return (
    <Modal open onClose={onClose} title={item ? d.title : 'Nouvelle démarche'} footer={<>{item && <span className="spacer"><DeleteButton id={item.id} label="cette démarche" after={onClose} /></span>}<button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-gold" onClick={save}>Enregistrer</button></>}>
      <F label="Démarche" full><input className="input" autoFocus={!item} value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} /></F>
      <F label="Échéance"><input className="input" type="date" value={d.due ?? ''} onChange={(e) => setD({ ...d, due: e.target.value || undefined })} /></F>
      <F label="Statut"><select className="input" value={d.status} onChange={(e) => setD({ ...d, status: e.target.value as ProcedureData['status'] })}>{['à faire', 'en cours', 'terminée'].map((s) => <option key={s}>{s}</option>)}</select></F>
      <F label="Étapes" full><Checklist items={d.steps} onChange={(steps) => setD({ ...d, steps })} placeholder="Ajouter une étape" /></F>
      <F label="Notes" full><textarea className="input" value={d.notes ?? ''} onChange={(e) => setD({ ...d, notes: e.target.value })} /></F>
    </Modal>
  );
}

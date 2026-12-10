import { MealPlanner } from './Meals';
import { guessRayon } from '../lib/rayons';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { db, useKind, useMe, useMembers, type Item } from '../lib/data';
import type { ActivityData, DocumentData, ShoppingData, StockData, TaskData } from '../lib/types';
import { confirmDialog, Empty, F, ModHeader, Modal, Progress, run, Stat, Tabs, num } from '../components/ui';
import { Avatar } from '../components/Avatar';
import { HabitsPanel, RemindersPanel, TaskBoard, TaskModal } from './shared';
import { fDate, today } from '../lib/dates';
import { eur } from '../lib/money';

/* =========================== SALON — Vie quotidienne =========================== */
export function LivingPage() {
  const [tab, setTab] = useState<'tasks' | 'split' | 'house' | 'habits'>('tasks');
  const tasks = useKind<TaskData>('task');
  const open = tasks.filter((t) => !t.data.done);
  const late = open.filter((t) => t.data.due && t.data.due < today());
  const doneMonth = tasks.reduce((n, t) => n + (t.data.log ?? []).filter((l) => l.at.slice(0, 7) === today().slice(0, 7)).length, 0);
  return (
    <div className="mod">
      <ModHeader eyebrow="Cuisine" title="Vie quotidienne" lead="Les tâches, leur répartition, l’entretien de la maison et vos habitudes." />
      <div className="stats">
        <Stat label="À faire" value={open.length} />
        <Stat label="En retard" value={late.length} tone={late.length ? 'danger' : 'ok'} />
        <Stat label="Réalisées ce mois" value={doneMonth} tone="warn" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'tasks', label: 'Tâches ménagères' }, { id: 'split', label: 'Répartition' }, { id: 'house', label: 'Réparations & entretien' }, { id: 'habits', label: 'Habitudes & rappels' }]} />
      {tab === 'tasks' && <TaskBoard areas={['ménage', 'courses', 'administratif', 'autre']} defaultArea="ménage" title="Tâches de la maison" />}
      {tab === 'split' && <Split tasks={tasks} />}
      {tab === 'house' && <House />}
      {tab === 'habits' && <div className="grid-2" style={{ alignItems: 'start' }}><HabitsPanel scope="common" title="Habitudes & défis communs" /><div style={{ display: 'grid', gap: 16 }}><RemindersPanel scope="common" title="Rappels du foyer" /><CommonActivities /></div></div>}
    </div>
  );
}

function Split({ tasks }: { tasks: Item<TaskData>[] }) {
  const members = useMembers();
  const month = today().slice(0, 7);
  const stats = members.map((m) => ({
    m,
    assigned: tasks.filter((t) => !t.data.done && t.data.assignee === m.id).length,
    done: tasks.reduce((n, t) => n + (t.data.log ?? []).filter((l) => l.by === m.id && l.at.slice(0, 7) === month).length, 0),
  }));
  const total = Math.max(1, stats.reduce((s, x) => s + x.done, 0));
  const unassigned = tasks.filter((t) => !t.data.done && !t.data.assignee);
  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <section className="card panel">
        <h3 className="eyebrow">Ce mois-ci</h3>
        <div className="list">{stats.map(({ m, assigned, done }) => (
          <div key={m.id} className="li" style={{ flexWrap: 'wrap' }}>
            <Avatar user={m} size={36} />
            <div className="li__main"><strong>{m.name}</strong><small>{done} réalisée(s) · {assigned} en cours</small></div>
            <span className="amount">{Math.round((done / total) * 100)} %</span>
            <div style={{ width: '100%' }}><Progress value={done} max={total} /></div>
          </div>
        ))}</div>
      </section>
      <section className="card panel">
        <h3 className="eyebrow">Sans attribution</h3>
        {unassigned.length ? <div className="list">{unassigned.map((t) => (
          <div key={t.id} className="li"><div className="li__main"><strong>{t.data.title}</strong><small>{t.data.area}</small></div>
            <select className="input" style={{ height: 38, width: 150 }} value="" onChange={(e) => run(db.update<TaskData>(t.id, { assignee: e.target.value }), 'Tâche attribuée')}>
              <option value="">Attribuer…</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select></div>
        ))}</div> : <Empty title="Tout est attribué" />}
      </section>
    </div>
  );
}

function House() {
  const docs = useKind<DocumentData>('document').filter((d) => d.data.category === 'Logement');
  const repairs = useKind<TaskData>('task').filter((t) => (t.data.area === 'réparation' || t.data.area === 'entretien'));
  const cost = repairs.filter((t) => !t.data.done).reduce((s, t) => s + (t.data.cost ?? 0), 0);
  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <div style={{ display: 'grid', gap: 16 }}>
        <TaskBoard areas={['réparation', 'entretien']} defaultArea="réparation" title="Réparations & entretien" />
        {cost > 0 && <div className="info-box">Coût estimé des travaux en attente : <strong>{eur(cost)}</strong></div>}
      </div>
      <section className="card panel">
        <div className="panel__head"><h3 className="eyebrow">Documents du logement</h3><Link className="btn btn-sm" to="/espace/administration">Bureau →</Link></div>
        {docs.length ? <div className="list">{docs.map((d) => <div key={d.id} className="li"><div className="li__main"><strong>{d.data.title}</strong><small>{d.data.expires ? `Expire le ${fDate(d.data.expires)}` : d.data.file.name}</small></div></div>)}</div>
          : <Empty title="Aucun document « Logement »" text="Bail, assurance habitation, factures d’énergie : ajoutez-les dans le Bureau avec la catégorie Logement." />}
      </section>
    </div>
  );
}

function CommonActivities() {
  const acts = useKind<ActivityData>('activity').filter((a) => a.data.scope === 'common');
  return (
    <section className="card panel">
      <div className="panel__head"><h3 className="eyebrow">Activités communes</h3><Link className="btn btn-sm" to="/espace/activites">Jardin →</Link></div>
      {acts.length ? <div className="list">{acts.map((a) => <div key={a.id} className="li"><span className="swatch" style={{ background: a.data.color }} /><div className="li__main"><strong>{a.data.name}</strong><small>{a.data.sport}</small></div></div>)}</div> : <p className="muted">Aucune activité commune pour l’instant.</p>}
    </section>
  );
}

/* =========================== CUISINE — Organisation domestique =========================== */
const RAYONS = ['Fruits & légumes', 'Frais', 'Boucherie', 'Épicerie', 'Boissons', 'Surgelés', 'Hygiène', 'Entretien', 'Autre'];

export function KitchenPage() {
  const [tab, setTab] = useState<'list' | 'meals' | 'stock' | 'tasks'>('list');
  const shop = useKind<ShoppingData>('shopping');
  const stock = useKind<StockData>('stock');
  const low = stock.filter((s) => s.data.min != null && s.data.qty <= (s.data.min ?? 0));
  return (
    <div className="mod">
      <ModHeader eyebrow="Cuisine" title="Organisation domestique" lead="Courses partagées en temps réel, repas de la semaine, stocks et tâches de cuisine." />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'list', label: 'Liste de courses', count: shop.filter((s) => !s.data.checked).length }, { id: 'meals', label: 'Repas de la semaine' }, { id: 'stock', label: 'Stocks', count: low.length }, { id: 'tasks', label: 'Tâches cuisine' }]} />
      {tab === 'list' && <Shopping items={shop} />}
      {tab === 'meals' && <MealPlanner />}
      {tab === 'stock' && <Stock items={stock} shop={shop} />}
      {tab === 'tasks' && <TaskBoard areas={['cuisine', 'courses']} defaultArea="cuisine" title="Tâches de cuisine" />}
    </div>
  );
}

function Shopping({ items }: { items: Item<ShoppingData>[] }) {
  const me = useMe();
  const [name, setName] = useState('');
  const [qty, setQty] = useState('');
  const [rayon, setRayon] = useState('Autre');
  const add = () => { if (!name.trim()) return; run(db.create<ShoppingData>('shopping', { name: name.trim(), qty, rayon: rayon === 'Autre' ? guessRayon(name) : rayon, by: me.id })); setName(''); setQty(''); };
  const groups = RAYONS.map((r) => ({ r, list: items.filter((i) => (i.data.rayon ?? 'Autre') === r && !i.data.checked) })).filter((g) => g.list.length);
  const checked = items.filter((i) => i.data.checked);
  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <section className="card panel">
        <div className="checklist__add" style={{ flexWrap: 'wrap', marginBottom: 14 }}>
          <input className="input" placeholder="Produit à acheter" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <input className="input" placeholder="Qté" value={qty} onChange={(e) => setQty(e.target.value)} style={{ flex: '0 1 80px' }} />
          <select className="input" value={rayon} onChange={(e) => setRayon(e.target.value)} style={{ flex: '0 1 170px' }}>{RAYONS.map((r) => <option key={r}>{r}</option>)}</select>
          <button className="btn btn-gold" onClick={add}>＋</button>
        </div>
        {groups.map((g) => (
          <div key={g.r} style={{ marginBottom: 12 }}>
            <h4 className="eyebrow" style={{ margin: '6px 0' }}>{g.r}</h4>
            <div className="list">{g.list.map((i) => (
              <div key={i.id} className="li">
                <button className="tick" onClick={() => run(db.update<ShoppingData>(i.id, { checked: true }))} aria-label="Acheté" />
                <div className="li__main"><strong>{i.data.name}</strong>{i.data.qty && <small>{i.data.qty}</small>}</div>
                <button className="check__x" onClick={() => run(db.remove(i.id))} aria-label="Retirer">✕</button>
              </div>
            ))}</div>
          </div>
        ))}
        {!groups.length && <Empty title="La liste est vide" text="Ajoutez un produit : il apparaît instantanément chez l’autre membre." />}
      </section>
      <section className="card panel">
        <div className="panel__head"><h3 className="eyebrow">Dans le panier ({checked.length})</h3>
          {checked.length > 0 && <button className="btn btn-sm" onClick={async () => { if (await confirmDialog({ title: 'Vider le panier ?', message: `${checked.length} produit(s) cochés seront retirés de la liste.`, confirm: 'Vider' })) checked.forEach((c) => db.remove(c.id)); }}>Vider</button>}</div>
        <div className="list">{checked.map((i) => (
          <div key={i.id} className="li is-done"><button className="tick is-on" onClick={() => run(db.update<ShoppingData>(i.id, { checked: false }))}>✓</button><div className="li__main"><strong>{i.data.name}</strong></div></div>
        ))}</div>
        {!checked.length && <p className="muted">Cochez les produits au fur et à mesure.</p>}
      </section>
    </div>
  );
}

function Stock({ items, shop }: { items: Item<StockData>[]; shop: Item<ShoppingData>[] }) {
  const me = useMe();
  const [open, setOpen] = useState<Item<StockData> | 'new' | null>(null);
  const toList = (s: Item<StockData>) => {
    if (shop.some((x) => !x.data.checked && x.data.name.toLowerCase() === s.data.name.toLowerCase())) return;
    run(db.create<ShoppingData>('shopping', { name: s.data.name, rayon: 'Épicerie', by: me.id }), `${s.data.name} ajouté à la liste`);
  };
  return (
    <section className="card panel">
      <div className="panel__head"><h3 className="eyebrow">Placards, frigo, réserve</h3><button className="btn btn-sm btn-gold" onClick={() => setOpen('new')}>＋ Produit</button></div>
      <div className="list">{items.map((s) => {
        const low = s.data.min != null && s.data.qty <= s.data.min;
        return (
          <div key={s.id} className="li">
            <div className="li__main" onClick={() => setOpen(s)}><strong>{s.data.name}</strong><small>{s.data.place ?? '—'}{s.data.min != null ? ` · seuil ${s.data.min}` : ''}</small></div>
            <div className="li__side">
              {low && <button className="tag tag--danger" style={{ cursor: 'pointer', background: 'none' }} onClick={() => toList(s)}>Bas · ajouter à la liste</button>}
              <button className="icon-btn" onClick={() => run(db.update<StockData>(s.id, { qty: Math.max(0, s.data.qty - 1) }))} aria-label="Moins">−</button>
              <span className="amount" style={{ minWidth: 40, textAlign: 'center' }}>{s.data.qty}{s.data.unit ? ' ' + s.data.unit : ''}</span>
              <button className="icon-btn" onClick={() => run(db.update<StockData>(s.id, { qty: s.data.qty + 1 }))} aria-label="Plus">+</button>
            </div>
          </div>
        );
      })}</div>
      {!items.length && <Empty title="Aucun stock suivi" text="Indiquez un seuil : quand un produit passe en dessous, Home Pilot propose de l’ajouter aux courses." />}
      {open && <StockModal item={open === 'new' ? undefined : open} onClose={() => setOpen(null)} />}
    </section>
  );
}

function StockModal({ item, onClose }: { item?: Item<StockData>; onClose: () => void }) {
  const [d, setD] = useState<StockData>(item?.data ?? { name: '', qty: 1, unit: '', min: 1, place: 'Placard' });
  const save = async () => { if (!d.name.trim()) return; if (item) await run(db.update(item.id, d)); else await run(db.create('stock', d)); onClose(); };
  return (
    <Modal open onClose={onClose} title={item ? d.name : 'Nouveau produit'} footer={<>{item && <button className="btn btn-ghost danger-text spacer" onClick={() => { db.remove(item.id); onClose(); }}>Supprimer</button>}<button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-gold" onClick={save}>Enregistrer</button></>}>
      <F label="Produit" full><input className="input" autoFocus value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></F>
      <F label="Quantité"><input className="input" inputMode="decimal" value={d.qty} onChange={(e) => setD({ ...d, qty: num(e.target.value) })} /></F>
      <F label="Unité"><input className="input" value={d.unit ?? ''} placeholder="paquet, L, kg…" onChange={(e) => setD({ ...d, unit: e.target.value })} /></F>
      <F label="Seuil d’alerte"><input className="input" inputMode="decimal" value={d.min ?? ''} onChange={(e) => setD({ ...d, min: e.target.value === '' ? undefined : num(e.target.value) })} /></F>
      <F label="Emplacement"><select className="input" value={d.place} onChange={(e) => setD({ ...d, place: e.target.value })}>{['Placard', 'Frigo', 'Congélateur', 'Cave', 'Salle de bain', 'Autre'].map((p) => <option key={p}>{p}</option>)}</select></F>
    </Modal>
  );
}

export { TaskModal };

import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { db, useKind, useMe, useMembers, memberName, type Item } from '../lib/data';
import { daysBetween, fDate, fMonth, parse, relDay, today, ymd } from '../lib/dates';
import type { FileRef } from '../lib/model';
import { DeleteButton, Empty, F, FileButton, ModHeader, Modal, run, Tabs, Thumb, useFileUrl } from '../components/ui';
import { Avatar } from '../components/Avatar';

/* ====================================================================
 * Nous deux : nos dates, nos idées de sorties, nos souvenirs, nos envies
 * (types d'éléments `couple_date`, `outing`, `memory`, `wish` — aucune migration)
 * ==================================================================== */
export type DateType = 'anniversaire' | 'rencontre' | 'mariage' | 'fête' | 'autre';
export interface CoupleDateData { title: string; date: string; type: DateType; person?: string; remind?: number; notes?: string }
export type OutingKind = 'resto' | 'sortie' | 'film' | 'série' | 'activité' | 'escapade';
export interface OutingData { title: string; kind: OutingKind; place?: string; link?: string; price?: 1 | 2 | 3; done?: boolean; done_at?: string; rating?: number; notes?: string }
export interface MemoryData { title: string; date: string; place?: string; text?: string; photos: FileRef[] }
export interface WishData { title: string; for: string; link?: string; price?: number; notes?: string; reserved_by?: string; bought?: boolean }

const DATE_ICON: Record<DateType, string> = { anniversaire: '🎂', rencontre: '💞', mariage: '💍', fête: '🎉', autre: '⭐' };
const OUT_ICON: Record<OutingKind, string> = { resto: '🍽️', sortie: '🎟️', film: '🎬', série: '📺', activité: '🧗', escapade: '🚗' };

/** Prochaine date anniversaire (aujourd'hui inclus) et nombre d'années. */
export function nextYearly(date: string) {
  const d = parse(date), now = new Date();
  let n = new Date(now.getFullYear(), d.getMonth(), d.getDate());
  if (daysBetween(now, n) < 0) n = new Date(now.getFullYear() + 1, d.getMonth(), d.getDate());
  return { next: n, years: n.getFullYear() - d.getFullYear(), days: daysBetween(now, n) };
}

type Tab = 'dates' | 'outings' | 'memories' | 'wishes';
export default function CouplePage() {
  const [tab, setTab] = useState<Tab>('dates');
  const [add, setAdd] = useState<Tab | null>(null);
  const label: Record<Tab, string> = { dates: '＋ Date', outings: '＋ Idée', memories: '＋ Souvenir', wishes: '＋ Envie' };
  return (
    <div className="mod">
      <ModHeader eyebrow="Salon" title="Nous deux" lead="Vos dates, vos idées de sorties, vos souvenirs et vos envies."
        actions={<button className="btn btn-gold" onClick={() => setAdd(tab)}>{label[tab]}</button>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'dates', label: 'Nos dates' }, { id: 'outings', label: 'Sorties' }, { id: 'memories', label: 'Souvenirs' }, { id: 'wishes', label: 'Envies' }]} />
      {tab === 'dates' && <Dates onAdd={() => setAdd('dates')} />}
      {tab === 'outings' && <Outings onAdd={() => setAdd('outings')} />}
      {tab === 'memories' && <Memories onAdd={() => setAdd('memories')} />}
      {tab === 'wishes' && <Wishes onAdd={() => setAdd('wishes')} />}
      {add === 'dates' && <DateModal onClose={() => setAdd(null)} />}
      {add === 'outings' && <OutingModal onClose={() => setAdd(null)} />}
      {add === 'memories' && <MemoryModal onClose={() => setAdd(null)} />}
      {add === 'wishes' && <WishModal onClose={() => setAdd(null)} />}
    </div>
  );
}

/* ------------------------------ Nos dates ------------------------------ */
function Dates({ onAdd }: { onAdd: () => void }) {
  const dates = useKind<CoupleDateData>('couple_date');
  const [edit, setEdit] = useState<Item<CoupleDateData> | null>(null);
  const list = useMemo(() => dates.map((d) => ({ d, ...nextYearly(d.data.date) })).sort((a, b) => a.days - b.days), [dates]);
  if (!list.length) return <section className="card panel"><Empty title="Aucune date enregistrée" text="Anniversaires, rencontre, mariage, fêtes : on vous prévient quelques jours avant." action={<button className="btn btn-gold" onClick={onAdd}>＋ Ajouter une date</button>} /></section>;
  const [first, ...rest] = list;
  return (
    <>
      <section className="card couple-hero" onClick={() => setEdit(first.d)}>
        <span className="couple-hero__icon">{DATE_ICON[first.d.data.type]}</span>
        <div>
          <span className="eyebrow">Prochaine date</span>
          <h2 className="display">{first.d.data.title}</h2>
          <p className="muted">{fDate(ymd(first.next))}{first.years > 0 && first.d.data.type !== 'fête' ? ` · ${first.years} an${first.years > 1 ? 's' : ''}` : ''}</p>
        </div>
        <strong className="couple-hero__count">{first.days === 0 ? 'Aujourd’hui 🎉' : first.days === 1 ? 'Demain' : <>J-{first.days}</>}</strong>
      </section>
      {rest.length > 0 && (
        <section className="card panel" style={{ marginTop: 14 }}>
          <div className="list">{rest.map(({ d, next, years, days }) => (
            <div key={d.id} className="li" onClick={() => setEdit(d)} style={{ cursor: 'pointer' }}>
              <span style={{ fontSize: '1.3rem' }}>{DATE_ICON[d.data.type]}</span>
              <div className="li__main"><strong>{d.data.title}</strong><small>{fDate(ymd(next))}{years > 0 && d.data.type !== 'fête' ? ` · ${years} an${years > 1 ? 's' : ''}` : ''}</small></div>
              <span className={`tag ${days <= (d.data.remind ?? 7) ? 'tag--gold' : ''}`}>{relDay(ymd(next))}</span>
            </div>
          ))}</div>
        </section>
      )}
      {edit && <DateModal item={edit} onClose={() => setEdit(null)} />}
    </>
  );
}
function DateModal({ item, onClose }: { item?: Item<CoupleDateData>; onClose: () => void }) {
  const members = useMembers();
  const [d, setD] = useState<CoupleDateData>(item?.data ?? { title: '', date: today(), type: 'anniversaire', remind: 7 });
  const save = async () => { if (item) await run(db.update(item.id, d), 'Date modifiée'); else await run(db.create('couple_date', d), 'Date ajoutée'); onClose(); };
  return (
    <Modal open onClose={onClose} title={item ? d.title : 'Nouvelle date'} footer={<>{item && <span className="spacer"><DeleteButton id={item.id} label="cette date" after={onClose} /></span>}<button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-gold" disabled={!d.title.trim()} onClick={save}>Enregistrer</button></>}>
      <F label="Type" full><div className="seg">{(Object.keys(DATE_ICON) as DateType[]).map((t) => <button type="button" key={t} className={d.type === t ? 'is-on' : ''} onClick={() => setD({ ...d, type: t, title: d.title || (t === 'rencontre' ? 'Notre rencontre' : t === 'mariage' ? 'Notre mariage' : d.title) })}>{DATE_ICON[t]} {t}</button>)}</div></F>
      <F label="Intitulé" full><input className="input" value={d.title} placeholder="ex. Anniversaire de Léa" onChange={(e) => setD({ ...d, title: e.target.value })} /></F>
      <F label="Date (année d’origine)"><input className="input" type="date" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} /></F>
      <F label="Me prévenir"><select className="input" value={d.remind ?? 7} onChange={(e) => setD({ ...d, remind: +e.target.value })}>{[1, 3, 7, 14, 30].map((n) => <option key={n} value={n}>{n} jour{n > 1 ? 's' : ''} avant</option>)}</select></F>
      {d.type === 'anniversaire' && members.length > 0 && <F label="Pour qui" full><select className="input" value={d.person ?? ''} onChange={(e) => setD({ ...d, person: e.target.value || undefined })}><option value="">Quelqu’un d’autre</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></F>}
      <F label="Notes / idées cadeau" full><textarea className="input" value={d.notes ?? ''} onChange={(e) => setD({ ...d, notes: e.target.value })} /></F>
    </Modal>
  );
}

/* ------------------------------- Sorties ------------------------------- */
function Outings({ onAdd }: { onAdd: () => void }) {
  const all = useKind<OutingData>('outing');
  const members = useMembers();
  const [kind, setKind] = useState<OutingKind | 'all'>('all');
  const [pick, setPick] = useState<Item<OutingData> | null>(null);
  const [edit, setEdit] = useState<Item<OutingData> | null>(null);
  const [showDone, setShowDone] = useState(false);
  const todo = all.filter((o) => !o.data.done && (kind === 'all' || o.data.kind === kind));
  const done = all.filter((o) => o.data.done).sort((a, b) => ((a.data.done_at ?? '') < (b.data.done_at ?? '') ? 1 : -1));
  const surprise = () => { if (!todo.length) return; let p = todo[Math.floor(Math.random() * todo.length)]; if (todo.length > 1 && p.id === pick?.id) p = todo.find((x) => x.id !== pick?.id)!; setPick(p); };
  return (
    <>
      <div className="inline" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        <div className="chips">
          <button className={kind === 'all' ? 'is-on' : ''} onClick={() => setKind('all')}>Tout</button>
          {(Object.keys(OUT_ICON) as OutingKind[]).map((k) => <button key={k} className={kind === k ? 'is-on' : ''} onClick={() => setKind(k)}>{OUT_ICON[k]} {k}</button>)}
        </div>
        <button className="btn btn-gold" style={{ marginLeft: 'auto' }} disabled={!todo.length} onClick={surprise}>🎲 Surprends-nous</button>
      </div>
      <AnimatePresence>
        {pick && (
          <motion.section key={pick.id} className="card couple-pick" initial={{ opacity: 0, scale: 0.94, rotateX: 30 }} animate={{ opacity: 1, scale: 1, rotateX: 0 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ type: 'spring', damping: 18, stiffness: 180 }}>
            <span className="eyebrow">Ce soir, c’est…</span>
            <h2 className="display">{OUT_ICON[pick.data.kind]} {pick.data.title}</h2>
            {pick.data.place && <p className="muted">📍 {pick.data.place}</p>}
            <div className="inline" style={{ gap: 8 }}>
              <button className="btn btn-gold" onClick={() => { setEdit(pick); setPick(null); }}>On y va ✓</button>
              <button className="btn" onClick={surprise}>Une autre</button>
              <button className="btn btn-ghost" onClick={() => setPick(null)}>Fermer</button>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
      {todo.length ? (
        <div className="outing-grid">{todo.map((o) => (
          <button key={o.id} className="card outing" onClick={() => setEdit(o)}>
            <span className="outing__icon">{OUT_ICON[o.data.kind]}</span>
            <strong>{o.data.title}</strong>
            <small>{[o.data.kind, o.data.place, o.data.price ? '€'.repeat(o.data.price) : null].filter(Boolean).join(' · ')}</small>
            <small className="muted">Ajouté par {memberName(members, o.owner_id)}</small>
          </button>
        ))}</div>
      ) : <section className="card panel"><Empty title={all.length ? 'Tout est fait dans cette catégorie' : 'Aucune idée pour l’instant'} text="Un resto repéré, un film à voir, une expo : notez-le ici, et laissez le hasard choisir." action={<button className="btn btn-gold" onClick={onAdd}>＋ Ajouter une idée</button>} /></section>}
      {done.length > 0 && (
        <section className="card panel" style={{ marginTop: 14 }}>
          <button className="btn btn-ghost btn-sm" onClick={() => setShowDone((v) => !v)}>{showDone ? '▾' : '▸'} Déjà faits ({done.length})</button>
          {showDone && <div className="list">{done.map((o) => (
            <div key={o.id} className="li" onClick={() => setEdit(o)} style={{ cursor: 'pointer' }}>
              <span>{OUT_ICON[o.data.kind]}</span>
              <div className="li__main"><strong>{o.data.title}</strong><small>{o.data.done_at ? fDate(o.data.done_at) : ''}{o.data.notes ? ` · ${o.data.notes}` : ''}</small></div>
              {o.data.rating ? <span className="amount">{'★'.repeat(o.data.rating)}</span> : null}
            </div>
          ))}</div>}
        </section>
      )}
      {edit && <OutingModal item={edit} onClose={() => setEdit(null)} />}
    </>
  );
}
function OutingModal({ item, onClose }: { item?: Item<OutingData>; onClose: () => void }) {
  const [d, setD] = useState<OutingData>(item?.data ?? { title: '', kind: 'resto' });
  const save = async (patch: Partial<OutingData> = {}) => {
    const next = { ...d, ...patch };
    if (item) await run(db.update(item.id, next), next.done && !item.data.done ? 'Bien joué, c’est noté 🎉' : 'Enregistré'); else await run(db.create('outing', next), 'Idée ajoutée');
    if (next.done && !item?.data.done) await run(db.create<MemoryData>('memory', { title: next.title, date: next.done_at ?? today(), place: next.place, text: next.notes, photos: [] }), 'Ajouté aux souvenirs');
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={item ? d.title : 'Nouvelle idée'} footer={<>{item && <span className="spacer"><DeleteButton id={item.id} label="cette idée" after={onClose} /></span>}<button className="btn" onClick={onClose}>Annuler</button>{item && !d.done && <button className="btn" disabled={!d.title.trim()} onClick={() => save({ done: true, done_at: today() })}>C’est fait ✓</button>}<button className="btn btn-gold" disabled={!d.title.trim()} onClick={() => save()}>Enregistrer</button></>}>
      <F label="Type" full><div className="seg">{(Object.keys(OUT_ICON) as OutingKind[]).map((k) => <button type="button" key={k} className={d.kind === k ? 'is-on' : ''} onClick={() => setD({ ...d, kind: k })}>{OUT_ICON[k]} {k}</button>)}</div></F>
      <F label="Quoi" full><input className="input" value={d.title} placeholder="ex. Le petit italien de la Croix-Rousse" onChange={(e) => setD({ ...d, title: e.target.value })} /></F>
      <F label="Où"><input className="input" value={d.place ?? ''} onChange={(e) => setD({ ...d, place: e.target.value })} /></F>
      <F label="Budget"><div className="seg">{([1, 2, 3] as const).map((p) => <button type="button" key={p} className={d.price === p ? 'is-on' : ''} onClick={() => setD({ ...d, price: d.price === p ? undefined : p })}>{'€'.repeat(p)}</button>)}</div></F>
      <F label="Lien" full><input className="input" value={d.link ?? ''} placeholder="https://…" onChange={(e) => setD({ ...d, link: e.target.value })} /></F>
      {d.done && <F label="Note"><div className="seg">{[1, 2, 3, 4, 5].map((r) => <button type="button" key={r} className={(d.rating ?? 0) >= r ? 'is-on' : ''} onClick={() => setD({ ...d, rating: r })}>★</button>)}</div></F>}
      <F label="Notes" full><textarea className="input" value={d.notes ?? ''} onChange={(e) => setD({ ...d, notes: e.target.value })} /></F>
      {d.link && /^https?:/.test(d.link) && <a className="btn btn-sm" href={d.link} target="_blank" rel="noreferrer noopener">Ouvrir le lien ↗</a>}
    </Modal>
  );
}

/* ------------------------------ Souvenirs ------------------------------ */
function Memories({ onAdd }: { onAdd: () => void }) {
  const all = useKind<MemoryData>('memory');
  const [edit, setEdit] = useState<Item<MemoryData> | null>(null);
  const byMonth = useMemo(() => {
    const m = new Map<string, Item<MemoryData>[]>();
    [...all].sort((a, b) => (a.data.date < b.data.date ? 1 : -1)).forEach((x) => { const k = x.data.date.slice(0, 7); m.set(k, [...(m.get(k) ?? []), x]); });
    return [...m.entries()];
  }, [all]);
  if (!all.length) return <section className="card panel"><Empty title="Votre frise est vide" text="Une soirée, un voyage, une première fois : une photo, deux mots, et ça reste." action={<button className="btn btn-gold" onClick={onAdd}>＋ Premier souvenir</button>} /></section>;
  return (
    <div className="timeline">
      {byMonth.map(([k, list]) => (
        <section key={k} className="timeline__month">
          <h3 className="timeline__label">{fMonth(parse(k + '-01'))}</h3>
          <div className="memory-grid">{list.map((m) => <MemoryCard key={m.id} m={m} onOpen={() => setEdit(m)} />)}</div>
        </section>
      ))}
      {edit && <MemoryModal item={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}
function MemoryCard({ m, onOpen }: { m: Item<MemoryData>; onOpen: () => void }) {
  const url = useFileUrl(m.data.photos[0]?.path);
  return (
    <button className="card memory" onClick={onOpen}>
      <span className="memory__img" style={url ? { backgroundImage: `url("${url}")` } : undefined}>{!url && '✨'}{m.data.photos.length > 1 && <i>+{m.data.photos.length - 1}</i>}</span>
      <strong>{m.data.title}</strong>
      <small>{fDate(m.data.date)}{m.data.place ? ` · ${m.data.place}` : ''}</small>
    </button>
  );
}
function MemoryModal({ item, onClose }: { item?: Item<MemoryData>; onClose: () => void }) {
  const [d, setD] = useState<MemoryData>(item?.data ?? { title: '', date: today(), photos: [] });
  const save = async () => { if (item) await run(db.update(item.id, d), 'Souvenir modifié'); else await run(db.create('memory', d), 'Souvenir ajouté'); onClose(); };
  return (
    <Modal open wide onClose={onClose} title={item ? d.title : 'Nouveau souvenir'} footer={<>{item && <span className="spacer"><DeleteButton id={item.id} label="ce souvenir" after={onClose} /></span>}<button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-gold" disabled={!d.title.trim()} onClick={save}>Enregistrer</button></>}>
      <F label="Titre" full><input className="input" value={d.title} placeholder="ex. Week-end à Annecy" onChange={(e) => setD({ ...d, title: e.target.value })} /></F>
      <F label="Date"><input className="input" type="date" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} /></F>
      <F label="Lieu"><input className="input" value={d.place ?? ''} onChange={(e) => setD({ ...d, place: e.target.value })} /></F>
      <F label="Ce qu’on retient" full><textarea className="input" value={d.text ?? ''} onChange={(e) => setD({ ...d, text: e.target.value })} /></F>
      <F label="Photos" full>
        <div className="inline" style={{ gap: 8, flexWrap: 'wrap' }}>
          {d.photos.map((p, i) => <Thumb key={p.path} file={p} size={88} onRemove={() => setD({ ...d, photos: d.photos.filter((_, j) => j !== i) })} />)}
          <FileButton accept="image/*" multiple folder="memories" label="＋ Photos" onFiles={(f) => setD((x) => ({ ...x, photos: [...x.photos, ...f] }))} />
        </div>
      </F>
    </Modal>
  );
}

/* ------------------------------- Envies ------------------------------- */
function Wishes({ onAdd }: { onAdd: () => void }) {
  const me = useMe();
  const members = useMembers();
  const all = useKind<WishData>('wish');
  const [edit, setEdit] = useState<Item<WishData> | null>(null);
  const people = members.length ? members : [{ id: me.id, name: me.name }];
  if (!all.length) return <section className="card panel"><Empty title="Aucune envie notée" text="Chacun note ses envies. L’autre peut réserver un cadeau en secret : tu ne vois jamais ce qui est réservé sur ta propre liste." action={<button className="btn btn-gold" onClick={onAdd}>＋ Ma première envie</button>} /></section>;
  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      {people.map((p) => {
        const mine = p.id === me.id;
        const list = all.filter((w) => w.data.for === p.id && !(w.data.bought && !mine));
        return (
          <section key={p.id} className="card panel">
            <div className="inline" style={{ gap: 10, marginBottom: 10 }}>
              <Avatar user={p as never} size={30} /><h3 className="eyebrow" style={{ margin: 0 }}>{mine ? 'Mes envies' : `Les envies de ${p.name}`}</h3>
            </div>
            {list.length ? <div className="list">{list.map((w) => (
              <div key={w.id} className="li">
                <div className="li__main" onClick={() => (mine || w.owner_id === me.id) && setEdit(w)} style={{ cursor: mine ? 'pointer' : undefined }}>
                  <strong>{w.data.title}</strong>
                  <small>{[w.data.price ? `${w.data.price} €` : null, w.data.notes].filter(Boolean).join(' · ')}</small>
                </div>
                {w.data.link && /^https?:/.test(w.data.link) && <a className="icon-btn" href={w.data.link} target="_blank" rel="noreferrer noopener" aria-label="Voir le produit">↗</a>}
                {/* sur sa propre liste on ne voit jamais les réservations : la surprise reste entière */}
                {!mine && (w.data.reserved_by
                  ? w.data.reserved_by === me.id
                    ? <button className="btn btn-sm btn-gold" onClick={() => run(db.update<WishData>(w.id, { reserved_by: undefined }), 'Réservation annulée')}>Réservé par moi ✓</button>
                    : <span className="tag">Déjà réservé</span>
                  : <button className="btn btn-sm" onClick={() => run(db.update<WishData>(w.id, { reserved_by: me.id }), 'Réservé — chut 🤫')}>Je l’offre</button>)}
              </div>
            ))}</div> : <p className="muted">{mine ? 'Rien pour l’instant.' : 'Rien pour l’instant.'}</p>}
          </section>
        );
      })}
      {edit && <WishModal item={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}
function WishModal({ item, onClose }: { item?: Item<WishData>; onClose: () => void }) {
  const me = useMe();
  const [d, setD] = useState<WishData>(item?.data ?? { title: '', for: me.id });
  const save = async () => { if (item) await run(db.update(item.id, d), 'Envie modifiée'); else await run(db.create('wish', d), 'Envie ajoutée'); onClose(); };
  return (
    <Modal open onClose={onClose} title={item ? d.title : 'Nouvelle envie'} footer={<>{item && <span className="spacer"><DeleteButton id={item.id} label="cette envie" after={onClose} /></span>}<button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-gold" disabled={!d.title.trim()} onClick={save}>Enregistrer</button></>}>
      <F label="Envie" full><input className="input" value={d.title} placeholder="ex. Casque audio, cours de poterie…" onChange={(e) => setD({ ...d, title: e.target.value })} /></F>
      <F label="Prix approx. (€)"><input className="input" type="number" min={0} value={d.price ?? ''} onChange={(e) => setD({ ...d, price: e.target.value ? +e.target.value : undefined })} /></F>
      <F label="Lien" full><input className="input" value={d.link ?? ''} placeholder="https://…" onChange={(e) => setD({ ...d, link: e.target.value })} /></F>
      <F label="Précisions (taille, couleur…)" full><textarea className="input" value={d.notes ?? ''} onChange={(e) => setD({ ...d, notes: e.target.value })} /></F>
    </Modal>
  );
}

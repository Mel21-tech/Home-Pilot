import { useMemo, useState } from 'react';
import { db, useKind, useMe, type Item } from '../lib/data';
import { addDays, fShort, startOfWeek, today, WEEKDAYS, ymd } from '../lib/dates';
import type { ShoppingData } from '../lib/types';
import { DeleteButton, F, Modal, run, toast } from '../components/ui';
import { guessRayon } from '../lib/rayons';
export { guessRayon };

/** Repas prévu (type `meal`) : un créneau midi/soir d'un jour donné. */
export interface MealData { date: string; slot: 'midi' | 'soir'; title: string; ingredients: string[]; notes?: string }

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** Planning des repas de la semaine ; un bouton envoie les ingrédients dans la liste de courses. */
export function MealPlanner() {
  const me = useMe();
  const meals = useKind<MealData>('meal');
  const shop = useKind<ShoppingData>('shopping');
  const [week, setWeek] = useState(() => startOfWeek(new Date()));
  const [edit, setEdit] = useState<{ item?: Item<MealData>; date: string; slot: 'midi' | 'soir' } | null>(null);
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const inWeek = meals.filter((m) => m.data.date >= ymd(days[0]) && m.data.date <= ymd(days[6]));
  const at = (d: Date, slot: 'midi' | 'soir') => inWeek.find((m) => m.data.date === ymd(d) && m.data.slot === slot);

  const toShopping = async () => {
    const have = new Set(shop.filter((s) => !s.data.checked).map((s) => norm(s.data.name)));
    const want = [...new Map(inWeek.filter((m) => m.data.date >= today()).flatMap((m) => m.data.ingredients).map((i) => [norm(i), i.trim()])).entries()].filter(([k]) => k && !have.has(k));
    if (!want.length) { toast('Tout est déjà sur la liste de courses ✓'); return; }
    for (const [, name] of want) await db.create<ShoppingData>('shopping', { name, rayon: guessRayon(name), by: me.id });
    toast(`${want.length} produit${want.length > 1 ? 's' : ''} ajouté${want.length > 1 ? 's' : ''} aux courses`);
  };

  return (
    <section className="card panel">
      <div className="cal-bar" style={{ marginBottom: 12 }}>
        <div className="row-actions">
          <button className="icon-btn" onClick={() => setWeek(addDays(week, -7))} aria-label="Semaine précédente">‹</button>
          <button className="btn btn-sm" onClick={() => setWeek(startOfWeek(new Date()))}>Cette semaine</button>
          <button className="icon-btn" onClick={() => setWeek(addDays(week, 7))} aria-label="Semaine suivante">›</button>
        </div>
        <h3 className="display" style={{ margin: 0 }}>Semaine du {fShort(week)}</h3>
        <button className="btn btn-gold" onClick={toShopping} disabled={!inWeek.some((m) => m.data.ingredients.length)}>🛒 Ajouter les ingrédients aux courses</button>
      </div>
      <div className="meals">
        <span /><span className="meals__h">Midi</span><span className="meals__h">Soir</span>
        {days.map((d, i) => (
          <div key={ymd(d)} className={`meals__row ${ymd(d) === today() ? 'is-today' : ''}`}>
            <span className="meals__day"><b>{WEEKDAYS[i]}</b> {d.getDate()}</span>
            {(['midi', 'soir'] as const).map((slot) => {
              const m = at(d, slot);
              return (
                <button key={slot} className={`meals__cell ${m ? 'has-meal' : ''}`} onClick={() => setEdit({ item: m, date: ymd(d), slot })}>
                  {m ? <><strong>{m.data.title}</strong>{m.data.ingredients.length > 0 && <small>{m.data.ingredients.length} ingrédient{m.data.ingredients.length > 1 ? 's' : ''}</small>}</> : <span className="meals__plus">＋</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {edit && <MealModal {...edit} past={meals} onClose={() => setEdit(null)} />}
    </section>
  );
}

function MealModal({ item, date, slot, past, onClose }: { item?: Item<MealData>; date: string; slot: 'midi' | 'soir'; past: Item<MealData>[]; onClose: () => void }) {
  const [d, setD] = useState<MealData>(item?.data ?? { date, slot, title: '', ingredients: [] });
  const [ing, setIng] = useState('');
  // les plats déjà faits reviennent avec leurs ingrédients
  const known = useMemo(() => { const m = new Map<string, string[]>(); past.forEach((p) => { if (p.data.title && !m.has(norm(p.data.title))) m.set(norm(p.data.title), p.data.ingredients); }); return m; }, [past]);
  const addIng = () => { const list = ing.split(',').map((x) => x.trim()).filter(Boolean); if (list.length) setD({ ...d, ingredients: [...d.ingredients, ...list] }); setIng(''); };
  const save = async () => { if (item) await run(db.update(item.id, d), 'Repas modifié'); else await run(db.create('meal', d), 'Repas ajouté'); onClose(); };
  return (
    <Modal open onClose={onClose} title={`${d.slot === 'midi' ? 'Midi' : 'Soir'} — ${fShort(new Date(d.date + 'T12:00'))}`} footer={<>{item && <span className="spacer"><DeleteButton id={item.id} label="ce repas" after={onClose} /></span>}<button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-gold" disabled={!d.title.trim()} onClick={save}>Enregistrer</button></>}>
      <F label="Plat" full>
        <input className="input" list="meal-titles" value={d.title} placeholder="ex. Lasagnes maison" onChange={(e) => { const t = e.target.value; const k = known.get(norm(t)); setD({ ...d, title: t, ingredients: k && !d.ingredients.length ? [...k] : d.ingredients }); }} />
        <datalist id="meal-titles">{[...known.keys()].slice(0, 40).map((k) => <option key={k} value={past.find((p) => norm(p.data.title) === k)!.data.title} />)}</datalist>
      </F>
      <F label="Ingrédients à acheter" full hint="Sépare par des virgules : « pâtes, tomates, parmesan ».">
        <div className="checklist__add"><input className="input" value={ing} onChange={(e) => setIng(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addIng())} placeholder="Ajouter…" /><button type="button" className="btn" onClick={addIng}>＋</button></div>
        <div className="chips" style={{ marginTop: 8 }}>{d.ingredients.map((x, i) => <button type="button" key={x + i} className="is-on" onClick={() => setD({ ...d, ingredients: d.ingredients.filter((_, j) => j !== i) })} aria-label={`Retirer ${x}`}>{x} ✕</button>)}</div>
      </F>
      <F label="Notes / recette" full><textarea className="input" value={d.notes ?? ''} onChange={(e) => setD({ ...d, notes: e.target.value })} /></F>
    </Modal>
  );
}

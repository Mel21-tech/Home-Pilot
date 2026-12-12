import { useMemo, useState } from 'react';
import { db, useKind, useMe, useMembers, memberName, type Item } from '../lib/data';
import { addDays, addMonths, fDate, fShort, parse, relDay, today, ymd } from '../lib/dates';
import { computeShares, eur, EXPENSE_CATEGORIES, INCOME_CATEGORIES, splitError, type SplitMode } from '../lib/money';
import type { BudgetData, ProjectData, RecurringData, SavingData, TransactionData, TripData, VehicleData } from '../lib/types';
import { useCapture } from '../components/QuickCapture';
import { confirmDialog, DeleteButton, Empty, F, FileButton, HistoryList, MemberPicker, ModHeader, Modal, Progress, run, Stat, Tabs, Thumb, num } from '../components/ui';
import { Avatar } from '../components/Avatar';

const PALETTE = ['#e2c497', '#8fb8ff', '#c9a0dc', '#8fc9a7', '#e8a07a', '#f08fa8', '#9fd8d8', '#d8d08f', '#a0a8c9', '#c98f8f', '#8fc9c0', '#b5b5b5', '#e0b0ff', '#7fa0d0'];
const colorOf = (cat: string) => PALETTE[Math.abs([...cat].reduce((h, c) => h * 31 + c.charCodeAt(0), 7)) % PALETTE.length];
const month = (d = today()) => d.slice(0, 7);
/** Premier pas : un écran vide qui explique et propose une seule action évidente. */
function Starter({ onRec }: { onRec: () => void }) {
  return (
    <section className="card panel starter">
      <span className="starter__glyph" aria-hidden>€</span>
      <h3 className="display">Votre budget à deux commence ici</h3>
      <p className="muted">Notez vos dépenses au fil de l’eau : Home Pilot calcule le mois, les catégories et qui doit quoi à qui, sans connexion bancaire.</p>
      <button className="btn btn-gold starter__cta" onClick={() => useCapture.getState().setOpen(true, 'expense')}>Enregistrer une première dépense</button>
      <button className="starter__alt" onClick={onRec}>ou commencer par le loyer et les abonnements →</button>
    </section>
  );
}

type Tab = 'overview' | 'tx' | 'recurring' | 'budgets' | 'savings' | 'balance';

export default function FinancePage() {
  const tx = useKind<TransactionData>('transaction');
  const rec = useKind<RecurringData>('recurring');
  const budgets = useKind<BudgetData>('budget');
  const [tab, setTab] = useState<Tab>('overview');
  const [edit, setEdit] = useState<{ item?: Item<TransactionData>; preset?: Partial<TransactionData> } | null>(null);
  const balances = useBalances(tx);
  const owed = balances.filter((b) => b.amount > 0.009).length;
  return (
    <div className="mod">
      <ModHeader eyebrow="Bibliothèque" title="Budget & dépenses" lead="Saisie manuelle, aucune connexion bancaire. Chaque action importante est confirmée."
        actions={<><button className="btn" onClick={() => setEdit({ preset: { type: 'income' } })}>＋ Revenu</button><button className="btn btn-gold" onClick={() => setEdit({ preset: { type: 'expense' } })}>＋ Dépense</button></>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'overview', label: 'Vue d’ensemble' }, { id: 'tx', label: 'Opérations' }, { id: 'recurring', label: 'Récurrents', count: rec.filter((r) => r.data.active).length }, { id: 'budgets', label: 'Budgets', count: budgets.length }, { id: 'savings', label: 'Épargne' }, { id: 'balance', label: 'Équilibre', count: owed }]} />
      {tab === 'overview' && (tx.length || rec.length || budgets.length
        ? <Overview tx={tx} rec={rec} budgets={budgets} onOpen={(i) => setEdit({ item: i })} />
        : <Starter onRec={() => setTab('recurring')} />)}
      {tab === 'tx' && <Transactions tx={tx} onOpen={(i) => setEdit({ item: i })} />}
      {tab === 'recurring' && <Recurring rec={rec} />}
      {tab === 'budgets' && <Budgets budgets={budgets} tx={tx} />}
      {tab === 'savings' && <Savings />}
      {tab === 'balance' && <Balance balances={balances} tx={tx} />}
      {edit && <TxModal item={edit.item} preset={edit.preset} onClose={() => setEdit(null)} />}
    </div>
  );
}

/* ---------------- calculs ---------------- */
const isExp = (t: Item<TransactionData>) => t.data.type === 'expense';
const isInc = (t: Item<TransactionData>) => t.data.type === 'income';

function unusual(tx: Item<TransactionData>[]) {
  const since = ymd(addDays(new Date(), -120));
  const byCat = new Map<string, number[]>();
  tx.filter((t) => isExp(t) && t.data.date >= since).forEach((t) => byCat.set(t.data.category, [...(byCat.get(t.data.category) ?? []), t.data.amount]));
  const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  return new Set(tx.filter((t) => { const l = byCat.get(t.data.category) ?? []; return isExp(t) && l.length >= 4 && t.data.amount > 2.5 * med(l) && t.data.date >= ymd(addDays(new Date(), -30)); }).map((t) => t.id));
}

function recurringThisMonth(rec: Item<RecurringData>[]) {
  const end = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0);
  let exp = 0, inc = 0;
  rec.filter((r) => r.data.active).forEach((r) => {
    let d = parse(r.data.next);
    for (let i = 0; i < 10 && d <= end; i++) {
      if (r.data.kind === 'revenu') inc += r.data.amount; else exp += r.data.amount;
      d = advance(d, r.data.frequency);
    }
  });
  return { exp, inc };
}
const advance = (d: Date, f: RecurringData['frequency']) => (f === 'weekly' ? addDays(d, 7) : f === 'monthly' ? addMonths(d, 1) : f === 'quarterly' ? addMonths(d, 3) : addMonths(d, 12));

export function useBalances(tx: Item<TransactionData>[]) {
  return useMemo(() => {
    const net = new Map<string, number>(); // clé "a>b" : a doit à b
    const add = (a: string, b: string, v: number) => {
      if (a === b || !v) return;
      const k = a < b ? `${a}>${b}` : `${b}>${a}`; const sign = a < b ? 1 : -1;
      net.set(k, (net.get(k) ?? 0) + sign * v);
    };
    tx.forEach((t) => {
      if (t.data.type === 'expense' && t.data.reimburse && t.data.scope === 'common') {
        const s = computeShares(t.data.amount, t.data.participants, t.data.split);
        Object.entries(s).forEach(([p, v]) => add(p, t.data.payer, v));
      }
      if (t.data.type === 'settlement' && t.data.from && t.data.to) add(t.data.to, t.data.from, t.data.amount);
    });
    return [...net.entries()].map(([k, v]) => { const [a, b] = k.split('>'); return v >= 0 ? { from: a, to: b, amount: Math.round(v * 100) / 100 } : { from: b, to: a, amount: Math.round(-v * 100) / 100 }; }).filter((x) => x.amount > 0.009);
  }, [tx]);
}

/* ---------------- Vue d'ensemble ---------------- */
function Overview({ tx, rec, budgets, onOpen }: { tx: Item<TransactionData>[]; rec: Item<RecurringData>[]; budgets: Item<BudgetData>[]; onOpen: (i: Item<TransactionData>) => void }) {
  const m = month();
  const inM = tx.filter((t) => month(t.data.date) === m);
  const income = inM.filter(isInc).reduce((s, t) => s + t.data.amount, 0);
  const spent = inM.filter(isExp).reduce((s, t) => s + t.data.amount, 0);
  const left = recurringThisMonth(rec);
  const forecast = income + left.inc - spent - left.exp;
  const soon = rec.filter((r) => r.data.active && r.data.kind !== 'revenu' && r.data.next <= ymd(addDays(new Date(), 7)));
  const odd = unusual(tx);
  const byCat = new Map<string, number>();
  inM.filter(isExp).forEach((t) => byCat.set(t.data.category, (byCat.get(t.data.category) ?? 0) + t.data.amount));
  const over = budgets.map((b) => ({ b, used: inM.filter((t) => isExp(t) && t.data.category === b.data.category).reduce((s, t) => s + t.data.amount, 0) })).filter((x) => x.used >= x.b.data.amount * ((x.b.data.alert ?? 80) / 100));
  const months = Array.from({ length: 6 }, (_, i) => month(ymd(addMonths(new Date(new Date().getFullYear(), new Date().getMonth(), 1), i - 5))));
  const series = months.map((mm) => ({ mm, inc: tx.filter((t) => isInc(t) && month(t.data.date) === mm).reduce((s, t) => s + t.data.amount, 0), exp: tx.filter((t) => isExp(t) && month(t.data.date) === mm).reduce((s, t) => s + t.data.amount, 0) }));
  const max = Math.max(1, ...series.flatMap((s) => [s.inc, s.exp]));

  return (
    <>
      <div className="stats">
        <Stat label="Revenus du mois" value={eur(income, false)} tone="ok" />
        <Stat label="Dépenses du mois" value={eur(spent, false)} />
        <Stat label="Prévision fin de mois" value={eur(forecast, false)} tone={forecast < 0 ? 'danger' : 'warn'} hint={`dont ${eur(left.exp, false)} de prélèvements à venir`} />
        <Stat label="À payer sous 7 jours" value={eur(soon.reduce((s, r) => s + r.data.amount, 0), false)} hint={`${soon.length} échéance(s)`} />
      </div>
      {(over.length > 0 || odd.size > 0) && (
        <div style={{ display: 'grid', gap: 8, marginBottom: 16 }}>
          {over.map(({ b, used }) => <div key={b.id} className="warn-box">⚠ Budget « {b.data.category} » : {eur(used)} sur {eur(b.data.amount)} ({Math.round((used / b.data.amount) * 100)} %){used > b.data.amount ? ' — dépassé' : ''}</div>)}
          {tx.filter((t) => odd.has(t.id)).map((t) => <div key={t.id} className="warn-box" style={{ cursor: 'pointer' }} onClick={() => onOpen(t)}>◆ Dépense inhabituelle : {t.data.description || t.data.category} — {eur(t.data.amount)} le {fDate(t.data.date)}</div>)}
        </div>
      )}
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <section className="card panel">
          <h3 className="eyebrow">Dépenses par catégorie — ce mois</h3>
          {byCat.size ? <div className="donut-wrap"><Donut data={[...byCat.entries()]} /><div className="legend">{[...byCat.entries()].sort((a, b) => b[1] - a[1]).map(([c, v]) => <div key={c}><span className="swatch" style={{ background: colorOf(c) }} /><span>{c}</span><span className="amount">{eur(v, false)}</span></div>)}</div></div>
            : <Empty title="Aucune dépense ce mois-ci" />}
        </section>
        <section className="card panel">
          <h3 className="eyebrow">Revenus et dépenses — 6 mois</h3>
          <div className="chart-bars">{series.map((s) => (
            <div key={s.mm} className="chart-bars__col" title={`${s.mm} : +${eur(s.inc)} / −${eur(s.exp)}`}>
              <div className="chart-bars__pair"><div className="chart-bars__bar chart-bars__bar--in" style={{ height: `${(s.inc / max) * 100}%` }} /><div className="chart-bars__bar" style={{ height: `${(s.exp / max) * 100}%` }} /></div>
              <small>{new Date(s.mm + '-15').toLocaleDateString('fr-FR', { month: 'short' })}</small>
            </div>
          ))}</div>
          <div className="row-actions" style={{ marginTop: 10, fontSize: '0.8rem' }}><span><span className="swatch" style={{ background: '#8fc9a7', display: 'inline-block' }} /> Revenus</span><span><span className="swatch" style={{ background: '#e2c497', display: 'inline-block' }} /> Dépenses</span></div>
        </section>
        <section className="card panel">
          <h3 className="eyebrow">Échéances à venir</h3>
          {rec.filter((r) => r.data.active).length ? <div className="list">{[...rec].filter((r) => r.data.active).sort((a, b) => (a.data.next < b.data.next ? -1 : 1)).slice(0, 6).map((r) => (
            <div key={r.id} className="li"><div className="li__main"><strong>{r.data.label}</strong><small>{r.data.kind} · {fDate(r.data.next)}</small></div><div className="li__side"><span className={`amount ${r.data.kind === 'revenu' ? 'amount--in' : ''}`}>{eur(r.data.amount)}</span><span className={`tag ${r.data.next < today() ? 'tag--danger' : ''}`}>{relDay(r.data.next)}</span></div></div>
          ))}</div> : <Empty title="Aucun prélèvement enregistré" text="Ajoutez loyer, factures et abonnements dans l’onglet Récurrents." />}
        </section>
        <section className="card panel">
          <h3 className="eyebrow">Dernières opérations</h3>
          <TxList list={tx.slice(0, 6)} onOpen={onOpen} odd={odd} />
        </section>
      </div>
    </>
  );
}

function Donut({ data }: { data: [string, number][] }) {
  const total = data.reduce((s, [, v]) => s + v, 0);
  let a = -Math.PI / 2;
  const R = 70, r = 46;
  return (
    <svg viewBox="0 0 170 170" width="170" height="170" role="img" aria-label="Répartition des dépenses">
      {data.map(([c, v]) => {
        const da = (v / total) * Math.PI * 2; const a2 = a + da - 0.0001;
        const p = (rad: number, ang: number) => `${85 + rad * Math.cos(ang)} ${85 + rad * Math.sin(ang)}`;
        const large = da > Math.PI ? 1 : 0;
        const d = `M ${p(R, a)} A ${R} ${R} 0 ${large} 1 ${p(R, a2)} L ${p(r, a2)} A ${r} ${r} 0 ${large} 0 ${p(r, a)} Z`;
        a += da;
        return <path key={c} d={d} fill={colorOf(c)} stroke="var(--ink-1)" strokeWidth="1.5"><title>{c} : {eur(v)}</title></path>;
      })}
      <text x="85" y="82" textAnchor="middle" fill="var(--text-dim)" fontSize="10">Total</text>
      <text x="85" y="100" textAnchor="middle" fill="var(--text)" fontSize="15" fontWeight="600">{eur(total, false)}</text>
    </svg>
  );
}

function TxList({ list, onOpen, odd }: { list: Item<TransactionData>[]; onOpen: (i: Item<TransactionData>) => void; odd?: Set<string> }) {
  const members = useMembers();
  const anyTx = useKind<TransactionData>('transaction').length;
  if (!list.length) return <Empty title={anyTx ? 'Aucune opération ne correspond' : 'Aucune opération pour l’instant'} text="Chaque dépense notée ici alimente le budget, les catégories et l’équilibre entre vous deux." action={!anyTx ? <button className="btn btn-gold" onClick={() => useCapture.getState().setOpen(true, 'expense')}>Enregistrer une dépense</button> : undefined} />;
  return (
    <div className="list">{list.map((t) => {
      const payer = members.find((m) => m.id === (t.data.type === 'settlement' ? t.data.from : t.data.payer));
      return (
        <div key={t.id} className="li" onClick={() => onOpen(t)} style={{ cursor: 'pointer' }}>
          <span className="swatch" style={{ background: t.data.type === 'settlement' ? '#8fb8ff' : colorOf(t.data.category) }} />
          <div className="li__main"><strong>{t.data.type === 'settlement' ? `Remboursement ${memberName(members, t.data.from)} → ${memberName(members, t.data.to)}` : t.data.description || t.data.category}</strong>
            <small>{fDate(t.data.date)} · {t.data.category}{t.data.scope === 'personal' ? ' · perso' : ''}{t.data.reimburse ? ' · à rembourser' : ''}</small></div>
          <div className="li__side">{odd?.has(t.id) && <span className="tag tag--gold">Inhabituelle</span>}{payer && <Avatar user={payer} size={24} />}<span className={`amount ${t.data.type === 'income' ? 'amount--in' : ''}`}>{t.data.type === 'income' ? '+' : t.data.type === 'expense' ? '−' : ''}{eur(t.data.amount)}</span></div>
        </div>
      );
    })}</div>
  );
}

function Transactions({ tx, onOpen }: { tx: Item<TransactionData>[]; onOpen: (i: Item<TransactionData>) => void }) {
  const [m, setM] = useState(month());
  const [scope, setScope] = useState<'all' | 'common' | 'personal'>('all');
  const [q, setQ] = useState('');
  const list = tx.filter((t) => month(t.data.date) === m && (scope === 'all' || t.data.scope === scope) && (!q || `${t.data.description} ${t.data.category}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (a.data.date < b.data.date ? 1 : -1));
  const odd = unusual(tx);
  return (
    <section className="card panel">
      <div className="inline" style={{ marginBottom: 12 }}>
        <input className="input" type="month" value={m} onChange={(e) => setM(e.target.value)} style={{ flex: '0 1 180px' }} />
        <div className="seg" style={{ flex: '1 1 260px' }}>{([['all', 'Tout'], ['common', 'Commun'], ['personal', 'Perso']] as const).map(([v, l]) => <button key={v} className={scope === v ? 'is-on' : ''} onClick={() => setScope(v)}>{l}</button>)}</div>
        <input className="input" placeholder="Rechercher…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="row-actions" style={{ marginBottom: 8 }}>
        <span className="tag tag--ok">+{eur(list.filter(isInc).reduce((s, t) => s + t.data.amount, 0))}</span>
        <span className="tag">−{eur(list.filter(isExp).reduce((s, t) => s + t.data.amount, 0))}</span>
      </div>
      <TxList list={list} onOpen={onOpen} odd={odd} />
    </section>
  );
}

/* ---------------- Saisie d'une opération ---------------- */
export function TxModal({ item, preset, onClose }: { item?: Item<TransactionData>; preset?: Partial<TransactionData>; onClose: () => void }) {
  const me = useMe();
  const members = useMembers();
  const trips = useKind<TripData>('trip'), projects = useKind<ProjectData>('project'), vehicles = useKind<VehicleData>('vehicle');
  const [tab, setTab] = useState<'d' | 'h'>('d');
  const [d, setD] = useState<TransactionData>(item?.data ?? {
    type: 'expense', amount: 0, category: preset?.type === 'income' ? 'Salaire' : 'Courses', date: today(), payer: me.id, scope: 'common', participants: members.map((m) => m.id), reimburse: false, ...preset,
  } as TransactionData);
  const [amountTxt, setAmountTxt] = useState(item ? String(item.data.amount).replace('.', ',') : '');
  const [mode, setMode] = useState<SplitMode | null>(item?.data.split?.mode ?? null);
  const set = (p: Partial<TransactionData>) => setD((x) => ({ ...x, ...p }));
  const amount = num(amountTxt);
  const shared = d.type === 'expense' && d.scope === 'common' && d.participants.length > 1;
  const split = mode ? { mode, shares: d.split?.shares ?? {} } : undefined;
  const err = !amount ? 'Indiquez un montant.' : shared && !mode ? 'Choisissez comment répartir cette dépense.' : shared ? splitError(amount, d.participants, split) : null;
  const shares = shared && split && !splitError(amount, d.participants, split) ? computeShares(amount, d.participants, split) : null;

  if (item?.data.type === 'settlement') return (
    <Modal open onClose={onClose} title="Remboursement" footer={<><span className="spacer"><DeleteButton id={item.id} label="ce remboursement" after={onClose} /></span><button className="btn" onClick={onClose}>Fermer</button></>}>
      <p>{memberName(members, item.data.from)} a remboursé <strong>{eur(item.data.amount)}</strong> à {memberName(members, item.data.to)} le {fDate(item.data.date)}.</p>
    </Modal>
  );

  const save = async () => {
    if (err) return;
    if (amount >= 500 && !(await confirmDialog({ title: 'Confirmer ce montant ?', message: `Vous enregistrez ${d.type === 'income' ? 'un revenu' : 'une dépense'} de ${eur(amount)}.`, confirm: 'Enregistrer' }))) return;
    const data: TransactionData = { ...d, amount, split: shared ? split : undefined, participants: d.scope === 'personal' ? [d.payer] : d.participants, reimburse: shared ? d.reimburse : false };
    const meta = { visibility: d.scope === 'personal' ? 'private' as const : 'household' as const, shared_with: [] };
    if (item) await run(db.update(item.id, data, meta), 'Opération mise à jour'); else await run(db.create('transaction', data, meta), 'Opération enregistrée');
    onClose();
  };

  return (
    <Modal open onClose={onClose} wide title={item ? 'Opération' : d.type === 'income' ? 'Nouveau revenu' : 'Nouvelle dépense'}
      footer={<>{item && <span className="spacer"><DeleteButton id={item.id} label="cette opération" after={onClose} /></span>}{err && amountTxt && <small className="danger-text">{err}</small>}<button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-gold" onClick={save} disabled={!!err}>Enregistrer</button></>}>
      {item && <Tabs value={tab} onChange={setTab} tabs={[{ id: 'd', label: 'Détails' }, { id: 'h', label: 'Historique' }]} />}
      {tab === 'h' && item ? <HistoryList itemId={item.id} /> : <>
        <F label="Type" full><div className="seg">{([['expense', 'Dépense'], ['income', 'Revenu']] as const).map(([v, l]) => <button type="button" key={v} className={d.type === v ? 'is-on' : ''} onClick={() => set({ type: v, category: v === 'income' ? 'Salaire' : 'Courses' })}>{l}</button>)}</div></F>
        <F label="Montant (€)"><input className="input" inputMode="decimal" autoFocus={!item} value={amountTxt} onChange={(e) => setAmountTxt(e.target.value)} placeholder="0,00" /></F>
        <F label="Date"><input className="input" type="date" value={d.date} onChange={(e) => set({ date: e.target.value })} /></F>
        <F label="Catégorie"><select className="input" value={d.category} onChange={(e) => set({ category: e.target.value })}>{(d.type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => <option key={c}>{c}</option>)}</select></F>
        <F label={d.type === 'income' ? 'Reçu par' : 'Payé par'}><select className="input" value={d.payer} onChange={(e) => set({ payer: e.target.value })}>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></F>
        <F label="Description" full><input className="input" value={d.description ?? ''} onChange={(e) => set({ description: e.target.value })} placeholder="Ex. : Courses Carrefour" /></F>
        <F label="Nature" full><div className="seg">{([['common', 'Commune (visible par le foyer)'], ['personal', 'Personnelle (privée)']] as const).map(([v, l]) => <button type="button" key={v} className={d.scope === v ? 'is-on' : ''} onClick={() => set({ scope: v })}>{l}</button>)}</div></F>
        {d.type === 'expense' && d.scope === 'common' && <>
          <F label="Participants concernés" full><MemberPicker value={d.participants} onChange={(p) => set({ participants: p })} /></F>
          {shared && <>
            <F label="Répartition" full hint="Pas de répartition par défaut : choisissez à chaque dépense.">
              <div className="seg">{([['equal', 'Parts égales'], ['amount', 'Montants'], ['percent', 'Pourcentages']] as const).map(([v, l]) => <button type="button" key={v} className={mode === v ? 'is-on' : ''} onClick={() => setMode(v)}>{l}</button>)}</div>
            </F>
            {mode && mode !== 'equal' && d.participants.map((p) => (
              <F key={p} label={`${memberName(members, p)} (${mode === 'amount' ? '€' : '%'})`}><input className="input" inputMode="decimal" value={d.split?.shares?.[p] ?? ''} onChange={(e) => set({ split: { mode, shares: { ...(d.split?.shares ?? {}), [p]: num(e.target.value) } } })} /></F>
            ))}
            {shares && <div className="info-box">{Object.entries(shares).map(([p, v]) => `${memberName(members, p)} : ${eur(v)}`).join(' · ')}</div>}
            <label className="switch"><input type="checkbox" checked={!!d.reimburse} onChange={(e) => set({ reimburse: e.target.checked })} /> Demander un remboursement aux autres participants</label>
          </>}
        </>}
        <F label="Ticket ou facture" full>
          <div className="inline">{d.receipt ? <Thumb file={d.receipt} onRemove={() => set({ receipt: undefined })} /> : <FileButton className="btn btn-sm" label="Photo du ticket" accept="image/*,application/pdf" folder="receipts" onFiles={([f]) => set({ receipt: f })} />}</div>
        </F>
        <F label="Lier à un voyage"><select className="input" value={d.trip_id ?? ''} onChange={(e) => set({ trip_id: e.target.value || undefined })}><option value="">—</option>{trips.map((t) => <option key={t.id} value={t.id}>{t.data.destination}</option>)}</select></F>
        <F label="Lier à un projet"><select className="input" value={d.project_id ?? ''} onChange={(e) => set({ project_id: e.target.value || undefined })}><option value="">—</option>{projects.map((t) => <option key={t.id} value={t.id}>{t.data.name}</option>)}</select></F>
        <F label="Lier à un véhicule"><select className="input" value={d.vehicle_id ?? ''} onChange={(e) => set({ vehicle_id: e.target.value || undefined })}><option value="">—</option>{vehicles.map((t) => <option key={t.id} value={t.id}>{t.data.name}</option>)}</select></F>
      </>}
    </Modal>
  );
}

/* ---------------- Récurrents ---------------- */
const FREQ: Record<RecurringData['frequency'], string> = { weekly: 'Hebdomadaire', monthly: 'Mensuel', quarterly: 'Trimestriel', yearly: 'Annuel' };
function Recurring({ rec }: { rec: Item<RecurringData>[] }) {
  const members = useMembers();
  const [open, setOpen] = useState<Item<RecurringData> | 'new' | null>(null);
  const perMonth = (r: Item<RecurringData>) => r.data.amount * ({ weekly: 52 / 12, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12 })[r.data.frequency];
  const monthly = rec.filter((r) => r.data.active && r.data.kind !== 'revenu').reduce((s, r) => s + perMonth(r), 0);
  const subs = rec.filter((r) => r.data.active && r.data.kind === 'abonnement');
  const subsMonthly = subs.reduce((s, r) => s + perMonth(r), 0);
  const pay = async (r: Item<RecurringData>) => {
    if (!(await confirmDialog({ title: `Enregistrer « ${r.data.label} » ?`, message: `${r.data.kind === 'revenu' ? 'Un revenu' : 'Une dépense'} de ${eur(r.data.amount)} sera ajouté(e) à la date du ${fDate(r.data.next)}, et la prochaine échéance sera décalée.`, confirm: 'Enregistrer' }))) return;
    const shared = r.data.scope === 'common' && r.data.participants.length > 1;
    await run(db.create<TransactionData>('transaction', {
      type: r.data.kind === 'revenu' ? 'income' : 'expense', amount: r.data.amount, category: r.data.category, date: r.data.next, description: r.data.label,
      payer: r.data.payer, scope: r.data.scope, participants: r.data.participants, split: shared ? r.data.split ?? { mode: 'equal', shares: {} } : undefined, reimburse: shared && r.data.reimburse, recurring_id: r.id,
    }, { visibility: r.data.scope === 'personal' ? 'private' : 'household' }));
    await run(db.update<RecurringData>(r.id, { next: ymd(advance(parse(r.data.next), r.data.frequency)) }), 'Paiement enregistré');
  };
  return (
    <section className="card panel">
      <div className="panel__head"><h3 className="eyebrow">Loyers, factures, abonnements — {eur(monthly)} / mois</h3><button className="btn btn-sm btn-gold" onClick={() => setOpen('new')}>＋ Récurrent</button></div>
      {subs.length > 0 && <div className="subs-sum"><span>📺 {subs.length} abonnement{subs.length > 1 ? 's' : ''}</span><strong>{eur(subsMonthly)} / mois</strong><span className="muted">soit {eur(subsMonthly * 12)} par an · alerte 7 jours avant chaque renouvellement</span></div>}
      <div className="list">{[...rec].sort((a, b) => (a.data.next < b.data.next ? -1 : 1)).map((r) => (
        <div key={r.id} className="li" style={{ opacity: r.data.active ? 1 : 0.5 }}>
          <div className="li__main" onClick={() => setOpen(r)}><strong>{r.data.label}</strong><small>{r.data.kind} · {FREQ[r.data.frequency].toLowerCase()} · {memberName(members, r.data.payer)} · prochaine : {fDate(r.data.next)}</small></div>
          <div className="li__side"><span className={`amount ${r.data.kind === 'revenu' ? 'amount--in' : ''}`}>{eur(r.data.amount)}</span>{r.data.active && <><span className={`tag ${r.data.next < today() ? 'tag--danger' : ''}`}>{relDay(r.data.next)}</span><button className="btn btn-sm" onClick={() => pay(r)}>{r.data.kind === 'revenu' ? 'Reçu' : 'Payé'}</button></>}</div>
        </div>
      ))}</div>
      {!rec.length && <Empty title="Aucune dépense récurrente" text="Loyer, électricité, box, streaming… Home Pilot calcule le total mensuel et vous prévient avant chaque échéance." action={<button className="btn btn-gold" onClick={() => setOpen('new')}>Ajouter un loyer ou un abonnement</button>} />}
      {open && <RecModal item={open === 'new' ? undefined : open} onClose={() => setOpen(null)} />}
    </section>
  );
}

function RecModal({ item, onClose }: { item?: Item<RecurringData>; onClose: () => void }) {
  const me = useMe(); const members = useMembers();
  const [d, setD] = useState<RecurringData>(item?.data ?? { label: '', kind: 'facture', amount: 0, category: 'Factures', frequency: 'monthly', next: today(), payer: me.id, scope: 'common', participants: members.map((m) => m.id), active: true });
  const [amt, setAmt] = useState(item ? String(item.data.amount).replace('.', ',') : '');
  const set = (p: Partial<RecurringData>) => setD((x) => ({ ...x, ...p }));
  const save = async () => {
    if (!d.label.trim() || !num(amt)) return;
    const data = { ...d, amount: num(amt), split: d.scope === 'common' && d.participants.length > 1 ? d.split ?? { mode: 'equal' as const, shares: {} } : undefined };
    const meta = { visibility: d.scope === 'personal' ? 'private' as const : 'household' as const, shared_with: [] };
    if (item) await run(db.update(item.id, data, meta)); else await run(db.create('recurring', data, meta), 'Échéance ajoutée');
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={item ? d.label : 'Nouveau paiement récurrent'} footer={<>{item && <span className="spacer"><DeleteButton id={item.id} label="ce paiement récurrent" after={onClose} /></span>}<button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-gold" onClick={save}>Enregistrer</button></>}>
      <F label="Libellé" full><input className="input" autoFocus value={d.label} onChange={(e) => set({ label: e.target.value })} placeholder="Loyer, Électricité, Netflix…" /></F>
      <F label="Type"><select className="input" value={d.kind} onChange={(e) => { const k = e.target.value as RecurringData['kind']; set({ kind: k, category: k === 'loyer' ? 'Logement' : k === 'abonnement' ? 'Abonnements' : k === 'revenu' ? 'Salaire' : 'Factures' }); }}>{['loyer', 'facture', 'abonnement', 'revenu', 'autre'].map((k) => <option key={k}>{k}</option>)}</select></F>
      <F label="Montant (€)"><input className="input" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} /></F>
      <F label="Fréquence"><select className="input" value={d.frequency} onChange={(e) => set({ frequency: e.target.value as RecurringData['frequency'] })}>{Object.entries(FREQ).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></F>
      <F label="Prochaine échéance"><input className="input" type="date" value={d.next} onChange={(e) => set({ next: e.target.value })} /></F>
      <F label="Catégorie"><select className="input" value={d.category} onChange={(e) => set({ category: e.target.value })}>{(d.kind === 'revenu' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => <option key={c}>{c}</option>)}</select></F>
      <F label="Payé par"><select className="input" value={d.payer} onChange={(e) => set({ payer: e.target.value })}>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></F>
      <F label="Nature" full><div className="seg">{([['common', 'Commun'], ['personal', 'Personnel']] as const).map(([v, l]) => <button type="button" key={v} className={d.scope === v ? 'is-on' : ''} onClick={() => set({ scope: v })}>{l}</button>)}</div></F>
      {d.scope === 'common' && d.kind !== 'revenu' && <label className="switch"><input type="checkbox" checked={!!d.reimburse} onChange={(e) => set({ reimburse: e.target.checked })} /> Demander un remboursement (parts égales) à chaque paiement</label>}
      <label className="switch"><input type="checkbox" checked={d.active} onChange={(e) => set({ active: e.target.checked })} /> Actif</label>
    </Modal>
  );
}

/* ---------------- Budgets ---------------- */
function Budgets({ budgets, tx }: { budgets: Item<BudgetData>[]; tx: Item<TransactionData>[] }) {
  const [cat, setCat] = useState(EXPENSE_CATEGORIES[0]);
  const [amt, setAmt] = useState('');
  const m = month();
  return (
    <section className="card panel">
      <h3 className="eyebrow">Budgets mensuels — {new Date().toLocaleDateString('fr-FR', { month: 'long' })}</h3>
      <div className="list">{budgets.map((b) => {
        const used = tx.filter((t) => isExp(t) && month(t.data.date) === m && t.data.category === b.data.category).reduce((s, t) => s + t.data.amount, 0);
        const pct = (used / b.data.amount) * 100;
        return (
          <div key={b.id} className="li" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><strong>{b.data.category}</strong><span className="row-actions"><span className="amount">{eur(used)} / {eur(b.data.amount)}</span>
              <button className="check__x" onClick={async () => (await confirmDialog({ title: `Supprimer le budget « ${b.data.category} » ?`, confirm: 'Supprimer', danger: true })) && run(db.remove(b.id))}>✕</button></span></div>
            <Progress value={pct} tone={pct >= 100 ? 'danger' : pct >= (b.data.alert ?? 80) ? 'warn' : 'ok'} />
            <small className="muted">{pct >= 100 ? `Dépassé de ${eur(used - b.data.amount)}` : `Reste ${eur(b.data.amount - used)}`} · alerte à {b.data.alert ?? 80} %</small>
          </div>
        );
      })}</div>
      {!budgets.length && <Empty title="Aucun budget" text="Fixez une enveloppe par catégorie juste en dessous : une alerte apparaît à 80 % puis en cas de dépassement." />}
      <div className="checklist__add" style={{ flexWrap: 'wrap', marginTop: 14 }}>
        <select className="input" value={cat} onChange={(e) => setCat(e.target.value)}>{EXPENSE_CATEGORIES.filter((c) => !budgets.some((b) => b.data.category === c)).map((c) => <option key={c}>{c}</option>)}</select>
        <input className="input" inputMode="decimal" placeholder="Montant / mois" value={amt} onChange={(e) => setAmt(e.target.value)} style={{ flex: '0 1 160px' }} />
        <button className="btn" onClick={() => { if (!num(amt)) return; run(db.create<BudgetData>('budget', { category: cat, amount: num(amt), scope: 'common', alert: 80 }), 'Budget créé'); setAmt(''); }}>＋ Budget</button>
      </div>
    </section>
  );
}

/* ---------------- Épargne ---------------- */
function Savings() {
  const goals = useKind<SavingData>('saving');
  const me = useMe(); const members = useMembers();
  const [name, setName] = useState(''); const [target, setTarget] = useState(''); const [deadline, setDeadline] = useState('');
  const [add, setAdd] = useState<Record<string, string>>({});
  return (
    <div className="cards">
      {!goals.length && <div className="card panel"><Empty title="Aucun objectif d’épargne" text="Un voyage, un apport, un coussin de sécurité : fixez un montant, Home Pilot suit vos versements et le rythme à tenir." /></div>}
      {goals.map((g) => {
        const saved = g.data.contributions.reduce((s, c) => s + c.amount, 0);
        const months = g.data.deadline ? Math.max(1, Math.round((parse(g.data.deadline).getTime() - Date.now()) / (30.4 * 86400000))) : null;
        return (
          <div key={g.id} className="card panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="panel__head" style={{ marginBottom: 0 }}><h3 className="display" style={{ fontSize: '1.5rem' }}>{g.data.name}</h3><DeleteButton id={g.id} label="cet objectif d’épargne" /></div>
            <strong className="stat__v">{eur(saved, false)} <small className="muted" style={{ fontSize: '0.9rem' }}>/ {eur(g.data.target, false)}</small></strong>
            <Progress value={saved} max={g.data.target} tone={saved >= g.data.target ? 'ok' : undefined} />
            {months && saved < g.data.target && <small className="muted">Il faut mettre {eur((g.data.target - saved) / months, false)} par mois pour y arriver le {fDate(g.data.deadline)}.</small>}
            <div className="checklist__add"><input className="input" inputMode="decimal" placeholder="Montant versé" value={add[g.id] ?? ''} onChange={(e) => setAdd({ ...add, [g.id]: e.target.value })} />
              <button className="btn" onClick={async () => { const v = num(add[g.id] ?? ''); if (!v) return;
                if (!(await confirmDialog({ title: 'Confirmer le versement ?', message: `${eur(v)} ajoutés à « ${g.data.name} ».`, confirm: 'Ajouter' }))) return;
                await run(db.update<SavingData>(g.id, { contributions: [...g.data.contributions, { amount: v, at: today(), by: me.id }] }), 'Versement ajouté'); setAdd({ ...add, [g.id]: '' }); }}>＋</button></div>
            {g.data.contributions.length > 0 && <small className="muted">Dernier versement : {eur(g.data.contributions.at(-1)!.amount)} par {memberName(members, g.data.contributions.at(-1)!.by)} le {fShort(parse(g.data.contributions.at(-1)!.at))}</small>}
          </div>
        );
      })}
      <div className="card panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h3 className="eyebrow">Nouvel objectif d’épargne</h3>
        <input className="input" placeholder="Ex. : Voyage au Japon" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="input" inputMode="decimal" placeholder="Montant cible (€)" value={target} onChange={(e) => setTarget(e.target.value)} />
        <input className="input" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        <button className="btn btn-gold" onClick={() => { if (!name.trim() || !num(target)) return; run(db.create<SavingData>('saving', { name: name.trim(), target: num(target), deadline: deadline || undefined, contributions: [] }), 'Objectif créé'); setName(''); setTarget(''); setDeadline(''); }}>Créer</button>
      </div>
    </div>
  );
}

/* ---------------- Équilibre / remboursements ---------------- */
function Balance({ balances, tx }: { balances: { from: string; to: string; amount: number }[]; tx: Item<TransactionData>[] }) {
  const members = useMembers();
  const settle = async (b: { from: string; to: string; amount: number }) => {
    if (!(await confirmDialog({ title: 'Confirmer le remboursement ?', message: `${memberName(members, b.from)} rembourse ${eur(b.amount)} à ${memberName(members, b.to)}. Cela remet le compteur à zéro entre vous.`, confirm: 'Confirmer' }))) return;
    run(db.create<TransactionData>('transaction', { type: 'settlement', amount: b.amount, category: 'Remboursement', date: today(), payer: b.from, from: b.from, to: b.to, scope: 'common', participants: [b.from, b.to] }), 'Remboursement enregistré');
  };
  const pending = tx.filter((t) => t.data.type === 'expense' && t.data.reimburse);
  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <section className="card panel">
        <h3 className="eyebrow">Qui doit quoi</h3>
        {balances.length ? balances.map((b) => (
          <div key={b.from + b.to} className="li">
            <div className="li__main"><strong>{memberName(members, b.from)} doit {eur(b.amount)} à {memberName(members, b.to)}</strong><small>Calculé à partir des dépenses avec demande de remboursement</small></div>
            <button className="btn btn-sm btn-gold" onClick={() => settle(b)}>Régler</button>
          </div>
        )) : <Empty title="Vous êtes à l’équilibre" text="Seules les dépenses où vous avez demandé un remboursement sont prises en compte." />}
      </section>
      <section className="card panel">
        <h3 className="eyebrow">Dépenses à rembourser</h3>
        {pending.length ? <div className="list">{pending.slice(0, 20).map((t) => (
          <div key={t.id} className="li"><div className="li__main"><strong>{t.data.description || t.data.category}</strong><small>{fDate(t.data.date)} · payé par {memberName(members, t.data.payer)}</small></div><span className="amount">{eur(t.data.amount)}</span></div>
        ))}</div> : <p className="muted">Aucune.</p>}
      </section>
    </div>
  );
}

export const eur = (n: number, cents = true) =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: cents ? 2 : 0, minimumFractionDigits: cents ? 2 : 0 }).format(n || 0);

export type SplitMode = 'equal' | 'amount' | 'percent';
export interface Split { mode: SplitMode; shares: Record<string, number> }

/** Part de chaque participant, en euros (arrondi au centime, reste affecté au premier). */
export function computeShares(amount: number, participants: string[], split?: Split): Record<string, number> {
  const out: Record<string, number> = {};
  if (!participants.length) return out;
  if (!split || split.mode === 'equal') {
    const base = Math.floor((amount / participants.length) * 100) / 100;
    participants.forEach((p) => (out[p] = base));
    out[participants[0]] = Math.round((amount - base * (participants.length - 1)) * 100) / 100;
    return out;
  }
  if (split.mode === 'amount') { participants.forEach((p) => (out[p] = Number(split.shares[p] || 0))); return out; }
  participants.forEach((p) => (out[p] = Math.round(amount * Number(split.shares[p] || 0)) / 100));
  return out;
}

export function splitError(amount: number, participants: string[], split?: Split): string | null {
  if (!split || split.mode === 'equal') return null;
  const total = participants.reduce((s, p) => s + Number(split.shares[p] || 0), 0);
  if (split.mode === 'amount' && Math.abs(total - amount) > 0.01) return `La somme des parts (${eur(total)}) doit égaler le montant (${eur(amount)}).`;
  if (split.mode === 'percent' && Math.abs(total - 100) > 0.01) return `Les pourcentages totalisent ${total} % au lieu de 100 %.`;
  return null;
}

export const EXPENSE_CATEGORIES = ['Courses', 'Logement', 'Factures', 'Abonnements', 'Transport', 'Restaurants', 'Loisirs', 'Santé', 'Vacances', 'Shopping', 'Maison', 'Cadeaux', 'Animaux', 'Autre'];
export const INCOME_CATEGORIES = ['Salaire', 'Prime', 'Remboursement', 'Aides', 'Vente', 'Autre revenu'];

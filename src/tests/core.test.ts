import { describe, expect, it } from 'vitest';
import { computeShares, splitError } from '../lib/money';
import { occurrences, parse, ymd, addDays } from '../lib/dates';
import { computeNotifications, dueRecurringTasks, canSee } from '../lib/notifyCore';
import { parseIntent, fullText } from '../lib/search';
import { isConflict } from '../lib/offline';
import type { Item } from '../lib/data';

const A = 'user-a', B = 'user-b';
let n = 0;
const item = (kind: string, data: object, o: Partial<Item> = {}): Item => ({
  id: `id-${++n}`, household_id: 'h', kind, owner_id: A, visibility: 'household', shared_with: [], parent_id: null,
  data: data as Record<string, unknown>, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), deleted_at: null, ...o,
});

describe('finances', () => {
  it('répartit en parts égales au centime près', () => {
    const s = computeShares(10, [A, B, 'c']);
    expect(Object.values(s).reduce((x, y) => x + y, 0)).toBeCloseTo(10, 2);
  });
  it('vérifie les pourcentages', () => {
    expect(splitError(100, [A, B], { mode: 'percent', shares: { [A]: 60, [B]: 30 } })).toMatch(/90/);
    expect(splitError(100, [A, B], { mode: 'percent', shares: { [A]: 60, [B]: 40 } })).toBeNull();
  });
});

describe('récurrences', () => {
  it('développe une série hebdomadaire', () => {
    const start = parse('2026-01-05T10:00');
    const occ = occurrences(start, { freq: 'weekly' }, parse('2026-01-01'), parse('2026-02-01'));
    expect(occ.map(ymd)).toEqual(['2026-01-05', '2026-01-12', '2026-01-19', '2026-01-26']);
  });
  it('respecte la date de fin', () => {
    expect(occurrences(parse('2026-01-01T09:00'), { freq: 'daily', until: '2026-01-03' }, parse('2026-01-01'), parse('2026-02-01'))).toHaveLength(3);
  });
});

describe('notifications', () => {
  const now = new Date();
  const items = [
    item('task', { title: 'Vider le lave-vaisselle', area: 'ménage', due: ymd(addDays(now, -2)), assignee: A }),
    item('task', { title: 'Tâche de B', area: 'ménage', due: ymd(addDays(now, -2)), assignee: B }),
    item('recurring', { label: 'Loyer', kind: 'loyer', amount: 800, category: 'Logement', frequency: 'monthly', next: ymd(addDays(now, 1)), payer: A, scope: 'common', participants: [A, B], active: true }),
    item('note', { title: 'secret' }, { visibility: 'private', owner_id: B }),
    item('document', { title: 'Passeport', category: 'Identité', file: { path: 'x', name: 'x', size: 1, type: 'x' }, versions: [], expires: ymd(addDays(now, 10)), remind_days: 30 }),
  ];
  it('signale tâches en retard, loyer et document qui expire, pour le bon membre', () => {
    const l = computeNotifications(items, A, now);
    expect(l.some((x) => x.title === 'Vider le lave-vaisselle' && x.priority === 'high')).toBe(true);
    expect(l.some((x) => x.title === 'Tâche de B')).toBe(false);
    expect(l.some((x) => x.title.startsWith('Loyer'))).toBe(true);
    expect(l.some((x) => x.title.includes('Passeport'))).toBe(true);
  });
  it('respecte la confidentialité', () => {
    expect(canSee(items[3], A)).toBe(false);
    expect(canSee(items[3], B)).toBe(true);
  });
  it('automatisation de tâche récurrente : une seule création', () => {
    const auto = item('automation', { type: 'recurring_task', enabled: true, params: { title: 'Poubelles', freq: 'weekly' } });
    expect(dueRecurringTasks([auto], now)).toHaveLength(1);
    const open = item('task', { title: 'Poubelles', area: 'ménage' });
    expect(dueRecurringTasks([auto, open], now)).toHaveLength(0);
  });
});

describe('recherche', () => {
  it('comprend « qu’est-ce que je dois payer cette semaine »', () => {
    const i = parseIntent('Qu’est-ce que je dois payer cette semaine ?');
    expect(i?.type).toBe('pay');
  });
  it('comprend les tâches en attente', () => { expect(parseIntent('Quelles tâches sont encore en attente ?')?.type).toBe('tasks'); });
  it('trouve un document sans accents', () => {
    const d = item('document', { title: 'Attestation d’assurance habitation', category: 'Assurance', file: { name: 'a.pdf' }, versions: [] });
    expect(fullText([d], 'assurance')[0]?.id).toBe(d.id);
  });
});

describe('synchronisation', () => {
  it('détecte un conflit si le serveur a changé après la version de base', () => {
    expect(isConflict('2026-01-01T10:00:00Z', { updated_at: '2026-01-01T11:00:00Z' })).toBe(true);
    expect(isConflict('2026-01-01T10:00:00Z', { updated_at: '2026-01-01T10:00:00Z' })).toBe(false);
  });
});

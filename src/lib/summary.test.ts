import { describe, expect, it } from 'vitest';
import { greeting, taskSummary, taskSummaryText } from './summary';
const t = (data: Record<string, unknown>) => ({ data }) as never;
describe('greeting', () => {
  it('suit l’heure', () => {
    const at = (h: number) => greeting(new Date(2026, 0, 1, h, 30));
    expect(at(9)).toBe('Bonjour'); expect(at(12)).toBe('Bon après-midi'); expect(at(16)).toBe('Bon après-midi');
    expect(at(18)).toBe('Bonsoir'); expect(at(2)).toBe('Bonsoir');
  });
});
describe('taskSummary', () => {
  const list = [t({ title: 'a', due: '2026-12-10' }), t({ title: 'b', due: '2026-12-12', priority: 'haute' }), t({ title: 'c', due: '2026-12-12' }), t({ title: 'd', done: true, due: '2026-12-01' }), t({ title: 'e' })];
  it('compte retard / aujourd’hui / urgent', () => {
    expect(taskSummary(list, '2026-12-12')).toEqual({ open: 4, late: 1, dueToday: 2, urgent: 2 });
  });
  it('phrase exacte', () => {
    expect(taskSummaryText(taskSummary(list, '2026-12-12'))).toBe('1 tâche en retard, 2 pour aujourd’hui');
    expect(taskSummaryText(taskSummary([t({ due: '2026-12-11' })], '2026-12-12'))).toBe('1 tâche en retard');
    expect(taskSummaryText(taskSummary([t({ due: '2026-12-20' })], '2026-12-12'))).toBe('rien d’urgent aujourd’hui');
  });
});

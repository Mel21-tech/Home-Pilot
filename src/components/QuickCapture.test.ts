import { describe, expect, it } from 'vitest';
import { parseCapture } from './QuickCapture';
const now = new Date(2026, 11, 12, 10); // samedi 12 décembre 2026
describe('parseCapture', () => {
  it('dépense avec montant', () => { const r = parseCapture('Courses Lidl 42,50 €', now); expect(r.kind).toBe('expense'); expect(r.amount).toBe(42.5); expect(r.title).toBe('Courses Lidl'); });
  it('événement avec jour et heure', () => { const r = parseCapture('Dentiste jeudi 14h30', now); expect(r.kind).toBe('event'); expect(r.date).toBe('2026-12-17'); expect(r.time).toBe('14:30'); expect(r.title).toBe('Dentiste'); });
  it('tâche pour demain', () => { const r = parseCapture('Sortir les poubelles demain', now); expect(r.kind).toBe('task'); expect(r.date).toBe('2026-12-13'); expect(r.title).toBe('Sortir les poubelles'); });
  it('course', () => { const r = parseCapture('acheter du lait', now); expect(r.kind).toBe('shopping'); expect(r.title).toBe('Du lait'); });
});

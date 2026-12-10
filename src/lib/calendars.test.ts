import { describe, expect, it } from 'vitest';
import { builtinEntries, easter, holidays, parseICS, timeChanges, toICS } from './calendars';
import { ymd } from './dates';

describe('calendriers intégrés', () => {
  it('Pâques', () => { expect(ymd(easter(2026))).toBe('2026-04-05'); expect(ymd(easter(2027))).toBe('2027-03-28'); });
  it('fériés 2026', () => {
    const h = Object.fromEntries(holidays(2026).map(([d, t]) => [t, ymd(d)]));
    expect(h['Ascension']).toBe('2026-05-14'); expect(h['Lundi de Pentecôte']).toBe('2026-05-25'); expect(h['Lundi de Pâques']).toBe('2026-04-06');
  });
  it('changements d’heure', () => { const [a, b] = timeChanges(2026); expect(ymd(a[0])).toBe('2026-03-29'); expect(ymd(b[0])).toBe('2026-10-25'); });
  it('filtre par période', () => { expect(builtinEntries('holidays', new Date(2026, 11, 1), new Date(2027, 0, 2)).map((e) => e.title)).toEqual(['Noël', 'Jour de l’an']); });
});
describe('iCalendar', () => {
  const ics = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:m1\r\nDTSTART:20261212T193000Z\r\nDTEND:20261212T213000Z\r\nSUMMARY:OL - PSG\r\nLOCATION:Groupama\r\n Stadium\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:w\r\nDTSTART;VALUE=DATE:20261201\r\nRRULE:FREQ=WEEKLY;COUNT=3\r\nSUMMARY:Entraînement\r\nEND:VEVENT\r\nEND:VCALENDAR';
  it('lit événements et répétitions', () => {
    const r = parseICS(ics, new Date(2026, 10, 1), new Date(2027, 0, 1));
    expect(r.map((e) => e.title)).toEqual(['Entraînement', 'Entraînement', 'OL - PSG', 'Entraînement']);
    expect(r.find((e) => e.title === 'OL - PSG')!.location).toBe('GroupamaStadium');
  });
  it('aller-retour export', () => {
    const r = parseICS(toICS('Test', parseICS(ics, new Date(2026, 10, 1), new Date(2027, 0, 1))), new Date(2026, 10, 1), new Date(2027, 0, 1));
    expect(r.length).toBe(4);
  });
});

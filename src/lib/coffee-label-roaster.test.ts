import { describe, expect, it } from 'vitest';
import { roasterCandidates, roastAgeDays } from '../../apps/mobile/src/coffeeLabel';
const list = [{ en: 'RAW Coffee Company', ar: 'رو كوفي كومباني' }, { en: 'Rawi Coffee Roastery', ar: 'محمصة راوي' }, { en: 'Oasis', ar: 'أويسس' }];
describe('roaster', () => {
  it('raw offers both', () => expect(roasterCandidates('RAW', list).map(r => r.en)).toEqual(['RAW Coffee Company', 'Rawi Coffee Roastery']));
  it('rawi exact', () => expect(roasterCandidates('RAWI COFFEE', list)[0].en).toBe('Rawi Coffee Roastery'));
  it('arabic', () => expect(roasterCandidates('راوي', list)[0].en).toBe('Rawi Coffee Roastery'));
  it('none', () => expect(roasterCandidates('Zz', list)).toEqual([]));
  it('age', () => { const now = new Date(2026, 10, 30); expect(roastAgeDays('2026-11-20', now)).toBe(10); expect(roastAgeDays('20/11/2026', now)).toBe(10); expect(roastAgeDays('20 Nov', now)).toBe(10); expect(roastAgeDays('٢٠ نوفمبر ٢٠٢٦', now)).toBe(10); expect(roastAgeDays('Dec 5', now)).toBe(360); expect(roastAgeDays('batch 7', now)).toBeNull(); });
});

describe('printed roast dates', () => {
  const now = new Date(2026, 11, 1, 12);
  it.each([
    ['Nov 20 25', null], ['Dec 1 25', 365], ['Dec 1, 2025', 365],
    ['١ ديسمبر ٢٥', 365], ['١ كانون الأول ٢٠٢٥', 365], ['۱ ديسمبر ۲۵', 365],
    ['20 November 26', 11], ['November 20th, 2026', 11], ['٢٠ تشرين الثاني ٢٦', 11],
    ['01/12/25', 365], ['03/04/26', 242], ['2025 December 1', 365], ['Dec 2 26', null], ['Nov 20', 11],
    ['Dec 01 025', null], ['31 Nov 26', null], ['2026-02-29', null],
    ['20 Nov 25 lot 26', null], ['Dec 1 Nov 25', null], ['notdec 1 25', null],
  ])('reads %s as %s days', (label, expected) => {
    expect(roastAgeDays(String(label), now)).toBe(expected);
  });

  it('validates leap days against the actual printed or inferred year', () => {
    expect(roastAgeDays('٢٩ فبراير ٢٤', new Date(2024, 2, 1))).toBe(1);
    expect(roastAgeDays('Feb 29', new Date(2024, 1, 28))).toBeNull();
    expect(roastAgeDays('Feb 29', new Date(2025, 0, 1))).toBe(307);
    expect(roastAgeDays('Feb 29 25', new Date(2025, 2, 1))).toBeNull();
  });
});

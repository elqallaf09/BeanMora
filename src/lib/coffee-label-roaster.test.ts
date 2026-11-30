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

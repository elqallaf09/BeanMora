import { describe, expect, it } from 'vitest';
import { densityFromAltitude, deviceFromModel, moistureFromPercent, processFromText, roastPlan } from '../../apps/mobile/src/roastAdvice';

describe('roast advice', () => {
  it('knows how common home roasters work', () => {
    expect(deviceFromModel('Fresh Roast SR800')).toBe('air');
    expect(deviceFromModel('Aillio Bullet R2')).toBe('drum');
    expect(deviceFromModel('Gene Cafe CBR-101 Home Roaster')).toBe('glass');
    expect(deviceFromModel('Unknown Roaster')).toBeNull();
  });
  it('reads green coffee records', () => {
    expect(densityFromAltitude(1900)).toBe('high');
    expect(densityFromAltitude(1400)).toBe('medium');
    expect(densityFromAltitude(null)).toBe('unknown');
    expect(moistureFromPercent(12.8)).toBe('high');
    expect(processFromText('Anaerobic natural')).toBe('natural');
    expect(processFromText('مغسولة')).toBe('washed');
  });
  it('gives espresso a little more development and adapts to the coffee', () => {
    const filter = roastPlan({ device: 'air', process: 'natural', density: 'high', moisture: 'normal', goal: 'filter', level: 'light' });
    const espresso = roastPlan({ device: 'air', process: 'natural', density: 'high', moisture: 'normal', goal: 'espresso', level: 'light' });
    expect(espresso.development[0]).toBeGreaterThan(filter.development[0]);
    expect(filter.total).toEqual([6, 9]);
    expect(filter.adjustments.some(a => a[0].includes('الطبيعية'))).toBe(true);
    expect(filter.adjustments.some(a => a[0].includes('الكثافة'))).toBe(true);
  });
  it('adds the controls of a known model', () => {
    const plan = roastPlan({ device: 'drum', model: 'Aillio Bullet R2', batch: 500, process: 'washed', density: 'unknown', moisture: 'unknown', goal: 'both', level: 'medium' });
    expect(plan.steps.some(s => s[0].includes('(P)'))).toBe(true);
    expect(plan.steps[0][0]).toContain('500');
  });
});

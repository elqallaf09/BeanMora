import { describe, expect, it } from 'vitest';
import { inventoryLabelFields, readInventoryLabel } from '../../apps/mobile/src/inventoryLabel';
import { inventoryRoastDate } from '../../apps/mobile/src/coffeeLabel';

describe('inventory label fields', () => {
  it('keeps the printed year and converts Arabic metric weights to grams', () => {
    expect(inventoryLabelFields('١ ديسمبر ٢٥', '٠٫٢٥٠٥ كغ')).toEqual({ roastDate: '2025-12-01', weightGrams: 250.5 });
    expect(inventoryLabelFields('Dec 1 25', '1.001 kg').weightGrams).toBe(1001);
    expect(inventoryLabelFields('', '۹۰ گرم').weightGrams).toBeNull();
  });
  it('only stores explicit, valid and unambiguous dates', () => {
    const now = new Date(2026, 11, 1);
    for (const text of ['20 Nov', '04/05/25', 'Dec 2 26', '2025-02-29']) {
      expect(inventoryRoastDate(text, now)).toBeNull();
    }
    expect(inventoryRoastDate('29/02/24', now)).toBe('2024-02-29');
  });
  it('reads labeled fields on one or two lines and ignores other package numbers', () => {
    expect(readInventoryLabel('Roasted on:\nNov 20 25\nNet Wt. 250.5 g\nDose: 15 g')).toEqual({ roastDate: '2025-11-20', weightGrams: 250.5 });
    expect(readInventoryLabel('تاريخ التحميص: ٢٠ نوفمبر ٢٥\nالوزن الصافي: ٢٥٠ غرام')).toEqual({ roastDate: '2025-11-20', weightGrams: 250 });
    expect(readInventoryLabel('Best before: Dec 1 25\nDose: 18 g\nRoast date: 03/04/25\nNet weight: 250')).toEqual({ roastDate: null, weightGrams: null });
  });
  it('rejects conflicting readings and keeps independently usable fields', () => {
    expect(readInventoryLabel('Roast date: Nov 20 25\nWeight: 250 g\nWeight: 500 g')).toEqual({ roastDate: '2025-11-20', weightGrams: null });
    for (const text of ['-250 g', '0 g', '250 ml', '25 × 10 g', '1,000 g', '999999999 kg']) {
      expect(inventoryLabelFields('', text).weightGrams).toBeNull();
    }
  });
});

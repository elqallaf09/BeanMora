// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { shortRecipeTitle } from '../../apps/mobile/src/manualBrew';
import { flavorArt } from '../../apps/mobile/src/sensory';

describe('recipe display', () => {
  it('drops the publisher, bracketed amounts and a trailing method phrase from titles', () => {
    expect(shortRecipeTitle('إير روستري — وصفة فلتر لا بلاتا المثلّج، تقطير يدوي على ثلج (20غ / 150 مل + 150غ ثلج)', 'Air Roastery إير روستري'))
      .toBe('وصفة فلتر لا بلاتا المثلّج');
    expect(shortRecipeTitle('Air Roastery — La Plata Filter Recipe, pour-over (15 g / 210 ml)', 'Air Roastery')).toBe('La Plata Filter Recipe');
  });
  it('keeps a title whose prefix is not the publisher, and never returns an empty title', () => {
    expect(shortRecipeTitle('Kenya — Washed AA', 'Someone else')).toBe('Kenya — Washed AA');
    expect(shortRecipeTitle('(15 g)', null)).toBe('(15 g)');
    expect(shortRecipeTitle('Savage Geisha', null)).toBe('Savage Geisha');
  });
  it('gives common notes a fitting icon instead of a coffee bean', () => {
    expect(['Kiwi', 'كيوي', 'Pineapple'].map(flavorArt)).toEqual(['tropical', 'tropical', 'tropical']);
    expect(['maple syrup', 'شراب القيقب', 'Molasses'].map(flavorArt)).toEqual(['honey', 'honey', 'honey']);
    expect(['Jam', 'مربى', 'Black currant'].map(flavorArt)).toEqual(['fruit', 'fruit', 'darkberry']);
    // Blackberry, fruit and cherry used to share the cherry drawing.
    expect(['توت العليق', 'فواكه', 'كرز', 'Cherry'].map(flavorArt)).toEqual(['darkberry', 'fruit', 'berry', 'berry']);
    expect(['Strawberry', 'فراولة', 'تفاح أحمر', 'Green apple', 'عنب', 'Raisin'].map(flavorArt)).toEqual(['strawberry', 'strawberry', 'apple', 'apple', 'grape', 'grape']);
    expect(['Black tea', 'Red wine', 'رمان'].map(flavorArt)).toEqual(['tea', 'wine', 'bean']);
  });
});

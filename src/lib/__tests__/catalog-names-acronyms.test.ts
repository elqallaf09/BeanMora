import { expect, it } from 'vitest';
import { catalogName } from '../catalog-names';

it('keeps short acronyms as written and names Jebla in Arabic', () => {
  expect(catalogName('Jebla QC', 'ar')).toBe('جبلة QC');
  expect(catalogName('Jebla', 'ar')).toBe('جبلة');
});

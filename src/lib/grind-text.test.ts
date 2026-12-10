import { expect, it } from 'vitest';
import { grindText } from '../../apps/mobile/src/grindText';

const samples = [
  'Medium coarse — "like kosher salt" (no grinder setting given).',
  'Medium-fine, like table salt (no numeric setting published).',
  'Coarse · Comandante C40 24–28 clicks',
  'Medium; Ode + SSP 4-5; Ode Gen 2 3-4; Opus 4-5 (inner ring at 0)',
  'Fine — page states "fine (like wet sand)" (no grinder setting given).',
  'Start mid-range on your grinder; Series 1 indicates finer or coarser after the shot',
  'Not stated on the page.',
  'Opus 2: 0.8-1.4 (starting point)',
  'Coarse: 9 on a 1 to 10 grinder; 30 on a Baratza Encore, as published.',
  'Medium — "like sea salt" (no grinder setting given).',
  'Caster sugar',
  'Couscous',
  'Extra-fine',
  'Medium consistency, "caster sugar texture" per the page\'s own words (step 4). Grind-adjustment guidance published verbatim: "If your brew runs too quickly, grind finer. If it stalls or tastes bitter, grind slightly coarser."',
  'Page states grind #13 on a Baratza Virtuoso Plus (its meta description says #15 — page is inconsistent).',
  '24',
];

it('shows free-text grind settings in Arabic without reviewer notes', () => {
  const out = samples.map(s => grindText(s, 'ar'));
  console.log(out.map((o, i) => samples[i] + '\n  => ' + o).join('\n'));
  expect(out[0]).toBe('متوسطة الخشونة — مثل ملح الكوشر الخشن');
  expect(out[15]).toBe('24');
  expect(grindText('Medium coarse — "like kosher salt" (no grinder setting given).', 'en')).toBe('Medium coarse — "like kosher salt"');
  for (const o of out) expect(o).not.toMatch(/published|given|page/i);
});

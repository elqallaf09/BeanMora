import { copy, methods } from './copy';
import type { RecipeItem } from './data';
import type { IconName } from './ui';
import { localeLabel, type Locale } from './localeText';
import { doseLabel, manualRecipeFacts, temperatureLabel, timeLabel, waterLabel } from './manualBrew';
import { withReviewedXBloomTemperatures } from './reviewedXBloomTemperatures';
import { isXBloomRecipeUrl } from './xbloomRecipeUrl';
import { safeUrl } from './guards';

export interface RecipeOverviewFact { icon: IconName; label: string; value: string }

export function preferredRecipeSource(recipe: RecipeItem) {
  return recipe.sources.find(source => isXBloomRecipeUrl(source.url)) ?? recipe.sources[0];
}

export function recipeOverview(recipe: RecipeItem, locale: Locale) {
  const L = (ar: string, en: string) => localeLabel(locale, ar, en);
  const manual = recipe.sourceBrew.manual;
  const translations: Record<string, string> = {
    'Medium-coarse': 'متوسط خشن', 'Medium-fine': 'متوسط ناعم', 'Like kosher salt': 'مثل الملح الخشن',
  };
  const stated = recipe.grindSetting?.trim();
  const grind = stated && !/^(not (stated|given|specified)|n\/a|unknown|none)\b/i.test(stated) ? stated : '';
  const supplemental = manualRecipeFacts(recipe, locale === 'ar');
  const ice = supplemental.find(fact => fact.key === 'ice');
  const dose = doseLabel(recipe);
  const time = L(timeLabel(recipe, true), timeLabel(recipe, false));
  const moka = recipe.method === 'moka_pot';
  const facts: RecipeOverviewFact[] = [
    { icon: recipe.method, label: L('طريقة التحضير', 'Brew method'), value: methods[locale][recipe.method] },
    { icon: 'bean', label: copy[locale].dose, value: moka && dose === '—' ? L('سلة ممتلئة بلا كبس', 'Full, loose basket') : dose },
    { icon: 'drop', label: recipe.method === 'espresso' ? L('ناتج الإسبريسو', 'Espresso yield') : L('ماء التحضير', 'Brew water'),
      value: L(waterLabel(recipe, true), waterLabel(recipe, false)) },
    { icon: 'gear', label: L('إعداد الطحنة', 'Grind setting'),
      value: locale === 'ar' ? manual?.grind_ar || translations[grind] || grind : grind },
    { icon: 'temp', label: L('حرارة الماء', 'Water temperature'), value: L(temperatureLabel(recipe, true), temperatureLabel(recipe, false)) },
  ];
  if (ice) facts.push({ icon: 'ice', label: L('الثلج', 'Ice'), value: ice.value });
  facts.push({ icon: 'clock', label: L('الوقت الإرشادي', 'Guide time'),
    value: moka && time === '—' ? L('حسب انتهاء التدفق', 'Until flow ends') : time });
  return { facts: facts.filter(f => f.value && f.value !== '—'), extraFacts: supplemental.filter(f => f.key !== 'ice') };
}

export function recipeShareMessage(stored: RecipeItem, locale: Locale) {
  const recipe = withReviewedXBloomTemperatures(stored);
  const { facts, extraFacts } = recipeOverview(recipe, locale);
  const lines = [recipe.title, ...facts.map(f => f.label + ': ' + f.value)];
  for (const fact of extraFacts) {
    lines.push(fact.label + ': ' + fact.value + (fact.note ? ' · ' + fact.note : ''));
  }
  if (recipe.method === 'xbloom') {
    const machine = recipe.sourceBrew;
    if (machine.model) lines.push('xBloom ' + machine.model);
    if (machine.rpm) lines.push(machine.rpm + ' RPM');
    machine.pours?.forEach((pour, index) => {
      const settings = [
        pour.volume != null && pour.volume + ' ml',
        pour.temperature != null && pour.temperature + '°C',
        pour.flow_rate != null && pour.flow_rate + ' ml/s',
        pour.pause_seconds != null && localeLabel(locale, 'توقف', 'Pause') + ' ' + pour.pause_seconds + ' s',
      ].filter(Boolean);
      if (settings.length) lines.push(localeLabel(locale, 'صبة', 'Pour') + ' ' + (index + 1) + ': ' + settings.join(' · '));
    });
  }
  const url = safeUrl(preferredRecipeSource(recipe)?.url);
  if (url) lines.push(url);
  return lines.join('\n');
}

import type { RecipeItem } from './data';
import review from './reviewedXBloomTemperatures.json';

/** Older catalogs and saved snapshots still contain the October values for this share. */
export function withReviewedXBloomTemperatures(recipe: RecipeItem): RecipeItem {
  if (recipe.method !== 'xbloom' || !recipe.public || recipe.sourceBrew?.adapted) return recipe;
  const source = recipe.sources?.find(s => s?.url === review.shareUrl);
  const pours = recipe.sourceBrew?.pours;
  if (!source || (source.verifiedAt && Date.parse(source.verifiedAt) > Date.parse(review.checkedAt)) ||
      !Array.isArray(pours) || pours.length !== review.volumesMl.length ||
      !pours.every((p, i) => p?.volume === review.volumesMl[i] && p.temperature === review.previousC)) return recipe;
  return {
    ...recipe, temperature: review.celsius, temperatureMin: review.celsius, temperatureMax: review.celsius,
    sourceBrew: { ...recipe.sourceBrew, pours: pours.map(p => ({ ...p, temperature: review.celsius })) },
  };
}

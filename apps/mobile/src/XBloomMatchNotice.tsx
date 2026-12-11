import { View } from './native';
import { Txt, styles, useLabels } from './ui';
import type { RecipeItem } from './data';

/** A recipe for a similar coffee carries only its heading. */
export function XBloomMatchNotice({ recipe }: { recipe: RecipeItem }) {
  const L = useLabels();
  const match = recipe.coffeeMatch;
  if (!match || match.match_kind !== 'similar') return null;
  return <View testID="xbloom-similar-recipe" style={styles.card}>
    <Txt heading style={styles.subtitle}>{L('أقرب وصفة xBloom لبنك','Closest xBloom recipe for your coffee','このコーヒーに近いxBloomレシピ')}</Txt>
  </View>;
}

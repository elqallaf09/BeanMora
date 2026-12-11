import { Image, StyleSheet, View } from './native';
import { MethodPhoto, hasMethodPhoto } from './MethodPhoto';
import type { RecipeItem } from './data';
import { Txt } from './ui';

/** "Roaster — Coffee، method 18 g / 40 g" → the coffee and roaster on their own. */
export function recipeCoverNames(title: string) {
  const head = title.split(/[،,]\s*/)[0] ?? title;
  const parts = head.split(/\s+[—–-]\s+/);
  return parts.length > 1 ? { roaster: parts[0].trim(), coffee: parts.slice(1).join(' — ').trim() } : { roaster: '', coffee: head.trim() };
}

/** When a recipe has no bag photo: the method's photo (or our beans photo), with the recipe's name on it. */
export function RecipeNameCover({ recipe }: { recipe: RecipeItem }) {
  return <View testID="recipe-name-cover" accessibilityRole="image" accessibilityLabel={recipe.title} style={{ flex: 1, minHeight: 100 }}>
    {hasMethodPhoto(recipe.method) ? <MethodPhoto method={recipe.method} />
      : <Image source={require('../assets/images/coffee-bag.jpg')} resizeMode="cover" style={StyleSheet.absoluteFill} />}
    <View pointerEvents="none" style={{ position: 'absolute', bottom: 8, right: 8, maxWidth: '92%', backgroundColor: '#FFF6E7E8', borderRadius: 8, paddingHorizontal: 9, paddingVertical: 4 }}>
      <Txt numberOfLines={2} style={{ fontSize: 13, lineHeight: 18, fontWeight: '700' }}>{recipe.title}</Txt>
    </View>
  </View>;
}

import { useContext } from 'react';
import { View } from './native';
import type { RecipeItem } from './data';
import { methodLabel } from './localizedContent';
import { Icon, Language, Txt } from './ui';

/** "Roaster — Coffee، method 18 g / 40 g" → the coffee and roaster on their own. */
export function recipeCoverNames(title: string) {
  const head = title.split(/[،,]\s*/)[0] ?? title;
  const parts = head.split(/\s+[—–-]\s+/);
  return parts.length > 1 ? { roaster: parts[0].trim(), coffee: parts.slice(1).join(' — ').trim() } : { roaster: '', coffee: head.trim() };
}

/** When a recipe has no bag photo, its picture is its name, set like a label. */
export function RecipeNameCover({ recipe }: { recipe: RecipeItem }) {
  const locale = useContext(Language);
  const { roaster, coffee } = recipeCoverNames(recipe.title);
  return <View testID="recipe-name-cover" accessibilityRole="image" accessibilityLabel={recipe.title}
    style={{ flex: 1, minHeight: 100, backgroundColor: '#3B2218FF', padding: 14, justifyContent: 'space-between' }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Icon name="bean" size={16} color="#E7B66BFF" />
      <Txt numberOfLines={1} style={{ color: '#E7B66BFF', fontSize: 12, fontWeight: '700', flexShrink: 1 }}>{methodLabel(recipe.method, locale)}</Txt>
    </View>
    <View style={{ gap: 4 }}>
      {roaster ? <Txt numberOfLines={1} style={{ color: '#EADFD2FF', fontSize: 13 }}>{roaster}</Txt> : null}
      <Txt numberOfLines={3} style={{ color: '#FFFFFFFF', fontSize: 22, lineHeight: 28, fontWeight: '700' }}>{coffee}</Txt>
    </View>
  </View>;
}

import { useContext } from 'react';
import { Pressable, View } from './native';
import { Icon, Language, Txt, colors, useLabels } from './ui';

export type SetupStep = { key: string; done: boolean; label: string; onPress: () => void };

/** "Set up your coffee corner": what is still missing from a profile, each one tap away. */
export function ProfileSetup({ steps }: { steps: SetupStep[] }) {
  const L = useLabels();
  const ar = useContext(Language) === 'ar';
  const done = steps.filter(s => s.done).length;
  if (done === steps.length) return null;
  const row = ar ? 'row-reverse' as const : 'row' as const;
  const count = ar ? `${done} من ${steps.length}` : `${done} of ${steps.length}`;
  return <View testID="profile-setup" style={{ backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: 16, padding: 14, gap: 10 }}>
    <View style={{ flexDirection: row, justifyContent: 'space-between', alignItems: 'center' }}>
      <Txt heading style={{ fontSize: 15, fontWeight: '700' }}>{L('جهّز ركن قهوتك', 'Set up your coffee corner')}</Txt>
      <Txt style={{ fontSize: 13, fontWeight: '700', color: colors.teal }}>{count}</Txt>
    </View>
    <View accessible accessibilityRole="progressbar" accessibilityLabel={count}
      accessibilityValue={{ min: 0, max: steps.length, now: done }}
      style={{ height: 6, borderRadius: 3, backgroundColor: colors.chip, flexDirection: row }}>
      <View style={{ width: `${(done / steps.length) * 100}%`, height: 6, borderRadius: 3, backgroundColor: colors.teal }} />
    </View>
    <View style={{ flexDirection: row, flexWrap: 'wrap', gap: 8 }}>
      {steps.filter(s => !s.done).map(s =>
        <Pressable key={s.key} accessibilityRole="button" accessibilityLabel={L('أضف ', 'Add ') + s.label} onPress={s.onPress}
          style={{ flexDirection: row, alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.teal }}>
          <Icon name="plus" size={14} color={colors.teal} />
          <Txt style={{ fontSize: 13, color: colors.teal }}>{s.label}</Txt>
        </Pressable>)}
    </View>
  </View>;
}

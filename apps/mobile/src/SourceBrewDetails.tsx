import { useLabels } from './ui';
import { useContext } from 'react';
import { View, useWindowDimensions } from './native';
import type { RecipeItem } from './data';
import { Language, Txt, colors, styles } from './ui';
import { sourceTemperature } from './sourceBrew';

export function SourceBrewDetails({ recipe }: { recipe: RecipeItem }) {
  const i18nUi = useLabels();
  const locale = useContext(Language);
  const ar = locale === 'ar';
  const { width } = useWindowDimensions();
  const source = recipe.sourceBrew;
  if (!source.pours?.length) return null;
  return (
    <View testID="source-pour-plan" style={{ gap: 8 }}>
      <Txt heading style={styles.subtitle}>
        {ar ? 'خطة الصبات' : i18nUi('خطة الصبات', 'Pour plan')}
      </Txt>
      {source.pour_sum_matches_stated_water === false ? (
        <Txt style={styles.warning}>
          {ar
            ? 'إجمالي ماء المصدر يختلف عن مجموع الصبات؛ راجع الرابط قبل التحضير.'
            : i18nUi('إجمالي ماء المصدر يختلف عن مجموع الصبات؛ راجع الرابط قبل التحضير.', 'Source water differs from the pour sum; check the source before brewing.')}
        </Txt>
      ) : null}
      <View
        style={{
          flexDirection: ar ? 'row-reverse' : 'row',
          flexWrap: 'wrap',
          gap: 8,
        }}
      >
        {source.pours.map((p, i) => (
          <View
            key={i}
            testID={'source-pour-' + (i + 1)}
            style={[
              styles.card,
              {
                flexBasis: width >= 700 ? '30%' : '100%',
                flexGrow: 1,
                padding: 12,
                marginBottom: 0,
                gap: 5,
              },
            ]}
          >
            <View
              style={{
                flexDirection: ar ? 'row-reverse' : 'row',
                gap: 10,
                alignItems: 'center',
              }}
            >
              <View
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 15,
                  backgroundColor: '#E2EFEB',
                  justifyContent: 'center',
                  alignItems: 'center',
                }}
              >
                <Txt style={{ color: colors.teal, fontWeight: '700' }}>
                  {i + 1}
                </Txt>
              </View>
              <Txt heading style={{ fontSize: 15, fontWeight: '700', flex: 1 }}>
                {i18nUi('الصبة ', 'Pour ') + (i + 1)}
              </Txt>
              {p.volume != null ? (
                <Txt
                  style={{
                    fontSize: 18,
                    fontWeight: '700',
                    writingDirection: 'ltr',
                  }}
                >
                  {p.volume} {ar ? 'مل' : i18nUi('مل', 'ml')}
                </Txt>
              ) : null}
            </View>
            <Txt style={{ fontSize: 13, lineHeight: 18, color: colors.muted }}>
              {[
                p.temperature != null
                  ? (ar ? 'الحرارة: ' : i18nUi('الحرارة: ', 'Temperature: ')) +
                    sourceTemperature(p.temperature, ar)
                  : null,
                p.flow_rate != null
                  ? (ar ? 'التدفق: ' : i18nUi('التدفق: ', 'Flow: ')) +
                    p.flow_rate +
                    (ar ? ' مل/ث' : i18nUi(' مل/ث', ' ml/s'))
                  : null,
                p.pause_seconds != null
                  ? (ar ? 'التوقف: ' : i18nUi('التوقف: ', 'Pause: ')) +
                    p.pause_seconds +
                    (ar ? ' ث' : i18nUi(' ث', ' s'))
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Txt>
            {p.vibration_before === 1 || p.vibration_after === 1 ? (
              <Txt style={{ fontSize: 11, lineHeight: 16, color: colors.teal }}>
                {ar ? 'اهتزاز مفعّل: ' : i18nUi('اهتزاز مفعّل: ', 'Vibration on: ')}
                {[
                  p.vibration_before === 1
                    ? ar
                      ? 'قبل الصبة'
                      : i18nUi('قبل الصبة', 'before')
                    : null,
                  p.vibration_after === 1 ? (ar ? 'بعد الصبة' : i18nUi('بعد الصبة', 'after')) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Txt>
            ) : null}
          </View>
        ))}
      </View>
    </View>
  );
}

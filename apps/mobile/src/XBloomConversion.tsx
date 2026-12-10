import { useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from './native';
import { Action, Language, Txt, colors, styles, useLabels } from './ui';
import { Disclosure } from './Disclosure';
import { publicSupabase } from './client';
import { mapRecipe, RECIPE_FIELDS, type RecipeItem, type RecipeRow } from './data';
import { emptyRecipeFilters, recipeCatalogPage, RECIPE_DISCOVERY_FIELDS } from './recipeDiscovery';
import { compatibleXBloom, type XBloomPreferences } from './xbloomDraft';
import { convertToXBloom, XBloomGeneratorError, type GeneratedXBloom } from './xbloomGenerator';
import { GeneratedCard } from './XBloomPlanner';
import { SourceLink } from './SourceLink';

type Model = XBloomPreferences['model']; type Cup = XBloomPreferences['cup'];
/** A hand pour-over recipe, turned into an xBloom recipe on its own page. */
export function XBloomConversion({ recipe, openRecipe, sourceUrl }: { recipe: RecipeItem; openRecipe?: (recipe: RecipeItem) => void; sourceUrl?: string | null }) {
  const L = useLabels(); const locale = useContext(Language); const ar = locale === 'ar';
  const iced = recipe.discovery?.servingStyle === 'iced' || recipe.discovery?.servingStyle === 'cold';
  const [model, setModel] = useState<Model>('Studio'); const [cup, setCup] = useState<Cup>('Omni');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [result, setResult] = useState<{ recipe: GeneratedXBloom; template: RecipeItem } | null>(null);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  async function convert(nextModel = model, nextCup = cup) {
    pending.current?.abort(); const controller = new AbortController(); pending.current = controller;
    setBusy(true); setError(''); setResult(null);
    const prefs: XBloomPreferences = { model: nextModel, cup: nextCup, serving: iced ? 'cold_or_iced' : 'hot', amount: String(recipe.water ?? ''), unit: 'water', coffee: '', flavor: '' };
    try {
      if (!publicSupabase) throw new Error('CONNECTION');
      const filters = { ...emptyRecipeFilters(), servingStyle: prefs.serving };
      const page = await recipeCatalogPage(publicSupabase, { query: '', method: 'xbloom', deviceModel: prefs.model, cup: prefs.cup, filters }, 0,
        `${RECIPE_FIELDS},${RECIPE_DISCOVERY_FIELDS}`, controller.signal, 30);
      if (controller.signal.aborted) return;
      if (page.error) throw page.error;
      const pool = ((page.data ?? []) as unknown as RecipeRow[]).flatMap(row => { const item = mapRecipe(row, locale); return item && compatibleXBloom(item, prefs) ? [item] : []; });
      const converted = convertToXBloom(recipe, pool, prefs);
      setResult({ recipe: converted, template: pool.find(item => item.id === converted.templateId)! });
    } catch (failure) {
      if (controller.signal.aborted) return;
      const reason = failure instanceof XBloomGeneratorError ? failure.reason : 'CONNECTION';
      setError(reason === 'NO_BASIS' ? L('لا توجد وصفات xBloom منشورة لهذا الجهاز والقمع ونوع التقديم لنأخذ منها الطحنة. جرّب الجهاز أو القمع الآخر.', 'No published xBloom recipes for this machine, dripper and serving to take the grind from. Try the other machine or dripper.')
        : reason === 'CONNECTION' ? L('تعذّر تحويل الوصفة. تأكد من النت وحاول.', 'Could not convert the recipe. Check your connection and retry.')
        : L('تعذّر تحويل هذه الوصفة ضمن حدود جهاز xBloom. جرّب الجهاز الآخر.', 'This recipe could not be fitted to the xBloom machine. Try the other machine.'));
    } finally { if (!controller.signal.aborted) setBusy(false); }
  }
  const chips = { flexDirection: ar ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: 8 } as const;
  return <Disclosure testID="xbloom-conversion" title={L('حوّلها لوصفة xBloom', 'Convert to an xBloom recipe')}
    subtitle={L('نفس الجرعة والماء والحرارة والصبات، مضبوطة لجهازك', 'Same dose, water, temperature and pours, set for your machine')}>
    <Txt style={{ fontSize: 14, lineHeight: 22, fontWeight: '700' }}>{L('الجهاز', 'Machine')}</Txt>
    <View style={chips}>{(['Studio', 'Original'] as const).map(id => <Action key={id} compact title={id} selected={model === id} onPress={() => { setModel(id); setResult(null); }} />)}</View>
    <Txt style={{ fontSize: 14, lineHeight: 22, fontWeight: '700' }}>{L('القمع', 'Dripper')}</Txt>
    <View style={chips}>{(['Omni', 'xPod'] as const).map(id => <Action key={id} compact title={id} selected={cup === id} onPress={() => { setCup(id); setResult(null); }} />)}</View>
    <Txt style={[styles.muted, { fontSize: 13 }]}>{iced ? L('الوصفة مثلّجة، فالتحويل يبقيها مثلّجة.', 'The recipe is iced, so the conversion stays iced.') : L('الوصفة حارة، فالتحويل يبقيها حارة.', 'The recipe is hot, so the conversion stays hot.')}</Txt>
    <Action variant="primary" disabled={busy} title={L('حوّل الوصفة', 'Convert the recipe')} onPress={() => void convert()} />
    {busy ? <ActivityIndicator color={colors.teal} /> : null}
    {error ? <Txt accessibilityRole="alert" style={styles.error}>{error}</Txt> : null}
    {result ? <GeneratedCard generated={result.recipe} ar={ar} coffee={recipe.discovery?.coffeeName || recipe.title} rpm={result.template?.sourceBrew.rpm}
      origin="" askedOrigin="" note="" inventedNote="" rule="" sources={result.template ? [result.template] : []} openSource={item => openRecipe?.(item)} /> : null}
    {/* A filter recipe keeps its source here instead of a separate button. */}
    {sourceUrl ? <SourceLink compact title={L('مصدر الوصفة الأصلية', 'Original recipe source')} url={sourceUrl} /> : null}
  </Disclosure>;
}

import { useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from './native';
import { Action, Language, Txt, colors, styles, useLabels } from './ui';
import { Disclosure } from './Disclosure';
import { publicSupabase, supabase } from './client';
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
  // Conversions someone already saved for this recipe: open them instead of converting again.
  const [saved, setSaved] = useState<{ item: RecipeItem; model: string; cup: string }[]>([]);
  const [savedNote, setSavedNote] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!publicSupabase) return; let alive = true;
    void publicSupabase.from('recipes').select(RECIPE_FIELDS).eq('brew_method', 'xbloom').eq('visibility', 'public')
      .eq('source_brew_parameters->>converted_from_recipe_id', recipe.id).limit(8)
      .then(({ data }) => {
        if (!alive) return;
        const rows = ((data ?? []) as unknown as RecipeRow[]).filter(row => (row.source_brew_parameters as Record<string, unknown> | null)?.converted_from_recipe_id === recipe.id);
        setSaved(rows.flatMap(row => { const item = mapRecipe(row, locale); const p = row.source_brew_parameters as Record<string, unknown>; return item ? [{ item, model: String(p.model ?? ''), cup: String(p.cup_type ?? '') }] : []; }));
      });
    return () => { alive = false; };
  }, [recipe.id, locale, reload]);
  const ready = saved.find(s => s.model === model && s.cup.toLowerCase() === cup.toLowerCase());
  async function keep(converted: GeneratedXBloom) {
    setSavedNote('');
    if (!supabase) return;
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user || auth.user.is_anonymous) { setSavedNote(L('سجّل دخولك لنحفظها في صفحة البن ويجدها الجميع جاهزة.', 'Sign in so we save it on the coffee’s page, ready for everyone.')); return; }
    const { error: failed } = await supabase.rpc('save_xbloom_conversion', { p_source: recipe.id, p_brew: {
      model: converted.model, cup_type: converted.cup, serving_style: converted.serving, dose: converted.dose, water_ml: converted.water,
      grind_size: converted.grind, adapted_from_recipe_id: converted.templateId, seconds: converted.seconds,
      pours: converted.pours.map(p => ({ volume: p.volume, temperature: p.temperature, flow_rate: p.flow_rate, pause_seconds: p.pause_seconds, pattern_code: p.pattern_code })),
    } });
    if (failed) return;
    setSavedNote(L('حُفظت في صفحة البن، ويجدها كل من يبحث عنها جاهزة.', 'Saved on the coffee’s page, ready for anyone who looks for it.'));
    setReload(n => n + 1);
  }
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
      void keep(converted);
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
    {saved.length ? <View testID="xbloom-saved-conversions" style={{ gap: 6 }}>
      <Txt style={{ fontSize: 14, lineHeight: 22, fontWeight: '700' }}>{L('وصفات xBloom جاهزة لهذا البن', 'Ready xBloom recipes for this coffee')}</Txt>
      {saved.map(s => <Action key={s.item.id} compact selected={s === ready} title={`${s.model} · ${s.cup}`} accessibilityLabel={L('افتح وصفة xBloom ', 'Open xBloom recipe ') + s.model + ' · ' + s.cup} onPress={() => openRecipe?.(s.item)} />)}
    </View> : null}
    {ready ? <Action variant="primary" title={L('افتح وصفة xBloom الجاهزة', 'Open the ready xBloom recipe')} onPress={() => openRecipe?.(ready.item)} />
      : <Action variant="primary" disabled={busy} title={L('حوّل الوصفة', 'Convert the recipe')} onPress={() => void convert()} />}
    {busy ? <ActivityIndicator color={colors.teal} /> : null}
    {error ? <Txt accessibilityRole="alert" style={styles.error}>{error}</Txt> : null}
    {savedNote ? <Txt style={[styles.muted, { fontSize: 13 }]}>{savedNote}</Txt> : null}
    {result ? <GeneratedCard generated={result.recipe} ar={ar} coffee={recipe.discovery?.coffeeName || recipe.title} rpm={result.template?.sourceBrew.rpm}
      origin="" askedOrigin="" note="" inventedNote="" rule="" sources={result.template ? [result.template] : []} openSource={item => openRecipe?.(item)} /> : null}
    {/* A filter recipe keeps its source here instead of a separate button. */}
    {sourceUrl ? <SourceLink compact title={L('مصدر الوصفة الأصلية', 'Original recipe source')} url={sourceUrl} /> : null}
  </Disclosure>;
}

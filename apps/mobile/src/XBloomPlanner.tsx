import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { SignInRequest } from './signInRequest';
import { ConfirmDialog } from './ConfirmDialog';
import { View, ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet } from './native';
import { BrewLoader } from './BrewLoader';
import { Action, Field, Icon, Language, Txt, colors, styles, useLabels } from './ui';
import { SelectionMenu } from './SelectionMenu';
import { Disclosure } from './Disclosure';
import { ScanCoffeeButton } from './CoffeeLabelScanner';
import { originFromCoffeeName, singleCoffeeOrigin, type CoffeeLabel } from './coffeeLabel';
import { coffeeOrigins } from './core/coffee-label-vocabulary';
import { normalizeSearch as searchKey } from './core/deepSearch';
import { publicSupabase, supabase, catalogScope } from './client';
import { useOpenRecipeLink } from './useOpenRecipeLink';
import { shareToXBloom, XBloomShareError } from './xbloomShare';
import { mapRecipe, RECIPE_FIELDS, type CoffeeItem, type RecipeItem, type RecipeRow } from './data';
import { emptyRecipeFilters, recipeCatalogPage, RECIPE_DISCOVERY_FIELDS } from './recipeDiscovery';
import { buildXBloomDraft, compatibleXBloom, type XBloomDraft, type XBloomPreferences } from './xbloomDraft';
import { generateXBloom, generatedDraft, tasteForNote, XBloomGeneratorError, type GeneratedXBloom, type GeneratorOptions, type IceLevel, type Provenance, type XBloomTaste } from './xbloomGenerator';

type Model = XBloomPreferences['model']; type Serving = XBloomPreferences['serving'];
// Eight taste preferences; five also narrow the catalog by flavour family.
const TASTES: [Exclude<XBloomTaste, ''>, string, string, string][] = [
  ['fruity', 'فاكهي', 'Fruity', 'fruity'], ['balanced', 'متوازن', 'Balanced', ''], ['sweet', 'حلو', 'Sweet', 'caramel'], ['chocolate', 'شوكولاتي', 'Chocolatey', 'chocolate'],
  ['floral', 'زهري', 'Floral', 'floral'], ['bright', 'منعش', 'Refreshing', 'citrus'], ['full', 'ثقيل', 'Heavy', ''], ['light', 'خفيف', 'Light', ''],
];
// Tasting notes that published xBloom recipes carry often enough to build on.
const NOTES: [string, string][] = [
  ['strawberry', 'فراولة'], ['raspberry', 'توت أحمر'], ['blueberry', 'توت أزرق'], ['cherry', 'كرز'], ['peach', 'خوخ'], ['apricot', 'مشمش'], ['mango', 'مانجو'],
  ['pineapple', 'أناناس'], ['coconut', 'جوز الهند'], ['lychee', 'ليتشي'], ['guava', 'جوافة'], ['passionfruit', 'باشن فروت'], ['orange', 'برتقال'], ['lemon', 'ليمون'],
  ['jasmine', 'ياسمين'], ['lavender', 'لافندر'], ['hibiscus', 'كركديه'], ['black tea', 'شاي أسود'], ['honey', 'عسل'], ['caramel', 'كراميل'], ['brown sugar', 'سكر بني'],
  ['vanilla', 'فانيلا'], ['dark chocolate', 'شوكولاتة داكنة'], ['milk chocolate', 'شوكولاتة بالحليب'], ['nutty', 'مكسرات'],
];
// Brew-water amounts that published recipes use and that stay inside each machine's dose window.
const WATER_ML: Record<Model, Record<Serving, number[]>> = {
  Studio: { hot: [135, 150, 180, 200, 240, 300], cold_or_iced: [135, 150, 180, 200] },
  Original: { hot: [240, 270, 300, 350], cold_or_iced: [150, 180, 200, 240] },
};
const defaultWater = (serving: Serving) => serving === 'hot' ? 240 : 150;
// The picker and bag scanner use the same growing countries regardless of recipe count.
const ORIGINS = coffeeOrigins.map(([country, ...aliases]) => [country, aliases.find(alias => /\p{Script=Arabic}/u.test(alias)) ?? country] as const);
const MIN_NARROW_POOL = 3;
type Basis = { origin: string; note: string };

type SheetId = '' | 'machine' | 'drink' | 'ice' | 'taste' | 'note' | 'origin';
/** One line per choice: what it is and what is chosen; pressing it opens that choice's sheet. */
function Row({ label, value, onPress, last = false }: { label: string; value: string; onPress: () => void; last?: boolean }) {
  const ar = useContext(Language) === 'ar';
  return <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} onPress={onPress}
    style={{ minHeight: 56, paddingVertical: 12, paddingHorizontal: 4, flexDirection: ar ? 'row-reverse' : 'row', alignItems: 'center', gap: 10, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.line }}>
    <Txt style={{ fontSize: 14, lineHeight: 22, color: colors.muted }}>{label}</Txt>
    <Txt numberOfLines={1} style={{ flex: 1, fontSize: 16, lineHeight: 24, fontWeight: '700', textAlign: ar ? 'left' : 'right' }}>{value}</Txt>
    <Icon name="arrow" size={16} color={colors.teal} />
  </Pressable>;
}
/** A bottom sheet holding the questions of one row, so the page itself stays one screen long. */
function Sheet({ title, visible, close, children }: { title: string; visible: boolean; close: () => void; children: ReactNode }) {
  const L = useLabels();
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
    <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(43,29,20,0.45)' }}>
      <Pressable accessibilityRole="button" accessibilityLabel={L('إغلاق', 'Close')} onPress={close} style={StyleSheet.absoluteFill} />
      <View accessibilityViewIsModal testID="xbloom-sheet" style={{ backgroundColor: colors.paper, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 26, maxHeight: '86%', gap: 14 }}>
        <View style={{ width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line, alignSelf: 'center' }} />
        <Txt heading style={{ fontSize: 19 }}>{title}</Txt>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12 }}>{children}</ScrollView>
        <Action variant="primary" title={L('تم', 'Done')} onPress={close} />
      </View>
    </View>
  </Modal>;
}

export type XBloomSeed = { coffee: string; serving: Serving; nonce: number; origin?: string; notes?: string[] };
export function XBloomPlanner({ openRecipe, coffees = [], onDraft, initialOpen = false, seed }: {
  openRecipe: (r: RecipeItem) => void; coffees?: CoffeeItem[]; onDraft?: (draft: XBloomDraft) => void;
  initialOpen?: boolean;
  /** A coffee handed over from a search that found nothing: open, fill it in and generate. */
  seed?: XBloomSeed;
}) {
  const L = useLabels(); const locale = useContext(Language); const ar = locale === 'ar';
  const [p, setP] = useState<XBloomPreferences>({ model: 'Studio', cup: 'Omni', serving: 'hot', amount: '240', unit: 'water', coffee: '', flavor: '' });
  const [taste, setTaste] = useState<XBloomTaste>(''); const [note, setNote] = useState(''); const [otherNote, setOtherNote] = useState('');
  const [custom, setCustom] = useState(false); const [ice, setIce] = useState<IceLevel>('regular');
  const [sheet, setSheet] = useState<SheetId>(''); const [made, setMade] = useState({ note: '', rule: '' });
  const [selectedOrigin, setOrigin] = useState<string | null>(null);
  const origin = selectedOrigin ?? originFromCoffeeName(p.coffee);
  const [used, setUsed] = useState<Basis>({ origin: '', note: '' });
  const [rows, setRows] = useState<RecipeItem[]>([]); const [busy, setBusy] = useState(false); const [busyKind, setBusyKind] = useState<'make' | 'search'>('make');
  const [total, setTotal] = useState<number | null>(null); const [page, setPage] = useState(0);
  const [searched, setSearched] = useState(false); const [error, setError] = useState('');
  const pending = useRef<AbortController | null>(null);
  const [generated, setGenerated] = useState<{ recipe: GeneratedXBloom; template: RecipeItem; sources: RecipeItem[] } | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const reset = () => { pending.current?.abort(); setBusy(false); setRows([]); setPage(0); setTotal(null); setSearched(false); setError(''); setGenerated(null); };
  function change<K extends keyof XBloomPreferences>(key: K, value: XBloomPreferences[K]) {
    reset();
    setP(v => {
      const next = { ...v, [key]: value };
      // Hot and iced start from the amount most published recipes use; a machine
      // change only resets an amount that machine cannot brew.
      if (!custom && (key === 'serving' ? next.serving !== v.serving : key === 'model' && !WATER_ML[next.model][next.serving].includes(Number(next.amount)))) {
        return { ...next, unit: 'water', amount: String(defaultWater(next.serving)) };
      }
      return next;
    });
  }
  function pickWater(ml: number) { setCustom(false); reset(); setP(v => ({ ...v, unit: 'water', amount: String(ml) })); }
  function pickTaste(next: Exclude<XBloomTaste, ''>) {
    const chosen = taste === next ? '' : next;
    setTaste(chosen); change('flavor', chosen ? TASTES.find(t => t[0] === chosen)![3] : '');
  }
  const wantedNote = (otherNote.trim() || note).slice(0, 60);
  // A scanned bag with no published recipe nearby still gets a recipe: its
  // name, growing country and first tasting note steer the invented one.
  function inventFromBag(label: Pick<CoffeeLabel, 'name' | 'origin' | 'notes'>, preferences = p) {
    const first = label.notes.split(/[,،\n]/).map(part => part.trim()).filter(Boolean)[0] ?? '';
    const key = searchKey(first);
    const known = NOTES.find(([id, arabic]) => searchKey(id) === key || searchKey(arabic) === key)?.[0] ?? '';
    const from = label.origin.trim() ? singleCoffeeOrigin(label.origin) : originFromCoffeeName(label.name);
    const prefs = { ...preferences, coffee: label.name.slice(0, 160) };
    setP(prefs); setNote(known); setOtherNote(known ? '' : first.slice(0, 60)); setOrigin(from);
    void make(prefs, { origin: from, note: (known || first).slice(0, 60) });
  }
  function choose(recipe: RecipeItem) {
    setError('');
    if (!compatibleXBloom(recipe, p)) { setError(L('الوصفة لا تطابق الجهاز أو القمع أو نوع التحضير المحدد.', 'This recipe does not match the selected machine, dripper or serving style.')); return; }
    if (!onDraft) { openRecipe(recipe); return; }
    try { onDraft(buildXBloomDraft(recipe, p, ar)); }
    catch { setError(L('تحتاج وصفة بصبات وجرعة منشورة. اختر حجمًا بين نصف وضعف الأصل، بجرعة 5–30 g وماء 50–500 ml.', 'Published pours and dose are required. Choose half to twice the original size, within 5–30 g coffee and 50–500 ml water.')); }
  }
  function generate(candidates: RecipeItem[], coffee = p.coffee, extra: GeneratorOptions = {}, prefs = p) {
    setError(''); setGenerated(null);
    try {
      const recipe = generateXBloom(candidates, prefs, taste, { ...extra, ice });
      const template = candidates.find(r => r.id === recipe.templateId);
      if (!template) throw new XBloomGeneratorError('NO_BASIS');
      if (coffee !== p.coffee) setP(v => ({ ...v, coffee }));
      setGenerated({ recipe, template, sources: [template, ...candidates.filter(r => r.id !== template.id && recipe.sourceIds.includes(r.id))].slice(0, 3) });
    } catch (failure) {
      const reason = failure instanceof XBloomGeneratorError ? failure.reason : 'INVALID';
      setError(reason === 'NO_BASIS' ? L('لا توجد وصفات منشورة لهذا الجهاز مع هذا القمع ونوع التحضير. جرّب قمعًا آخر أو بدّل بين حار وبارد.', 'No published recipes for this machine with this dripper and serving. Try the other dripper or switch hot/iced.')
        : reason === 'AMOUNT' ? L('اكتب كمية صحيحة.', 'Enter a valid amount.')
        : reason === 'DOSE_RANGE' ? (prefs.model === 'Studio' ? L('هذه الكمية تعطي جرعة بن خارج حدود Studio (5 إلى 25 g). زِد كمية الماء أو أنقصها.', 'This amount needs a coffee dose outside Studio limits (5–25 g). Use more or less water.') : L('هذه الكمية تعطي جرعة بن خارج حدود Original (15 إلى 25 g). وأقل كمية ماء على Original تقريبًا 240 ml للحار و150 ml للبارد.', 'This amount needs a coffee dose outside Original limits (15–25 g). On Original the least water is about 240 ml hot and 150 ml iced.'))
        : reason === 'WATER_RANGE' ? L('ماء الاستخلاص يجب أن يكون بين 50 و500 ml.', 'Brew water must be 50–500 ml.')
        : L('تعذّر تجهيز وصفة صحيحة من هذه النتائج. جرّب إعدادات أخرى.', 'Could not build a valid recipe from these results. Try other settings.'));
    }
  }
  async function load(query: string, flavor: string, nextPage: number, pageSize: number, signal: AbortSignal, narrow: Basis = { origin: '', note: '' }, prefs = p) {
    if (!publicSupabase) throw new Error('CONNECTION');
    const filters = { ...emptyRecipeFilters(), servingStyle: prefs.serving, coffeeOrigin: narrow.origin, flavorNote: narrow.note, flavorFamily: flavor as ReturnType<typeof emptyRecipeFilters>['flavorFamily'] };
    const result = await recipeCatalogPage(publicSupabase, { query, method: 'xbloom', deviceModel: prefs.model, cup: prefs.cup, filters }, nextPage,
      `${RECIPE_FIELDS},${RECIPE_DISCOVERY_FIELDS}`, signal, pageSize);
    if (result.error) throw result.error;
    const matched = ((result.data ?? []) as unknown as RecipeRow[]).flatMap(row => { const recipe = mapRecipe(row, locale); return recipe && compatibleXBloom(recipe, prefs) ? [recipe] : []; });
    return { matched, count: result.count };
  }
  async function search(nextPage = 0) {
    pending.current?.abort(); const controller = new AbortController(); pending.current = controller;
    setBusy(true); setBusyKind('search'); setError(''); if (nextPage === 0) { setRows([]); setSearched(false); setTotal(null); }
    try {
      const { matched, count } = await load(p.coffee, p.flavor, nextPage, 12, controller.signal, { origin, note: wantedNote });
      if (controller.signal.aborted) return;
      setRows(previous => nextPage === 0 ? matched : [...new Map([...previous, ...matched].map(r => [r.id, r])).values()]);
      setPage(nextPage); setTotal(count); setSearched(true);
    } catch { if (!controller.signal.aborted) setError(L('تعذّر البحث. حاول مرة أخرى.', 'Search failed. Try again.')); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  }
  // Always end with a recipe. The coffee's own matches come first. Otherwise the
  // base is the general pool for the same machine, dripper and serving (narrowed
  // by origin and taste while a few recipes remain). A wanted note with enough
  // published recipes replaces that base; a rare or unknown note is invented on
  // top of it: its few recipes count more and its taste family nudges the cup.
  async function make(prefs = p, basis?: Basis) {
    // Named apart from the component state so a caller can pass a basis it has
    // only just set, before React re-renders.
    const fromOrigin = basis ? basis.origin : origin, askedNote = basis ? basis.note : wantedNote;
    pending.current?.abort(); const controller = new AbortController(); pending.current = controller;
    setBusy(true); setBusyKind('make'); setError(''); setGenerated(null); setRows([]); setSearched(false); setTotal(null); setUsed({ origin: '', note: '' }); setMade({ note: '', rule: '' });
    const usable = (items: RecipeItem[]) => items.filter(r => !!r.sourceBrew.pours?.length);
    try {
      const named = prefs.coffee.trim() ? (await load(prefs.coffee, prefs.flavor, 0, 12, controller.signal, { origin: fromOrigin, note: '' }, prefs)).matched : [];
      if (controller.signal.aborted) return;
      if (usable(named).length) { generate(named, prefs.coffee, {}, prefs); return; }
      if (fromOrigin && askedNote) {
        const together = (await load('', '', 0, 30, controller.signal, { origin: fromOrigin, note: askedNote }, prefs)).matched;
        if (controller.signal.aborted) return;
        if (usable(together).length >= MIN_NARROW_POOL) {
          setUsed({ origin: fromOrigin, note: askedNote });
          generate(together, prefs.coffee, { general: true }, prefs);
          return;
        }
      }
      const notePool = askedNote ? (await load('', '', 0, 30, controller.signal, { origin: '', note: askedNote }, prefs)).matched : [];
      if (controller.signal.aborted) return;
      if (usable(notePool).length >= MIN_NARROW_POOL) { setUsed({ origin: '', note: askedNote }); generate(notePool, prefs.coffee, { general: true }, prefs); return; }
      const attempts: [string, string][] = [];
      for (const o of fromOrigin ? [fromOrigin, ''] : ['']) for (const f of prefs.flavor ? [prefs.flavor, ''] : ['']) attempts.push([o, f]);
      let pool: RecipeItem[] = []; let from = '';
      for (const [o, f] of attempts) {
        pool = (await load('', f, 0, 30, controller.signal, { origin: o, note: '' }, prefs)).matched; from = o;
        if (controller.signal.aborted) return;
        // A narrowed pool must still hold a few recipes, or one odd recipe decides everything.
        if (usable(pool).length >= (o || f ? MIN_NARROW_POOL : 1)) break;
      }
      setUsed({ origin: from, note: '' });
      if (!askedNote) { generate(pool, prefs.coffee, { general: true }, prefs); return; }
      const favored = usable(notePool).map(r => r.id), rule = taste ? '' : tasteForNote(askedNote);
      setMade({ note: askedNote, rule });
      generate([...notePool, ...pool.filter(r => !favored.includes(r.id))], prefs.coffee, { general: true, favored, noteTaste: rule as XBloomTaste, invented: true }, prefs);
    } catch { if (!controller.signal.aborted) setError(L('تعذّر تحضير الوصفة. تأكد من الإنترنت وحاول مجددًا.', 'Could not prepare the recipe. Check your connection and retry.')); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  }
  const seeded = useRef(0);
  useEffect(() => {
    if (!seed || seed.nonce === seeded.current) return;
    seeded.current = seed.nonce;
    const next: XBloomPreferences = { ...p, coffee: seed.coffee, serving: seed.serving,
      ...(custom || WATER_ML[p.model][seed.serving].includes(Number(p.amount)) ? {} : { unit: 'water' as const, amount: String(defaultWater(seed.serving)) }) };
    if (seed.notes || seed.origin) {
      inventFromBag({ name: seed.coffee, origin: seed.origin ?? '', notes: seed.notes?.join(', ') ?? '' }, next);
    } else {
      setP(next); setOrigin(null); void make(next, { origin: originFromCoffeeName(next.coffee), note: wantedNote });
    }
    // Only a new hand-over should trigger this, not every preference change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);
  const chips = { flexDirection: ar ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: 8 } as const;
  const question = { fontSize: 14, lineHeight: 22, fontWeight: '700' } as const;
  const info = [styles.muted, { fontSize: 13, lineHeight: 20 }];
  const originName = (id: string) => { const found = ORIGINS.find(o => o[0] === id); return found ? L(found[1], found[0]) : ''; };
  const noteName = (id: string) => { const found = NOTES.find(n => n[0] === id); return found ? L(found[1], found[0]) : id; };
  const tasteName = (id: string) => { const found = TASTES.find(t => t[0] === id); return found ? L(found[1], found[2]) : ''; };
  const iced = p.serving !== 'hot';
  const iceName = ice === 'light' ? L('ثلج قليل', 'Light ice') : ice === 'regular' ? L('عادي', 'Regular') : L('ثلج كثير', 'Extra ice');
  const none = L('بدون', 'None');
  const closeSheet = () => setSheet('');
  return <Disclosure title={onDraft ? L('أنشئ وصفة xBloom لبنّك', 'Create an xBloom recipe for your coffee') : L('اصنع وصفة xBloom لبنّك', 'Make an xBloom recipe for your coffee')}
    subtitle={L('اختياراتك في شاشة واحدة. اضغط أي سطر لتغييره.', 'All your choices on one screen. Press a line to change it.')} testID="xbloom-planner" initial={initialOpen} openSignal={seed?.nonce}>
    <Field label={L('اسم البن أو المحمصة (اختياري)', 'Coffee or roaster (optional)')} value={p.coffee} onChangeText={v => change('coffee', v)} maxLength={160} />
    <ScanCoffeeButton method="xbloom" coffees={coffees} openRecipe={choose} model={p.model} serving={p.serving} cup={p.cup} onMatches={(recipes, name) => generate(recipes, name || p.coffee)} onInvent={inventFromBag} />
    <View style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 16, paddingHorizontal: 12, backgroundColor: colors.paper }}>
      <Row label={L('الجهاز', 'Machine')} value={`${p.model} · ${p.cup}`} onPress={() => setSheet('machine')} />
      <Row label={L('المشروب', 'Drink')} value={`${iced ? L('بارد', 'Iced') : L('حار', 'Hot')} · ${ltr(`${p.amount} ${p.unit === 'water' ? 'ml' : 'g'}`)}`} onPress={() => setSheet('drink')} />
      {iced ? <Row label={L('الثلج', 'Ice')} value={iceName} onPress={() => setSheet('ice')} /> : null}
      <Row label={L('المذاق', 'Taste')} value={tasteName(taste) || none} onPress={() => setSheet('taste')} />
      <Row label={L('الإيحاء', 'Note')} value={wantedNote ? noteName(wantedNote) : none} onPress={() => setSheet('note')} />
      <Row last label={L('المنشأ', 'Origin')} value={originName(origin) || L('لا أعرف', 'Not sure')} onPress={() => setSheet('origin')} />
    </View>
    <Sheet title={L('الجهاز والقمع', 'Machine and dripper')} visible={sheet === 'machine'} close={closeSheet}>
      <Txt style={question}>{L('الجهاز', 'Machine')}</Txt>
      <View style={chips}>{(['Studio', 'Original'] as const).map(id => <Action key={id} compact title={id} selected={p.model === id} onPress={() => change('model', id)} />)}</View>
      <Txt style={info}>{L('أرقام الطحنة تختلف بين Studio و Original، لذا تُبنى كل وصفة من وصفات جهازك نفسه فقط.', 'Grind numbers differ between Studio and Original, so a recipe is built only from recipes for your machine.')}</Txt>
      <Txt style={question}>{L('القمع', 'Dripper')}</Txt>
      <View style={chips}>{(['Omni', 'xPod'] as const).map(id => <Action key={id} compact title={id} selected={p.cup === id} onPress={() => change('cup', id)} />)}</View>
      <Txt style={info}>{p.cup === 'Omni' ? L('Omni: القمع الذي تضع فيه البن الخاص بك.', 'Omni: the dripper you fill with your own coffee.') : L('xPod: كبسولات xBloom الجاهزة.', 'xPod: xBloom’s ready-made pods.')}</Txt>
    </Sheet>
    <Sheet title={L('المشروب', 'The drink')} visible={sheet === 'drink'} close={closeSheet}>
      <Txt style={question}>{L('هل تريدها حارة أم باردة؟', 'Hot or iced?')}</Txt>
      <View style={chips}>
        <Action compact title={L('حار', 'Hot')} selected={!iced} onPress={() => change('serving', 'hot')} />
        <Action compact title={L('بارد ومثلج', 'Cold & iced')} selected={iced} onPress={() => change('serving', 'cold_or_iced')} />
      </View>
      <Txt style={question}>{L('كمية الماء (ماء الاستخلاص)', 'Water (brew water)')}</Txt>
      <View style={chips}>
        {WATER_ML[p.model][p.serving].map(ml => <Action key={ml} compact selected={!custom && p.unit === 'water' && Number(p.amount) === ml} title={`${ml} ml`} onPress={() => pickWater(ml)} />)}
        <Action compact selected={custom} title={L('أحدد بنفسي', 'Custom')} onPress={() => { setCustom(true); reset(); }} />
      </View>
      <Txt style={info}>{iced ? L('أغلب الوصفات الباردة المنشورة 150 ml من الماء، ويُحسب الثلج فوقها.', 'Most published iced recipes use 150 ml of water; ice is added on top.') : L('أغلب الوصفات الحارة المنشورة 240 ml من الماء مع 15 g من البن.', 'Most published hot recipes use 240 ml of water for 15 g of coffee.')}</Txt>
      {custom ? <>
        <SelectionMenu label={L('تحديد الكمية حسب', 'Set amount by')} value={p.unit} items={[{ id: 'water', name: L('ماء الاستخلاص (ml)', 'Brew water (ml)') }, { id: 'dose', name: L('جرعة البن (g)', 'Coffee dose (g)') }]} onChange={v => { change('unit', v as XBloomPreferences['unit']); setP(prev => ({ ...prev, amount: v === 'water' ? String(defaultWater(prev.serving)) : '15' })); }} />
        <Field label={p.unit === 'water' ? L('ماء الاستخلاص دون الثلج (ml)', 'Brew water excluding ice (ml)') : L('جرعة البن (g)', 'Coffee dose (g)')} keyboardType="decimal-pad" value={p.amount} onChangeText={v => change('amount', v)} />
      </> : null}
    </Sheet>
    <Sheet title={L('كمية الثلج', 'Ice')} visible={sheet === 'ice'} close={closeSheet}>
      <View style={chips}>
        {(['light', 'regular', 'extra'] as const).map(id => <Action key={id} compact selected={ice === id} onPress={() => { setIce(id); setGenerated(null); }}
          title={id === 'light' ? L('ثلج قليل', 'Light ice') : id === 'regular' ? L('عادي', 'Regular') : L('ثلج كثير', 'Extra ice')} />)}
      </View>
      <Txt style={info}>{L('يوضع الثلج في الكوب قبل التحضير، وكميته تقديرية.', 'Ice goes in the cup before brewing; the amount is our estimate.')}</Txt>
    </Sheet>
    <Sheet title={L('المذاق العام', 'Overall taste')} visible={sheet === 'taste'} close={closeSheet}>
      <View style={chips}>
        {TASTES.map(([id, arabic, english]) => <Action key={id} compact title={L(arabic, english)} selected={taste === id} onPress={() => pickTaste(id)} />)}
      </View>
      <Txt style={info}>{L('اختياري. يغيّر الطحنة والحرارة درجة بسيطة. اضغط الاختيار نفسه مرة أخرى لإلغائه.', 'Optional. Nudges grind and temperature slightly. Press the same choice again to clear it.')}</Txt>
    </Sheet>
    <Sheet title={L('الإيحاء', 'Tasting note')} visible={sheet === 'note'} close={closeSheet}>
      <Field label={L('اكتب أي إيحاء (اختياري)', 'Type any note (optional)')} value={otherNote} onChangeText={v => { setOtherNote(v); setGenerated(null); }} maxLength={60} />
      <View style={chips}>
        {NOTES.map(([id, arabic]) => <Action key={id} compact title={L(arabic, id)} selected={!otherNote.trim() && note === id} onPress={() => { setNote(note === id ? '' : id); setOtherNote(''); setGenerated(null); }} />)}
      </View>
      <Txt style={info}>{L('نُعدّ وصفة لأي إيحاء، وإذا كانت وصفاته المنشورة قليلة نخترعها ونوضّح أنها مخترعة.', 'Any note gets a recipe. If few published recipes carry it, we invent one and say so.')}</Txt>
    </Sheet>
    <Sheet title={L('منشأ البن', 'Coffee origin')} visible={sheet === 'origin'} close={closeSheet}>
      <View style={chips}>
        <Action compact title={L('لا أعرف / غير ذلك', 'Not sure / other')} selected={!origin} onPress={() => { reset(); setOrigin(''); }} />
        {ORIGINS.map(([id, arabic]) => <Action key={id} compact title={L(arabic, id)} selected={origin === id} onPress={() => { reset(); setOrigin(id); }} />)}
      </View>
    </Sheet>
    <Action variant="primary" disabled={busy} title={L('حضّر الوصفة', 'Generate my recipe')} onPress={() => void make()} />
    <Action disabled={busy} title={onDraft ? L('أو اختر وصفة منشورة كأساس', 'Or pick a published recipe as the base') : L('عرض الوصفات المنشورة لهذه الإعدادات', 'Show published recipes for these settings')} onPress={() => void search()} />
    {busy ? <BrewLoader testID="xbloom-loader" steps={busyKind === 'make'
      ? [L('نختار أقرب الوصفات لبنك…', 'Picking the closest recipes for your coffee…'), L('نضبط الطحنة والحرارة…', 'Setting grind and temperature…'), L('نوزّع الصبات…', 'Planning the pours…'), L('نجهّز وصفتك…', 'Finishing your recipe…')]
      : [L('نبحث في الوصفات المنشورة…', 'Searching published recipes…'), L('نطابق جهازك وطريقة التقديم…', 'Matching your machine and serving…'), L('نرتّب النتائج…', 'Sorting the results…')]} /> : null}
    {error ? <Txt accessibilityRole="alert" style={styles.error}>{error}</Txt> : null}
    {generated ? <GeneratedCard generated={generated.recipe} ar={ar} coffee={p.coffee} rpm={generated.template.sourceBrew.rpm}
      origin={originName(used.origin)} note={used.note ? noteName(used.note) : ''} askedOrigin={originName(origin)} inventedNote={made.note ? noteName(made.note) : ''} rule={tasteName(made.rule)}
      sources={generated.sources} openSource={openRecipe}
      action={onDraft ? L('استخدمها كمسودة', 'Use as my draft') : L('افتح الوصفة الأساس ومصدرها', 'Open the base recipe & source')}
      onAction={() => onDraft ? onDraft(generatedDraft(generated.recipe, generated.template, p.coffee, ar)) : openRecipe(generated.template)} /> : null}
    {searched && !rows.length ? <Txt>{L('لا توجد وصفات مطابقة. جرّب اسم البن فقط أو غيّر المذاق. طحنة Studio لا تُخلط مع Original.', 'No matching recipes. Try the coffee name alone or another taste. Studio and Original grind settings are kept separate.')}</Txt> : null}
    {total !== null ? <Txt style={styles.muted}>{L('نتائج متوافقة: ', 'Compatible matches: ') + total.toLocaleString('en-US')}</Txt> : null}
    {rows.map(r => <View key={r.id} style={[styles.card, { gap: 8, marginBottom: 0 }]}>
      <Txt heading>{r.title}</Txt><Txt style={styles.muted}>{r.author || ''} · {p.model} · {p.cup}</Txt>
      <Action title={onDraft ? L('استخدم هذه الوصفة كأساس', 'Use as my base recipe') : L('تفاصيل الوصفة', 'Recipe details')} onPress={() => choose(r)} />
    </View>)}
    {total !== null && (page + 1) * 12 < total ? <Action disabled={busy} title={L('عرض وصفات أكثر', 'Show more recipes')} onPress={() => void search(page + 1)} /> : null}
  </Disclosure>;
}

/** Keeps a number and its unit in reading order inside Arabic text ("150 ml", not "ml 150"). */
const ltr = (text: string) => '\u2066' + text + '\u2069';
export function GeneratedCard({ generated: g, ar, action, onAction, coffee, rpm, origin, askedOrigin, note, inventedNote, rule, sources, openSource }: { generated: GeneratedXBloom; ar: boolean; action?: string; onAction?: () => void; coffee: string; rpm?: number | null;
  origin: string; askedOrigin: string; note: string; inventedNote: string; rule: string; sources: RecipeItem[]; openSource: (recipe: RecipeItem) => void }) {
  const L = useLabels();
  const [sharing, setSharing] = useState(false);
  const [link, setLink] = useState('');
  const [shareError, setShareError] = useState(''); const [more, setMore] = useState(false);
  const [askSignIn, setAskSignIn] = useState(false);
  const requestSignIn = useContext(SignInRequest);
  useEffect(() => { setLink(''); setShareError(''); setMore(false); setAskSignIn(false); }, [g]);
  const openLink = useOpenRecipeLink();
  const open = (url: string) => openLink(url).catch(() => setShareError(L('تعذّر فتح الرابط. تأكد من أن تطبيق xBloom مثبّت.', 'Could not open the link. Check that the xBloom app is installed.')));
  async function share() {
    if (link) { void open(link); return; }
    setSharing(true); setShareError('');
    try {
      const session = (await supabase?.auth.getSession())?.data.session;
      if (!session || session.user.is_anonymous) throw new XBloomShareError('signin');
      const url = await shareToXBloom({ url: catalogScope, publicKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '', accessToken: session.access_token }, g, coffee || inventedNote || note || `${g.model} ${g.dose}g`, rpm);
      setLink(url); void open(url);
    } catch (failure) {
      const reason = failure instanceof XBloomShareError ? failure.reason : 'unavailable';
      // Signing in is something the member can do right away, so ask in a dialog instead of a line of red text.
      if (reason === 'signin') { setAskSignIn(true); return; }
      setShareError(reason === 'rate' ? L('وصلت الحد اليومي للحفظ في xBloom. أدخلها يدويًا أو حاول غدًا.', 'Daily xBloom save limit reached. Enter it manually or try tomorrow.')
        : reason === 'busy' ? L('جارٍ حفظ الوصفة. انتظر قليلًا ثم حاول.', 'This recipe is being saved. Wait a moment and retry.')
        : reason === 'network' ? L('تعذّر الاتصال. تأكد من الإنترنت وحاول مجددًا.', 'Could not connect. Check your connection and retry.')
        : L('الحفظ في xBloom غير متاح حاليًا. أدخل الوصفة يدويًا من الأرقام فوق.', 'Saving to xBloom is unavailable right now. Enter the recipe manually from the numbers above.'));
    } finally { setSharing(false); }
  }
  const tag = (kind: Provenance) => kind === 'published' ? L('من وصفات منشورة', 'From published recipes') : kind === 'preference' ? L('من ذوقك', 'From your taste') : L('تقدير', 'Estimate');
  const facts: [string, string][] = [
    [L('الجرعة', 'Dose'), `${g.dose} g`], [L('ماء الاستخلاص', 'Brew water'), `${g.water} ml`], [L('النسبة', 'Ratio'), `1:${g.ratio}`],
    [L('الطحنة', 'Grind') + ` (${g.model})`, String(g.grind)], [L('الحرارة', 'Temperature'), `${g.temperature}°C`],
    ...(g.seconds ? [[L('الوقت التقريبي', 'Approx. time'), `${Math.floor(g.seconds / 60)}:${String(g.seconds % 60).padStart(2, '0')}`] as [string, string]] : []),
  ];
  const row = { flexDirection: ar ? 'row-reverse' : 'row' } as const;
  const small = { fontSize: 13, lineHeight: 21 } as const;
  const basis = [note, origin].filter(Boolean).join(L(' · ', ' · '));
  const missed = askedOrigin && !origin ? askedOrigin : '';
  const heading = coffee.trim() || inventedNote || note;
  return <View testID="xbloom-generated" style={[styles.card, { gap: 12, marginBottom: 0, borderColor: colors.teal, borderWidth: 1.5 }]}>
    <View style={{ gap: 2 }}>
      <Txt heading style={{ fontSize: 19 }}>{heading ? L(`وصفة ${heading.slice(0, 40)}`, `Recipe for ${heading.slice(0, 40)}`) : L('وصفتك المقترحة', 'Your suggested recipe')}</Txt>
      <Txt style={styles.muted}>{`xBloom ${g.model} · ${g.cup} · ${g.serving === 'hot' ? L('حار', 'Hot') : L('بارد ومثلج', 'Cold & iced')}`}</Txt>
    </View>
    {g.invented ? <View style={{ borderRadius: 12, padding: 10, backgroundColor: '#E4F1F0' }}>
      <Txt style={{ fontSize: 13, lineHeight: 21, color: '#0E5154' }}>{(g.favored
        ? L(`وصفة مخترعة لـ«${inventedNote}»: ${g.favored === 1 ? 'وصفة منشورة واحدة' : 'وصفتان منشورتان'} فيها هذا الإيحاء حُسبت بوزن أعلى وأعطتنا شكل الصبات، فوق أساس ${g.sourceIds.length} وصفة لنفس الجهاز.`, `Invented for “${inventedNote}”: ${g.favored} published recipe(s) with this note counted more and lent the pours, on a base of ${g.sourceIds.length} recipes for the same machine.`)
        : L(`وصفة مخترعة لـ«${inventedNote}»: ليس لها وصفات منشورة لهذه الإعدادات، فبنيناها من ${g.sourceIds.length} وصفة لنفس الجهاز.`, `Invented for “${inventedNote}”: no published recipes carry it for these settings, so it is built from ${g.sourceIds.length} recipes for the same machine.`))
        + ' ' + (rule ? L(`قاعدة المذاق «${rule}» غيّرت الطحنة أو الحرارة.`, `The “${rule}” taste rule moved grind or temperature.`) : '')}</Txt>
    </View> : null}
    {g.convertedFrom ? <View testID="xbloom-converted-notice" style={{ borderRadius: 12, padding: 10, backgroundColor: '#E4F1F0' }}>
      <Txt style={{ fontSize: 13, lineHeight: 21, color: '#0E5154' }}>{L(`محوّلة من «${g.convertedFrom.title.slice(0, 80)}»: الجرعة والماء والحرارة${g.convertedFrom.ownPours ? ' وتقسيم الصبات' : ''} من الوصفة نفسها${g.convertedFrom.scaled ? '، مع تعديل الحجم ليناسب حدود الجهاز' : ''}. الطحنة وسرعة الصب والتوقف من ${g.sourceIds.length} وصفة xBloom منشورة لنفس الجهاز.`,
        `Converted from “${g.convertedFrom.title.slice(0, 80)}”: dose, water and temperature${g.convertedFrom.ownPours ? ' and the pour split' : ''} come from that recipe${g.convertedFrom.scaled ? ', resized to fit the machine' : ''}. Grind, flow and pauses come from ${g.sourceIds.length} published xBloom recipes for the same machine.`)}</Txt>
    </View> : null}
    <View style={[row, { flexWrap: 'wrap', gap: 6 }]}>
      {facts.map(([label, value]) => <View key={label} style={{ flexBasis: '30%', flexGrow: 1, borderRadius: 12, padding: 10, backgroundColor: colors.cream }}>
        <Txt style={{ fontSize: 11, lineHeight: 17, color: colors.muted }}>{label}</Txt>
        <Txt style={{ fontSize: 17, lineHeight: 24, fontWeight: '700' }}>{ltr(value)}</Txt>
      </View>)}
    </View>
    <Txt heading style={{ fontSize: 15 }}>{L('الصبات', 'Pours')}</Txt>
    <View style={{ gap: 8 }}>
      {g.pours.map((pour, i) => <View key={i} style={{ gap: 4 }}>
        <View style={[row, { justifyContent: 'space-between', gap: 8 }]}>
          <Txt style={{ fontSize: 14, lineHeight: 22, fontWeight: '700' }}>{`${i + 1}. ${i === 0 ? L('التزهير', 'Bloom') : L('صبة', 'Pour')} · ${ltr(pour.volume + ' ml')}`}</Txt>
          <Txt style={[small, { color: colors.muted }]}>{[pour.temperature !== null ? ltr(`${pour.temperature}°C`) : '', pour.pause_seconds !== null ? `${L('توقف', 'Pause')} ${ltr(pour.pause_seconds + 's')}` : ''].filter(Boolean).join(' · ')}</Txt>
        </View>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.chip, overflow: 'hidden', flexDirection: ar ? 'row-reverse' : 'row' }}>
          <View style={{ width: `${Math.round(pour.volume / g.water * 100)}%`, backgroundColor: colors.teal }} />
        </View>
      </View>)}
    </View>
    {g.ice ? <View style={{ borderRadius: 12, padding: 10, backgroundColor: colors.cream, gap: 2 }}>
      <Txt style={{ fontSize: 14, lineHeight: 22, fontWeight: '700' }}>{L(`الثلج: حوالي ${ltr(g.ice + ' g')} في الكوب قبل التحضير`, `Ice: about ${g.ice} g in the cup before brewing`)}</Txt>
      <Txt style={[small, { color: colors.muted }]}>{L(`${tag('estimate')}. المجموع في الكوب تقريبًا ${ltr(g.water + g.ice + ' ml')} بعد ما يذوب الثلج.`, `${tag('estimate')}. About ${g.water + g.ice} ml in the cup once the ice melts.`)}</Txt>
    </View> : g.serving === 'iced' ? <Txt style={styles.muted}>{L('الماء هنا ماء الاستخلاص فقط. أضف الثلج في الكوب.', 'This is brew water only. Add ice to the cup.')}</Txt> : null}
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: more }} onPress={() => setMore(v => !v)} style={{ minHeight: 44, justifyContent: 'center' }}>
      <Txt style={{ fontSize: 14, lineHeight: 22, fontWeight: '700', color: colors.teal }}>{more ? L('إخفاء التفاصيل', 'Hide details') : L('مصدر الأرقام، وماذا تفعل إذا لم يكن الطعم مضبوطًا', 'Where the numbers come from, and fixing the taste')}</Txt>
    </Pressable>
    {more ? <>
    <Txt heading style={{ fontSize: 15 }}>{L('من أين جاءت هذه الأرقام؟', 'Where these numbers come from')}</Txt>
    <View style={{ gap: 4 }}>
      {g.basis === 'general' && !g.invented ? <Txt style={small}>{
        basis ? L(`لم نجد وصفات لهذا البن بالاسم، فبنيناها من وصفات منشورة فيها: ${basis}.`, `No recipes matched this coffee by name, so it is built from published recipes with: ${basis}.`)
        : L('وصفة عامة للجهاز نفسه والقمع ونوع التحضير. اختر إيحاء أو منشأ أو صوّر الكيس لوصفة أقرب.', 'A general recipe for this machine, dripper and serving. Pick a note or origin, or scan the bag, for a closer one.')}</Txt> : null}
      {g.basis === 'general' && missed ? <Txt style={[small, { color: colors.muted }]}>{L(`لم تتوفر وصفات كافية تجمع «${missed}» مع اختياراتك. استخدمنا وصفات أوسع كأساس.`, `Too few published recipes combined “${missed}” with your choices. We used a broader set as the base.`)}</Txt> : null}
      {g.convertedFrom ? <Txt style={small}>{L('أرقام الطحنة تختلف بين المطاحن، لذا يُؤخذ رقم الطحنة هنا من وصفات xBloom وليس من الوصفة اليدوية.', 'Grind numbers differ between grinders, so the grind here comes from xBloom recipes, not the hand recipe.')}</Txt>
      : <Txt style={small}>{`${tag('published')}: `}{g.basis === 'general' ? L(`النسبة والطحنة والحرارة هي الوسيط في ${g.sourceIds.length} وصفة منشورة لنفس الجهاز والقمع.`, `Ratio, grind and temperature are the median of ${g.sourceIds.length} published recipes for the same machine and dripper.`) : L(`النسبة والطحنة والحرارة من أقرب ${g.sourceIds.length} وصفات لنفس الجهاز والقمع.`, `Ratio, grind and temperature come from the ${g.sourceIds.length} closest recipes for the same machine and dripper.`)}</Txt>}
      {g.tasteShift.grind || g.tasteShift.temperature ? <Txt style={small}>{`${tag('preference')}: `}{L('عدّلنا الطحنة أو الحرارة درجة بسيطة حسب المذاق الذي اخترته.', 'Grind or temperature moved one small step for the taste you chose.')}</Txt> : null}
      {g.provenance.pours === 'estimate' && !g.convertedFrom ? <Txt style={small}>{`${tag('estimate')}: `}{L('كميات الصبات محسوبة بتكبير أو تصغير أقرب وصفة لتطابق الكمية التي طلبتها.', 'Pour volumes are scaled from the closest recipe to match the amount you asked for.')}</Txt> : null}
    </View>
    {sources.length ? <>
      <Txt heading style={{ fontSize: 15 }}>{L('وصفات منشورة اعتمدنا عليها', 'Published recipes it builds on')}</Txt>
      <View style={{ gap: 6 }}>
        {sources.map(source => <Action key={source.id} compact title={source.title.slice(0, 60)} onPress={() => openSource(source)} />)}
      </View>
    </> : null}
    <Txt heading style={{ fontSize: 15 }}>{L('إذا لم يكن الطعم مضبوطًا', 'If the cup is off')}</Txt>
    <View style={{ gap: 4 }}>
      <Txt style={small}>{L('حامض أو خفيف: صغّر رقم الطحنة درجتين (أنعم) أو ارفع الحرارة درجة.', 'Sour or thin: lower the grind number by two (finer) or raise the temperature a degree.')}</Txt>
      <Txt style={small}>{L('مرّ أو ثقيل: كبّر رقم الطحنة درجتين (أخشن) أو اخفض الحرارة درجة.', 'Bitter or heavy: raise the grind number by two (coarser) or lower the temperature a degree.')}</Txt>
      <Txt style={[small, { color: colors.muted }]}>{L('قاعدة عامة في الاستخلاص، وغيّر شيئًا واحدًا في كل مرة.', 'A general extraction rule of thumb; change one thing at a time.')}</Txt>
    </View>
    </> : null}
    <Txt style={styles.muted}>{L('نقطة بداية غير مجرّبة على جهازك. عدّلها حسب الطعم.', 'An untested starting point. Adjust to taste.')}</Txt>
    <Action variant="primary" disabled={sharing} title={link ? L('افتحها مرة أخرى في xBloom', 'Open again in xBloom') : L('افتح في xBloom', 'Open in xBloom')} onPress={() => void share()} />
    {sharing ? <ActivityIndicator color={colors.teal} /> : null}
    {link ? <Txt style={styles.muted}>{L('حُفظت الوصفة. يمكنك فتح رابطها مرة أخرى.', 'Recipe saved. You can reopen its link.')}</Txt>
      : <Txt style={styles.muted}>{L('نحفظ الوصفة في xBloom ونفتحها لك في تطبيقهم، والتطبيق هو الذي يرسلها إلى المكينة. ربط غير رسمي.', 'We save the recipe to xBloom and open it in their app, which sends it to the machine. Unofficial integration.')}</Txt>}
    {shareError ? <Txt accessibilityRole="alert" style={styles.error}>{shareError}</Txt> : null}
    <ConfirmDialog visible={askSignIn} title={L('سجّل الدخول أولًا', 'Sign in first')}
      message={L('لحفظ الوصفة في xBloom وفتحها في تطبيقهم، سجّل الدخول إلى حسابك في BeanMora. ستعود إلى هذه الوصفة بعد الدخول.', 'To save this recipe to xBloom and open it in their app, sign in to your BeanMora account. You will come back to this recipe afterwards.')}
      confirmLabel={L('تسجيل الدخول', 'Sign in')} cancelLabel={L('ليس الآن', 'Not now')}
      onCancel={() => setAskSignIn(false)}
      onConfirm={() => { setAskSignIn(false); if (requestSignIn) requestSignIn(); else setShareError(L('سجّل دخولك أولًا لنحفظ لك الوصفة في xBloom.', 'Sign in first so we can save the recipe to xBloom.')); }} />
    {action && onAction ? <Action title={action} onPress={onAction} /> : null}
  </View>;
}

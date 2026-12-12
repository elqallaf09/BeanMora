import type { XBloomModel } from './xbloomMatching';
import { useLabels } from './ui';
import { useContext, useEffect, useRef, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { ActivityIndicator, Image, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, View, useWindowDimensions } from './native';
import { BrewLoader } from './BrewLoader';
import { flavorShowMs, holdSince } from './flavorMotif';
import { Action, Field, IconButton, Language, Txt, colors, styles } from './ui';
import type { CoffeeItem, RecipeItem } from './data';
import type { Method } from './core/engine';
import { contentLocale } from './localeText';
import { MethodPicker } from './CoffeeScreens';
import { CoffeeLabelReader } from './CoffeeLabelReader';
import type { CoffeeOcrCrop, CoffeeOcrEvent, CoffeeOcrJob } from './coffeeOcr';
import { readCoffeeLabel, coffeeLabelCandidates, emptyCoffeeLabel, hasCoffeeLabelFacts, roastAgeDays, roasterCandidates, type CoffeeLabel, type RoasterName } from './coffeeLabel';
import { loadCoffeeLabelMatches, type LabelServing } from './coffeeLabelMatches';
import { CoffeeLabelMatchNotice } from './CoffeeLabelMatchNotice';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { publicSupabase, supabase, catalogScope } from './client';
import { AiLabelError, emptyLabelExtras, lookupCoffeeOnline, readLabelWithAi, withdrawAiLabelConsent, MAX_AI_LABEL_IMAGE, type AiLabelReading, type LabelExtras, type WebCoffee } from './coffeeLabelRemote';
import { recipeQuickFacts } from './recipeQuickFacts';
import { RecipeServingBadge } from './RecipeServingBadge';
import { CoffeeLabelCropper } from './CoffeeLabelCropper';
import { inventoryLabelFields, readInventoryLabel, type InventoryLabel } from './inventoryLabel';
import { RecipeVisual } from './RecipeVisual';

export function ScanCoffeeButton({ openRecipe, coffees = [], method, model = 'all', serving = '', cup, onMatches, onInvent, icon = false }: {
  /** A camera icon for a search field instead of the full-width button. */
  icon?: boolean;
  openRecipe: (recipe: RecipeItem) => void; coffees?: CoffeeItem[]; method?: Method; model?: XBloomModel; serving?: LabelServing; cup?: 'Omni' | 'xPod';
  /** Hand every close match to a recipe generator instead of opening one. */
  onMatches?: (recipes: RecipeItem[], coffeeName: string) => void;
  /** Build a recipe from the reviewed bag details when no published recipe is close. */
  onInvent?: (label: CoffeeLabel) => void;
}) {
  const i18nUi = useLabels();
  const ar = useContext(Language) === 'ar';
  const [visible, setVisible] = useState(false);
  return <>
    {icon ? <IconButton name="camera" label={i18nUi('صوّر كيس البن', 'Scan a coffee bag')} onPress={() => setVisible(true)} />
      : <Action title={ar ? 'صوّر البن واختر الوصفة' : i18nUi('صوّر البن واختر الوصفة', 'Scan coffee for a recipe')} onPress={() => setVisible(true)} />}
    {visible ? <CoffeeLabelScanner coffees={coffees} method={method} model={model} initialServing={serving} cup={cup} close={() => setVisible(false)}
      openRecipe={recipe => { setVisible(false); openRecipe(recipe); }}
      onMatches={onMatches ? (recipes, name) => { setVisible(false); onMatches(recipes, name); } : undefined}
      onInvent={onInvent ? label => { setVisible(false); onInvent(label); } : undefined} /> : null}
  </>;
}
export function ScanBagDetailsButton({ onRead, disabled }: { onRead: (reading: InventoryLabel) => void; disabled: boolean }) {
  const i18nUi = useLabels();
  const [visible, setVisible] = useState(false);
  return <>
    <Action title={i18nUi('قراءة بيانات الكيس', 'Read bag details')} onPress={() => setVisible(true)} disabled={disabled} />
    {visible && <CoffeeLabelScanner close={() => setVisible(false)} onInventory={reading => {
      onRead(reading);
      setVisible(false);
    }} />}
  </>;
}

function CoffeeLabelScanner({ coffees = [], method: initialMethod, model = 'all', initialServing = '', cup, close, openRecipe, onMatches, onInvent, onInventory }: {
  coffees?: CoffeeItem[]; method?: Method; model?: XBloomModel; initialServing?: LabelServing; cup?: 'Omni' | 'xPod'; close: () => void; openRecipe?: (recipe: RecipeItem) => void;
  onInventory?: (reading: InventoryLabel) => void;
  onMatches?: (recipes: RecipeItem[], coffeeName: string) => void;
  onInvent?: (label: CoffeeLabel) => void;
}) {
  const i18nUi = useLabels();
  const locale = useContext(Language); const ar = locale === 'ar'; const { width } = useWindowDimensions();
  const [label, setLabel] = useState(emptyCoffeeLabel);
  const [photo, setPhoto] = useState<{ uri: string; image: string; width: number; height: number } | null>(null);
  const [cropping, setCropping] = useState(false);
  const [rawText, setRawText] = useState('');
  const [showText, setShowText] = useState(false);
  const [, setNeedsReview] = useState(false);
  const [serving, setServing] = useState<LabelServing>(initialServing);
  const [job, setJob] = useState<CoffeeOcrJob | null>(null);
  const [progress, setProgress] = useState(0);
  const [ocrError, setOcrError] = useState('');
  const [pickBusy, setPickBusy] = useState(false);
  // AI reading uploads the photo to OpenAI, so it needs the member's one-time
  // permission. After that the choice of reader is automatic: AI first, and
  // the on-device reader takes over whenever AI cannot read the bag.
  const [aiConsent, setAiConsent] = useState<'unknown' | 'granted' | 'declined'>('unknown');
  const [member, setMember] = useState<string | null>(null);
  const aiMode = !!member && aiConsent === 'granted';
  const [fallback, setFallback] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [extras, setExtras] = useState<LabelExtras>(emptyLabelExtras);
  const [confidence, setConfidence] = useState<AiLabelReading['confidence']>({});
  const aiRequest = useRef<AbortController | null>(null);
  // Web lookup fills what the bag did not print, from the roaster's own pages.
  const [webBusy, setWebBusy] = useState(false);
  const [webChoices, setWebChoices] = useState<WebCoffee[]>([]);
  const [webSource, setWebSource] = useState('');
  const [webFilled, setWebFilled] = useState(true);
  const [webNote, setWebNote] = useState('');
  const webRequest = useRef<AbortController | null>(null);
  const [candidates, setCandidates] = useState<CoffeeItem[]>([]);
  const [coffee, setCoffee] = useState<CoffeeItem | null>(null);
  const [method, setMethod] = useState<Method>(initialMethod ?? 'xbloom');
  const [recipes, setRecipes] = useState<RecipeItem[]>([]);
  const [matching, setMatching] = useState(false);
  const [matchError, setMatchError] = useState(false);
  const [searched, setSearched] = useState(false);
  const mounted = useRef(true); const generation = useRef(0); const reading = useRef<string | null>(null);
  const controller = useRef<AbortController | null>(null); const picking = useRef(false);
  useEffect(() => () => { mounted.current = false; reading.current = null; controller.current?.abort(); aiRequest.current?.abort(); webRequest.current?.abort(); }, []);
  const [roasters, setRoasters] = useState<RoasterName[]>([]);
  const inventoryMode = !!onInventory;
  useEffect(() => {
    if (inventoryMode) return;
    void (async () => {
      try {
        const { data } = await publicSupabase!.from('roasters').select('name_en,name_ar').eq('requires_review', false).limit(1000);
        if (mounted.current && data) setRoasters(data.map(row => ({ en: row.name_en ?? '', ar: row.name_ar ?? '' })));
      } catch { /* Suggestions are optional. */ }
    })();
  }, [inventoryMode]);
  const roasterSuggestions = extras.roaster ? roasterCandidates(extras.roaster, roasters)
    .filter(r => r.en.toLowerCase() !== extras.roaster.toLowerCase() && r.ar !== extras.roaster) : [];
  const roastAge = extras.roastDate ? roastAgeDays(extras.roastDate) : null;
  const aiKey = (id: string) => `beanmora-label-ai:${catalogScope}:${id}`;
  useEffect(() => {
    void (async () => {
      try {
        const user = (await supabase?.auth.getSession())?.data.session?.user;
        if (!mounted.current || !user || user.is_anonymous) return;
        setMember(user.id);
        const stored = await AsyncStorage.getItem(aiKey(user.id));
        if (mounted.current && stored) setAiConsent(stored === '1' ? 'granted' : 'declined');
      } catch { /* On-device reading stays available. */ }
    })();
  }, []);
  const aiOptions = async () => {
    const session = (await supabase?.auth.getSession())?.data.session;
    if (!session || session.user.is_anonymous) throw new AiLabelError('signin');
    return { url: catalogScope, publicKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '', accessToken: session.access_token };
  };
  const decide = (allow: boolean) => {
    if (job || aiBusy || !member) return;
    setOcrError(''); setFallback(false);
    setAiConsent(allow ? 'granted' : 'declined');
    void AsyncStorage.setItem(aiKey(member), allow ? '1' : '0').catch(() => {});
    // Turning it off also withdraws the recorded permission on the server.
    if (!allow) void aiOptions().then(withdrawAiLabelConsent).catch(() => {});
  };
  const aiMessage = (error: unknown) => {
    const reason = error instanceof AiLabelError ? error.reason : 'unknown';
    const text: Record<string, [string, string]> = {
      signin: ['انتهت جلسة الدخول. سجّل دخولك ثم حاول.', 'Your session has ended. Sign in, then try again.'],
      account: ['القراءة الذكية غير متاحة لحسابك حاليًا. اقرأ الكيس على الجهاز.', 'Smart reading is not available for your account yet. Read the bag on your device.'],
      disabled: ['القراءة الذكية متوقفة حاليًا. اقرأ الكيس على الجهاز.', 'Smart reading is currently off. Read the bag on your device.'],
      rate: ['وصلت حد القراءات الآن. حاول بعد قليل أو اقرأ على الجهاز.', 'You reached the reading limit for now. Try later or read on your device.'],
      unreadable: ['تعذّرت قراءة الكيس من هذه الصورة. صوّره من قرب أو اقرأه على الجهاز.', 'We could not read the bag from this photo. Take a closer photo or read it on your device.'],
      size: ['الصورة كبيرة. صوّر الكيس مباشرة من الكاميرا أو اختر صورة أصغر.', 'The photo is too large. Take it with the camera or choose a smaller photo.'],
      network: ['تعذّر الاتصال. تأكد من الإنترنت وحاول مجددًا.', 'Could not connect. Check your internet connection and try again.'],
      unknown: ['تعذّرت القراءة الذكية. حاول مجددًا أو اقرأ على الجهاز.', 'Smart reading failed. Try again or read on your device.'],
    };
    return ar ? text[reason][0] : i18nUi(text[reason][0], text[reason][1]);
  };
  const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
  // Fill only the fields the bag left empty; what was printed always wins.
  const applyWeb = (found: WebCoffee) => {
    invalidate(); setCoffee(null); setWebChoices([]); setWebSource(found.sourceUrl); setWebNote('');
    // Say the details were completed only when the page added one the bag lacked.
    setWebFilled(Boolean((!label.origin && found.origin) || (!label.variety && found.variety) || (!label.process && found.process)
      || (!label.roast && found.roast) || (!label.notes && found.notes.length)));
    setLabel(previous => ({
      name: previous.name || found.name, origin: previous.origin || found.origin, variety: previous.variety || found.variety,
      process: previous.process || found.process, roast: previous.roast || found.roast, notes: previous.notes || found.notes.join(', '),
    }));
    setExtras(previous => ({ ...previous, region: previous.region || found.region, altitude: previous.altitude || found.altitude }));
  };
  const lookupWeb = async (base: CoffeeLabel, roaster: string) => {
    if (!aiMode || (!roaster.trim() && !base.name.trim())) return;
    webRequest.current?.abort(); const request = new AbortController(); webRequest.current = request;
    setWebBusy(true); setWebChoices([]); setWebSource(''); setWebNote('');
    try {
      const result = await lookupCoffeeOnline({ ...(await aiOptions()), signal: request.signal },
        { roaster, name: base.name, origin: base.origin, region: extras.region, variety: base.variety, process: base.process, notes: base.notes });
      if (!mounted.current || request.signal.aborted) return;
      if (result.status === 'one') { applyWeb(result.candidates[0]); setOcrError(''); }
      else if (result.status === 'several') { setWebChoices(result.candidates); setOcrError(''); }
      else setWebNote(ar ? 'لم نجد هذا البن في النت. اكتب بياناته أو صوّر الملصق من قرب.' : i18nUi('لم نجد هذا البن في النت. اكتب بياناته أو صوّر الملصق من قرب.', 'We could not find this coffee online. Type its details or take a closer label photo.'));
    } catch (error) {
      if (!mounted.current || request.signal.aborted) return;
      setWebNote(error instanceof AiLabelError && error.reason === 'rate' ? aiMessage(error)
        : ar ? 'تعذّر البحث عن البن في النت. حاول مرة أخرى.' : i18nUi('تعذّر البحث عن البن في النت. حاول مرة أخرى.', 'Could not search for the coffee online. Try again.'));
    } finally { if (webRequest.current === request) { webRequest.current = null; if (mounted.current) setWebBusy(false); } }
  };
  // The bag is missing what a recipe needs most: look the coffee up.
  const missingFacts = (value: CoffeeLabel) => !value.name || !value.origin || !value.notes;
  const readAi = async (image: string) => {
    aiRequest.current?.abort(); const request = new AbortController(); aiRequest.current = request;
    setAiBusy(true); setOcrError('');
    try {
      const result = await readLabelWithAi({ ...(await aiOptions()), signal: request.signal }, image);
      if (!mounted.current || request.signal.aborted) return;
      if (onInventory) {
        const reading = inventoryLabelFields(
          result.confidence.roastDate === 'low' ? '' : result.extras.roastDate,
          result.confidence.weight === 'low' ? '' : result.extras.weight,
        );
        if (reading.roastDate === null && reading.weightGrams === null) {
          setFallback(true);
          startOcr(image);
        } else {
          onInventory(reading);
        }
        return;
      }
      setLabel(result.label); setExtras(result.extras); setConfidence(result.confidence); setNeedsReview(true);
      setCandidates(coffeeLabelCandidates([result.label.name, result.extras.roaster].join('\n'), coffees));
      if (missingFacts(result.label) && (result.extras.roaster || result.label.name)) void lookupWeb(result.label, result.extras.roaster);
      else if (!hasCoffeeLabelFacts(result.label)) setOcrError(ar ? 'لم نجد بيانات مكتوبة على الكيس في هذه الصورة. صوّر الملصق من قرب أو اكتب البيانات.' : i18nUi('لم نجد بيانات مكتوبة على الكيس في هذه الصورة. صوّر الملصق من قرب أو اكتب البيانات.', 'No printed coffee details were found in this photo. Take a closer label photo or type the details.'));
    } catch (error) {
      if (!mounted.current || request.signal.aborted) return;
      // AI could not read it, so the on-device reader takes the same photo
      // without asking. The reason stays visible above the progress.
      setOcrError(aiMessage(error)); setFallback(true); startOcr(image);
    } finally { if (aiRequest.current === request) { aiRequest.current = null; if (mounted.current) setAiBusy(false); } }
  };
  const invalidate = () => { generation.current += 1; controller.current?.abort(); setMatching(false); setRecipes([]); setMatchError(false); setSearched(false); };
  const change = (key: keyof CoffeeLabel, value: string) => { invalidate(); setCoffee(null); setConfidence(previous => ({ ...previous, [key]: undefined })); setLabel(previous => ({ ...previous, [key]: value })); };
  const receive = (event: CoffeeOcrEvent, id: string | null = reading.current) => {
    if (!mounted.current || !reading.current || reading.current !== id) return;
    if (event.type === 'progress') { setProgress(event.progress); return; }
    reading.current = null; setJob(null);
    if (event.type === 'error') { setOcrError(ar ? 'تعذّرت قراءة الصورة. أعد التصوير أو اكتب بيانات الكيس.' : i18nUi('تعذّرت قراءة الصورة. أعد التصوير أو اكتب بيانات الكيس.', 'Could not read the photo. Try again or enter the label details.')); return; }
    // A reading arrived, so an earlier smart-reading failure no longer applies.
    setOcrError(''); setFallback(false);
    if (onInventory) {
      const reading = readInventoryLabel(event.rawText || event.text);
      if (reading.roastDate !== null || reading.weightGrams !== null) onInventory(reading);
      else setOcrError(i18nUi('تعذّرت قراءة تاريخ التحميص والوزن. صوّر الملصق من قرب أو أدخلهما يدويًا.', 'Could not read the roast date or weight. Take a closer photo or enter them manually.'));
      return;
    }
    const parsed = readCoffeeLabel(event.text, event.titles);
    // Product names have no finite vocabulary to validate against. Do not turn
    // a weak reading of a logo/title into an asserted product identity.
    if (event.nameText !== undefined) parsed.name = readCoffeeLabel(event.nameText, event.titles).name;
    else if (event.confidence !== undefined && event.confidence < 70 && !event.titles?.includes(parsed.name)) parsed.name = '';
    setLabel(parsed); setRawText(event.rawText ?? event.text); setNeedsReview(true);
    setCandidates(coffeeLabelCandidates([event.text, parsed.name].join('\n'), coffees));
    if (!hasCoffeeLabelFacts(parsed) || (event.confidence !== undefined && event.confidence < 55 && (!parsed.name || !parsed.notes))) setOcrError(ar ? 'القراءة غير مكتملة. حدّد الملصق أو صوّره من قريب، وراجع الحقول قبل البحث.' : i18nUi('القراءة غير مكتملة. حدّد الملصق أو صوّره من قريب، وراجع الحقول قبل البحث.', 'The reading is incomplete. Crop the label or take a closer photo, then check the fields before searching.'));
  };
  useEffect(() => {
    if (!job) return;
    const timeout = setTimeout(() => receive({ type: 'error' }, job.id), 120000);
    return () => clearTimeout(timeout);
  }, [job]);
  const pick = async (camera: boolean) => {
    if (picking.current || job || aiBusy) return;
    picking.current = true; setPickBusy(true); setOcrError(''); setFallback(false);
    try {
      if (camera && Platform.OS !== 'web') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) throw new Error('CAMERA_PERMISSION');
      }
      // A smaller upload for AI reading that the on-device reader can still use
      // if it has to take over; full quality when it reads alone.
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], base64: true, quality: aiMode ? 0.7 : 1, exif: false,
        cameraType: ImagePicker.CameraType.back };
      const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (!mounted.current || result.canceled) return;
      const asset = result.assets[0];
      if (!asset?.base64 || asset.base64.length > 14 * 1024 * 1024) throw new Error('IMAGE_SIZE');
      // iOS may report the original HEIC MIME after returning JPEG pixels.
      const mime = asset.base64.startsWith('/9j/') ? 'image/jpeg' : asset.base64.startsWith('iVBOR') ? 'image/png' : asset.mimeType || 'image/jpeg';
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) throw new Error('IMAGE_FORMAT');
      invalidate(); setCoffee(null); setCandidates([]); setLabel(emptyCoffeeLabel()); setProgress(0);
      setRawText(''); setShowText(false); setNeedsReview(true); setExtras(emptyLabelExtras()); setConfidence({});
      webRequest.current?.abort(); setWebBusy(false); setWebChoices([]); setWebSource(''); setWebNote('');
      const image = `data:${mime};base64,${asset.base64}`;
      setPhoto({ uri: asset.uri, image, width: asset.width || 1, height: asset.height || 1 });
      if (aiMode && image.length <= MAX_AI_LABEL_IMAGE) { setCropping(false); void readAi(image); }
      else { setCropping(true); if (aiMode) setOcrError(aiMessage(new AiLabelError('size'))); }
    } catch (error) {
      if (mounted.current) setOcrError(error instanceof Error && error.message === 'CAMERA_PERMISSION'
        ? ar ? 'اسمح بالكاميرا أو اختر صورة من المعرض.' : i18nUi('اسمح بالكاميرا أو اختر صورة من المعرض.', 'Allow camera access or choose a photo.')
        : ar ? 'اختر صورة واضحة بصيغة JPEG أو PNG أو WebP بحجم أقل من 10 ميغابايت.' : i18nUi('اختر صورة واضحة بصيغة JPEG أو PNG أو WebP بحجم أقل من 10 ميغابايت.', 'Choose a clear JPEG, PNG or WebP photo under 10 MB.'));
    } finally { picking.current = false; if (mounted.current) setPickBusy(false); }
  };
  function startOcr(image: string, crop?: CoffeeOcrCrop) {
    setCropping(false); setNeedsReview(true); setProgress(0);
    const id = String(++generation.current); reading.current = id;
    setJob({ id, image, ...(crop ? { crop } : {}) });
  }
  const readCrop = (crop: CoffeeOcrCrop) => {
    if (!photo || job || aiBusy) return;
    invalidate(); setCoffee(null); setCandidates([]); setLabel(emptyCoffeeLabel()); setRawText(''); setOcrError(''); setFallback(false); setExtras(emptyLabelExtras()); setConfidence({});
    const full = crop.left === 0 && crop.top === 0 && crop.width === 1 && crop.height === 1;
    startOcr(photo.image, full ? undefined : crop);
  };
  const find = async () => {
    if (matching || job || aiBusy || cropping || (!coffee && !hasCoffeeLabelFacts(label))) return;
    invalidate(); const request = generation.current; const abort = new AbortController(); controller.current = abort;
    setMatching(true); setSearched(true);
    try {
      if (!publicSupabase) throw new Error('CONNECTION');
      const started = Date.now(), notes = label.notes || coffee?.flavors.join(', ');
      const result = await loadCoffeeLabelMatches(publicSupabase, label, method, model, contentLocale(locale), abort.signal, coffee, serving);
      // The tasting note's animation plays through once before the recipes replace it.
      await holdSince(started, flavorShowMs(notes));
      if (mounted.current && generation.current === request) setRecipes(cup ? result.filter(r => r.sourceBrew.cup_type?.toLowerCase() === cup.toLowerCase()) : result);
    } catch { if (mounted.current && generation.current === request) setMatchError(true); }
    finally { if (mounted.current && generation.current === request) setMatching(false); }
  };
  // Fields the model was unsure about ask for a second look.
  const check = (key: keyof AiLabelReading['confidence']) => confidence[key] && confidence[key] !== 'high'
    ? ar ? ' · تأكد منه' : i18nUi(' · تأكد منه', ' · please check') : '';
  return <Modal transparent visible animationType="fade" onRequestClose={close}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: '#201A1570', justifyContent: width >= 700 ? 'center' : 'flex-end', alignItems: 'center', padding: width >= 700 ? 20 : 0 }}>
      <View testID="coffee-label-scanner" accessibilityViewIsModal style={{ width: '100%', maxWidth: 820, maxHeight: '94%', backgroundColor: colors.cream, borderRadius: 20, overflow: 'hidden' }}>
        <View style={{ padding: 14, gap: 10, flexDirection: ar ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Txt heading style={{ fontSize: 18, lineHeight: 26, flex: 1 }}>{onInventory ? i18nUi('قراءة بيانات الكيس', 'Read bag details') : ar ? 'من كيس البن إلى الوصفة' : i18nUi('من كيس البن إلى الوصفة', 'From coffee bag to recipe')}</Txt>
          <Action compact title={ar ? 'إغلاق' : i18nUi('إغلاق', 'Close')} onPress={close} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 12, gap: 10 }}>
          <Txt style={{ fontSize: 14, lineHeight: 22 }}>{onInventory ? i18nUi('صوّر تاريخ التحميص والوزن الصافي. راجع القيم في «أكياسي» قبل الحفظ.', 'Photograph the roast date and net weight. Review the values in My Bags before saving.') : ar ? 'صوّر الملصق بوضوح، وراجع البيانات ثم اختر أقرب وصفة لبنك.' : i18nUi('صوّر الملصق بوضوح، وراجع البيانات ثم اختر أقرب وصفة لبنك.', 'Take a clear label photo, review the details, then find the closest recipe for your coffee.')}</Txt>
          <Txt style={{ fontSize: 12, lineHeight: 19, color: colors.muted }}>{ar ? 'افرد الملصق، وقرّب الكتابة داخل الصورة، وتجنّب انعكاس الإضاءة.' : i18nUi('افرد الملصق، وقرّب الكتابة داخل الصورة، وتجنّب انعكاس الإضاءة.', 'Keep the label flat, fill the frame with text, and avoid glare.')}</Txt>
          {member && aiConsent === 'unknown' ? <View testID="coffee-label-consent" style={[styles.card, { padding: 12, gap: 8, marginBottom: 0 }]}>
            <Txt heading style={{ fontSize: 15 }}>{i18nUi('قراءة أدق للكيس؟', 'Read the bag more accurately?')}</Txt>
            <Txt style={{ fontSize: 12, lineHeight: 19, color: colors.muted }}>{i18nUi('القراءة الذكية ترسل صورة الكيس إلى OpenAI لقراءتها، ولا نحفظ الصورة. لا تصوّر معلومات شخصية. وإذا لم تنجح، يقرأ التطبيق الكيس على جهازك تلقائيًا.', 'Smart reading sends the bag photo to OpenAI to read it; we do not keep the photo. Do not photograph personal information. If it fails, the app reads the bag on your device automatically.')}</Txt>
            <View style={{ flexDirection: ar ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: 8 }}>
              <Action compact variant="primary" title={i18nUi('موافق، فعّلها', 'Agree and turn on')} disabled={!!job || aiBusy} onPress={() => decide(true)} />
              <Action compact title={i18nUi('لا، على جهازي فقط', 'No, on my device only')} disabled={!!job || aiBusy} onPress={() => decide(false)} />
            </View>
          </View> : <View testID="coffee-label-mode" style={{ gap: 2 }}>
            <Txt style={{ fontSize: 12, lineHeight: 19, color: colors.muted }}>{aiMode
              ? i18nUi('القراءة تلقائية: ذكية أولًا عبر OpenAI (لا نحفظ الصورة)، وإذا لم تنجح يقرأها التطبيق على جهازك.', 'Reading is automatic: smart reading through OpenAI first (we do not keep the photo), then on your device if that fails.')
              : member
                ? i18nUi('تُقرأ الصورة على جهازك ولا تُرفع.', 'Your photo is read on your device and is not uploaded.')
                : i18nUi('تُقرأ الصورة على جهازك ولا تُرفع. سجّل دخولك لتفعيل القراءة الذكية.', 'Your photo is read on your device and is not uploaded. Sign in to turn on smart reading.')}</Txt>
            {member ? <Pressable accessibilityRole="button" disabled={!!job || aiBusy} onPress={() => decide(!aiMode)} style={{ minHeight: 44, justifyContent: 'center', alignSelf: ar ? 'flex-end' : 'flex-start' }}><Txt style={{ fontSize: 12, color: colors.teal, fontWeight: '700' }}>{aiMode
              ? i18nUi('إيقاف القراءة الذكية', 'Turn smart reading off')
              : i18nUi('تفعيل القراءة الذكية', 'Turn smart reading on')}</Txt></Pressable> : null}
          </View>}
          <View style={{ flexDirection: ar ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: 8 }}>
            <Action compact title={ar ? 'تصوير الكيس' : i18nUi('تصوير الكيس', 'Take a label photo')} disabled={pickBusy || !!job || aiBusy} onPress={() => void pick(true)} />
            <Action compact title={ar ? 'اختيار صورة' : i18nUi('اختيار صورة', 'Choose a photo')} disabled={pickBusy || !!job || aiBusy} onPress={() => void pick(false)} />
          </View>
          {photo && !cropping ? <View style={{ flexDirection: ar ? 'row-reverse' : 'row', alignItems: 'center', gap: 12 }}>
            <Image testID="coffee-label-photo" source={{ uri: photo.uri }} resizeMode="contain" accessibilityLabel={ar ? 'صورة كيسك' : i18nUi('صورة كيسك', 'Your coffee label')} style={{ width: 110, height: 150, borderRadius: 10 }} />
            <View style={{ flex: 1, gap: 6 }}><Txt style={{ fontSize: 12, lineHeight: 18 }}>{ar ? 'قرّب الكتابة وحدّد الملصق لقراءة أوضح.' : i18nUi('قرّب الكتابة وحدّد الملصق لقراءة أوضح.', 'Fill the photo with text, or crop the label for a clearer reading.')}</Txt>
              <Action compact title={ar ? 'تحديد الملصق وإعادة القراءة' : i18nUi('تحديد الملصق وإعادة القراءة', 'Crop label and reread')} disabled={!!job || aiBusy} onPress={() => { invalidate(); setCropping(true); }} /></View>
          </View> : null}
          {photo && cropping ? <CoffeeLabelCropper photo={photo} apply={readCrop} cancel={() => setCropping(false)} /> : null}
          {job ? <View accessibilityLiveRegion="polite" style={{ gap: 8 }}><ActivityIndicator color={colors.teal} />{fallback ? <Txt style={{ fontSize: 12, color: colors.muted }}>{i18nUi('نكمل القراءة على جهازك…', 'Continuing on your device…')}</Txt> : null}<Txt>{ar ? 'جارٍ قراءة الملصق… ' : i18nUi('جارٍ قراءة الملصق… ', 'Reading the label… ')}{Math.round(progress * 100)}%</Txt>
            <Action compact title={ar ? 'إلغاء القراءة' : i18nUi('إلغاء القراءة', 'Cancel reading')} onPress={() => { reading.current = null; setJob(null); }} /></View> : null}
          {aiBusy ? <View style={{ gap: 8 }}><BrewLoader testID="coffee-label-reading" steps={[ar ? 'جارٍ قراءة الكيس…' : i18nUi('جارٍ قراءة الكيس…', 'Reading the bag…'), ar ? 'نلتقط اسم المحمصة والبن…' : i18nUi('نلتقط اسم المحمصة والبن…', 'Finding the roaster and coffee…'), ar ? 'نرتّب البيانات…' : i18nUi('نرتّب البيانات…', 'Organising the details…')]} />
            <Action compact title={ar ? 'إلغاء القراءة' : i18nUi('إلغاء القراءة', 'Cancel reading')} onPress={() => { aiRequest.current?.abort(); aiRequest.current = null; setAiBusy(false); setCropping(true); }} /></View> : null}
          {ocrError ? <Txt accessibilityRole="alert" style={styles.error}>{ocrError}</Txt> : null}
          {!onInventory && <>
          {webBusy ? <View style={{ gap: 6 }}>
            <BrewLoader testID="coffee-web-lookup" steps={[ar ? 'نبحث عن البن في النت…' : i18nUi('نبحث عن البن في النت…', 'Searching the web for this coffee…'), ar ? 'نفتح صفحة المحمصة…' : i18nUi('نفتح صفحة المحمصة…', 'Opening the roaster’s page…'), ar ? 'نجمع المواصفات…' : i18nUi('نجمع المواصفات…', 'Collecting the details…')]} />
            <Action compact title={ar ? 'إلغاء البحث' : i18nUi('إلغاء البحث', 'Cancel search')} onPress={() => { webRequest.current?.abort(); webRequest.current = null; setWebBusy(false); }} />
          </View> : null}
          {webChoices.length && !webBusy ? <View testID="coffee-web-choices" style={[styles.card, { padding: 12, gap: 8, marginBottom: 0 }]}>
            <Txt heading style={{ fontSize: 15 }}>{(ar ? 'أي بن عندك' : i18nUi('أي بن عندك', 'Which coffee is yours')) + (extras.roaster ? (ar ? ' من ' : i18nUi(' من ', ' from ')) + extras.roaster : '') + (ar ? '؟' : '?')}</Txt>
            <Txt style={{ fontSize: 12, lineHeight: 19, color: colors.muted }}>{ar ? 'الكيس لا يذكر اسم البن. هذه أنواع وجدناها عند المحمصة في النت.' : i18nUi('الكيس لا يذكر اسم البن. هذه أنواع وجدناها عند المحمصة في النت.', 'The bag does not name the coffee. These are coffees we found from this roaster online.')}</Txt>
            {webChoices.map(choice => <Action key={choice.sourceUrl + choice.name} title={[choice.name, choice.origin].filter(Boolean).join(' · ')} onPress={() => applyWeb(choice)} />)}
          </View> : null}
          {webSource && !webBusy ? <View testID="coffee-web-source" style={{ flexDirection: ar ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
            <Txt style={{ fontSize: 12, color: colors.muted }}>{webFilled ? (ar ? 'أكملنا البيانات من النت: ' : i18nUi('أكملنا البيانات من النت: ', 'Details completed from the web: ')) : (ar ? 'وجدنا صفحة البن، لكنها لا تذكر منشأه ولا إيحاءاته: ' : i18nUi('وجدنا صفحة البن، لكنها لا تذكر منشأه ولا إيحاءاته: ', 'We found the coffee page, but it states no origin or tasting notes: '))}</Txt>
            <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(webSource)} style={{ minHeight: 32, justifyContent: 'center' }}><Txt style={{ fontSize: 12, color: colors.teal, fontWeight: '700' }}>{host(webSource)}</Txt></Pressable>
            {webFilled ? <Txt style={{ fontSize: 12, color: colors.muted }}>{ar ? '· راجعها قبل البحث.' : i18nUi('· راجعها قبل البحث.', '· review before searching.')}</Txt> : null}
          </View> : null}
          {webNote && !webBusy ? <Txt accessibilityRole="alert" style={styles.error}>{webNote}</Txt> : null}
          {aiMode && !webBusy && !job && !aiBusy && (extras.roaster || label.name) && missingFacts(label) && !webChoices.length ? <Action compact title={ar ? 'ابحث عن البن في النت' : i18nUi('ابحث عن البن في النت', 'Look this coffee up online')} onPress={() => void lookupWeb(label, extras.roaster)} /> : null}
          {candidates.length ? <View style={[styles.card, { padding: 12, gap: 8 }]}><Txt heading>{ar ? 'بن محتمل في مكتبتنا — اختره إذا هو كيسك' : i18nUi('بن محتمل في مكتبتنا — اختره إذا هو كيسك', 'Possible catalog coffee — select it if it is your bag')}</Txt>
            {candidates.map(candidate => <Action key={candidate.kind + candidate.id} title={candidate.name} selected={coffee === candidate} onPress={() => {
              invalidate(); setCoffee(candidate); setNeedsReview(false); setOcrError(''); setConfidence({}); setLabel({ name: candidate.name, origin: candidate.origin || '', variety: candidate.variety || '', process: candidate.process || '', roast: candidate.roast || '', notes: candidate.flavors.join(', ') });
            }} />)}</View> : null}
          {(extras.roaster || extras.roastDate || extras.price) && !job && !aiBusy ? <View testID="coffee-label-summary" style={[styles.card, { padding: 12, gap: 6, marginBottom: 0 }]}>
            {extras.roaster ? <Txt style={{ fontSize: 14, fontWeight: '700' }}>{i18nUi('المحمصة: ', 'Roaster: ') + extras.roaster}</Txt> : null}
            {roasterSuggestions.length ? <View testID="coffee-label-roaster-suggestions" style={{ gap: 6 }}>
              <Txt style={{ fontSize: 12, color: colors.muted }}>{i18nUi('هل تقصد إحدى هذه المحامص؟', 'Did you mean one of these roasters?')}</Txt>
              <View style={{ flexDirection: ar ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: 8 }}>
                {roasterSuggestions.map(r => <Action key={r.en} compact title={ar ? r.ar || r.en : r.en || r.ar} onPress={() => { setConfidence(previous => ({ ...previous, roaster: undefined })); setExtras(previous => ({ ...previous, roaster: ar ? r.ar || r.en : r.en || r.ar })); }} />)}
              </View>
            </View> : null}
            {extras.roastDate ? <Txt style={{ fontSize: 13, lineHeight: 20 }}>{i18nUi('تاريخ التحميص: ', 'Roast date: ') + extras.roastDate + (roastAge === null ? '' : roastAge === 0
              ? i18nUi(' · محمّص اليوم', ' · roasted today')
              : i18nUi(` · قبل ${roastAge} يوم`, ` · ${roastAge} days ago`))}</Txt> : null}
            {roastAge !== null && roastAge < 7 ? <Txt style={{ fontSize: 12, lineHeight: 19, color: colors.muted }}>{i18nUi('البن طازج جدًا؛ تنصح بعض المحامص بإراحته بضعة أيام قبل التحضير. اتبع توصية محمصتك.', 'Very fresh; some roasters suggest resting it a few days before brewing. Follow your roaster’s guidance.')}</Txt> : null}
            {extras.price ? <Txt style={{ fontSize: 13 }}>{i18nUi('السعر: ', 'Price: ') + extras.price}</Txt> : null}
          </View> : null}
          {model !== 'all' ? <Txt style={styles.muted}>{`xBloom ${model} · ${cup ?? ''}`}</Txt> : <MethodPicker value={method} onChange={value => { invalidate(); setMethod(value ?? 'xbloom'); }} />}
          {model === 'all' ? <View testID="coffee-label-serving-filters" style={{ flexDirection: ar ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: 8 }}>
            {([['', ar ? 'الكل' : i18nUi('الكل', 'All')], ['hot', ar ? 'حار' : i18nUi('حار', 'Hot')], ['cold_or_iced', ar ? 'بارد' : i18nUi('بارد', 'Cold')]] as const).map(([value, title]) =>
              <Action key={value} compact title={title} selected={serving === value} onPress={() => { invalidate(); setServing(value); }} />)}
          </View> : <Txt style={styles.muted}>{initialServing === 'hot' ? i18nUi('حار', 'Hot') : i18nUi('بارد ومثلج', 'Cold & iced')}</Txt>}
          <Action title={ar ? 'اعثر على أقرب وصفة' : i18nUi('اعثر على أقرب وصفة', 'Find the closest recipe')} variant="primary" disabled={matching || !!job || aiBusy || webBusy || cropping || (!coffee && !hasCoffeeLabelFacts(label))} onPress={() => void find()} />
          {!coffee && !hasCoffeeLabelFacts(label) && !matching && !job && !aiBusy && !webBusy && !cropping ? <View testID="coffee-label-needs-facts"><Txt style={{ fontSize: 12, lineHeight: 19, color: colors.muted }}>{ar ? 'اكتب المنشأ أو السلالة أو الإيحاءات في الأسفل لنجد أقرب وصفة.' : i18nUi('اكتب المنشأ أو السلالة أو الإيحاءات في الأسفل لنجد أقرب وصفة.', 'Enter the origin, variety or tasting notes below to find the closest recipe.')}</Txt></View> : null}
          {matching ? <BrewLoader testID="coffee-label-matching" method={method} flavor={label.notes || coffee?.flavors.join(', ')} steps={[ar ? 'نقارن بنك بالوصفات…' : i18nUi('نقارن بنك بالوصفات…', 'Comparing your coffee with recipes…'), ar ? 'نبحث عن نفس البن أو أقرب شبيه…' : i18nUi('نبحث عن نفس البن أو أقرب شبيه…', 'Looking for the same or a similar coffee…'), ar ? 'نرتّب أقرب الوصفات…' : i18nUi('نرتّب أقرب الوصفات…', 'Sorting the closest recipes…')]} /> : null}
          <Txt heading style={{ fontSize: 17 }}>{i18nUi('عدّل البيانات إن أردت (اختياري)', 'Edit the details if needed (optional)')}</Txt>
          <Txt style={{ fontSize: 12, lineHeight: 19, color: colors.muted }}>{ar ? 'اترك أي معلومة غير مذكورة فارغة. المنشأ يعني بلد زراعة البن.' : i18nUi('اترك أي معلومة غير مذكورة فارغة. المنشأ يعني بلد زراعة البن.', 'Leave unstated details blank. Origin means the coffee growing country.')}</Txt>
          <View style={{ flexDirection: ar ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: 10 }}>
            {([
              ['name', ar ? 'اسم البن' : i18nUi('اسم البن', 'Coffee name')], ['origin', ar ? 'منشأ البن' : i18nUi('منشأ البن', 'Coffee origin')], ['variety', ar ? 'السلالة' : i18nUi('السلالة', 'Variety')],
              ['process', ar ? 'المعالجة' : i18nUi('المعالجة', 'Processing')], ['roast', ar ? 'التحميص' : i18nUi('التحميص', 'Roast level')],
            ] as const).map(([key, title]) => <View key={key} style={{ flexBasis: key === 'name' ? '100%' : '46%', flexGrow: 1 }}>
              <Field style={{ minHeight: 42, paddingVertical: 7, fontSize: 14 }} label={title + check(key)} value={label[key]} editable={!job && !aiBusy} maxLength={160} onChangeText={value => change(key, value)} /></View>)}
            {extras.roaster ? <View style={{ flexBasis: '100%', flexGrow: 1 }}><Field style={{ minHeight: 42, paddingVertical: 7, fontSize: 14 }} label={(ar ? 'المحمصة' : i18nUi('المحمصة', 'Roaster')) + check('roaster')} value={extras.roaster} editable={!aiBusy} maxLength={160} onChangeText={value => { setConfidence(previous => ({ ...previous, roaster: undefined })); setExtras(previous => ({ ...previous, roaster: value })); }} /></View> : null}
          </View>
          {[extras.region, extras.altitude, extras.weight].some(Boolean) ? <Txt style={{ fontSize: 12, lineHeight: 19, color: colors.muted }}>{[
            extras.region && (ar ? 'المنطقة: ' : i18nUi('المنطقة: ', 'Region: ')) + extras.region,
                        extras.altitude && (ar ? 'الارتفاع: ' : i18nUi('الارتفاع: ', 'Altitude: ')) + extras.altitude,
            extras.weight && (ar ? 'الوزن: ' : i18nUi('الوزن: ', 'Weight: ')) + extras.weight,
          ].filter(Boolean).join(' · ')}</Txt> : null}
          <Field style={{ minHeight: 50, paddingVertical: 8, fontSize: 14 }} label={(ar ? 'الإيحاءات والطعم المكتوب على الكيس' : i18nUi('الإيحاءات والطعم المكتوب على الكيس', 'Tasting notes on the bag')) + check('notes')} value={label.notes} editable={!job && !aiBusy} maxLength={1000} multiline onChangeText={value => change('notes', value)} />
          {rawText ? <View style={{ gap: 6 }}>
            <Action compact title={showText ? ar ? 'إخفاء النص المقروء' : i18nUi('إخفاء النص المقروء', 'Hide scanned text') : ar ? 'عرض النص المقروء' : i18nUi('عرض النص المقروء', 'Show scanned text')} onPress={() => setShowText(v => !v)} />
            {showText ? <Txt style={{ fontSize: 12, lineHeight: 19, color: colors.muted }}>{rawText}</Txt> : null}
          </View> : null}
          {matchError ? <View style={{ gap: 8 }}><Txt accessibilityRole="alert" style={styles.error}>{ar ? 'تعذّر البحث عن الوصفات. بياناتك موجودة؛ حاول مرة أخرى.' : i18nUi('تعذّر البحث عن الوصفات. بياناتك موجودة؛ حاول مرة أخرى.', 'Recipe search failed. Your details are kept; try again.')}</Txt><Action title={ar ? 'إعادة المحاولة' : i18nUi('إعادة المحاولة', 'Retry')} onPress={() => void find()} /></View> : null}
          {searched && !matching && !matchError && !recipes.length ? <View testID="coffee-label-no-match"><Txt>{ar ? 'لم نجد وصفة منشورة قريبة من هذه البيانات وطريقة التحضير والتقديم. راجع البيانات أو جرّب نوع تقديم آخر.' : i18nUi('لم نجد وصفة منشورة قريبة من هذه البيانات وطريقة التحضير والتقديم. راجع البيانات أو جرّب نوع تقديم آخر.', 'No close published recipe for these details, method and serving. Review the details or try another serving style.')}</Txt>
            {onInvent ? <View style={{ gap: 6, marginTop: 8 }}>
              <Action variant="primary" title={i18nUi('اصنع وصفة لهذا الكيس', 'Make a recipe for this bag')} onPress={() => onInvent(coffee ? { ...label, name: coffee.name } : label)} />
              <Txt style={{ fontSize: 12, lineHeight: 19, color: colors.muted }}>{i18nUi('وصفة مخترعة من اسم البن ومنشئه وإيحاءاته، مبنية على وصفات منشورة قريبة. جرّبها وعدّل حسب طعم كوبك.', 'An invented recipe from the bag’s name, origin and notes, built on nearby published recipes. Try it and adjust to taste.')}</Txt>
            </View> : null}</View> : null}
          {recipes.length && onMatches ? <Action variant="primary" title={ar ? 'حضّر وصفة من هذه النتائج' : i18nUi('حضّر وصفة من هذه النتائج', 'Generate a recipe from these results')} onPress={() => onMatches(recipes, coffee?.name || label.name)} /> : null}
          {recipes.length ? <View style={{ gap: 5 }}>
            <Txt heading style={{ fontSize: 16 }}>{ar ? `الوصفات الأقرب (${recipes.length})` : i18nUi(`الوصفات الأقرب (${recipes.length})`, `Closest recipes (${recipes.length})`)}</Txt>
            <Txt style={{ fontSize: 12, lineHeight: 19, color: colors.muted }}>{ar ? 'الترتيب حسب البيانات المشتركة. وصفات البن المشابه نقطة بداية؛ عدّلها حسب طعم كوبك.' : i18nUi('الترتيب حسب البيانات المشتركة. وصفات البن المشابه نقطة بداية؛ عدّلها حسب طعم كوبك.', 'Ranked by shared details. Similar-coffee recipes are a starting point; adjust to your taste.')}</Txt>
          </View> : null}
          {recipes.map((recipe, i) => <View key={recipe.id} testID="coffee-label-recipe" style={[styles.card, { padding: 10, marginBottom: 0, gap: 7 }]}>
            <View style={{ height: 130, borderRadius: 10, overflow: 'hidden' }}><RecipeVisual recipe={recipe} /></View>
            <View style={{ flexDirection: ar ? 'row-reverse' : 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
              <Txt style={{ fontSize: 12, color: colors.muted }}>{recipe.labelMatch?.match_kind === 'exact' ? ar ? 'لنفس البن' : i18nUi('لنفس البن', 'Same coffee') : i === 0 ? ar ? 'أقرب بن مشابه' : i18nUi('أقرب بن مشابه', 'Closest similar coffee') : ar ? 'بن مشابه' : i18nUi('بن مشابه', 'Similar coffee')}</Txt>
              <RecipeServingBadge recipe={recipe} />
            </View>
            <Txt heading style={{ fontSize: 16, lineHeight: 23 }}>{recipe.title}</Txt>
            <CoffeeLabelMatchNotice recipe={recipe} compact />
            <View style={{ flexDirection: ar ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: 6 }}>
              {recipeQuickFacts(recipe, ar).map(f => <View key={f.key} style={{ flexBasis: '46%', flexGrow: 1, borderRadius: 8, padding: 7, backgroundColor: colors.cream }}>
                <Txt style={{ fontSize: 11, lineHeight: 17, color: colors.muted }}>{f.label}</Txt>
                <Txt style={{ fontSize: 14, lineHeight: 21, fontWeight: '700' }}>{f.value}</Txt>
              </View>)}
            </View>
            <Action compact title={ar ? 'فتح الوصفة ومصدرها' : i18nUi('فتح الوصفة ومصدرها', 'Open recipe & source')} onPress={() => openRecipe?.(recipe)} />
          </View>)}
          </>}
        </ScrollView>
        {job ? <CoffeeLabelReader key={job.id} job={job} event={event => receive(event, job.id)} /> : null}
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

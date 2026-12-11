import { TabRail } from './src/TabRail';
import { SignInRequest } from './src/signInRequest';
import { emptyRecipeFilters } from './src/recipeDiscovery';
import { PillButton } from './src/PillButton';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  FlatList,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  View,
  useWindowDimensions,
} from './src/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import type { Session } from '@supabase/supabase-js';
import { configured, publicSupabase, supabase } from './src/client';
import { coffeeFields, mapCoffee, mapRecipe, RECIPE_FIELDS, type CoffeeRow, type RecipeRow, type CoffeeItem, type RecipeItem } from './src/data';
import { MemberDirectory, MemberProfile } from './src/MemberProfile';
import {loadEquipment, loadRoasters} from './src/catalog';
import {
  emptyProfile,
  type Method,
} from './src/core/engine';
import { copy, type Locale } from './src/copy';
import { contentLocale, isLocale, localeLabel } from './src/localeText';
import { canonicalFlavorQuery, matchesIndexedSearch } from './src/core/deepSearch';
import { indexedCoffeeSearchDocument } from './src/searchIndex';
import { SearchScopePicker, type SearchScope } from './src/SearchScopePicker';
import { flavorTranslations } from './src/core/flavor-vocabulary';
import { flavorDisplay } from './src/sensory';
import { catalogName, processLabel } from './src/localizedContent';
import { safeUrl } from './src/guards';
import { recipeShareMessage } from './src/recipeOverview';
import { recordActivity } from './src/contentActivity';
import { SearchScreen } from './src/SearchScreen';
import { ScanCoffeeButton } from './src/CoffeeLabelScanner';
import type { RecipeCatalogState } from './src/RecipeCatalog';
import { flavorLabel } from './src/sensory';
import type { EquipmentItem, RoasterItem } from './src/catalog';
import {
  EquipmentDirectory,
  EquipmentDetail,
  RoasterDirectory,
  RoasterDetail,
} from './src/ExploreScreens';
import { AnnouncementCenter } from './src/AnnouncementCenter';
import { PushPreference } from './src/AnnouncementSettings';
import { SettingsScreen } from './src/SettingsScreen';
import { ThemeProvider, useTheme } from './src/theme';
import { SafeAreaView } from './src/native';
import { CoffeeAssistant, type AssistantTurn } from './src/CoffeeAssistant';
import { MotionProvider, ScreenTransition } from './src/Motion';
import { RecipeDetail } from './src/RecipeDetail';
import { MethodGuide } from './src/MethodGuide';
import { OutcomeForm } from './src/OutcomeForm';
import { AccountScreen, clearAuthCallbackAddress, finishOAuth } from './src/AccountScreen';
import { EmailConfirmation, callbackFailureMessage } from './src/EmailConfirmation';
import { getAuthRedirect, isEmailConfirmation } from './src/oauthCallback';
import { AppVersion } from './src/AppVersion';
import { useCatalog } from './src/useCatalog';
import { ScreenBoundary } from './src/ScreenBoundary';
import { useRecipeShelf } from './src/useRecipeShelf';
import { RecipeShelf } from './src/RecipeShelf';
import { MemberRecipes } from './src/MemberRecipes';
import { CapsuleCatalog } from './src/CapsuleCatalog';
import { ContributionForm } from './src/ContributionForm';
import { MyEquipment } from './src/MyEquipment';
import { MyBags } from './src/MyBags';
import { BestSetup } from './src/BestSetup';
import { RoastLab } from './src/RoastLabScreen';
import { CommunityScreen } from './src/CommunityScreen';
import { DiscoverGrid } from './src/DiscoverGrid';
import { forgetDisclosure } from './src/Disclosure';
import { parseShareLink, shareUrl } from './src/shareLinks';
import { OpenInAppBanner } from './src/OpenInAppBanner';
import { DirectMessages } from './src/DirectMessages';
import type { MemberIdentity } from './src/core/member-social';
import { BrewMyCoffee } from './src/BrewMyCoffee';
import { BrewMethods } from './src/BrewMethods';
import {
  CoffeeCard,
  CoffeeDetail,
  Home,
  MethodPicker,
  SectionTitle,
  coffeeStyles,
} from './src/CoffeeScreens';
import {
  Action,
  Brand,
  Field,
  Icon,
  IconButton,
  Language,
  Txt,
  colors,
  styles,
  type IconName,
} from './src/ui';

type Tab =
  | 'discover'
  | 'assistant'
  | 'members'
  | 'memberProfile'
  | 'myRecipes'
  | 'capsules'
  | 'myEquipment'
  | 'addRecipe'
  | 'addBean'
  | 'home'
  | 'beans'
  | 'search'
  | 'recipes'
  | 'savedRecipes'
  | 'brewFlow'
  | 'methods'
  | 'favorites'
  | 'bags'
  | 'best'
  | 'community'
  | 'messages'
  | 'account'
  | 'equipment'
  | 'roasters'
  | 'roastLab';
type Detail =
  | { type: 'coffee'; item: CoffeeItem }
  | { type: 'recipe'; item: RecipeItem }
  | { type: 'equipment'; item: EquipmentItem }
  | { type: 'roaster'; item: RoasterItem };

function coffeeShareContent(coffee: CoffeeItem, locale: Locale) {
  const title = [coffee.name, coffee.roaster].filter(Boolean).join(' · ');
  const originAndProcess = [catalogName(coffee.origin, locale), processLabel(coffee.process, locale)]
    .filter(Boolean).join(' · ');
  const notes = coffee.flavors.map(note => flavorDisplay(note, locale)).join(locale === 'ar' ? '، ' : ', ');
  // Only the BeanMora link is shared; it opens this coffee in the app.
  const url = shareUrl(coffee.kind, coffee.id);
  const message = [title, originAndProcess, notes].filter(Boolean).join('\n');
  if (!url) return { title, message };
  return Platform.OS === 'android' ? { title, message: message + '\n' + url } : { title, message, url };
}

function Shell() {
  const theme = useTheme();
  const [assistantConversation, setAssistantConversation] = useState<{ owner: string | null; turns: AssistantTurn[] }>({ owner: null, turns: [] });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { width } = useWindowDimensions();
  const [locale, setLocale] = useState<Locale>('ar');
  const t = copy[locale];
  const ar = locale === 'ar';
  const L = (arabic: string, english: string, japanese?: string) => localeLabel(locale, arabic, english, japanese);
  const languageChanged = useRef(false);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
  }, [locale]);
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem('beanmora-language')
      .then((v) => {
        if (active && !languageChanged.current && isLocale(v))
          setLocale(v);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  function changeLanguage(v: Locale) {
    languageChanged.current = true;
    setLocale(v);
    void AsyncStorage.setItem('beanmora-language', v).catch(() => {});
  }
  const [session, setSession] = useState<Session | null>(null);
  const [profileRevision, setProfileRevision] = useState(0);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [emailConfirmation, setEmailConfirmation] = useState<string | null>(null);
  const [callbackError, setCallbackError] = useState<unknown>(null);
  const userId = session && !session.user.is_anonymous ? session.user.id : null;
  const assistantTurns = assistantConversation.owner === userId ? assistantConversation.turns : [];
  const setAssistantTurns = (turns: AssistantTurn[]) => setAssistantConversation({ owner: userId, turns });
  const [libraryMenu,setLibraryMenu]=useState(false);
  const [addMenu, setAddMenu] = useState(false);
  const [equipmentToAdd,setEquipmentToAdd]=useState<EquipmentItem|null>(null);
  const [tab, setTab] = useState<Tab>('home');
  // Pages for adding something open from elsewhere and show a back arrow instead of the brand.
  const formPage = tab === 'addBean' || tab === 'addRecipe';
  const [method, setMethod] = useState<Method>();
  const [search, setSearch] = useState('');
  const [roastId, setRoastId] = useState<string | null>(null);
  const [roastSection, setRoastSection] = useState<'own' | 'public'>('own');
  const [recipeEntry, setRecipeEntry] = useState(0);
  const [recipeCoffee, setRecipeCoffee] = useState<CoffeeItem | null>(null);
  const [detailSnapshot, setDetail] = useState<Detail | null>(null);
  // A locale change updates the selected entity in place, including back-stack
  // entries and recipes loaded outside the first catalog page.
  const detail = useMemo(() => detailSnapshot ? ({
    ...detailSnapshot,
    item: { ...detailSnapshot.item, ...detailSnapshot.item.localeContent?.[contentLocale(locale)] },
  } as Detail) : null, [detailSnapshot, locale]);
  const [parents, setParents] = useState<Detail[]>([]);
  const previousTab = useRef<Tab | null>(null);
  const [equipmentCategory, setEquipmentCategory] = useState('all');
  const [recording, setRecording] = useState(false);
  const [measuredSeconds, setMeasuredSeconds] = useState<number>();
  const [revision, setRevision] = useState(0);
  const { data, refreshing } = useCatalog(locale, userId, revision);
  const shelf = useRecipeShelf(userId, locale);
  const recipeMemory = useRef(new Map<string, RecipeCatalogState>());
  useEffect(() => { recipeMemory.current.clear(); }, [userId]);
  const recipeMemoryKey = tab + ':' + (recipeCoffee ? recipeCoffee.kind + recipeCoffee.id : 'all');
  const loginReturn = useRef<{
    tab: Tab;
    detail: Detail | null;
    parents: Detail[];
    seconds?: number;
    record: boolean;
  } | null>(null);
  const [visibleCount, setVisibleCount] = useState(30);
  const [savedChanges, setSavedChanges] = useState<{
    owner: string;
    values: Record<string, boolean>;
  } | null>(null);
  const savePending = useRef(new Set<string>());
  const identity = useRef(userId);
  identity.current = userId;
  const [memberUsername,setMemberUsername]=useState('');
  const [directTarget, setDirectTarget] = useState<MemberIdentity | null>(null);
  const [directPost, setDirectPost] = useState<string | null>(null);
  const [communityPost, setCommunityPost] = useState<string | null>(null);
  // Incoming share links resolve before later renders define the opener.
  const openSharedItem = useRef<(kind: 'recipe' | 'bean' | 'product', id: string) => Promise<void>>(async () => {});
  const [directRevision, setDirectRevision] = useState(0);
  const [message, setMessage] = useState('');
  const [notifications, setNotifications] = useState<string[] | null>(null);
  const [fontsLoaded, fontError] = useFonts({
    'IBMPlexSansArabic-Regular': require('./assets/fonts/IBMPlexSansArabic-Regular.ttf'),
    'IBMPlexSansArabic-Bold': require('./assets/fonts/IBMPlexSansArabic-Bold.ttf'),
    'Tajawal-Regular': require('./assets/fonts/Tajawal-Regular.ttf'),
    'Tajawal-Bold': require('./assets/fonts/Tajawal-Bold.ttf'),
    Quicksand: require('./assets/fonts/Quicksand.ttf'),
  });
  useEffect(() => {
    if (!supabase) return;
    const showRecovery = () => {
      loginReturn.current = null;
      setPasswordRecovery(true);
      setDetail(null);
      setParents([]);
      setRecording(false);
      setTab('account');
    };
    const handleCallback = async (url: string) => {
      const shared = parseShareLink(url);
      if (shared?.kind === 'post') { setCommunityPost(shared.id); setTab('community'); setDetail(null); return; }
      if (shared) { void openSharedItem.current(shared.kind, shared.id); return; }
      try {
        if (isEmailConfirmation(url, getAuthRedirect())) {
          clearAuthCallbackAddress(url);
          setEmailConfirmation(url);
          return;
        }
      } catch (error) { clearAuthCallbackAddress(url); throw error; }
      const result = await finishOAuth(url);
      if (result === 'recovery') showRecovery();
    };
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, value) => {
      setSession(value);
      if (event === 'PASSWORD_RECOVERY') {
        showRecovery();
      } else if (event === 'SIGNED_OUT') setPasswordRecovery(false);
    });
    const apply = (state: string) => {
      if (state === 'active') supabase?.auth.startAutoRefresh();
      else supabase?.auth.stopAutoRefresh();
    };
    apply(AppState.currentState);
    const listener = AppState.addEventListener('change', apply);
    const callback = Linking.addEventListener('url', (event) => {
      void handleCallback(event.url).catch(setCallbackError);
    });
    void Linking.getInitialURL()
      .then((url) => (url ? handleCallback(url) : undefined))
      .catch(setCallbackError);
    return () => {
      subscription.unsubscribe();
      listener.remove();
      callback.remove();
      supabase?.auth.stopAutoRefresh();
    };
  }, []);
  useEffect(() => {
    if (userId && loginReturn.current) restoreLogin(true);
  }, [userId]);
  useEffect(() => {
    setSavedChanges(null);
    setAssistantConversation({ owner: userId, turns: [] });
  }, [userId]);
  useEffect(() => {
    if (!data || refreshing || data.stale || data.failures?.personal) return;
    setSavedChanges(current => {
      if (!current || current.owner !== userId) return current;
      const changes = Object.entries(current.values);
      const pending = changes.filter(([id, value]) => data.savedBeanIds.includes(id) !== value);
      if (pending.length === changes.length) return current;
      return pending.length ? { owner: current.owner, values: Object.fromEntries(pending) } : null;
    });
  }, [data, refreshing, userId]);
  const savedIds = useMemo(() => {
    const ids = new Set(data?.savedBeanIds);
    if (savedChanges && savedChanges.owner === userId) {
      for (const [id, value] of Object.entries(savedChanges.values)) {
        if (value) ids.add(id);
        else ids.delete(id);
      }
    }
    return Array.from(ids);
  }, [data?.savedBeanIds, savedChanges, userId]);
  const detailCoffeeSaved = detail?.type === 'coffee' && savedIds.includes(detail.item.beanId ?? detail.item.id);
  function navigate(next: Tab, recipeMethod?: Method) {
    Keyboard.dismiss();
    if (next !== tab) previousTab.current = tab;
    if (next !== 'account') loginReturn.current = null;
    setDetail(null);
    setParents([]);
    setRecording(false);
    setMeasuredSeconds(undefined);
    if (next === 'recipes') {
      // A deliberate library/method entry changes only the method. Detail Back
      // bypasses navigate, retaining every typed field and selected filter.
      const remembered = recipeMemory.current.get('recipes:all');
      if (remembered) recipeMemory.current.set('recipes:all', { ...remembered, method: recipeMethod });
      setMethod(recipeMethod);
      setRecipeEntry((n) => n + 1);
    }
    if (next === 'favorites' || next === 'home') setMethod(undefined);
    setTab(next);
    setSearch('');
    setRecipeCoffee(null);
  }
  function openSearchScope(scope: SearchScope, query: string) {
    navigate(scope);
    setMethod(undefined);
    setSearch(query);
    if (scope === 'search' || scope === 'recipes') {
      recipeMemory.current.set(scope + ':all', {
        search: query, filters: emptyRecipeFilters(), draftFilters: emptyRecipeFilters(),
      });
    }
  }
  const coffeeResultsPending = refreshing || !data || Boolean(data.failures?.beans || data.failures?.products);
  function emptyCoffeeMessage() {
    const query = search.trim();
    const flavor = canonicalFlavorQuery(query);
    if (Object.hasOwn(flavorTranslations, flavor)) {
      return L('لم نعثر على بن بإيحاء {0}.', 'No coffee found with tasting note “{0}”.').replace('{0}', () => flavorDisplay(flavor, locale));
    }
    return L('لم نعثر على بن يطابق «{0}».', 'No coffee found for “{0}”.').replace('{0}', () => query);
  }
  function back() {
    Keyboard.dismiss();
    if (tab === 'account' && loginReturn.current) restoreLogin(false);
    else if (recording) setRecording(false);
    else if (parents.length) {
      setDetail(parents[parents.length - 1]);
      setParents((p) => p.slice(0, -1));
    } else if (detail) setDetail(null);
    else if (formPage) navigate(previousTab.current && previousTab.current !== tab ? previousTab.current : 'home');
    else if (recipeCoffee) {
      openCoffee(recipeCoffee);
      setRecipeCoffee(null);
    } else navigate('home');
  }
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (recording || detail || tab !== 'home') {
        back();
        return true;
      }
      return false;
    });
    return () => listener.remove();
  }, [recording, detail, parents, tab, recipeCoffee]);
  useEffect(() => setVisibleCount(30), [tab, method, search]);
  // Navigation must not rebuild the search index or scan recipes per coffee.
  const coffees = useMemo(() => {
    const linkedBeans = new Set<string>();
    const linkedProducts = new Set<string>();
    if (method)
      for (const recipe of data?.recipes ?? []) {
        if (recipe.method !== method) continue;
        if (recipe.beanId) linkedBeans.add(recipe.beanId);
        if (recipe.productId) linkedProducts.add(recipe.productId);
      }
    const query = search.trim();
    return (data?.coffees ?? []).filter(
      (coffee) =>
        coffee.reviewed &&
        coffee.published &&
        (!method ||
          coffee.methods.includes(method) ||
          linkedProducts.has(coffee.id) ||
          linkedBeans.has(coffee.beanId ?? coffee.id)) &&
        (!query ||
          matchesIndexedSearch(indexedCoffeeSearchDocument(coffee), query)),
    );
  }, [data?.coffees, data?.recipes, method, search]);
  const refresh = () => setRevision((n) => n + 1);
  const openDetail = (next: Detail) => {
    Keyboard.dismiss();
    if (detail) setParents((p) => [...p, detail]);
    else setParents([]);
    setDetail(next);
  };
  const openCoffee = (item: CoffeeItem) => openDetail({ type: 'coffee', item });
  const openRecipe = (item: RecipeItem) => openDetail({ type: 'recipe', item });
  function startRecord(seconds?: number) {
    setMeasuredSeconds(seconds);
    if (!userId) {
      requestLogin(true, seconds);
    } else setRecording(true);
  }
  function requestLogin(record = false, seconds?: number) {
    loginReturn.current = { tab, detail, parents, record, seconds };
    navigate('account');
  }
  function restoreLogin(loggedIn: boolean) {
    const target = loginReturn.current;
    loginReturn.current = null;
    if (!target) return;
    setTab(target.tab);
    setDetail(target.detail);
    setParents(target.parents);
    setMeasuredSeconds(target.seconds);
    setRecording(loggedIn && target.record && target.detail?.type === 'recipe');
  }
  async function saveCoffee(item: CoffeeItem) {
    if (!userId || !supabase) {
      requestLogin();
      return;
    }
    const beanId = item.beanId;
    if (!beanId) {
      setMessage(
        L('حفظ هذا المنتج غير متاح بعد.', 'Saving this product is not available yet.'),
      );
      return;
    }
    const owner = userId;
    const key = owner + beanId;
    if (savePending.current.has(key)) return;
    savePending.current.add(key);
    const exists = savedIds.includes(beanId);
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || auth.user?.id !== owner) throw new Error(t.loginFirst);
      const result = exists
        ? await supabase
            .from('bean_saves')
            .delete()
            .eq('user_id', owner)
            .eq('bean_id', beanId)
        : await supabase
            .from('bean_saves')
            .upsert(
              { user_id: owner, bean_id: beanId },
              { onConflict: 'bean_id,user_id', ignoreDuplicates: true },
            );
      if (result.error) throw result.error;
      if (identity.current === owner)
        setSavedChanges(current => ({
          owner,
          values: { ...(current?.owner === owner ? current.values : {}), [beanId]: !exists },
        }));
    } catch {
      if (identity.current === owner)
        setMessage(
          L('تعذّر حفظ المفضلة. حاول مرة ثانية.', 'Could not update favorites. Try again.'),
        );
    } finally {
      savePending.current.delete(key);
    }
  }
  async function addToBags(item: CoffeeItem) {
    if (!userId || !supabase) {
      requestLogin();
      return;
    }
    const owner = userId;
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || auth.user?.id !== owner)
        throw authError ?? new Error('identity changed');
      const payload =
        item.kind === 'product'
          ? {
              user_id: owner,
              roasted_product_id: item.id,
              legacy_bean_id: null,
            }
          : {
              user_id: owner,
              roasted_product_id: null,
              legacy_bean_id: item.beanId ?? item.id,
            };
      const { error } = await supabase
        .from('user_bean_inventory')
        .insert(payload);
      if (error) throw error;
      if (identity.current === owner) {
        setMessage(
          L('تمت إضافة الكيس إلى أكياسي. كمّل الوزن والتواريخ من صفحة أكياسي.', 'Added to My Bags. Complete its weight and dates in My Bags.'),
        );
        navigate('bags');
      }
    } catch {
      if (identity.current === owner)
        setMessage(
          L('تعذّرت إضافة الكيس إلى أكياسي.', 'Could not add this coffee to My Bags.'),
        );
    }
  }
  function showRoasts(
    id: string | null = null,
    scope: 'own' | 'public' = 'own',
  ) {
    setRoastId(id);
    setRoastSection(scope);
    navigate('roastLab');
  }
  function showTools(category: string) {
    setEquipmentCategory(category);
    navigate('equipment');
  }
  async function showNotifications() {
    if (!userId || !supabase) {
      requestLogin();
      return;
    }
    setNotifications([t.loading]);
    const owner = userId;
    const { data: rows, error } = await supabase
      .from('notifications')
      .select('type,entity_type,created_at,actor_id')
      .eq('user_id', owner)
      .order('created_at', { ascending: false })
      .limit(20);
    if (identity.current !== owner) {
      setNotifications(null);
      return;
    }
    if (error) {
      setNotifications(null);
      setMessage(
        L('تعذّر تحميل التنبيهات.', 'Could not load notifications.'),
      );
      return;
    }
    // Admins: who added a coffee or roastery.
    const adders = [...new Set((rows ?? []).filter(row => row.type === 'member_added_bean' || row.type === 'member_added_roaster').map(row => row.actor_id).filter(Boolean))];
    const handles: Record<string, string> = {};
    if (adders.length) {
      const { data: people } = await supabase.from('profiles').select('id,username,name').in('id', adders);
      for (const p of people ?? []) handles[p.id] = p.username ? '@' + p.username : p.name ?? '';
    }
    if (identity.current !== owner) { setNotifications(null); return; }
    setNotifications(
      (rows ?? []).map((row) =>
        [
          row.type === 'member_added_bean' || row.type === 'member_added_roaster'
            ? L('الحساب: ', 'Account: ') + (handles[row.actor_id] || L('عضو', 'member')) + ' · ' + (row.type === 'member_added_bean' ? L('أضاف بن', 'added a coffee') : L('أضاف محمصة', 'added a roastery')) :
          row.type === 'story_warning' ? (L('تحذير: القصة خارج موضوع القهوة. تكرارها يوقف المشاركة والرسائل.', 'Warning: your story is off-topic. Repetition suspends participation and messages.')) : row.type === 'community_suspended' ? (L('تم إيقاف المشاركة والرسائل بسبب تكرار المخالفة.', 'Community participation and messages are suspended after repeated violations.')) : L('نشاط جديد', 'New activity'),
          new Date(row.created_at).toLocaleDateString(locale + '-u-nu-latn'),
        ].join(' · '),
      ),
    );
  }
  const showMessages = (member?: MemberIdentity, post?: string) => { if (!userId) { requestLogin(); return; } setDirectTarget(member ?? null); setDirectPost(post ?? null); setDirectRevision(n => n + 1); navigate('messages'); };
  const shareToDirect = (id: string) => showMessages(undefined, id);
  const showCommunityPost = (id: string) => { navigate('community'); setCommunityPost(id); };
  const showMember=(username:string)=>{setMemberUsername(username);navigate('memberProfile');};
  const manageMember=(kind:'bags'|'equipment'|'recipes')=>{if(kind==='equipment')setEquipmentToAdd(null);navigate(kind==='bags'?'bags':kind==='equipment'?'myEquipment':'addRecipe');};
  openSharedItem.current = (kind, id) => openMemberItem(kind, id);
  const openMemberItem=async(kind:'recipe'|'bean'|'product'|'equipment',id:string)=>{if(!supabase)return;const owner=identity.current;try{
    if(kind==='equipment'){const item=(await loadEquipment(supabase,locale)).find(e=>e.id===id);if(item&&owner===identity.current)setDetail({type:'equipment',item});return;}
    const table=kind==='recipe'?'recipes':kind==='bean'?'beans':'roasted_products';const {data:row,error}=await supabase.from(table).select(kind==='recipe'?RECIPE_FIELDS:coffeeFields(kind)).eq('id',id).single();if(error||!row)throw error;if(owner!==identity.current)return;
    if(kind==='recipe'){const item=mapRecipe(row as unknown as RecipeRow,locale);if(item)openRecipe(item);}else openCoffee(mapCoffee(row as unknown as CoffeeRow,kind,ar));
  }catch{setMessage(L('هذا المحتوى غير متاح للعرض الآن.', 'This content is not available now.'));}};
  const login = tab === 'account' && !userId && !detail;
  const showBottomNavigation = configured && !login && !detail;
  const shellEdges = login ? (['left', 'right', 'bottom'] as const)
    : showBottomNavigation ? (['top', 'left', 'right'] as const) : undefined;
  const nav: { tab: Tab; icon: IconName; label: string }[] = [
    { tab: 'home', icon: 'home', label: L('الرئيسية', 'Home') },
    { tab: 'discover', icon: 'search', label: L('اكتشف', 'Explore') },
    {
      tab: 'community',
      icon: 'globe',
      label: 'BeanMora',
    },
    { tab: 'account', icon: 'user', label: t.account },
  ];
  const columns = width >= 850 ? 4 : width >= 600 ? 3 : 2;
  const cardWidth = (Math.min(width, 1120) - 36 - (columns - 1) * 12) / columns;
  const displayCoffee = useMemo(() => {
    if (tab !== 'favorites') return coffees;
    const saved = new Set(savedIds);
    return coffees.filter((coffee) => saved.has(coffee.beanId ?? coffee.id));
  }, [coffees, savedIds, tab]);
  const homeActive = tab === 'home' && !detail && !recording;
  const socialPage = ['account', 'community', 'members', 'memberProfile', 'messages'].includes(tab);
  // Discover and Brew live on Home, so every library page keeps Home selected.
  const selectedNavTab = tab === 'account' ? 'account' : tab === 'discover' ? 'discover' : socialPage ? 'community' : 'home';
  const extraLibraryItems: { id: Tab; label: string; compactLabel?: string; icon: IconName }[] = [
    {id:'assistant',label:L('خبير القهوة', 'Coffee expert'),icon:'comment'},
    {id:'capsules',label:L('الكبسولات', 'Capsules'),icon:'espresso'},
    {id:'savedRecipes',label:L('وصفاتي المحفوظة', 'Saved recipes'),compactLabel:L('وصفات محفوظة', 'Saved recipes', '保存レシピ'),icon:'heart'},
    {id:'favorites',label:L('البن المحفوظ', 'Saved coffees'),compactLabel:L('بن محفوظ', 'Saved coffee', '保存コーヒー'),icon:'bean'},
    {id:'addRecipe',label:L('إضافة وصفة', 'Add recipe'),compactLabel:L('أضف وصفة', 'Add recipe'),icon:'plus'},
    {id:'addBean',label:L('إضافة بن', 'Add coffee'),compactLabel:L('أضف بن', 'Add coffee'),icon:'plus'},
    {id:'myRecipes',label:L('وصفاتي المضافة', 'My recipes'),compactLabel:L('وصفاتي', 'My recipes'),icon:'espresso'},
    {id:'myEquipment',label:L('معداتـي', 'My equipment'),compactLabel:L('معداتـي', 'My gear', '自分の器具'),icon:'gear'},
    {id:'bags',label:L('أكياسي', 'My bags'),icon:'bean'},
    {id:'roastLab',label:L('مختبر التحميص', 'Roast Lab'),compactLabel:L('التحميص', 'Roast Lab'),icon:'temp'},
  ];
  const openLibraryItem = (id: string) => {
    setLibraryMenu(false);
    if (id === 'myEquipment') setEquipmentToAdd(null);
    if (id === 'equipment') setEquipmentCategory('all');
    if (id === 'roastLab') { setRoastId(null); setRoastSection('own'); }
    if (id === 'recipes' || id === 'beans') setMethod(undefined);
    navigate(id as Tab);
  };
  const libraryDialog = <Modal transparent visible={libraryMenu} animationType="fade" onRequestClose={() => setLibraryMenu(false)}>
    <View style={{flex:1,alignItems:'center',justifyContent:'center',padding:20,backgroundColor:'#0008'}}>
      <Pressable accessibilityRole="button" accessibilityLabel={L('إغلاق القائمة', 'Close menu')} style={StyleSheet.absoluteFill} onPress={() => setLibraryMenu(false)}/>
      <View testID="quick-library-menu" accessibilityViewIsModal style={{width:'100%',maxWidth:390,maxHeight:'70%',backgroundColor:colors.paper,borderRadius:18,padding:12,gap:8}}>
        <View style={{flexDirection:ar?'row-reverse':'row',alignItems:'center',justifyContent:'space-between'}}>
          <Txt heading style={{fontSize:17,fontWeight:'700'}}>{L('اختصارات القهوة', 'Coffee shortcuts')}</Txt>
          <IconButton name="close" label={L('إغلاق', 'Close')} onPress={() => setLibraryMenu(false)}/>
        </View>
        <ScrollView contentContainerStyle={{flexDirection:ar?'row-reverse':'row',flexWrap:'wrap',gap:6}}>
          {extraLibraryItems.map(item => <PillButton key={item.id} compact title={item.label} icon={item.icon}
            onPress={() => openLibraryItem(item.id)} style={{ width: '48%' }} labelLines={2} />)}
        </ScrollView>
      </View>
    </View>
  </Modal>;
  const screenIntro = (
    <>
      {!homeActive && !login && !detail && configured ? (
        <View testID="library-navigation" style={[s.libraryNav, { flexDirection: ar ? 'row-reverse' : 'row', alignItems: 'center', gap: 6 }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
          <TabRail compact columns={4} variant="pills" value={tab}
            items={[
              { id: 'beans', label: L('البن والإيحاءات', 'Coffee & taste'), compactLabel: L('البن', 'Coffee'), icon: 'bean' },
              { id: 'recipes', label: L('مكتبة الوصفات', 'Recipe library'), compactLabel: L('الوصفات', 'Recipes'), icon: 'espresso' },
              { id: 'equipment', label: L('أدوات القهوة', 'Equipment'), compactLabel: L('الأدوات', 'Tools', '器具'), icon: 'gear' },
              { id: 'roasters', label: L('المحامص', 'Roasteries'), compactLabel: L('المحامص', 'Roasters', 'ロースター'), icon: 'espresso' },
            ]}
            onChange={openLibraryItem} />
          </View>
          <IconButton name="more" label={L('اختصارات القهوة', 'Coffee shortcuts')} onPress={() => { Keyboard.dismiss(); setLibraryMenu(true); }} />
        </View>
      ) : null}
      {/* Cached data shows quietly while it refreshes; the bar appears only if the refresh failed. */}
      {configured && !login && !refreshing && (data?.stale || !data) ? (
        <View
          testID="catalog-connection-status"
          style={{
            paddingHorizontal: 12,
            paddingVertical: 6,
            maxWidth: 1120,
            width: '100%',
            alignSelf: 'center',
            backgroundColor: '#F3E7D5',
            flexDirection: ar ? 'row-reverse' : 'row',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <Txt style={{ flex: 1, minWidth: 0, fontSize: 11, lineHeight: 17 }}>
            {data?.savedAt
              ? (data.stale && data.limited
                  ? L('نسخة محفوظة جزئية: ', 'Partial saved copy: ', '保存済みの一部データ: ')
                  : L('آخر بيانات متاحة: ', 'Last available data: ')) +
                new Date(data.savedAt).toLocaleString(locale + '-u-nu-latn')
              : t.partial}
            {data?.savedAt
              ? refreshing
                ? L(' · جارٍ التحديث', ' · Updating')
                : L(' · تعذّر تحديث بعض البيانات', ' · Some data could not update')
              : ''}
          </Txt>
          {!refreshing ? (
            <Action
              compact
              title={L('إعادة الاتصال', 'Reconnect')}
              onPress={refresh}
            />
          ) : null}
        </View>
      ) : null}
    </>
  );
  if (!fontsLoaded && !fontError)
    return (
      <View
        style={[
          styles.fill,
          { alignItems: 'center', justifyContent: 'center' },
        ]}
      >
        <ActivityIndicator color={colors.brown} />
      </View>
    );
  return (
    <Language.Provider value={locale}>
      <SignInRequest.Provider value={() => requestLogin()}>
      <SafeAreaView
        style={[styles.fill, {direction:'ltr'}]}
        edges={shellEdges}
      >
        <StatusBar barStyle={login || theme.dark ? 'light-content' : 'dark-content'} />
        <OpenInAppBanner />
        <SettingsScreen
          visible={settingsOpen}
          close={() => setSettingsOpen(false)}
          onProfileUpdated={() => setProfileRevision(n => n + 1)}
          changeLanguage={changeLanguage}
          session={userId ? session : null}
          onDeleted={(localCleanupFailed) => {
            setSettingsOpen(false);
            loginReturn.current = null;
            setSession(null);
            setSavedChanges(null);
            setNotifications(null);
            setRevision((value) => value + 1);
            navigate('home');
            setMessage(
              localCleanupFailed
                ? L('حُذف الحساب. تعذّر مسح بعض البيانات من الجهاز؛ امسح بيانات التطبيق من إعدادات الجهاز.', 'Account deleted. Some device data could not be cleared; clear app data in your device settings.')
                : L('تم حذف حسابك وبياناته.', 'Your account and its data were deleted.'),
            );
          }}
        />
        {libraryDialog}
        {!login ? (
          <View
            testID="app-header"
            style={[s.header, width < 600 && { height: 56, paddingVertical: 4 }, width < 360 && { paddingHorizontal: 10 }]}
          >
            {detail ? (
              <>
                <IconButton name="back" label={t.back} onPress={back} />
                <View style={{ flex: 1 }} />
                <IconButton name="gear" label={L('الإعدادات', 'Settings')} onPress={() => setSettingsOpen(true)} />
                {detail.type === 'coffee' ? (
                  <IconButton
                    name="heart"
                    selected={detailCoffeeSaved}
                    color={detailCoffeeSaved ? colors.teal : undefined}
                    label={(detailCoffeeSaved ? L('إزالة من المفضلة: ', 'Unsave: ') : L('حفظ في المفضلة: ', 'Save: ')) + detail.item.name}
                    onPress={() => void saveCoffee(detail.item as CoffeeItem)}
                  />
                ) : null}
                <IconButton
                  name="share"
                  label={L('مشاركة', 'Share')}
                  onPress={() =>
                    void Share.share(
                      detail.type === 'coffee'
                        ? coffeeShareContent(detail.item, locale)
                        : { message: detail.type === 'recipe' ? [recipeShareMessage(detail.item, locale), shareUrl('recipe', detail.item.id)].filter(Boolean).join('\n\n') : detail.item.name },
                    ).then(() => {
                      if (detail.type === 'recipe') recordActivity('recipe', detail.item.id, 'share');
                      else if (detail.type === 'coffee') recordActivity(detail.item.kind, detail.item.kind === 'product' ? detail.item.id : detail.item.beanId ?? detail.item.id, 'share');
                    }).catch(() => setMessage(t.sourceError))
                  }
                />
              </>
            ) : formPage ? (
              // Add-a-coffee or add-a-recipe pages need a way back to where they were opened.
              <>
                <IconButton name="back" label={t.back} onPress={back} />
                <View style={{ flex: 1 }} />
                <IconButton name="gear" label={L('الإعدادات', 'Settings')} onPress={() => setSettingsOpen(true)} />
              </>
            ) : (
              <>
                <IconButton name="gear" label={L('الإعدادات', 'Settings')} onPress={() => setSettingsOpen(true)} />
                <View style={s.headerBrand}>
                  <Brand compact={width < 600} />
                </View>
                <View style={s.headerActions}>
                  <IconButton
                    name="xbloom"
                    label={L('صانع وصفات xBloom', 'xBloom recipe maker')}
                    onPress={() => { forgetDisclosure('xbloom-planner'); navigate('recipes', 'xbloom'); }}
                  />
                  {width >= 600 ? (
                    <IconButton
                      name="bell"
                      label={L('التنبيهات', 'Notifications')}
                      onPress={() => void showNotifications()}
                    />
                  ) : null}
                  {socialPage && userId ? <IconButton name="inbox" label={L('رسائلي', 'My messages')} onPress={() => showMessages()} /> : null}
                  <IconButton
                    name={socialPage ? 'more' : 'user'}
                    label={socialPage ? L('المزيد', 'More') : L('فتح حسابي', 'Open account')}
                    onPress={() => socialPage ? setLibraryMenu(true) : navigate('account')}
                  />
                </View>
              </>
            )}
          </View>
        ) : null}
        <AnnouncementCenter visible={!login && !settingsOpen} openRecipe={id => void openMemberItem('recipe', id)} openSocial={push => { if (push.kind === 'message') showMessages(); else if (push.postId) showCommunityPost(push.postId); else if (push.recipeId) void openMemberItem('recipe', push.recipeId); }} />
        {configured && homeActive && !login && !settingsOpen && <PushPreference invitation />}
        {!homeActive && !['beans', 'favorites', 'recipes', 'search', 'assistant', 'discover'].includes(tab) && !socialPage ? screenIntro : null}
        {configured && tab === 'equipment' ? (
          <View style={detail ? { display: 'none' } : { flex: 1 }}>
            <ScreenTransition>
              <ScreenBoundary locale={locale} home={() => navigate('home')}>
                <KeyboardAvoidingView
                  testID={detail ? undefined : 'screen-equipment'}
                  style={{ flex: 1 }}
                  behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                >
                  <EquipmentDirectory
                    key={equipmentCategory}
                    category={equipmentCategory}
                    visible={!detail}
                    add={item => { setEquipmentToAdd(item); navigate('myEquipment'); }}
                    userId={userId}
                    login={() => requestLogin()}
                    open={(item) => openDetail({ type: 'equipment', item })}
                  />
                </KeyboardAvoidingView>
              </ScreenBoundary>
            </ScreenTransition>
          </View>
        ) : null}
        {/* The recipe list stays mounted (hidden) while a recipe is open, so
            going back returns to the same place in the list. */}
        {configured && tab === 'roasters' && !recording ? (
          <View style={detail ? { display: 'none' } : { flex: 1 }}>
            <ScreenTransition>
              <ScreenBoundary locale={locale} home={() => navigate('home')}>
                <KeyboardAvoidingView
                  testID={detail ? undefined : 'screen-roasters'}
                  style={{ flex: 1 }}
                  behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                  enabled={Platform.OS === 'ios' && !login}
                >
                  <RoasterDirectory
                    userId={userId}
                    login={() => requestLogin()}
                    addCoffee={() => navigate('addBean')}
                    coffees={data?.coffees ?? []}
                    search={search}
                    onSearchChange={setSearch}
                    onScopeChange={openSearchScope}
                    open={(item) => openDetail({ type: 'roaster', item })}
                  />
                </KeyboardAvoidingView>
              </ScreenBoundary>
            </ScreenTransition>
          </View>
        ) : null}
        {configured && tab === 'recipes' && !recording ? (
          <View style={detail ? { display: 'none' } : { flex: 1 }}>
            <ScreenTransition>
              <ScreenBoundary locale={locale} home={() => navigate('home')}>
                <KeyboardAvoidingView
                  testID={detail ? undefined : 'screen-recipes'}
                  style={{ flex: 1 }}
                  behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                  enabled={Platform.OS === 'ios' && !login}
                >
                  <SearchScreen key={recipeEntry + (recipeCoffee?.id ?? '')}
                    intro={screenIntro}
                    initialState={recipeMemory.current.get(recipeMemoryKey)}
                    remember={state => { recipeMemory.current.set(recipeMemoryKey, state); }}
                    coffees={data?.coffees??[]} savedIds={savedIds} saveCoffee={item=>void saveCoffee(item)}
                    openCoffee={openCoffee} openRecipe={openRecipe} openRoaster={item=>openDetail({type:'roaster',item})}
                    onScopeChange={openSearchScope}
                    recipeOptions={{method,coffee:data?.coffees.find(c=>c.kind===recipeCoffee?.kind&&c.id===recipeCoffee?.id)??recipeCoffee??undefined,locked:Boolean(recipeCoffee),backToCoffee:recipeCoffee?()=>{openCoffee(recipeCoffee);setRecipeCoffee(null);}:undefined}}
                  />
                </KeyboardAvoidingView>
              </ScreenBoundary>
            </ScreenTransition>
          </View>
        ) : null}
        {(tab !== 'equipment' && tab !== 'recipes' && tab !== 'roasters') || detail || recording || !configured ? (
        <ScreenTransition
          key={
            recording ? 'record' : detail ? detail.type + detail.item.id : tab
          }
        >
          <ScreenBoundary
            key={
              (recording
                ? 'record'
                : detail
                  ? detail.type + detail.item.id
                  : tab)
            }
            locale={locale}
            home={() => navigate('home')}
          >
            <KeyboardAvoidingView
              testID={'screen-' + tab}
              style={{ flex: 1 }}
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
              enabled={Platform.OS === 'ios' && !homeActive && !login}
            >
              {!configured ? (
                <View style={styles.content}>
                  <Txt heading style={styles.title}>
                    {t.setup}
                  </Txt>
                  <Txt>{t.setupNote}</Txt>
                  <AppVersion />
                </View>
              ) : recording && detail?.type === 'recipe' && userId ? (
                <OutcomeForm
                  key={userId + detail.item.id}
                  userId={userId}
                  recipe={detail.item}
                  measuredSeconds={measuredSeconds}
                  done={() => {
                    navigate('bags');
                    refresh();
                  }}
                />
              ) : detail?.type === 'coffee' ? (
                <CoffeeDetail
                  key={detail.item.id}
                  userId={userId}
                  item={detail.item}
                  recipes={data?.recipes ?? []}
                  openRecipe={openRecipe}
                  addToBags={(item) => void addToBags(item)}
                  browseRecipes={(brewMethod) => {
                    navigate('recipes', brewMethod);
                    setRecipeCoffee(detail.item);
                  }}
                />
              ) : detail?.type === 'recipe' ? (
                <RecipeDetail
                  key={detail.item.id + (userId ?? 'guest')}
                  recipe={detail.item}
                  accountSaved={Boolean(userId)}
                  record={startRecord}
                  saved={shelf.ids.includes(detail.item.id)}
                  saving={shelf.busy}
                  saveError={shelf.error}
                  toggleSaved={() =>
                    void shelf.toggle(detail.item as RecipeItem)
                  }
                  openRecipe={openRecipe}
                />
              ) : detail?.type === 'equipment' ? (
                <EquipmentDetail
                  key={detail.item.id + (userId ?? 'guest')}
                  item={detail.item}
                  myEquipment={()=>{setEquipmentToAdd(detail.item as EquipmentItem);navigate('myEquipment');}}
                  recipes={data?.recipes ?? []}
                  userId={userId}
                  login={() => requestLogin()}
                  openRecipe={openRecipe}
                />
              ) : detail?.type === 'roaster' ? (
                <RoasterDetail
                  key={detail.item.id}
                  item={detail.item}
                  coffees={data?.coffees ?? []}
                  recipes={data?.recipes ?? []}
                  openCoffee={openCoffee}
                  openRecipe={openRecipe}
                  saveCoffee={(item) => void saveCoffee(item)}
                  saved={savedIds}
                />
              ) : tab === 'assistant' ? (
                <CoffeeAssistant key={userId ?? 'guest'} signedIn={!!userId} turns={assistantTurns} setTurns={setAssistantTurns} openItem={(kind,id) => void openMemberItem(kind,id)} />
              ) : tab === 'myRecipes' ? (<MemberRecipes key={userId??'guest'} userId={userId} login={()=>requestLogin()} open={openRecipe} create={()=>navigate('addRecipe')}/>) : tab === 'capsules' ? (<CapsuleCatalog/>) : tab === 'addRecipe' || tab === 'addBean' ? (
                <ContributionForm key={(userId??'guest')+tab} kind={tab==='addBean'?'bean':'recipe'} userId={userId} login={()=>requestLogin()} done={()=>{setRevision(n=>n+1);navigate(tab==='addBean'?'bags':'myRecipes');}}/>
              ) : tab === 'myEquipment' ? (
                <MyEquipment key={userId??'guest'} userId={userId} login={()=>requestLogin()} initialItem={equipmentToAdd} browse={()=>{setEquipmentCategory('all');navigate('equipment');}}/>
              ) : tab === 'roastLab' ? (
                <RoastLab
                  key={
                    (userId ?? 'guest') +
                    locale +
                    (roastId ?? '') +
                    roastSection
                  }
                  userId={userId}
                  login={() => requestLogin()}
                  recipes={data?.recipes ?? []}
                  openRecipe={openRecipe}
                  initialId={roastId}
                  initialSection={roastSection}
                />
              ) : tab === 'roasters' ? (
                null
              ) : tab === 'savedRecipes' ? (
                <RecipeShelf
                  recipes={shelf.recipes}
                  unavailable={shelf.unavailable}
                  loading={shelf.busy}
                  error={shelf.error}
                  open={openRecipe}
                />
              ) : tab === 'search' ? (
                <SearchScreen
                  intro={screenIntro}
                  initialState={recipeMemory.current.get(recipeMemoryKey)}
                  remember={state => { recipeMemory.current.set(recipeMemoryKey, state); }}
                  coffees={data?.coffees ?? []}
                  savedIds={savedIds}
                  saveCoffee={(item) => void saveCoffee(item)}
                  openCoffee={openCoffee}
                  openRecipe={openRecipe}
                  openRoaster={(item) => openDetail({ type: 'roaster', item })}
                  catalogPending={coffeeResultsPending}
                  onScopeChange={openSearchScope}
                />
              ) : tab === 'recipes' ? (
                null
              ) : tab === 'methods' ? (
                <BrewMethods choose={value => navigate('recipes', value)} />
              ) : tab === 'brewFlow' ? (
                <BrewMyCoffee
                  key={userId ?? 'guest'}
                  userId={userId}
                  coffees={data?.coffees ?? []}
                  profile={data?.profile ?? emptyProfile()}
                  login={() => requestLogin()}
                  browse={() => navigate('beans')}
                  openRecipe={openRecipe}
                />
              ) : tab === 'bags' ? (
                <MyBags
                  key={userId ?? 'guest'}
                  userId={userId}
                  coffees={data?.coffees ?? []}
                  savedIds={savedIds}
                  recipes={data?.recipes ?? []}
                  openCoffee={openCoffee}
                  openRecipe={openRecipe}
                  login={() => requestLogin()}
                />
              ) : tab === 'best' ? (
                <BestSetup
                  key={userId ?? 'guest'}
                  userId={userId}
                  recipes={data?.recipes ?? []}
                  coffees={data?.coffees ?? []}
                  login={() => requestLogin()}
                  openRecipe={openRecipe}
                  openCoffee={openCoffee}
                />
              ) : tab === 'messages' ? <DirectMessages key={(userId ?? 'guest') + directRevision} owner={userId} recipient={directTarget} sharedPost={directPost} login={() => requestLogin()} openPost={showCommunityPost} openMember={showMember} /> : tab === 'members' ? (<MemberDirectory open={showMember}/>) : tab === 'memberProfile' ? (<ScrollView contentContainerStyle={{padding:18,gap:14}}><Action title={L('حسابات BeanMora', 'BeanMora accounts')} onPress={()=>navigate('members')}/><MemberProfile refreshKey={profileRevision} key={(userId??'guest')+memberUsername} userId={userId} username={memberUsername} openMember={showMember} openItem={(kind,id)=>void openMemberItem(kind,id)} manage={manageMember} login={()=>requestLogin()} messages={showMessages} shareDirect={shareToDirect} recipes={data?.recipes ?? []} coffees={data?.coffees ?? []} openRoast={id => showRoasts(id ?? null, "public")}/></ScrollView>) : tab === 'discover' ? (
                <DiscoverGrid key={userId ?? 'guest'} userId={userId} openPost={showCommunityPost} openRecipe={openRecipe} login={() => requestLogin()} />
              ) : tab === 'community' ? (
                <CommunityScreen
                  key={userId ?? 'guest'}
                  userId={userId}
                  recipes={data?.recipes ?? []}
                  coffees={data?.coffees ?? []}
                  login={() => requestLogin()}
                  brew={() => navigate('brewFlow')}
                  browse={() => navigate('recipes')}
                  openRecipe={openRecipe}
                  openCoffee={openCoffee}
                  roast={(id) => showRoasts(id ?? null, 'public')}
                  tools={() => showTools('all')}
                  members={()=>navigate('members')}
                  openMember={showMember}
                  messages={() => showMessages()}
                  shareDirect={shareToDirect}
                  postId={communityPost}
                  openRoaster={(id) => { if (publicSupabase) void loadRoasters(publicSupabase, locale).then((list) => { const item = list.find((r) => r.id === id); if (item) openDetail({ type: 'roaster', item }); }).catch(() => undefined); }}
                />
              ) : tab === 'account' ? (
                <AccountScreen
                  key={userId ?? 'public'}
                  session={userId ? session : null}
                  settings={() => setSettingsOpen(true)}
                  profileContent={userId?<MemberProfile refreshKey={profileRevision} userId={userId} openMember={showMember} openItem={(kind,id)=>void openMemberItem(kind,id)} manage={manageMember} login={()=>requestLogin()} messages={showMessages} shareDirect={shareToDirect} recipes={data?.recipes ?? []} coffees={data?.coffees ?? []} openRoast={id => showRoasts(id ?? null, "public")}/>:null}
                  recovery={passwordRecovery}
                  onRecovered={() => {
                    setPasswordRecovery(false);
                    setMessage(
                      L('تم تحديث كلمة المرور.', 'Password updated.'),
                    );
                  }}
                  back={back}
                />
              ) : tab === 'home' ? (
                <Home
                  openRecipe={openRecipe}
                  openSection={openLibraryItem}
                  add={() => { Keyboard.dismiss(); setAddMenu(true); }}
                  search={openSearchScope}
                  intro={screenIntro}
                  data={data}
                  coffees={coffees}
                  openMethod={(value) => {
                    navigate('recipes', value);
                  }}
                  openCoffee={openCoffee}
                  browse={() => { setMethod(undefined); navigate('beans'); }}
                  brew={() => navigate('brewFlow')}
                  bags={() => navigate('bags')}
                  tools={(category) => void showTools(category)}
                  openTool={item => openDetail({ type: "equipment", item })}
                  saved={savedIds}
                  save={(item) => void saveCoffee(item)}
                  refresh={refresh}
                  refreshing={refreshing}
                />
              ) : (
                <FlatList
                  key={tab + columns}
                  numColumns={columns}
                  initialNumToRender={Platform.OS === 'android' ? 2 : undefined}
                  maxToRenderPerBatch={Platform.OS === 'android' ? 2 : undefined}
                  windowSize={Platform.OS === 'android' ? 5 : undefined}
                  data={displayCoffee.slice(0, visibleCount)}
                  keyExtractor={(item) => item.kind + item.id}
                  columnWrapperStyle={{ gap: 12 }}
                  contentContainerStyle={[coffeeStyles.page, { gap: 12 }]}
                  refreshing={refreshing}
                  onRefresh={refresh}
                  ListHeaderComponent={
                    <View style={{ gap: 16, marginBottom: 4 }}>
                      <View style={{ marginHorizontal: -18, marginTop: -12 }}>{screenIntro}</View>
                      <Txt heading style={styles.title}>
                        {tab === 'favorites'
                          ? L('البن المحفوظ', 'Saved coffees')
                          : t.beans}
                      </Txt>
                      <Field
                        label={t.search}
                        value={search}
                        onChangeText={setSearch}
                        placeholder={
                          L('ابحث عن البن أو المحمصة أو البلد…', 'Search coffee, roaster or origin…')
                        }
                      />
                      {tab === 'beans' ? <SearchScopePicker value="beans" onChange={scope => openSearchScope(scope, search)} /> : null}
                      {tab !== 'beans' || !search.trim() ? <ScanCoffeeButton openRecipe={openRecipe} coffees={coffees} method={method} /> : null}
                      {tab === 'beans' && !search.trim() ? <Action title={L('أضف البن', 'Add a coffee')} onPress={() => navigate('addBean')} /> : null}
                      <MethodPicker value={method} onChange={setMethod} />
                      {tab !== 'favorites' && !search.trim() ? <MethodGuide
                        key={method ?? 'all'}
                        method={method}
                        recipes={() => navigate('recipes')}
                      /> : null}
                      {data?.warnings || (!data && !refreshing) ? (
                        <Txt style={styles.warning}>{t.partial}</Txt>
                      ) : null}
                    </View>
                  }
                  ListEmptyComponent={
                    tab === 'beans' && search.trim() && !coffeeResultsPending ? (
                      <View style={{ gap: 10 }}>
                        <Txt style={styles.muted}>{emptyCoffeeMessage()}</Txt>
                        <Action title={L('ابحث في الوصفات', 'Search in recipes')} onPress={() => openSearchScope('recipes', search)} />
                      </View>
                    ) :
                    <Txt style={styles.muted}>
                      {refreshing
                        ? t.loading
                        : tab === 'favorites' && !userId
                          ? t.loginFirst
                          : tab === 'favorites'
                            ? L('احفظ حبوبك المفضلة بالضغط على القلب.', 'Save your favorite coffees with the heart button.')
                            : t.empty}
                    </Txt>
                  }
                  ListFooterComponent={
                    <View style={{ gap: 10, marginTop: 10 }}>
                      {displayCoffee.length > visibleCount ? (
                        <Action
                          title={L('عرض المزيد', 'Load more')}
                          onPress={() => setVisibleCount((n) => n + 30)}
                          selected
                        />
                      ) : null}
                      <Action title={t.refresh} onPress={refresh} />
                    </View>
                  }
                  renderItem={({ item }) => (
                    <CoffeeCard
                      item={item}
                      width={cardWidth}
                      saved={savedIds.includes(item.beanId ?? item.id)}
                      open={() => openCoffee(item)}
                      save={() => void saveCoffee(item)}
                    />
                  )}
                />
              )}
            </KeyboardAvoidingView>
          </ScreenBoundary>
        </ScreenTransition>
        ) : null}
        {showBottomNavigation ? (
          <SafeAreaView testID="bottom-navigation" edges={['bottom']} style={s.nav}>
            <View style={s.navInner}>
              {nav.map((item) => {
                const selected = selectedNavTab === item.tab;
                const color = selected ? '#176B65' : '#6B5A4D';
                return (
                  <Pressable
                    key={item.tab}
                    accessibilityRole="button"
                    accessibilityLabel={item.label}
                    accessibilityState={{ selected }}
                    onPress={() => { if (item.tab === 'community') setCommunityPost(null); navigate(item.tab); }}
                    style={s.navItem}
                  >
                    {item.tab === 'community' ? (
                      <Image
                        source={require('./assets/brand/mark.png')}
                        accessibilityLabel={L('شعار BeanMora', 'BeanMora logo')}
                        resizeMode="contain"
                        style={{ height: 25, width: 25 }}
                      />
                    ) : (
                      <Icon name={item.icon} filled={selected} color={color} size={23} />
                    )}
                    <Txt
                      style={{
                        fontSize: width < 360 ? 11 : 13,
                        lineHeight: 20,
                        fontWeight: selected ? '700' : '400',
                        color,
                        textAlign: 'center',
                      }}
                    >
                      {item.label}
                    </Txt>
                  </Pressable>
                );
              })}
            </View>
          </SafeAreaView>
        ) : null}
        {emailConfirmation ? <EmailConfirmation key={emailConfirmation} url={emailConfirmation} locale={locale} close={() => { setEmailConfirmation(null); navigate('account'); }} /> : null}
        <Modal transparent visible={addMenu} animationType="fade" onRequestClose={() => setAddMenu(false)}>
          <View style={s.modalShade}>
            <Pressable accessibilityRole="button" accessibilityLabel={L('إغلاق القائمة', 'Close menu')} style={StyleSheet.absoluteFill} onPress={() => setAddMenu(false)} />
            <View testID="home-add-menu" accessibilityViewIsModal style={s.modal}>
              <Txt heading style={styles.subtitle}>{L('إضافة جديد', 'Add new')}</Txt>
              <Action title={L('إضافة بن', 'Add coffee')} onPress={() => { setAddMenu(false); openLibraryItem('addBean'); }} />
              <Action title={L('إضافة وصفة', 'Add recipe')} onPress={() => { setAddMenu(false); openLibraryItem('addRecipe'); }} />
              <Action title={L('إغلاق', 'Close')} onPress={() => setAddMenu(false)} />
            </View>
          </View>
        </Modal>
        <Modal
          visible={!!message || notifications !== null || !!callbackError}
          transparent
          animationType="fade"
          onRequestClose={() => {
            setMessage('');
            setNotifications(null);
            if (callbackError) { setCallbackError(null); navigate('account'); }
          }}
        >
          <View style={s.modalShade}>
            <View style={s.modal}>
              <Txt heading style={styles.subtitle}>
                {notifications !== null
                  ? L('التنبيهات', 'Notifications')
                  : 'BeanMora'}
              </Txt>
              <ScrollView style={{ maxHeight: 350 }}>
                {callbackError ? <Txt>{callbackFailureMessage(callbackError, locale)}</Txt> : message ? (
                  <Txt>{message}</Txt>
                ) : notifications?.length ? (
                  notifications.map((n, i) => (
                    <Txt key={i} style={{ paddingVertical: 10 }}>
                      {n}
                    </Txt>
                  ))
                ) : (
                  <Txt style={styles.muted}>
                    {L('لا توجد تنبيهات حالياً.', 'No notifications right now.')}
                  </Txt>
                )}
              </ScrollView>
              <Action
                title={L('إغلاق', 'Close')}
                onPress={() => {
                  setMessage('');
                  setNotifications(null);
                  if (callbackError) { setCallbackError(null); navigate('account'); }
                }}
                selected
              />
            </View>
          </View>
        </Modal>
      </SafeAreaView>
      </SignInRequest.Provider>
    </Language.Provider>
  );
}
export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
      <MotionProvider>
        <Shell />
      </MotionProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
const s = StyleSheet.create({
  header: {
    width: '100%',
    maxWidth: 1120,
    alignSelf: 'center',
    height: 68,
    flexGrow: 0,
    flexShrink: 0,
    paddingHorizontal: 18,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  libraryNav: {
    width: '100%',
    maxWidth: 1120,
    alignSelf: 'center',
    minHeight: 48,
    flexGrow: 0,
    flexShrink: 0,
    paddingHorizontal: 6,
    paddingTop: 2,
    paddingBottom: 8,
  },
  headerActions: {
    flexDirection: 'row',
    flexShrink: 0,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  headerBrand: { flex: 1, minWidth: 0, alignItems: 'center' },
  catalogTabs: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  nav: {
    flexShrink: 0,
    borderTopWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#F3E9DC',
  },
  navInner: {
    width: '100%',
    maxWidth: 780,
    alignSelf: 'center',
    flexDirection: 'row',
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  navItem: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 46,
  },
  modalShade: {
    flex: 1,
    backgroundColor: '#0007',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modal: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: colors.paper,
    borderRadius: 22,
    padding: 22,
    gap: 18,
  },
});

import { ContentStats, recordActivity, useContentStats } from './contentActivity';
import { SearchScopePicker, type SearchScope, type OpenSearchScope } from './SearchScopePicker';
import { ScanCoffeeButton } from './CoffeeLabelScanner';
import { HomeLiveSearch } from './HomeLiveSearch';
import { DetailColumns, detailStyles } from './DetailLayout';
import { contentLocale } from './localeText';
import { TabRail } from './TabRail';
import { SelectionMenu } from './SelectionMenu';
import { EquipmentRecommendations } from './EquipmentRecommendations';
import type { EquipmentItem } from './catalog';
import {CatalogComments} from './CatalogComments';
import { usePressMotion } from './Motion';
import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRecentSearches } from './recentSearches';
import {
  Animated,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
} from './native';
import { useLabels,
  Language,
  Txt,
  Icon,
  IconButton,
  Action,
  colors,
  styles,
  type IconName,
} from './ui';
import { catalogName, processLabel, modelLabel } from './localizedContent';
import { methods } from './copy';
import { METHODS, type Method } from './core/engine';
import type { Bundle, CoffeeItem, RecipeItem } from './data';
import { CoffeeSensory, FlavorNotes } from './SensoryProfile';
import { useCoffeeRecipes } from './useCoffeeRecipes';
import { GrinderSettings } from './GrinderSettings';
import { SourceLink } from './SourceLink';
import { useBrewStarter } from './useBrewStarter';
import { recipeQuickFacts } from './recipeQuickFacts';
import { RoasterLogo } from './RoasterLogo';
import { CoffeePhoto } from './CoffeePhoto';
export { CoffeePhoto } from './CoffeePhoto';
import { useRotatingPicks } from './useRotatingPicks';
import { BrewMethodCards } from './BrewMethods';
import { useXBloomMatches } from './useXBloomMatches';
import { HomeHeroBackground, HomeHeroBean } from './HomeHeroArtwork';
import { XBloomMatchNotice } from './XBloomMatchNotice';
import type { XBloomModel } from './xbloomMatching';

export const artwork = {
  hero: require('../assets/images/home-banner.jpg'),
  login: require('../assets/images/login-background.jpg'),
  bag: require('../assets/images/coffee-bag.jpg'),
  beans: require('../assets/images/coffee-beans.jpg'),
  cherries: require('../assets/images/coffee-cherries.jpg'),
  xbloom: require('../assets/images/xbloom.jpg'),
  grinder: require('../assets/images/grinder.jpg'),
  scale: require('../assets/images/scale.jpg'),
};
const flags: Record<string, string> = {
  Bolivia: '🇧🇴',
  Ethiopia: '🇪🇹',
  Colombia: '🇨🇴',
  Guatemala: '🇬🇹',
  Brazil: '🇧🇷',
  Kenya: '🇰🇪',
  Panama: '🇵🇦',
  'Costa Rica': '🇨🇷',
  'El Salvador': '🇸🇻',
  Yemen: '🇾🇪',
  Rwanda: '🇷🇼',
  Indonesia: '🇮🇩',
  Peru: '🇵🇪',
  Honduras: '🇭🇳',
  Ecuador: '🇪🇨',
  India: '🇮🇳',
  Uganda: '🇺🇬',
  Mexico: '🇲🇽',
};
export const originLabel = (origin: string, locale: import('./copy').Locale = 'en') =>
  [flags[origin], catalogName(origin, locale)]
    .filter(Boolean)
    .join(' ');
export function SectionTitle({
  title,
  onPress,
  action,
}: {
  title: string;
  onPress?: () => void;
  action?: string;
}) {
  const ar = useContext(Language) === 'ar';
  const L = useLabels();
  return (
    <View style={[s.sectionHeading, { flexDirection: ar ? 'row-reverse' : 'row' }]}>
      <Txt heading style={styles.subtitle}>
        {title}
      </Txt>
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action ?? (L('عرض الكل', 'View all'))}
          onPress={onPress}
          style={s.sectionLink}
        >
          <Txt style={styles.muted}>
            {action ?? (L('عرض الكل', 'View all'))}
          </Txt>
          <Icon name="arrow" size={14} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}
export function MethodPicker({
  value,
  onChange,
  allowed = METHODS,
  all = true,
}: {
  value?: Method;
  onChange: (method?: Method) => void;
  allowed?: readonly Method[];
  all?: boolean;
}) {
  const locale = useContext(Language);
  const L = useLabels();
  const items = all ? [undefined, ...allowed] : [...allowed];
  const popular = items.filter(m => !m || ['v60', 'espresso', 'xbloom', 'aeropress', 'chemex', 'french_press'].includes(m));
  const label = (m?: Method) => m ? methods[locale][m] : L('الكل', 'All');
  const rail = value && allowed.includes(value) && !popular.includes(value) ? [value, ...popular] : popular;
  return (
    <View testID="method-picker" style={{ flexDirection: locale === 'ar' ? 'row-reverse' : 'row', alignItems: 'center' }}>
      <View style={{ flex: 1, minWidth: 0 }}><TabRail compact value={value ?? 'all'} items={rail.map(m => ({ id: m ?? 'all', label: label(m) }))}
        onChange={id => onChange(id === 'all' ? undefined : id as Method)} />
      </View>
      {items.length > popular.length ? (
        <View style={{ borderBottomWidth: 1, borderColor: colors.line }}>
          <SelectionMenu compact iconOnly label={L('كل طرق التحضير', 'All methods')}
            value={value ?? 'all'} items={items.map(m => ({ id: m ?? 'all', name: label(m) }))}
            onChange={id => onChange(id === 'all' ? undefined : id as Method)} />
        </View>
      ) : null}
    </View>
  );
}

/** Whether the roaster sells this coffee for espresso, filter, or both. */
export function CoffeeUse({ methods }: { methods: readonly string[] }) {
  const ar = useContext(Language) === 'ar';
  const L = useLabels();
  const espresso = methods.includes('espresso');
  const filter = methods.includes('v60') || methods.includes('xbloom');
  if (!espresso && !filter) return null;
  const tag = (icon: 'espresso' | 'v60', label: string) => <View key={icon} style={{ flexDirection: ar ? 'row-reverse' : 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: colors.chip }}>
    <Icon name={icon} size={14} color={colors.teal} />
    <Txt style={{ fontSize: 11, lineHeight: 16, color: colors.teal, fontWeight: '700' }}>{label}</Txt>
  </View>;
  return <View testID="coffee-use" style={{ flexDirection: ar ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: 6 }}>
    {espresso ? tag('espresso', L('إسبريسو', 'Espresso')) : null}
    {filter ? tag('v60', L('فلتر', 'Filter')) : null}
  </View>;
}

export function CoffeeCard({
  item,
  width,
  saved,
  open,
  save,
}: {
  item: CoffeeItem;
  width: number;
  saved: boolean;
  open: () => void;
  save: () => void;
}) {
  const locale = useContext(Language);
  const ar = locale === 'ar';
  const L = useLabels();
  const motion = usePressMotion();
  const hasPhoto = Boolean(item.imageUrl || item.images.length);
  return (
    <Animated.View style={[s.coffeeCard, { width }, motion.style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={item.name}
        onPress={open}
        onPressIn={motion.pressIn}
        onPressOut={motion.pressOut}
        style={{ flex: 1 }}
      >
        <View
          style={{
            height: hasPhoto
              ? Math.max(120, Math.min(185, width * 0.8))
              : 86,
            overflow: 'hidden',
            borderRadius: 13,
          }}
        >
          <CoffeePhoto
            uri={item.imageUrl}
            uris={item.images}
            kind={item.imageKind}
            fallback={item.logoUrl ? (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                <RoasterLogo uri={item.logoUrl} name={item.roaster ?? ''} size={54} />
              </View>
            ) : undefined}
          />
        </View>
        <View style={s.coffeeCopy}>
          <View style={{ flexDirection: ar ? 'row-reverse' : 'row', alignItems: 'center', gap: 6 }}>
            {hasPhoto ? <RoasterLogo uri={item.logoUrl} name={item.roaster ?? ''} size={22} /> : null}
            <Txt numberOfLines={1} style={[s.coffeeFlavors, { flex: 1 }]}>
              {item.roaster}
            </Txt>
          </View>
          <Txt numberOfLines={2} style={s.coffeeName}>
            {item.name}
          </Txt>
          <CoffeeUse methods={item.methods} />
          <FlavorNotes notes={item.flavors} compact max={2} />
        </View>
      </Pressable>
      <View style={s.coffeeFooter}>
        <Txt
          numberOfLines={1}
          style={{
            fontSize: 11,
            lineHeight: 18,
            flex: 1,
            fontFamily: undefined,
            writingDirection: 'ltr',
            textAlign: 'left',
          }}
        >
          {originLabel(item.origin, locale) || item.roaster}
        </Txt>
        <IconButton
          name="heart"
          label={
            (saved
              ? L('إزالة من المفضلة: ', 'Unsave: ')
              : L('حفظ في المفضلة: ', 'Save: ')) + item.name
          }
          onPress={save}
          selected={saved}
          size={20}
        />
      </View>
    </Animated.View>
  );
}
export function Home({
  intro,
  data,
  coffees,
  openMethod,
  openCoffee,
  browse,
  brew,
  bags,
  tools,
  openTool,
  saved,
  save,
  refresh,
  refreshing,
  openSection,
  search,
  add,
  openRecipe,
}: {
  intro?: ReactNode;
  data: Bundle | null;
  coffees: CoffeeItem[];
  openMethod: (method: Method) => void;
  openCoffee: (item: CoffeeItem) => void;
  browse: () => void;
  brew: () => void;
  bags: () => void;
  tools: (category: string) => void;
  openTool: (item: EquipmentItem) => void;
  saved: string[];
  save: (item: CoffeeItem) => void;
  refresh: () => void;
  refreshing: boolean;
  openSection: (id: string) => void;
  search: OpenSearchScope;
  add: () => void;
  openRecipe?: (item: RecipeItem) => void;
}) {
  const locale = useContext(Language);
  const ar = locale === 'ar';
  const L = useLabels();
  const { width } = useWindowDimensions();
  const [pulling, setPulling] = useState(false);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>('search');
  const recent = useRecentSearches();
  const [searchFocused, setSearchFocused] = useState(false);
  const runSearch = (text: string) => { if (text) recent.add(text); search(scope, text); };
  const typed = query.trim().toLocaleLowerCase();
  const recentShown = recent.items.filter(item => !typed || (item.toLocaleLowerCase().includes(typed) && item.toLocaleLowerCase() !== typed));
  const searchLabel = {
    search: L('ابحث عن بن، وصفة، أو محمصة', 'Search coffees, recipes or roasters'),
    beans: L('ابحث عن البن والإيحاءات', 'Search coffee & tasting notes'),
    roasters: L('ابحث عن محمصة', 'Find a roaster'),
    recipes: L('ابحث عن وصفة', 'Find a recipe'),
  }[scope];
  const row = { flexDirection: ar ? 'row-reverse' as const : 'row' as const };
  const categories: { id: string; title: string; label: string; icon: IconName }[] = [
    { id: 'beans', title: L('البن', 'Coffee'), label: L('البن والإيحاءات', 'Coffee & taste'), icon: 'bean' },
    { id: 'recipes', title: L('الوصفات', 'Recipes'), label: L('مكتبة الوصفات', 'Recipe library'), icon: 'espresso' },
    { id: 'equipment', title: L('الأدوات', 'Tools'), label: L('أدوات القهوة', 'Equipment'), icon: 'gear' },
    { id: 'roasters', title: L('المحامص', 'Roasters'), label: L('المحامص', 'Roasteries'), icon: 'roaster' },
  ];
  const library: { id: string; title: string; label: string; icon: IconName }[] = [
    { id: 'favorites', title: L('بن محفوظ', 'Saved coffee'), label: L('البن المحفوظ', 'Saved coffees'), icon: 'bean' },
    { id: 'savedRecipes', title: L('وصفات محفوظة', 'Saved recipes'), label: L('وصفاتي المحفوظة', 'Saved recipes'), icon: 'heart' },
    { id: 'myRecipes', title: L('وصفاتي', 'My recipes'), label: L('وصفاتي المضافة', 'My recipes'), icon: 'edit' },
    { id: 'myEquipment', title: L('معداتـي', 'My equipment'), label: L('معداتـي', 'My equipment'), icon: 'gear' },
  ];
  useEffect(() => {
    if (!refreshing) setPulling(false);
  }, [refreshing]);
  const available = Math.min(width, 1120) - 36;
  // Preserve readable cards on portrait tablets instead of squeezing four in.
  const cols = available >= 1000 ? 4 : available >= 720 ? 3 : 2;
  const cardWidth = (available - (cols - 1) * 12) / cols;
  const pickPool = useMemo(() => {
    const withPhotos = coffees.filter(item => item.imageUrl);
    return withPhotos.length ? withPhotos : coffees;
  }, [coffees]);
  const catalogCoffees = data?.coffees;
  const totals = useMemo(() => {
    if (!catalogCoffees) return null;
    const beans = new Set<string>();
    const origins = new Set<string>();
    for (const coffee of catalogCoffees) {
      beans.add(coffee.beanId ?? coffee.kind + coffee.id);
      if (coffee.origin) origins.add(coffee.origin);
    }
    return { beans: beans.size, origins: origins.size };
  }, [catalogCoffees]);
  const rotation = useRotatingPicks(pickPool.length, 4);
  const picks = Array.from({ length: Math.min(4, pickPool.length) }, (_, i) => pickPool[(rotation.offset + i) % pickPool.length]);
  const stats: {
    icon: IconName;
    value: number | string;
    title: string;
    note: string;
  }[] = [
    {
      icon: 'bean',
      value: totals?.beans ?? '—',
      title: L('نوع بن', 'Coffees'),
      note: L('من مختلف أنحاء العالم', 'From around the world'),
    },
    {
      icon: 'espresso',
      value: data?.recipeTotal ?? '—',
      title: L('وصفة', 'Recipes'),
      note: L('وصفات متنوعة بعناية', 'Explore your next cup'),
    },
    {
      icon: 'xbloom',
      value: METHODS.length,
      title: L('طريقة تحضير', 'Brew methods'),
      note: L('من إسبريسو إلى كولد برو', 'From espresso to cold brew'),
    },
    {
      icon: 'globe',
      value: totals?.origins ?? '—',
      title: L('دولة', 'Origins'),
      note: L('حبوب من مختلف المزارع', 'Discover coffee origins'),
    },
  ];
  const journey: {
    icon: IconName;
    title: string;
    note: string;
    press: () => void;
    accent?: boolean;
  }[] = [
    {
      icon: 'play',
      title: L('حضّر قهوتي', 'Brew my coffee'),
      note: L('اختر البن والطريقة وابدأ التحضير', 'Pick your coffee and start brewing'),
      press: brew,
      accent: true,
    },
    {
      icon: 'bean',
      title: L('أكياسي', 'My bags'),
      note: L('ارجع للبن المحفوظ وإعداداتك', 'Your saved coffees and settings'),
      press: bags,
    },
  ];
  return (
    <ScrollView
      testID="home-scroll"
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing && pulling}
          onRefresh={() => {
            setPulling(true);
            refresh();
          }}
          tintColor={colors.brown}
        />
      }
      style={{ flex: 1, minHeight: 0 }}
      contentContainerStyle={s.homeContent}
    >
      {intro}
      <View style={s.page}>
        <View style={[s.homeSearch, row]}>
          <IconButton name="search" label={L('ابحث الآن', 'Search now')} onPress={() => runSearch(query.trim())} />
          <TextInput testID="home-search-input" accessibilityLabel={searchLabel}
            placeholder={searchLabel} maxLength={160}
            placeholderTextColor={colors.muted} value={query} onChangeText={setQuery} returnKeyType="search"
            onSubmitEditing={() => runSearch(query.trim())}
            onFocus={() => setSearchFocused(true)} onBlur={() => setTimeout(() => setSearchFocused(false), 200)}
            style={{ flex: 1, minWidth: 0, minHeight: 48, color: colors.ink, fontSize: 14, textAlign: ar ? 'right' : 'left', fontFamily: ar ? 'IBMPlexSansArabic-Regular' : undefined }} />
          {openRecipe ? <ScanCoffeeButton icon openRecipe={openRecipe} coffees={coffees} /> : null}
        </View>
        {searchFocused && recentShown.length ? (
          <View testID="recent-searches" style={[s.recentBox]}>
            <View style={[row, { justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4 }]}>
              <Txt style={{ color: colors.muted, fontSize: 13 }}>{L('عمليات البحث الأخيرة', 'Recent searches')}</Txt>
              <Pressable accessibilityRole="button" accessibilityLabel={L('مسح الكل', 'Clear all')} onPress={recent.clear} hitSlop={8}>
                <Txt style={{ color: colors.teal, fontSize: 13, fontWeight: '700' }}>{L('مسح الكل', 'Clear all')}</Txt>
              </Pressable>
            </View>
            {recentShown.map(item => (
              <View key={item} style={[row, { alignItems: 'center', gap: 8 }]}>
                <Pressable accessibilityRole="button" accessibilityLabel={item} onPress={() => { setQuery(item); runSearch(item); }}
                  style={[row, { flex: 1, minWidth: 0, alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 4 }]}>
                  <Icon name="clock" color={colors.muted} size={18} />
                  <Txt numberOfLines={1} style={{ flex: 1, minWidth: 0, fontSize: 15, textAlign: ar ? 'right' : 'left' }}>{item}</Txt>
                </Pressable>
                <IconButton name="close" size={18} color={colors.muted} label={L(`حذف «${item}» من البحث الأخير`, `Remove “${item}” from recent searches`)} onPress={() => recent.remove(item)} />
              </View>
            ))}
          </View>
        ) : null}
        {openRecipe ? <HomeLiveSearch query={query} scope={scope} recipes={data?.recipes ?? []} coffees={coffees}
          openRecipe={item => { recent.add(query.trim()); openRecipe(item); }} openCoffee={item => { recent.add(query.trim()); openCoffee(item); }}
          openRoaster={name => { recent.add(name); search('roasters', name); }} showAll={() => runSearch(query.trim())} /> : null}
        <SearchScopePicker value={scope} onChange={setScope} />
        <View
          testID="home-hero"
          style={[s.hero, row]}
        >
          <HomeHeroBackground rtl={ar} />
          <View style={[s.heroCopy, { alignItems: ar ? 'flex-end' : 'flex-start' }]}>
            <Txt
              heading
              style={[
                s.heroTitle,
                {
                  fontSize: width < 500 ? 21 : 30,
                  lineHeight: width < 500 ? 33 : 44,
                  textAlign: ar ? 'right' : 'left',
                },
              ]}
            >
              {L('اكتشف عالم القهوة.', 'Discover the world of coffee.')}
            </Txt>
            <Txt style={[s.heroDescription, { textAlign: ar ? 'right' : 'left' }]}>
              {L('من الحبوب إلى الكوب، تجربة أفضل كل يوم.', 'From bean to cup, a better experience every day.')}
            </Txt>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={L('استكشف الآن', 'Explore now')}
              onPress={browse}
              style={s.heroButton}
            >
              <Txt
                style={{
                  color: '#2B1D14',
                  fontSize: 14,
                  fontWeight: '700',
                  flexShrink: 1,
                  textAlign: 'center',
                }}
              >
                {L('استكشف الآن', 'Explore now')}
              </Txt>
              <Icon name="arrow" color={colors.brown} size={17} />
            </Pressable>
          </View>
          <HomeHeroBean />
        </View>
        <View testID="library-navigation" style={{ gap: 14 }}>
          <Txt heading style={s.journeyTitle}>{L('تصفّح', 'Browse')}</Txt>
          <View testID="home-categories" style={[row, { gap: 12 }]}>
            {categories.map(item => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.label}
              onPress={() => {
                if (item.id === 'beans' || item.id === 'recipes' || item.id === 'roasters') search(item.id, query.trim());
                else openSection(item.id);
              }} style={{ flex: 1, minWidth: 0, alignItems: 'center', gap: 8 }}>
              <View style={s.categoryIcon}><Icon name={item.icon} color={colors.copper} size={25} /></View>
              <Txt style={{ fontSize: 13, textAlign: 'center' }}>{item.title}</Txt>
            </Pressable>)}
          </View>
          <View style={[row, { gap: 8 }]}>
            {[
              { id: 'capsules', title: L('الكبسولات', 'Capsules'), label: L('الكبسولات', 'Capsules'), icon: 'capsule' as const },
              { id: 'roastLab', title: L('التحميص', 'Roast Lab'), label: L('مختبر التحميص', 'Roast Lab'), icon: 'roaster' as const },
            ].map(item => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.label} onPress={() => openSection(item.id)} style={[s.homeChip, row, { flex: 1, borderRadius: 18, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.paper, padding: 14, gap: 10, alignItems: 'center' }]}>
              <Icon name={item.icon} size={28} color={colors.teal} />
              <Txt style={{ fontSize: 14, fontWeight: '700', flex: 1 }}>{item.title}</Txt>
              <Icon name="arrow" size={16} color={colors.teal} />
            </Pressable>)}
          </View>
        </View>
        <Pressable testID="home-expert" accessibilityRole="button" accessibilityLabel={L('خبير القهوة', 'Coffee expert')}
          onPress={() => openSection('assistant')} style={[s.expert, row]}>
          <View style={s.expertIcon}><Icon name="star" size={24} color="#FFF" /></View>
          <View style={{ flex: 1, gap: 4 }}>
            <Txt style={{ color: '#FFF', fontSize: 17, fontWeight: '700' }}>{L('خبير القهوة', 'Coffee expert')}</Txt>
            <Txt style={{ color: '#FFFFFF', fontSize: 12, lineHeight: 21 }}>{L('اسأله عن الطحنة، النسبة، أو الطعم', 'Ask about grind, ratio or taste')}</Txt>
          </View>
          <Icon name="arrow" color="#FFF" size={19} />
        </Pressable>
        <View style={s.stats}>
          {stats.map((stat) => (
            <View
              key={stat.icon}
              style={[s.stat, width < 500 && { paddingHorizontal: 6 }]}
            >
              <View style={{ flex: 1 }}>
                <Txt style={s.statNumber}>{stat.value}</Txt>
                <Txt numberOfLines={2} style={s.statTitle}>
                  {stat.title}
                </Txt>
              </View>
            </View>
          ))}
        </View>
        <View style={s.journeyWrap}>
          <View style={s.journeyHeader}>
            <View style={{ flex: 1 }}>
              <Txt heading style={s.journeyTitle}>
                {L('رحلتك مع القهوة', 'Your coffee journey')}
              </Txt>
              <Txt style={s.journeyIntro}>
                {L('ابدأ من البن الذي عندك، ثم ارجع لأفضل نتيجة وصلت لها.', 'Start with the coffee you have, then return to your best result.')}
              </Txt>
            </View>
          </View>
          <View style={[s.journeyGrid, row]}>
            {journey.map((item) => (
              <Pressable
                key={item.title}
                accessibilityRole="button"
                accessibilityLabel={item.title + ' — ' + item.note}
                onPress={item.press}
                style={[
                  s.journeyCard,
                  { alignItems: ar ? 'flex-end' : 'flex-start' },
                  item.accent && s.journeyCardAccent,
                ]}
              >
                <View
                  style={[
                    s.journeyIcon,
                    item.accent && { backgroundColor: '#FFFFFF24' },
                  ]}
                >
                  <Icon
                    name={item.icon}
                    size={23}
                    color={item.accent ? '#FFF' : colors.copper}
                    filled={item.icon === 'star'}
                  />
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <Txt
                    style={[
                      s.journeyCardTitle,
                      item.accent && { color: '#FFF' },
                    ]}
                  >
                    {item.title}
                  </Txt>
                  <Txt
                    style={[
                      s.journeyCardNote,
                      item.accent && { color: '#F8EEE5' },
                    ]}
                  >
                    {item.note}
                  </Txt>
                </View>
                <Icon
                  name="arrow"
                  size={18}
                  color={item.accent ? '#FFF' : colors.teal}
                />
              </Pressable>
            ))}
          </View>
        </View>
        <View style={{ gap: 12 }}>
          <View style={[row, { alignItems: 'center', justifyContent: 'space-between' }]}>
            <Txt heading style={s.journeyTitle}>{L('مكتبتي', 'My library')}</Txt>
            <Pressable accessibilityRole="button" accessibilityLabel={L('إضافة جديد', 'Add new')} onPress={add}
              style={{ minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' }}>
              <Txt style={{ color: colors.teal, fontSize: 13, fontWeight: '700' }}>{L('إضافة جديد +', 'Add new +')}</Txt>
            </Pressable>
          </View>
          <View testID="home-library" style={s.homeLibrary}>
            {library.map((item, index) => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.label}
              onPress={() => openSection(item.id)} style={[s.libraryRow, row, index > 0 && { borderTopWidth: 1, borderColor: colors.line }]}>
              <View style={s.libraryIcon}><Icon name={item.icon} color={colors.copper} size={21} /></View>
              <Txt style={{ flex: 1, fontSize: 15 }}>{item.title}</Txt>
              <Icon name="arrow" color={colors.muted} size={17} />
            </Pressable>)}
          </View>
        </View>
        <View style={s.section}>
          <SectionTitle
            title={L('اختر طريقة التحضير', 'Choose your brew method')}
            onPress={() => openSection('methods')}
          />
          <BrewMethodCards compact choose={openMethod} />
        </View>
        <View style={s.section}>
          <SectionTitle
            title={L('مختارات البن', 'Coffee picks')}
            onPress={browse}
          />
          {refreshing && !data ? (
            <View style={s.grid}>
              {Array.from({ length: cols }, (_, i) => (
                <View key={i} style={[s.skeleton, { width: cardWidth }]}>
                  <View style={s.skeletonPhoto} />
                  <View style={s.skeletonText} />
                </View>
              ))}
            </View>
          ) : coffees.length ? (
            <Animated.View testID="home-coffee-picks" onTouchStart={rotation.hold} onTouchEnd={rotation.release} onTouchCancel={rotation.release} style={[s.grid, rotation.style]}>
              {picks.map((c) => (
                <CoffeeCard
                  key={c.kind + c.id}
                  item={c}
                  width={cardWidth}
                  saved={saved.includes(c.beanId ?? c.id)}
                  open={() => openCoffee(c)}
                  save={() => save(c)}
                />
              ))}
            </Animated.View>
          ) : (
            <Txt style={styles.muted}>
              {L('لا توجد حبوب مطابقة لطريقة التحضير.', 'No coffees match this brew method.')}
            </Txt>
          )}
        </View>
        <View style={s.section}>
          <SectionTitle
            title={L('أدوات وتوصيات', 'Tools and recommendations')}
            onPress={() => tools('all')}
          />
          <EquipmentRecommendations open={openTool} browse={() => tools('all')} />
        </View>
        {data?.warnings ? (
          <Txt style={styles.warning}>
            {L('تعذّر تحميل بعض البيانات. اسحب لتحديثها.', 'Some data could not be loaded. Pull to refresh.')}
          </Txt>
        ) : null}
      </View>
    </ScrollView>
  );
}
export function CoffeeDetail({
  item,
  recipes,
  openRecipe,
  addToBags,
  browseRecipes,
  userId = null,
}: {
  item: CoffeeItem;
  recipes: RecipeItem[];
  openRecipe: (r: RecipeItem) => void;
  addToBags?: (item: CoffeeItem) => void;
  browseRecipes?: (method: Method) => void;
  userId?: string | null;
}) {
  const locale = useContext(Language);
  const ar = locale === 'ar';
  const L = useLabels();
  const { width } = useWindowDimensions();
  const linked = useCoffeeRecipes(item, recipes, contentLocale(locale));
  const related = linked.recipes;
  const allowed = METHODS.filter(
    (m) => item.methods.includes(m) || related.some((r) => r.method === m),
  );
  if (!allowed.length) allowed.push('v60');
  const [method, setMethod] = useState<Method>(
    allowed.includes('xbloom') ? 'xbloom' : (allowed[0] ?? 'v60'),
  );
  const methodChosen = useRef(false);
  const [photo, setPhoto] = useState(0);
  const [xbloomModel, setXBloomModel] = useState<XBloomModel>('all');
  const xbloom = useXBloomMatches(item, method === 'xbloom', xbloomModel, contentLocale(locale));
  const xbloomRecipe = xbloom.items[0];
  const exactRecipe = method === 'xbloom'
    ? xbloomRecipe?.coffeeMatch?.match_kind === 'exact' ? xbloomRecipe : undefined
    : related.find((r) => r.method === method);
  const similarRecipe = xbloomRecipe?.coffeeMatch?.match_kind === 'similar' ? xbloomRecipe : undefined;
  const starter = useBrewStarter(method, !linked.busy && !exactRecipe, contentLocale(locale));
  const recipe = exactRecipe ?? (method === 'xbloom' ? similarRecipe : starter.recipe);
  const recipeBusy = method === 'xbloom' ? xbloom.busy : linked.busy || starter.busy;
  const methodKey = allowed.join('|');
  useEffect(() => setPhoto(0), [item.kind, item.id]);
  useEffect(() => {
    const available = methodKey.split('|').filter(Boolean) as Method[];
    if (available.length && !available.includes(method))
      setMethod(available.includes('xbloom') ? 'xbloom' : available[0]);
  }, [methodKey, method]);
  useEffect(() => {
    if (
      !methodChosen.current &&
      (method !== 'xbloom' || !item.methods.includes('xbloom')) &&
      !linked.busy &&
      related.length &&
      !related.some((r) => r.method === method)
    ) {
      setMethod(
        related.find((r) => r.method === 'xbloom')?.method ?? related[0].method,
      );
    }
  }, [linked.busy, related, method, item.methods]);
  const detailFacts = item.details ? [
    [L('المنطقة', 'Region'), item.details.region], [L('المزرعة', 'Farm'), item.details.farm],
    [L('الارتفاع', 'Altitude'), item.details.altitude ? item.details.altitude + L(' متر', ' m') : null],
    [L('وزن الكيس', 'Bag weight'), item.details.weight ? item.details.weight + ' g' : null],
    [L('تاريخ التحميص', 'Roast date'), item.details.roastDate],
  ].filter(([, value]) => value) : [];
  const numbers = recipe ? recipeQuickFacts(recipe, ar) : [];
  const activityId = item.kind === 'product' ? item.id : item.beanId ?? item.id;
  useEffect(() => { recordActivity(item.kind, activityId, 'view'); }, [item.kind, activityId]);
  const coffeeStats = useContentStats(item.kind, [activityId])[activityId];
  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      testID="coffee-detail-scroll"
      contentContainerStyle={detailStyles.page}
    >
      <View testID="coffee-detail-hero" style={[detailStyles.hero, { flexDirection: ar ? 'row-reverse' : 'row' }]}>
        <View testID="coffee-detail-photo" style={[detailStyles.photo, { height: width >= 600 ? 190 : 160 }]}>
          <CoffeePhoto uri={item.images[photo]} uris={item.images} kind={item.imageKind} detail />
          {item.images.length > 1 ? <View style={s.galleryDots}>
            {item.images.map((_, i) => <Pressable key={i} accessibilityRole="button"
              accessibilityLabel={L('صورة ', 'Photo ') + (i + 1)} onPress={() => setPhoto(i)}
              style={[s.dot, { backgroundColor: i === photo ? colors.teal : '#C8BBB0' }]} />)}
          </View> : null}
          {item.images.length ? <Txt style={[s.photoCount, { right: 6, bottom: 6, paddingHorizontal: 6, fontSize: 12 }]}>{photo + 1}/{item.images.length}</Txt> : null}
        </View>
        <View testID="coffee-detail-summary" style={detailStyles.copy}>
          {item.origin ? <Txt style={[styles.muted, { fontSize: 12, fontFamily: undefined }]}>{originLabel(item.origin, locale)}</Txt> : null}
          <Txt heading style={detailStyles.title}>{item.name}</Txt>
          <Txt style={[styles.muted, detailStyles.text]}>{[item.roaster, processLabel(item.process, locale)].filter(Boolean).join(' – ')}</Txt>
          <CoffeeUse methods={item.methods} />
          <ContentStats stats={coffeeStats} compact />
          {item.variety ? <Txt style={[styles.metaText, { lineHeight: 20 }]}>{L('السلالة: ', 'Variety: ')}{catalogName(item.variety, locale)}</Txt> : null}
        </View>
      </View>
      {item.images.length > 0 && item.imageSourceUrl && item.imageSourceUrl !== item.sourceUrl && item.imageSourceUrl !== item.roasterSite ? (
        <SourceLink compact title={L('مصدر صورة البن', 'Coffee photo source')} url={item.imageSourceUrl} />
      ) : null}
      <DetailColumns testID="coffee-detail-information">
        <CoffeeSensory compact notes={item.flavors} sensory={item.sensory} roast={item.roast} sourceUrl={item.sourceUrl} />
        {item.description || detailFacts.length ? <View style={[styles.card, detailStyles.card]}>
          {item.description ? <Txt style={detailStyles.text}>{item.description}</Txt> : null}
          {detailFacts.length ? <View testID="coffee-detail-facts" style={{ flexDirection: ar ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: 8 }}>
            {detailFacts.map(([label, value]) =>
              <View key={label} style={{ flexBasis: '47%', flexGrow: 1, minWidth: 0, gap: 2 }}>
                <Txt style={{ fontSize: 12, color: colors.muted }}>{label}</Txt>
                <Txt style={detailStyles.text}>{value}</Txt>
              </View>)}
          </View> : null}
        </View> : null}
      </DetailColumns>
      {addToBags ? <Pressable accessibilityRole="button" accessibilityLabel={L('أضف إلى أكياسي', 'Add to My Bags')}
        onPress={() => addToBags(item)} style={[s.inventoryButton, { minHeight: 44 }]}>
        <Icon name="plus" size={18} color={colors.teal} />
        <Txt style={s.inventoryButtonText}>{L('أضف إلى أكياسي', 'Add to My Bags')}</Txt>
        <Icon name="arrow" size={17} color={colors.teal} />
      </Pressable> : null}
      <View style={s.section}>
        <SectionTitle
          title={L('اختر طريقة التحضير', 'Choose your brew method')}
        />
        <MethodPicker
          value={method}
          onChange={(m) => {
            if (m) {
              methodChosen.current = true;
              setMethod(m);
            }
          }}
          allowed={allowed}
          all={false}
        />
        {method === 'xbloom' ? <SelectionMenu label={L('جهاز xBloom','xBloom device','xBloomの機種')}
          value={xbloomModel} onChange={value=>setXBloomModel(value as XBloomModel)}
          items={(['all','Studio','Original'] as const).map(id=>({id,name:id==='all'
            ? L('كل أجهزة xBloom','All xBloom devices','すべてのxBloom機種') : modelLabel(id,locale)}))} /> : null}
        {recipeBusy ? (
          <View accessibilityLiveRegion="polite">
            <Txt style={styles.muted}>
              {L('جاري تحميل وصفات التحضير…', 'Loading brew recipes…')}
            </Txt>
          </View>
        ) : null}
      </View>
      {recipe ? (
        <>
          <XBloomMatchNotice recipe={recipe}/>
          <View style={s.infoSection}>
            <Txt heading style={s.infoHeading}>
              {exactRecipe
                ? L('مقادير الوصفة المختارة', 'Selected recipe')
                : similarRecipe
                  ? L('مقادير الوصفة الأقرب', 'Closest recipe settings','近いレシピの設定')
                : L('وصفة بداية عامة', 'General starting recipe')}
            </Txt>
            <View style={s.brewStats}>
              {numbers.map((n) => (
                <View key={n.key} style={[s.brewStat, { width: width >= 600 ? '25%' : '50%', padding: 10 }]}>
                  <View
                    style={{
                      flexDirection: 'row',
                      gap: 7,
                      alignItems: 'flex-start',
                      width: '100%',
                    }}
                  >
                    <Icon name={n.icon} size={21} />
                    <Txt
                      style={{
                        fontFamily: undefined,
                        fontWeight: '700',
                        fontSize: 14,
                        lineHeight: 21,
                        flex: 1,
                        writingDirection: /^\d/.test(n.value)
                          ? 'ltr'
                          : undefined,
                      }}
                    >
                      {n.value}
                    </Txt>
                  </View>
                  <Txt style={{ fontSize: 11, color: colors.muted }}>
                    {n.label}
                  </Txt>
                </View>
              ))}
            </View>
          </View>
          {!exactRecipe && !similarRecipe ? (
            <View testID="coffee-general-recipe">
              <Txt style={styles.muted}>
                {L('دليل عام من ' +
                    (recipe.author || recipe.sources[0]?.name || 'المصدر') +
                    ' يصلح كنقطة بداية مع أنواع بن مختلفة. عدّل الاستخلاص حسب طعم كوبك.', 'A general guide from ' +
                    (recipe.author ||
                      recipe.sources[0]?.name ||
                      'the publisher') +
                    ' for starting with different coffees. Adjust extraction to your taste.')}
              </Txt>
            </View>
          ) : null}
          <DetailColumns testID="coffee-recipe-actions">
          <Pressable
            accessibilityRole="button"
            onPress={() => openRecipe(recipe)}
            style={[s.brewButton, { flexGrow: 1 }]}
          >
            <Icon name="play" color="#FFF" size={18} />
            <Txt style={{ color: '#FFF', fontWeight: '700', fontSize: 16 }}>
              {(L('ابدأ التحضير مع ', 'Start brewing with ')) +
                methods[locale][method]}
            </Txt>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={recipe.title}
            onPress={() => openRecipe(recipe)}
            style={s.recommended}
          >
            <View style={s.statIcon}>
              <Icon name={method} />
            </View>
            <View style={{ flex: 1 }}>
              <Txt style={{ fontWeight: '700' }}>
                {exactRecipe
                  ? L('وصفة ' + methods[locale][method] + ' لهذا البن', methods[locale][method] + ' recipe for this coffee')
                  : similarRecipe
                    ? L('الوصفة الأقرب لبنك','Closest recipe for your coffee','このコーヒーに近いレシピ')
                  : L('دليل التحضير العام', 'General brewing guide')}
              </Txt>
              <Txt numberOfLines={2} style={styles.muted}>
                {recipe.title}
              </Txt>
            </View>
            <Icon name="arrow" size={20} />
          </Pressable>
          </DetailColumns>
        </>
      ) : !recipeBusy ? (
        <View
          testID="coffee-browse-recipes"
          style={[
            styles.card,
            { gap: 12, backgroundColor: '#EFF7F5', borderColor: '#BFD9D7' },
          ]}
        >
          <Txt heading style={styles.subtitle}>
            {L('اختَر وصفة لكوبك', 'Choose a recipe for your cup')}
          </Txt>
          <Txt style={styles.muted}>
            {linked.error || starter.error || xbloom.error
              ? L('تعذّر تحميل الوصفات. يمكنك إعادة المحاولة أو استكشاف المكتبة.', 'Recipes could not be loaded. Retry or explore the library.')
              : method === 'xbloom'
                ? L('لا توجد وصفة خاصة أو معلومات كافية لترشيح وصفة مشابهة لهذا البن.','No exact recipe or enough published information to suggest a similar recipe for this coffee.','専用レシピまたは類似レシピを提案するための公開情報がありません。')
              : L('استكشف إعدادات ' +
                  methods[locale][method] +
                  ' واختَر وصفة تناسب البن وطعم كوبك.', 'Explore ' +
                  methods[locale][method] +
                  ' settings and choose a recipe for your coffee and taste.')}
          </Txt>
          {browseRecipes ? (
            <Action
              title={
                (L('استكشف وصفات ', 'Explore ')) +
                methods[locale][method] +
                (L('', ' recipes'))
              }
              onPress={() => browseRecipes(method)}
              selected
            />
          ) : null}
          {starter.error ? (
            <Action
              title={L('إعادة المحاولة', 'Try again')}
              onPress={starter.retry}
            />
          ) : null}
          {xbloom.error ? <Action title={L('إعادة المحاولة','Try again')} onPress={xbloom.retry}/> : null}
        </View>
      ) : null}
      <DetailColumns testID="coffee-related-recipes">
      {method === 'xbloom' ? xbloom.items.slice(1).map(r=><Pressable key={r.id}
        accessibilityRole="button" accessibilityLabel={r.title} onPress={()=>openRecipe(r)} style={s.recommended}>
        <Icon name="xbloom" color={colors.teal}/><View style={{flex:1,gap:3}}>
          <Txt style={{fontWeight:'700'}}>{r.title}</Txt>
          <Txt style={styles.muted}>{r.coffeeMatch?.device_model ?? 'xBloom'} · {r.coffeeMatch?.match_kind==='exact'
            ? L('وصفة لهذا البن','Recipe for this coffee','このコーヒーのレシピ')
            : L('وصفة مشابهة أخرى','Another similar recipe','別の類似レシピ')}</Txt>
        </View><Icon name="arrow" size={18}/></Pressable>) : null}
      {related
        .filter((r) => method !== 'xbloom' && r.method === method && r.id !== recipe?.id)
        .map((r) => (
          <Pressable
            key={r.id}
            accessibilityRole="button"
            accessibilityLabel={r.title}
            onPress={() => openRecipe(r)}
            style={s.recommended}
          >
            <Icon name={r.method} color={colors.teal} />
            <View style={{ flex: 1 }}>
              <Txt style={{ fontWeight: '700' }}>{r.title}</Txt>
              <Txt style={styles.muted}>{r.author ?? item.roaster}</Txt>
            </View>
            <Icon name="arrow" size={18} />
          </Pressable>
        ))}
      </DetailColumns>
      <GrinderSettings coffee={item} recipes={related} method={method} xbloomModel={xbloomModel} userId={userId} />
      {linked.error ? (
        <View testID="coffee-recipes-error" style={styles.card}>
          <Txt style={styles.warning}>
            {L('تعذّر تحميل بقية وصفات هذا البن.', 'Could not load the remaining recipes for this coffee.')}
          </Txt>
          <Action
            title={L('إعادة المحاولة', 'Try again')}
            onPress={linked.retry}
            disabled={linked.busy}
          />
        </View>
      ) : linked.more ? (
        <Action
          title={
            L('عرض المزيد من وصفات هذا البن', 'More recipes for this coffee')
          }
          onPress={linked.loadMore}
          disabled={linked.busy}
        />
      ) : null}
      {item.roasterSite ? (
        <View testID="coffee-detail-sources">
          <SourceLink compact title={L('موقع المحمصة', 'Roaster website')} url={item.roasterSite} />
        </View>
      ) : null}
      <CatalogComments key={item.kind+item.id} kind={item.kind==='product'?'product':'bean'} id={item.id}/>
    </ScrollView>
  );
}
const s = StyleSheet.create({
  homeContent: { paddingTop: 4 },
  page: {
    width: '100%',
    maxWidth: 1120,
    alignSelf: 'center',
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 24,
    gap: 18,
  },
  homeSearch: { alignItems: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: 18, backgroundColor: colors.paper, paddingHorizontal: 10 },
  recentBox: { borderWidth: 1, borderColor: colors.line, borderRadius: 18, backgroundColor: colors.paper, paddingVertical: 10, paddingHorizontal: 12, gap: 2 },
  categoryIcon: { width: '100%', maxWidth: 76, height: 66, borderRadius: 20, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  homeChip: { minHeight: 44, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: colors.chip, borderRadius: 22 },
  expert: { backgroundColor: colors.teal, borderRadius: 22, padding: 18, alignItems: 'center', gap: 12, minHeight: 88 },
  expertIcon: { width: 46, height: 46, borderRadius: 15, backgroundColor: '#FFFFFF24', alignItems: 'center', justifyContent: 'center' },
  homeLibrary: { borderWidth: 1, borderColor: colors.line, borderRadius: 22, backgroundColor: colors.paper, overflow: 'hidden' },
  libraryRow: { alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 12, minHeight: 62 },
  libraryIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center' },
  hero: {
    borderRadius: 24,
    minHeight: 184,
    padding: 20,
    alignItems: 'center',
    gap: 12,
    overflow: 'hidden',
    justifyContent: 'center',
    backgroundColor: colors.brown,
  },
  heroCopy: { flex: 1, minWidth: 0, gap: 7 },
  heroTitle: { color: '#FFF', fontWeight: '700', textAlign: 'center' },
  heroDescription: {
    color: '#FFFDF7',
    fontSize: 13,
    lineHeight: 21,
    textAlign: 'center',
  },
  heroButton: {
    flexDirection: 'row',
    gap: 10,
    borderWidth: 1,
    borderColor: '#FFF6E8',
    borderRadius: 999,
    paddingHorizontal: 14,
    maxWidth: '100%',
    minHeight: 43,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 5,
    backgroundColor: colors.cream,
  },
  stats: { flexDirection: 'row', backgroundColor: colors.paper, borderRadius: 22, borderWidth: 1, borderColor: colors.line, paddingVertical: 14 },
  stat: { flex: 1, minWidth: 0, paddingHorizontal: 6, alignItems: 'center' },
  statIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center' },
  statNumber: {
    fontFamily: undefined,
    fontSize: 23,
    lineHeight: 28,
    fontWeight: '800',
    textAlign: 'center',
    writingDirection: 'ltr',
  },
  statTitle: {
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  journeyWrap: { gap: 12 },
  journeyHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  journeyTitle: { fontSize: 20, lineHeight: 29, fontWeight: '800' },
  journeyIntro: {
    fontSize: 12,
    lineHeight: 20,
    color: colors.muted,
    marginTop: 2,
  },
  journeyGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  journeyCard: {
    width: '48%',
    flex: 1,
    minWidth: 0,
    minHeight: 166,
    backgroundColor: colors.paper,
    borderRadius: 18,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.line,
    gap: 9,
    justifyContent: 'space-between',
  },
  journeyCardAccent: {
    backgroundColor: colors.brown,
    borderColor: colors.brown,
  },
  journeyIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F4E8DB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  journeyCardTitle: { fontSize: 15, lineHeight: 22, fontWeight: '800' },
  journeyCardNote: { fontSize: 13, lineHeight: 21, color: colors.muted },
  section: { gap: 10 },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionLink: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    minHeight: 40,
  },
  methodRail: { gap: 8, paddingBottom: 2 },
  method: {
    width: 76,
    height: 82,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  methodActive: {
    backgroundColor: colors.teal,
    borderColor: colors.teal,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    alignItems: 'stretch',
  },
  coffeeCard: {
    borderRadius: 15,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
    minWidth: 0,
  },
  photo: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#F9F5EC',
  },
  photoPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 12,
  },
  photoNote: {
    position: 'absolute',
    top: 6,
    left: 7,
    borderRadius: 10,
    backgroundColor: '#21170D99',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  coffeeCopy: { paddingHorizontal: 9, paddingTop: 8, gap: 4 },
  coffeeName: {
    fontSize: 15,
    lineHeight: 23,
    fontWeight: '700',
    textAlign: 'left',
    writingDirection: 'auto',
    minHeight: 46,
  },
  coffeeFlavors: { fontSize: 11, lineHeight: 18, color: colors.muted },
  coffeeFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 9,
    paddingRight: 2,
    minHeight: 36,
  },
  tools: { gap: 12 },
  toolsWide: { flexDirection: 'row' },
  tool: {
    minWidth: 0,
    minHeight: 128,
    padding: 12,
    gap: 12,
    alignItems: 'center',
    borderRadius: 16,
    backgroundColor: '#E8DDCE',
    overflow: 'hidden',
  },
  toolWide: { flex: 1, alignItems: 'stretch' },
  // Keep the complete product in normal layout flow. Absolute positioning and
  // percentage heights can clip these images on native iOS inside flex cards.
  toolImage: {
    width: 104,
    height: 104,
    flexShrink: 0,
    alignSelf: 'center',
  },
  toolCopy: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
    gap: 4,
  },
  skeleton: {
    height: 182,
    borderRadius: 15,
    backgroundColor: colors.paper,
    padding: 8,
    gap: 10,
  },
  skeletonPhoto: {
    height: 104,
    borderRadius: 12,
    backgroundColor: '#E6DFD1',
  },
  skeletonText: {
    height: 18,
    borderRadius: 6,
    backgroundColor: '#E6DFD1',
    width: '75%',
  },
  detailPhoto: {
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#DDD0BD',
  },
  galleryDots: {
    position: 'absolute',
    bottom: 14,
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  dot: { width: 9, height: 9, borderRadius: 5 },
  photoCount: {
    position: 'absolute',
    right: 14,
    bottom: 10,
    backgroundColor: '#21170D99',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    color: '#FFF',
    fontFamily: undefined,
  },
  detailTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  infoSection: { gap: 0 },
  infoHeading: {
    alignSelf: 'flex-start',
    fontSize: 18,
    fontWeight: '700',
    backgroundColor: colors.paper,
    paddingHorizontal: 15,
    paddingTop: 10,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
  },
  brewStats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 18,
    paddingVertical: 4,
    backgroundColor: colors.paper,
  },
  brewStat: {
    width: '50%',
    minWidth: 0,
    padding: 12,
    alignItems: 'flex-start',
    gap: 5,
  },
  inventoryButton: {
    minHeight: 50,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#BFD9D7',
    backgroundColor: '#EFF7F5',
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  inventoryButtonText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '800',
    color: colors.teal,
  },
  brewButton: {
    backgroundColor: colors.teal,
    borderRadius: 15,
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 12,
  },
  recommended: {
    backgroundColor: colors.paper,
    borderRadius: 16,
    padding: 14,
    flexDirection: 'row',
    gap: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.line,
  },
});
export const coffeeStyles = s;

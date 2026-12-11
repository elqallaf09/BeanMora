import { withReviewedXBloomTemperatures } from './reviewedXBloomTemperatures';
import { cleanCatalogName, sourceRoasterName } from './localizedContent';
import { contentLocale, type Locale } from './localeText';
import { grindText } from './grindText';
import { catalogName, localizeStep } from './localizedContent';
import { sourceBrew, type SourceBrew } from './sourceBrew';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  communityEvidence,
  emptyProfile,
  isMethod,
  ROASTS,
  validChoice,
  type Coffee,
  type Recipe,
  type Profile,
  type Method,
} from './core/engine';
import { contentMediaPath } from './core/content-media';
import { safeUrl, licensedCatalogImage, CATALOG_CONTENT_REVISION } from './guards';
import type { ManualPour } from './manualBrew';
import {
  publishedFlavorNotes,
  readSensory,
  type CoffeeSensoryData,
} from './sensory';
import { readRecipeDiscovery, type RecipeDiscovery } from './recipeDiscovery';
import type { CoffeeRecipeMatch } from './xbloomMatching';
export type CoffeeImageKind =
  'packaging' | 'product_artwork' | 'origin_photo' | 'unclassified';
export interface CoffeeItem extends Coffee {
  localeContent?: Record<'ar' | 'en', { name: string; roaster: string; description: string }>;
  roasterSite?: string | null;
  details?: {region:string|null;farm:string|null;altitude:number|null;weight:number|null;roastDate:string|null};
  roasterId: string | null;
  description: string;
  searchDocument?: string;
  origin: string;
  process: string;
  variety?: string;
  roasterCountry?: string;
  sensory?: CoffeeSensoryData;
  sourceUrl: string | null;
  logoUrl: string | null;
  imageUrl: string | null;
  imageSourceUrl?: string | null;
  imageKind?: CoffeeImageKind;
  images: string[];
}
export interface RecipeSource {
  url: string;
  name: string;
  confidence: string;
  verifiedAt: string | null;
}
export type { SourceBrew } from './sourceBrew';
export interface RecipeItem extends Recipe {
  contentRevision?: number;
  coffeeMatch?: CoffeeRecipeMatch;
  labelMatch?: import('./coffeeLabelMatches').LabelRecipeMatch;
  localeContent?: Record<'ar' | 'en', Pick<RecipeItem, 'title' | 'notes' | 'author' | 'steps' | 'discovery'>>;
  originalTitle?: string;
  pours: ManualPour[];
  waterUnit: 'g' | 'ml';
  sourceBrew: SourceBrew;
  discovery?: RecipeDiscovery;
  grindSetting: string | null;
  author: string | null;
  temperatureMin: number | null;
  temperatureMax: number | null;
  sources: RecipeSource[];
  recipeType: string;
  notes: string;
  temperature: number | null;
  coverUrl: string | null;
  coffeeImages?: string[];
  coverKind?: CoffeeImageKind;
  videoUrl: string | null;
  xBloom: {
    deviceModel: string;
    grindSetting: string | null;
    dose: number | null;
    water: number | null;
    temp: number | null;
    pours: unknown;
  } | null;
  steps: { number: number; title: string; description: string }[];
}
export interface Bundle {
  coffees: CoffeeItem[];
  recipes: RecipeItem[];
  savedBeanIds: string[];
  profile: Profile;
  recipeTotal: number;
  warnings: boolean;
  limited: boolean;
  failures?: {
    beans: boolean;
    products: boolean;
    recipes: boolean;
    profiles: boolean;
    personal: boolean;
  };
}
interface Name {
  name_ar?: string | null;
  name_en?: string | null;
  website_url?: string | null;
  logo_url?: string | null;
  logo_usage_status?: string | null;
  logo_permission_ref?: string | null;
  country?: string | null;
}
export interface CoffeeRow extends Name {
  source_name?: string | null;
  roaster_website_url?:string|null;origin_region?:string|null;farm?:string|null;altitude_meters?:number|null;bag_weight_grams?:number|null;roast_date?:string|null;
  id: string;
  slug: string;
  roaster_id?: string | null;
  requires_review: boolean;
  is_published?: boolean;
  legacy_bean_id?: string | null;
  roast_level: string | null;
  last_verified_at: string | null;
  suitable_for_v60: boolean;
  suitable_for_espresso: boolean;
  suitable_for_xbloom: boolean;
  flavor_notes_on_bag?: string[];
  flavors?: { flavor: string }[];
  roaster: Name | Name[] | null;
  status?: string;
  description_ar?: string | null;
  description_en?: string | null;
  short_description?: string;
  origin_country?: string;
  source_url?: string;
  image_url?: string | null;
  image_source_url?: string | null;
  image_usage_status?: string | null;
  image_permission_ref?: string | null;
  image_kind?: string;
  process?: string;
  varietal?: string | null;
  sensory_profile?: unknown;
  images?: {
    url?: string;
    image_source_url?: string;
    image_usage_status: string;
    image_permission_ref?: string | null;
    position: number;
  }[];
  lot?:
    | { origin_country?: string; process?: string; varietal?: string }
    | { origin_country?: string; process?: string; varietal?: string }[]
    | null;
}
export interface RecipeRow {
  coffee_bean?: CoffeeRow | CoffeeRow[] | null;
  coffee_product?: CoffeeRow | CoffeeRow[] | null;
  rights_suspended?: boolean;
  cover_image_usage_status?: string | null;
  cover_image_permission_ref?: string | null;
  id: string;
  title: string;
  title_ar: string | null;
  brew_method: string;
  visibility: string;
  bean_id: string | null;
  roasted_product_id: string | null;
  flavor_notes: string[];
  dose_grams: number | string | null;
  water_grams: number | string | null;
  water_temp_c: number | string | null;
  total_time_seconds: number | null;
  difficulty: string | null;
  is_incomplete_source: boolean;
  notes: string | null;
  notes_ar: string | null;
  cover_image_url: string | null;
  video_url: string | null;
  steps: {
    step_number: number;
    title: string;
    description: string;
    title_ar?: string | null;
    description_ar?: string | null;
  }[];
  pours?: {
    pour_number: number;
    water_grams: number | string;
    start_at_seconds: number | null;
    is_bloom: boolean;
  }[];
  equipment: { category: string; equipment_model_id: string | null }[];
  recipe_type?: string;
  sources?: {
    source_url: string | null;
    source_name: string | null;
    data_confidence: string;
    last_verified_at: string | null;
  }[];
  source_brew_parameters?: SourceBrew;
  grinder_setting?: string | null;
  source_author_name?: string | null;
  water_temp_c_min?: number | null;
  water_temp_c_max?: number | null;
}
export const RECIPE_FIELDS =
  'id,title,title_ar,brew_method,visibility,bean_id,roasted_product_id,flavor_notes,difficulty,is_incomplete_source,dose_grams,water_grams,water_temp_c,water_temp_c_min,water_temp_c_max,grinder_setting,source_author_name,source_brew_parameters,total_time_seconds,notes,notes_ar,cover_image_url,cover_image_usage_status,cover_image_permission_ref,rights_suspended,video_url,recipe_type,sources:recipe_sources(source_url,source_name,data_confidence,last_verified_at),steps:recipe_steps(step_number,title,description,title_ar,description_ar),pours:recipe_pours(pour_number,water_grams,start_at_seconds,is_bloom),equipment:recipe_equipment(category,equipment_model_id),coffee_bean:beans!bean_id(id,image_url,image_usage_status,image_permission_ref,images:bean_images(url,position,image_usage_status,image_permission_ref)),coffee_product:roasted_products!roasted_product_id(id,image_url,image_usage_status,image_permission_ref)';
interface OwnAttempt {
  recipe_id: string;
  outcome: string | null;
}
interface Inventory {
  roasted_product_id: string | null;
  legacy_bean_id: string | null;
}
const one = <T>(v: T | T[] | null): T | null =>
  Array.isArray(v) ? (v[0] ?? null) : v;
const label = (v: Name | null, ar: boolean) =>
  cleanCatalogName(
    (ar
      ? cleanCatalogName(v?.name_ar) || catalogName(v?.name_en, 'ar')
      : v?.name_en || v?.name_ar) ?? '',
  );
const inferredFlavors = (row: CoffeeRow): string[] =>
  publishedFlavorNotes(
    [row.flavor_notes_on_bag, row.flavors?.map((f) => f.flavor)],
    [row.description_en, row.description_ar, row.short_description],
  );
const amount = (v: number | string | null): number | null =>
  v !== null && Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null;
const catalogDescription = (row: CoffeeRow, ar: boolean): string => {
  const text =
    (ar
      ? row.description_ar ||
        (/\p{Script=Arabic}/u.test(row.short_description || '')
          ? row.short_description
          : '')
      : row.description_en || row.description_ar || row.short_description) ||
    '';
  // Imported catalog descriptions sometimes contain database mapping notes.
  // Keep coffee information in the product screen and omit those internal sentences.
  return text
    .split(/\.\s+|\r?\n/)
    .filter(
      (sentence) =>
        !/\b[a-z][a-z0-9]*_[a-z0-9_]+\b|\bleft null\b|\bnot mapped\b/i.test(
          sentence,
        ),
    )
    .join('. ')
    .trim();
};
async function read<T>(
  query: PromiseLike<{
    data: unknown;
    error: unknown;
    count?: number | null;
  }> & {
    abortSignal?: (signal: AbortSignal) => unknown;
  },
  limit = 200,
): Promise<{
  rows: T[];
  failed: boolean;
  limited: boolean;
  total: number | null;
}> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    query.abortSignal?.(controller.signal);
    // Includes session-lock acquisition and response-body decoding, which occur
    // outside the fetch transport's deadline. A failed read preserves the cache.
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error('Catalog read timed out'));
      }, 12000);
    });
    const { data, error, count } = await Promise.race([query, deadline]);
    if (error || !Array.isArray(data))
      return { rows: [], failed: true, limited: false, total: null };
    return {
      rows: data.slice(0, limit) as T[],
      failed: false,
      limited: data.length > limit || (count ?? 0) > limit,
      total: count ?? null,
    };
  } catch {
    return { rows: [], failed: true, limited: false, total: null };
  } finally {
    clearTimeout(timer);
  }
}
export function mapRecipe(
  row: RecipeRow,
  locale: Locale,
  profile: RecipeItem['xBloom'] = null,
  includeTranslations = true,
): RecipeItem | null {
  if (!isMethod(row.brew_method) || row.rights_suspended === true) return null;
  const ar = locale === 'ar';
  const source = sourceBrew(row.source_brew_parameters);
  const discovery = readRecipeDiscovery(row, contentLocale(locale));
  const rawMedia = (
    row.source_brew_parameters as unknown as Record<string, unknown> | undefined
  )?.global_roasters_import;
  const media =
    rawMedia && typeof rawMedia === 'object' && !Array.isArray(rawMedia)
      ? (rawMedia as Record<string, unknown>)
      : {};
  const coverUrl = contentMediaPath(row.cover_image_url, '') ? row.cover_image_url ?? null : licensedCatalogImage(row.cover_image_url, row.cover_image_usage_status, row.cover_image_permission_ref);
  const result: RecipeItem = {
    contentRevision: CATALOG_CONTENT_REVISION,
    id: row.id,
    originalTitle: row.title,
    title:
      ar && row.title_ar && /\p{Script=Arabic}/u.test(row.title_ar)
        ? cleanCatalogName(row.title_ar)
        : catalogName(
            (ar ? row.title_ar || row.title : row.title || row.title_ar) ?? '',
            locale,
          ),
    public: row.visibility === 'public',
    method: row.brew_method,
    beanId: row.bean_id,
    productId: row.roasted_product_id,
    flavors: row.flavor_notes ?? [],
    difficulty: row.difficulty,
    incomplete: row.is_incomplete_source,
    equipment: (row.equipment ?? []).map((e) => ({
      category: e.category,
      modelId: e.equipment_model_id,
    })),
    recipeType: row.recipe_type ?? 'personal',
    sources: (row.sources ?? []).flatMap((s) => {
      const url = safeUrl(s.source_url);
      return url
        ? [
            {
              url,
              name: s.source_name || new URL(url).hostname,
              confidence: s.data_confidence,
              verifiedAt: s.last_verified_at,
            },
          ]
        : [];
    }),
    dose:
      amount(row.dose_grams) ??
      amount(source.dose ?? null) ??
      profile?.dose ??
      null,
    water:
      amount(row.water_grams) ??
      amount(source.water_ml ?? null) ??
      profile?.water ??
      null,
    waterUnit: amount(row.water_grams) ? 'g' : source.water_ml ? 'ml' : 'g',
    sourceBrew: source,
    discovery,
    grindSetting:
      grindText(row.grinder_setting, locale) ||
      profile?.grindSetting ||
      (source.grind_size !== undefined ? String(source.grind_size) : null),
    author: discovery.creatorName || catalogName(row.source_author_name, locale) || null,
    temperatureMin: amount(row.water_temp_c_min ?? null),
    temperatureMax: amount(row.water_temp_c_max ?? null),
    seconds: amount(row.total_time_seconds),
    temperature: amount(row.water_temp_c),
    // This mobile preview does not fetch public user-level evidence. Never imply community validation.
    evidence: communityEvidence([], []),
    coverUrl,
    coffeeImages: [...new Set([
      ...[one(row.coffee_product ?? null)].flatMap(coffee => coffee && coffee.id === row.roasted_product_id ? coffeeImageUrls(coffee) : []),
      ...[one(row.coffee_bean ?? null)].flatMap(coffee => coffee && coffee.id === row.bean_id ? coffeeImageUrls(coffee) : []),
    ])],
    coverKind:
      coverUrl && coverUrl === safeUrl(media.photo_url)
        ? (validChoice(media.photo_kind, [
            'packaging',
            'product_artwork',
            'origin_photo',
            'unclassified',
          ] as const) ?? undefined)
        : undefined,
    videoUrl: safeUrl(row.video_url),
    xBloom: profile,
    notes: (ar ? row.notes_ar || row.notes : row.notes || row.notes_ar) ?? '',
    pours: [...(row.pours ?? [])]
      .sort((a, b) => a.pour_number - b.pour_number)
      .flatMap((p) => {
        const grams = amount(p.water_grams);
        if (!grams || !Number.isInteger(p.pour_number) || p.pour_number < 1)
          return [];
        const at =
          typeof p.start_at_seconds === 'number' &&
          Number.isFinite(p.start_at_seconds) &&
          p.start_at_seconds >= 0
            ? p.start_at_seconds
            : null;
        return [
          { number: p.pour_number, grams, at, bloom: p.is_bloom === true },
        ];
      }),
    steps: [...(row.steps ?? [])]
      .sort((a, z) => a.step_number - z.step_number)
      .map((s) => {
        const step = localizeStep(
          (ar ? s.title_ar || s.title : s.title || s.title_ar) ?? '',
          (ar
            ? s.description_ar || s.description
            : s.description || s.description_ar) ?? '',
          locale,
        );
        return { number: s.step_number, ...step, description: withoutPourPatternNote(step.description) };
      }),
  };
  if (includeTranslations) {
    const otherLocale = locale === 'ar' ? 'en' : 'ar';
    const other = mapRecipe(row, otherLocale, profile, false)!;
    const content = (r: RecipeItem) => ({ title: r.title, notes: r.notes, author: r.author, steps: r.steps, discovery: r.discovery });
    result.localeContent = locale === 'ar' ? { ar: content(result), en: content(other) } : { ar: content(other), en: content(result) };
  }
  return withReviewedXBloomTemperatures(result);
}
type PublicReads = {
  revision: number;
  createdAt: number;
  coffees: Promise<
    [
      Awaited<ReturnType<typeof read<CoffeeRow>>>,
      Awaited<ReturnType<typeof read<CoffeeRow>>>,
    ]
  >;
  all: ReturnType<typeof startPublicReads>['all'];
};
const publicCatalogReads = new WeakMap<
  SupabaseClient,
  Map<string, PublicReads>
>();
const PUBLIC_CATALOG_FRESH_MS = 5 * 60_000;
export function invalidatePublicCatalog(db: SupabaseClient) {
  publicCatalogReads.delete(db);
}
// Public rows only: language and account changes reuse the same in-flight reads.
export function coffeeFields(kind: CoffeeItem['kind']): string {
  const fields =
    'id,slug,roaster_id,name_ar,name_en,requires_review,roast_level,last_verified_at,suitable_for_v60,suitable_for_espresso,suitable_for_xbloom,source_url,image_url,image_source_url,image_usage_status,image_permission_ref,image_kind,sensory_profile,roaster:roasters(name_ar,name_en,website_url,logo_url,logo_usage_status,logo_permission_ref,country)';
  return kind === 'bean'
    ? `${fields},source_name,roaster_website_url,origin_region,farm,altitude_meters,bag_weight_grams,roast_date,is_published,origin_country,process,varietal,description_ar,description_en,flavors:bean_flavor_notes(flavor),images:bean_images(url,position,image_usage_status,image_permission_ref)`
    : `${fields},legacy_bean_id,status,short_description,flavor_notes_on_bag,lot:coffee_lots(origin_country,process,varietal),images:product_images(image_source_url,position,image_usage_status)`;
}
function publicCoffeeQueries(db: SupabaseClient) {
  const beans = db
    .from('beans')
    .select(coffeeFields('bean'))
    .eq('requires_review', false)
    .eq('is_published', true);
  const products = db
    .from('roasted_products')
    .select(coffeeFields('product'))
    .eq('requires_review', false)
    .in('status', ['available', 'low_stock']);
  return { beans, products };
}

export function uniqueRoasterCoffees(items: CoffeeItem[]): CoffeeItem[] {
  const linked = new Set(items.filter(item => item.kind === 'product' && item.beanId).map(item => item.beanId));
  return items.filter(item => item.kind !== 'bean' || !linked.has(item.id));
}

export async function loadRoasterCoffees(db: SupabaseClient, roasterId: string, ar: boolean, signal: AbortSignal) {
  async function pages(kind: CoffeeItem['kind']) {
    const items: CoffeeItem[] = [];
    const size = 100;
    for (let offset = 0; ; offset += size) {
      const query = publicCoffeeQueries(db)[kind === 'bean' ? 'beans' : 'products'];
      const { data, error } = await query.eq('roaster_id', roasterId).order('id').range(offset, offset + size - 1).abortSignal(signal);
      if (error) throw error;
      for (const row of data ?? []) items.push(mapCoffee(row as unknown as CoffeeRow, kind, ar));
      if (!data || data.length < size) return items;
    }
  }
  const [beanItems, productItems] = await Promise.all([pages('bean'), pages('product')]);
  return uniqueRoasterCoffees([...productItems, ...beanItems]).sort((a, b) => a.name.localeCompare(b.name, ar ? 'ar' : 'en'));
}

function startPublicReads(db: SupabaseClient, method?: Method) {
  let { beans, products } = publicCoffeeQueries(db);
  let recipes = db
    .from('recipes')
    .select(RECIPE_FIELDS, { count: 'exact' })
    .eq('visibility', 'public');
  if (method && ['v60', 'espresso', 'xbloom'].includes(method)) {
    beans = beans.eq(`suitable_for_${method}`, true);
    products = products.eq(`suitable_for_${method}`, true);
  }
  if (method) recipes = recipes.eq('brew_method', method);
  const requests = [
    read<CoffeeRow>(
      beans.order('updated_at', { ascending: false }).order('id').limit(1001),
      1000,
    ),
    read<CoffeeRow>(
      products.order('updated_at', { ascending: false }).order('id').limit(201),
    ),
    read<RecipeRow>(
      recipes.order('updated_at', { ascending: false }).order('id').limit(201),
    ),
    read<{
      recipe_id: string;
      device_model: string;
      grind_setting: string | null;
      dose_grams: number | string | null;
      water_grams: number | string | null;
      water_temp_c: number | string | null;
      pours: unknown;
    }>(
      db
        .from('xbloom_recipe_profiles')
        .select(
          'recipe_id,device_model,grind_setting,dose_grams,water_grams,water_temp_c,pours',
        )
        .eq('compatibility_status', 'compatible')
        .limit(201),
    ),
    read<RecipeRow>(
      db
        .from('recipes')
        .select(RECIPE_FIELDS)
        .eq('visibility', 'public')
        .or('bean_id.not.is.null,roasted_product_id.not.is.null')
        .order('updated_at', { ascending: false })
        .limit(201),
    ),
  ] as const;
  return {
    coffees: Promise.all([requests[0], requests[1]]),
    all: Promise.all(requests),
  };
}
function getPublicReads(
  db: SupabaseClient,
  method: Method | undefined,
  revision: number,
): PublicReads {
  let byMethod = publicCatalogReads.get(db);
  if (!byMethod) {
    byMethod = new Map();
    publicCatalogReads.set(db, byMethod);
  }
  const key = method ?? 'all';
  const previous = byMethod.get(key);
  if (
    previous?.revision === revision &&
    Date.now() - previous.createdAt < PUBLIC_CATALOG_FRESH_MS
  )
    return previous;
  const reads = startPublicReads(db, method);
  const entry = { ...reads, revision, createdAt: Date.now() };
  byMethod.set(key, entry);
  void entry.all.then((results) => {
    if (results.some((result) => result.failed) && byMethod.get(key) === entry)
      byMethod.delete(key);
  });
  return entry;
}

export function coffeeImageUrls(row: Pick<CoffeeRow, 'image_url' | 'image_usage_status' | 'image_permission_ref' | 'images'>): string[] {
  const allowed = (url: string | null | undefined, status: string | null | undefined, permission: string | null | undefined) => {
    if (status === 'removal_requested' || status === 'placeholder_only') return null;
    // Member uploads are private Storage references, resolved with the user's
    // session and Storage policies, just like uploaded recipe covers.
    if (contentMediaPath(url, '')?.bucket === 'member-media') return url!;
    return licensedCatalogImage(url, status, permission);
  };
  return [...new Set([
    allowed(row.image_url, row.image_usage_status, row.image_permission_ref),
    ...[...(row.images ?? [])].sort((a, b) => a.position - b.position)
      .map(i => allowed(i.url ?? i.image_source_url, i.image_usage_status, i.image_permission_ref)),
  ].filter((url): url is string => !!url))];
}

export function mapCoffee(
  row: CoffeeRow,
  kind: Coffee['kind'],
  ar: boolean,
): CoffeeItem {
  const images = coffeeImageUrls(row);
  const flavors = inferredFlavors(row);
  return {
    id: row.id,
    slug: row.slug,
    kind,
    localeContent: {
      ar: { name: label(row, true), roaster: (label(one(row.roaster), true) || sourceRoasterName(row.source_name)), description: catalogDescription(row, true) },
      en: { name: label(row, false), roaster: (label(one(row.roaster), false) || sourceRoasterName(row.source_name)), description: catalogDescription(row, false) },
    },
    name: label(row, ar),
    roaster: label(one(row.roaster), ar) || sourceRoasterName(row.source_name),
    roasterId: row.roaster_id ?? null,
    roasterSite: safeUrl(row.roaster_website_url) ?? safeUrl(one(row.roaster)?.website_url),
    details:{region:row.origin_region??null,farm:row.farm??null,altitude:row.altitude_meters??null,weight:row.bag_weight_grams??null,roastDate:row.roast_date??null},
    beanId: kind === 'bean' ? row.id : (row.legacy_bean_id ?? null),
    reviewed: row.requires_review === false,
    published: kind === 'product' || row.is_published === true,
    methods: (['v60', 'espresso', 'xbloom'] as const).filter(
      (m) => row[`suitable_for_${m}`],
    ),
    flavors,
    roast: row.roast_level,
    status: row.status ?? null,
    verifiedAt: row.last_verified_at,
    description: catalogDescription(row, ar),
    searchDocument: [
      row.name_ar,
      row.name_en,
      row.description_ar,
      row.description_en,
      row.short_description,
      one(row.roaster)?.name_ar,
      one(row.roaster)?.name_en,
      ...flavors,
    ]
      .filter(Boolean)
      .join(' '),
    origin: row.origin_country ?? one(row.lot ?? null)?.origin_country ?? '',
    process: row.process ?? one(row.lot ?? null)?.process ?? '',
    variety: row.varietal ?? one(row.lot ?? null)?.varietal ?? '',
    roasterCountry: one(row.roaster)?.country ?? '',
    sensory: readSensory(row.sensory_profile),
    sourceUrl: safeUrl(row.source_url),
    logoUrl: licensedCatalogImage(one(row.roaster)?.logo_url, one(row.roaster)?.logo_usage_status, one(row.roaster)?.logo_permission_ref),
    imageUrl: images[0] ?? null,
    imageSourceUrl: safeUrl(row.image_source_url),
    imageKind:
      validChoice(row.image_kind, [
        'packaging',
        'product_artwork',
        'origin_photo',
        'unclassified',
      ] as const) ?? 'unclassified',
    images,
  };
}

export async function loadData(
  db: SupabaseClient,
  locale: Locale,
  userId: string | null,
  method?: Method,
  options: {
    publicRevision?: number;
    publicDb?: SupabaseClient;
    onPublicReady?: (bundle: Bundle, complete: boolean) => void;
  } = {},
): Promise<Bundle> {
  const personalReads = userId
    ? Promise.all([
        read<{
          preferred_brew_methods: string[];
          preferred_flavors: string[];
          preferred_roast_level: string | null;
        }>(
          db
            .from('user_preferences')
            .select(
              'preferred_brew_methods,preferred_flavors,preferred_roast_level',
            )
            .eq('user_id', userId)
            .limit(1),
        ),
        read<{
          category: string;
          equipment_model_id: string | null;
          custom_name: string | null;
          model: { name?: string | null } | { name?: string | null }[] | null;
        }>(
          db
            .from('user_equipment')
            .select(
              'category,equipment_model_id,custom_name,model:equipment_models(name)',
            )
            .is('archived_at', null)
            .eq('user_id', userId)
            .order('id')
            .limit(201),
        ),
        read<Inventory>(
          db
            .from('user_bean_inventory')
            .select('roasted_product_id,legacy_bean_id')
            .eq('user_id', userId)
            .is('archived_at', null)
            .or('remaining_weight_grams.is.null,remaining_weight_grams.gt.0')
            .order('id')
            .limit(201),
        ),
        read<OwnAttempt>(
          db
            .from('recipe_attempts')
            .select('recipe_id,outcome')
            .eq('user_id', userId)
            .in('status', [
              'tried',
              'brewed_as_written',
              'brewed_with_modifications',
            ])
            .order('created_at', { ascending: false })
            .order('id')
            .limit(201),
        ),
        read<{ bean_id: string }>(
          db
            .from('bean_saves')
            .select('bean_id')
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .limit(1001),
          1000,
        ),
      ])
    : null;
  const ar = locale === 'ar';
  const result: Bundle = {
    coffees: [],
    recipes: [],
    savedBeanIds: [],
    profile: emptyProfile(),
    recipeTotal: 0,
    warnings: false,
    limited: false,
  };
  const publicReads = getPublicReads(
    options.publicDb ?? db,
    method,
    options.publicRevision ?? 0,
  );
  const mappedCoffees = publicReads.coffees.then(([b, p]) => [
    ...p.rows.map((row) => mapCoffee(row, 'product', ar)),
    ...b.rows.map((row) => mapCoffee(row, 'bean', ar)),
  ]);
  if (options.onPublicReady)
    void publicReads.coffees
      .then(async ([b, p]) => {
        options.onPublicReady?.(
          {
            ...result,
            coffees: await mappedCoffees,
            warnings: b.failed || p.failed,
            limited: b.limited || p.limited,
            failures: {
              beans: b.failed,
              products: p.failed,
              recipes: false,
              profiles: false,
              personal: false,
            },
          },
          false,
        );
      })
      .catch(() => {});
  const [b, p, r, xb, linked] = await publicReads.all;
  result.warnings = [b, p, r, xb].some((x) => x.failed);
  result.failures = {
    beans: b.failed,
    products: p.failed,
    recipes: r.failed,
    profiles: xb.failed,
    personal: false,
  };
  result.limited = [b, p, r, xb].some((x) => x.limited);
  const xbByRecipe = new Map(xb.rows.map((x) => [x.recipe_id, x]));
  result.coffees = await mappedCoffees;
  result.recipeTotal = r.total ?? r.rows.length;
  // Keep linked coffee recipes available even when the global catalog is much larger.

  result.warnings ||= linked.failed;
  result.failures.recipes ||= linked.failed;
  result.limited ||= linked.limited;
  const recipeRows = [
    ...new Map(
      [...linked.rows, ...r.rows].map((row) => [row.id, row]),
    ).values(),
  ];
  result.recipes = recipeRows.flatMap((row) => {
    const x = xbByRecipe.get(row.id);
    const mapped = mapRecipe(
      row,
      locale,
      x
        ? {
            deviceModel: x.device_model,
            grindSetting: x.grind_setting,
            dose: amount(x.dose_grams),
            water: amount(x.water_grams),
            temp: amount(x.water_temp_c),
            pours: x.pours,
          }
        : null,
    );
    return mapped ? [mapped] : [];
  });
  // Index recipe methods once instead of scanning every recipe for every coffee.
  const beanMethods = new Map<string, Set<Method>>();
  const productMethods = new Map<string, Set<Method>>();
  for (const recipe of result.recipes) {
    if (!recipe.public) continue;
    for (const [id, index] of [
      [recipe.beanId, beanMethods],
      [recipe.productId, productMethods],
    ] as const) {
      if (!id) continue;
      const methods = index.get(id) ?? new Set<Method>();
      methods.add(recipe.method);
      index.set(id, methods);
    }
  }
  for (const coffee of result.coffees) {
    coffee.methods = [
      ...new Set([
        ...coffee.methods,
        ...(beanMethods.get(coffee.beanId ?? coffee.id) ?? []),
        ...(coffee.kind === 'product'
          ? (productMethods.get(coffee.id) ?? [])
          : []),
      ]),
    ];
  }
  options.onPublicReady?.(
    { ...result, profile: emptyProfile(), savedBeanIds: [] },
    true,
  );
  if (!userId) return result;
  const [prefs, gear, inventory, attempts, saves] = await personalReads!;
  result.warnings ||= [prefs, gear, inventory, attempts, saves].some(
    (x) => x.failed,
  );
  result.failures.personal = [prefs, gear, inventory, attempts, saves].some(
    (x) => x.failed,
  );
  result.limited ||= [gear, inventory, attempts, saves].some((x) => x.limited);
  result.savedBeanIds = saves.rows.map((s) => s.bean_id);
  const pref = prefs.rows[0];
  result.profile.methods = (pref?.preferred_brew_methods ?? []).filter(
    isMethod,
  );
  result.profile.flavors = pref?.preferred_flavors ?? [];
  result.profile.roast =
    validChoice(pref?.preferred_roast_level, ROASTS) ?? null;
  const inferredGearMethod = (
    category: string,
    name: string,
  ): Method | undefined => {
    const text = (name || '').toLowerCase();
    const byName: Method | undefined = /moka/.test(text)
      ? 'moka_pot'
      : /orea/.test(text)
        ? 'orea'
        : /april/.test(text)
          ? 'april'
          : /french\s*press|cafeti/.test(text)
            ? 'french_press'
            : /cold\s*brew/.test(text)
              ? 'cold_brew'
              : undefined;
    if (byName) return byName;
    const aliases: Record<string, Method> = {
      kalita_dripper: 'kalita_wave',
      origami_dripper: 'origami',
    };
    return aliases[category] ?? (isMethod(category) ? category : undefined);
  };
  result.profile.gear = gear.rows.map((g) => {
    const model = Array.isArray(g.model) ? g.model[0] : g.model;
    const name = model?.name || g.custom_name || '';
    return {
      category: g.category,
      modelId: g.equipment_model_id,
      method: inferredGearMethod(g.category, name),
    };
  });
  result.profile.productIds = inventory.rows.flatMap((i) =>
    i.roasted_product_id ? [i.roasted_product_id] : [],
  );
  result.profile.beanIds = inventory.rows.flatMap((i) =>
    i.legacy_bean_id ? [i.legacy_bean_id] : [],
  );
  const seen = new Set<string>();
  for (const a of attempts.rows) {
    if (seen.has(a.recipe_id)) continue;
    seen.add(a.recipe_id);
    if (['good', 'excellent'].includes(a.outcome ?? ''))
      result.profile.successfulRecipeIds.push(a.recipe_id);
  }
  return result;
}

// Imported xBloom steps ended with "check the source link for the pouring
// pattern"; the app no longer sends people away for it, in any language.
const POUR_PATTERN_NOTE = /\s*(?:Check the original link for pouring pattern\.|راجع نمط الصب في رابط المصدر\.)\s*$/u;
export function withoutPourPatternNote(text: string): string {
  return text.replace(POUR_PATTERN_NOTE, '');
}

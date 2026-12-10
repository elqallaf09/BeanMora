import { setLanguage } from './settings';
import { test, expect, type Page, type Route } from '@playwright/test';
import { openBrew, openRecipeLibrary } from './navigation';

// Only isolated API responses and accounts; live SQL is checked separately.
const bean = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', slug: 'offline-coffee', name_ar: 'بن اختبار الاتصال', name_en: 'Connection test coffee', requires_review: false, is_published: true, suitable_for_v60: true, flavors: [], roaster: { name_ar: 'محمصة التجربة', name_en: 'Test roaster' } };
const recipe = (index: number, serving = 'hot') => ({
  id: `bbbbbbbb-bbbb-4bbb-8bbb-${String(index).padStart(12, '0')}`, title: `BOMBE recipe ${index}`, title_ar: `وصفة بومب ${index}`,
  visibility: 'public', brew_method: 'v60', recipe_type: 'official_roaster', bean_id: bean.id, roasted_product_id: null,
  serving_style: serving, dose_grams: 18, water_grams: 288, total_time_seconds: 180, flavor_notes: [],
  steps: [{ step_number: 1, title: 'Pour', title_ar: 'الصب', description: 'Use the source steps.', description_ar: 'اتّبع خطوات المصدر.' }],
  equipment: [], sources: [], source_brew_parameters: { discovery: { serving_style: serving } },
});
const records = [...Array.from({ length: 42 }, (_, i) => recipe(i)), recipe(100, 'iced'), recipe(101, 'cold'), recipe(102, 'unknown')];
async function reply(route: Route, data: unknown, status = 200, total?: number) {
  await route.fulfill({ status, contentType: 'application/json', headers: total === undefined ? {} : {
    'content-range': Array.isArray(data) && data.length ? `0-${data.length - 1}/${total}` : `*/${total}`,
    'access-control-expose-headers': 'content-range',
  }, body: JSON.stringify(data) });
}
async function chooseEnglish(page: Page) {
  await setLanguage(page, 'en');
  await expect(page.getByRole('button', { name: 'Close language selection', includeHidden: true, exact: true })).toHaveCount(0);
}
function normalize(text: string) { return text.normalize('NFKD').replace(/\p{M}/gu, '').replace(/ة/g, 'ه').toLowerCase(); }

test('coffee cards appear while recipe reads are delayed and language changes do not repeat catalog requests', async ({ page }) => {
  let release = () => {};
  const gate = new Promise<void>(resolve => { release = resolve; });
  const calls: string[] = [];
  await page.route('https://mobilefixture.supabase.co/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (['beans', 'roasted_products', 'recipes', 'xbloom_recipe_profiles'].some(table => path.endsWith('/' + table))) calls.push(path);
    if (path.endsWith('/recipes') || path.endsWith('/xbloom_recipe_profiles')) await gate;
    try { await reply(route, path.endsWith('/beans') ? [bean] : path.endsWith('/recipes') ? [records[0]] : []); } catch {}
  });
  try {
    await page.goto('/');
    await expect(page.getByRole('button', { name: bean.name_ar, exact: true })).toBeVisible();
    await expect.poll(() => calls.length).toBe(5);
    await setLanguage(page, 'en');
    await expect(page.getByRole('button', { name: bean.name_en, exact: true })).toBeVisible();
    await setLanguage(page, 'ar');
    await expect(page.getByRole('button', { name: bean.name_ar, exact: true })).toBeVisible();
    expect(calls).toHaveLength(5);
    release();
    await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('beanmora-public-catalog-v3:')).length)).toBe(1);
    await setLanguage(page, 'en');
    await expect(page.getByRole('button', { name: bean.name_en, exact: true })).toBeVisible();
    expect(calls).toHaveLength(5);
  } finally { release(); }
});

test('suggested serving style is labelled in results and recipe detail', async ({ page }) => {
  const suggested = { ...records[0], source_brew_parameters: { discovery: {
    serving_style: 'hot', serving_style_evidence: { classification: 'inferred' },
  } } };
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const path = new URL(route.request().url()).pathname;
    return reply(route, path.endsWith('/beans') ? [bean] : path.endsWith('/recipes') || path.endsWith('/rpc/search_public_recipes') ? [suggested] : [], 200);
  });
  await page.goto('/');
  await chooseEnglish(page);
  await openRecipeLibrary(page, 'en');
  await page.getByRole('button', { name: 'Serving: Hot', exact: true }).click();
  await expect(page.getByText('Hot · Suggested', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: suggested.title, exact: true }).click();
  await expect(page.getByText('Serving style is suggested from the preparation method; the publisher did not specify it.', { exact: true })).toBeVisible();
  await expect(page.getByText('18 g', { exact: true })).toBeVisible();
  await expect(page.getByText('288 g', { exact: true })).toBeVisible();
});

for (const { locale, width } of [{ locale: 'ar', width: 320 }, { locale: 'en', width: 768 }] as const) {
  test(`${locale}: quick serving filters combine with text and reset pagination`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 1024 });
    const calls: { style: string | null; query: string | null; offset: number }[] = [];
    await page.route('https://mobilefixture.supabase.co/**', async route => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith('/rpc/search_public_recipes')) {
        const args = route.request().postDataJSON(); const offset = Number(url.searchParams.get('offset') ?? 0);
        calls.push({ style: args.p_serving_style, query: args.p_query, offset });
        const matching = records.filter(row => (!args.p_serving_style || (args.p_serving_style === 'cold_or_iced' ? ['iced', 'cold'].includes(row.serving_style) : row.serving_style === args.p_serving_style))
          && (!args.p_query || normalize(row.title + ' ' + row.title_ar).includes(normalize(args.p_query))));
        return reply(route, matching.slice(offset, offset + 30), 200, matching.length);
      }
      return reply(route, url.pathname.endsWith('/recipes') ? [records[0]] : url.pathname.endsWith('/beans') ? [bean] : []);
    });
    await page.goto('/'); if (locale === 'en') await chooseEnglish(page);
    await openRecipeLibrary(page, locale);
    const ar = locale === 'ar';
    await page.getByRole('button', { name: ar ? 'المزيد من الوصفات' : 'More recipes', exact: true }).click();
    await expect.poll(() => calls.at(-1)?.offset).toBe(30);
    for (const [style, label, index] of [['hot', ar ? 'حار' : 'Hot', 0], ['cold_or_iced', ar ? 'بارد ومثلّج' : 'Cold & iced', 100]] as const) {
      await page.getByRole('button', { name: ar ? `تقديم: ${label}` : `Serving: ${label}`, exact: true }).click();
      await expect.poll(() => calls.at(-1)).toEqual({ style, query: null, offset: 0 });
      await expect(page.getByRole('button', { name: ar ? `وصفة بومب ${index}` : `BOMBE recipe ${index}`, exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: ar ? 'وصفة بومب 102' : 'BOMBE recipe 102', exact: true })).toHaveCount(0);
    }
    await page.getByLabel(ar ? 'ابحث عن وصفة' : 'Find a recipe', { exact: true }).fill(ar ? 'بُومب' : 'BOMBE');
    await expect.poll(() => calls.at(-1)?.query).toBe(ar ? 'بُومب' : 'BOMBE');
    expect(calls.at(-1)?.style).toBe('cold_or_iced');
    await expect(page.getByRole('button', { name: ar ? 'وصفة بومب 101' : 'BOMBE recipe 101', exact: true })).toBeVisible();
    await page.getByRole('button', { name: ar ? 'تقديم: بارد ومثلّج' : 'Serving: Cold & iced', exact: true }).click();
    await expect(page.getByRole('button', { name: ar ? 'وصفة بومب 100' : 'BOMBE recipe 100', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: ar ? 'وصفة بومب 101' : 'BOMBE recipe 101', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`serving-${locale}-${width}.png`) });
  });
}

test('a superseded serving request cannot overwrite the latest choice', async ({ page }) => {
  let release = () => {}; const gate = new Promise<void>(resolve => { release = resolve; }); let hotStarted = false;
  await page.route('https://mobilefixture.supabase.co/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/rpc/search_public_recipes')) {
      const style = route.request().postDataJSON().p_serving_style;
      if (style === 'hot') { hotStarted = true; await gate; try { await reply(route, [records[0]], 200, 1); } catch {} return; }
      return reply(route, [style === 'cold_or_iced' ? records[42] : records[0]], 200, 1);
    }
    return reply(route, path.endsWith('/recipes') ? [records[0]] : []);
  });
  try {
    await page.goto('/'); await openRecipeLibrary(page, 'ar');
    await page.getByRole('button', { name: 'تقديم: حار', exact: true }).click();
    await expect.poll(() => hotStarted).toBe(true);
    await page.getByRole('button', { name: 'تقديم: بارد ومثلّج', exact: true }).click();
    await expect(page.getByRole('button', { name: 'وصفة بومب 100', exact: true })).toBeVisible();
    release();
    await expect(page.getByRole('button', { name: 'وصفة بومب 0', exact: true })).toHaveCount(0);
  } finally { release(); }
});

for (const idleCallbacks of [true, false]) test(`last-good catalog opens offline and a successful empty reconnect removes old records (idle API: ${idleCallbacks})`, async ({ page }) => {
  if (!idleCallbacks) await page.addInitScript(() => {
    Object.defineProperty(window, 'requestIdleCallback', { configurable: true, value: undefined });
    Object.defineProperty(window, 'cancelIdleCallback', { configurable: true, value: undefined });
  });
  let phase: 'online' | 'offline' | 'empty' = 'online';
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (phase === 'offline') return reply(route, { message: 'isolated outage' }, 503);
    return reply(route, phase === 'empty' ? [] : path.endsWith('/beans') ? [bean] : path.endsWith('/recipes') ? [records[0]] : []);
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: bean.name_ar, exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('beanmora-public-catalog-v3:')).length)).toBe(1);
  await expect(page.getByTestId('catalog-connection-status')).toHaveCount(0);
  phase = 'offline'; await page.reload();
  await expect(page.getByRole('button', { name: bean.name_ar, exact: true })).toBeVisible();
  await expect(page.getByTestId('catalog-connection-status')).toContainText('آخر بيانات متاحة');
  await expect(page.getByRole('button', { name: 'إعادة الاتصال', exact: true })).toBeVisible();
  phase = 'empty'; await page.getByRole('button', { name: 'إعادة الاتصال', exact: true }).click();
  await expect(page.getByTestId('catalog-connection-status')).toHaveCount(0);
  await expect(page.getByRole('button', { name: bean.name_ar, exact: true })).toHaveCount(0);
});

test('a device storage failure does not report a catalog connection failure', async ({ page }) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    const state = window as unknown as { catalogSaveAttempts: number };
    state.catalogSaveAttempts = 0;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('beanmora-public-catalog-v3:')) {
        state.catalogSaveAttempts += 1;
        throw new DOMException('Storage full', 'QuotaExceededError');
      }
      return original.call(this, key, value);
    };
  });
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const path = new URL(route.request().url()).pathname;
    return reply(route, path.endsWith('/beans') ? [bean] : path.endsWith('/recipes') ? [records[0]] : []);
  });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('button', { name: bean.name_ar, exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { catalogSaveAttempts: number }).catalogSaveAttempts)).toBeGreaterThan(0);
  await expect(page.getByTestId('catalog-connection-status')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a successful reconnect clears catalog failure when only optional device profiles are unavailable', async ({ page }) => {
  let recovered = false;
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (!recovered || path.endsWith('/xbloom_recipe_profiles')) return reply(route, { message: 'Isolated endpoint outage' }, 503);
    return reply(route, path.endsWith('/beans') ? [bean] : path.endsWith('/recipes') ? [records[0]] : []);
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'إعادة الاتصال', exact: true })).toBeVisible();
  recovered = true;
  await page.getByRole('button', { name: 'إعادة الاتصال', exact: true }).click();
  await expect(page.getByRole('button', { name: bean.name_ar, exact: true })).toBeVisible();
  await expect(page.getByTestId('catalog-connection-status')).toHaveCount(0);
});

test('saved recipe amounts and steps survive a reload and failed network, then can be removed', async ({ page }, info) => {
  let offline = false;
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (offline) return reply(route, { message: 'isolated offline response' }, 503);
    return reply(route, path.endsWith('/recipes') || path.endsWith('/rpc/search_public_recipes') ? [records[42]] : [], 200, 1);
  });
  await page.goto('/'); await openRecipeLibrary(page, 'ar');
  await page.getByRole('button', { name: 'وصفة بومب 100', exact: true }).click();
  await page.getByRole('button', { name: 'حفظ الوصفة على الجهاز', exact: true }).click();
  await expect(page.getByRole('button', { name: 'إزالة الوصفة من المحفوظة', exact: true })).toBeEnabled();
  offline = true; await page.reload();
  await page.getByRole('button', { name: 'وصفاتي المحفوظة', exact: true }).click();
  await page.getByRole('button', { name: 'وصفة بومب 100', exact: true }).click();
  await expect(page.getByTestId('recipe-detail')).toContainText('288');
  await expect(page.getByTestId('recipe-detail')).toContainText('اتّبع خطوات المصدر.');
  await page.screenshot({ path: info.outputPath('saved-recipe-offline.png') });
  await page.getByRole('button', { name: 'إزالة الوصفة من المحفوظة', exact: true }).click();
  await expect(page.getByRole('button', { name: 'حفظ الوصفة على الجهاز', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'رجوع', exact: true }).click();
  await expect(page.getByRole('button', { name: 'وصفة بومب 100', exact: true })).toHaveCount(0);
});

const user = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', aud: 'authenticated', role: 'authenticated', email: 'fixture@example.test', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-10-01T00:00:00Z', identities: [], is_anonymous: false };
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: user.id, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.isolated_test_signature`;
async function signIn(page: Page) {
  await page.getByLabel('البريد الإلكتروني', { exact: true }).fill(user.email);
  await page.getByLabel('كلمة المرور', { exact: true }).fill('isolated-password');
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).click();
}
function authReply(route: Route, path: string) {
  if (path.endsWith('/token')) return reply(route, { access_token: token, token_type: 'bearer', expires_in: 3600, refresh_token: 'isolated_fixture', user });
  if (path.endsWith('/user')) return reply(route, user);
  return null;
}
test('guest login returns to the chosen brew review without writing a result automatically', async ({ page }) => {
  let writes = 0;
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const path = new URL(route.request().url()).pathname;
    const auth = authReply(route, path); if (auth) return auth;
    if (route.request().method() === 'POST' && path.includes('record_brew')) writes++;
    return reply(route, path.endsWith('/recipes') || path.endsWith('/rpc/search_public_recipes') ? [records[0]] : [], 200, 1);
  });
  await page.goto('/'); await openRecipeLibrary(page, 'ar');
  await page.getByRole('button', { name: 'وصفة بومب 0', exact: true }).click();
  await page.getByRole('button', { name: 'سجّل نتيجة تحضيري', exact: true }).click();
  await page.getByRole('button', { name: 'رجوع', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'وصفة بومب 0', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'سجّل نتيجة تحضيري', exact: true }).click();
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'كيف كان الكوب؟', exact: true })).toBeVisible();
  expect(writes).toBe(0);
});

test('scanner shows the printed short year in Arabic and suppresses stale freshness advice', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-01T12:00:00Z'));
  let roastDate = '١ ديسمبر ٢٥';
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const path = new URL(route.request().url()).pathname;
    const auth = authReply(route, path);
    if (auth) return auth;
    if (path.endsWith('/functions/v1/coffee-label-reader')) {
      expect(route.request().headers()['x-label-consent']).toBe('openai-label-v1:allow');
      return reply(route, { api: 1, reading: { fields: {
        origin: { value: 'Yemen', confidence: 'high' }, roast_date: { value: roastDate, confidence: 'high' },
      }, notes: { value: [], confidence: 'high' } } });
    }
    return reply(route, path.endsWith('/beans') ? [bean] : []);
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'حسابي', exact: true }).click();
  await signIn(page);
  await expect(page.getByTestId('account-screen')).toBeVisible();
  await openRecipeLibrary(page, 'ar');
  await page.getByRole('button', { name: 'صوّر البن واختر الوصفة', exact: true }).click();
  const panel = page.getByTestId('coffee-label-scanner');
  await panel.getByRole('button', { name: 'موافق، فعّلها', exact: true }).click();
  const photo = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6khAAAAAASUVORK5CYII=', 'base64');
  async function readPhoto() {
    const chooser = page.waitForEvent('filechooser');
    await panel.getByRole('button', { name: 'اختيار صورة', exact: true }).click();
    await (await chooser).setFiles({ name: 'label.png', mimeType: 'image/png', buffer: photo });
  }
  const summary = panel.getByTestId('coffee-label-summary');
  await readPhoto();
  await expect(summary).toContainText('قبل 365 يوم');
  await expect(summary).not.toContainText('محمّص اليوم');
  await expect(summary).not.toContainText('طازج جدًا');
  roastDate = 'Nov 20 25';
  await readPhoto();
  await expect(summary).toContainText(roastDate);
  await expect(summary).not.toContainText('قبل');
  roastDate = 'Dec 1 26';
  await readPhoto();
  await expect(summary).toContainText('محمّص اليوم');
  await expect(summary).toContainText('طازج جدًا');
});

test('a bag that names only its roaster is looked up online and the member picks the coffee', async ({ page }) => {
  const lookups: unknown[] = [];
  await page.route('https://mobilefixture.supabase.co/**', async route => {
    const path = new URL(route.request().url()).pathname;
    const auth = authReply(route, path);
    if (auth) return auth;
    if (path.endsWith('/functions/v1/coffee-label-reader')) {
      const body = route.request().postDataJSON();
      if (body.lookup) {
        lookups.push(body.lookup);
        await new Promise(resolve => setTimeout(resolve, 600));
        return reply(route, { api: 1, lookup: { status: 'several', candidates: [
          { name: 'Ethiopia Guji', origin: 'Ethiopia', region: 'Guji', variety: 'Heirloom', process: 'washed', roast: 'light', altitude: '2100 masl', notes: ['jasmine', 'peach'], source_url: 'https://kavoholik.sk/ethiopia-guji' },
          { name: 'Colombia Huila', origin: 'Colombia', region: 'Huila', variety: 'Caturra', process: 'natural', roast: 'medium', altitude: '', notes: ['cocoa'], source_url: 'https://kavoholik.sk/colombia-huila' },
        ] } });
      }
      return reply(route, { api: 1, reading: { fields: { roaster: { value: 'Kávoholik', confidence: 'high' } }, notes: { value: [], confidence: 'low' } } });
    }
    return reply(route, path.endsWith('/beans') ? [bean] : []);
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'حسابي', exact: true }).click();
  await signIn(page);
  await expect(page.getByTestId('account-screen')).toBeVisible();
  await openRecipeLibrary(page, 'ar');
  await page.getByRole('button', { name: 'صوّر البن واختر الوصفة', exact: true }).click();
  const panel = page.getByTestId('coffee-label-scanner');
  await panel.getByRole('button', { name: 'موافق، فعّلها', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await panel.getByRole('button', { name: 'اختيار صورة', exact: true }).click();
  await (await chooser).setFiles({ name: 'label.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6khAAAAAASUVORK5CYII=', 'base64') });
  await expect(panel.getByTestId('coffee-web-lookup')).toBeVisible();
  const choices = panel.getByTestId('coffee-web-choices');
  await expect(choices).toContainText('أي بن عندك من Kávoholik؟');
  expect(lookups).toEqual([expect.objectContaining({ roaster: 'Kávoholik', name: '' })]);
  await choices.getByRole('button', { name: 'Ethiopia Guji · Ethiopia', exact: true }).click();
  await expect(panel.getByLabel('اسم البن', { exact: true })).toHaveValue('Ethiopia Guji');
  await expect(panel.getByLabel('منشأ البن', { exact: true })).toHaveValue('Ethiopia');
  await expect(panel.getByTestId('coffee-web-source')).toContainText('kavoholik.sk');
  await expect(panel.getByTestId('coffee-web-choices')).toHaveCount(0);
});

test('bag serving filters find a recipe beyond page one and Arabic decimal weights stay exact', async ({ page }) => {
  const bag = { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', legacy_bean_id: bean.id, roasted_product_id: null, preferred_recipe_id: null, remaining_weight_grams: 100, original_weight_grams: 250, opened_at: null, updated_at: '2026-10-06T00:00:00Z', created_at: '2026-10-06T00:00:00Z', brew_count: 0 };
  const calls: URL[] = []; const writes: any[] = [];
  const lateIced = { ...recipe(100, 'unknown'), source_brew_parameters: { discovery: { serving_style: 'iced' } } };
  const bagRecords = [...records.slice(0, 42), lateIced, records[43]];
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const url = new URL(route.request().url()); const path = url.pathname;
    const auth = authReply(route, path); if (auth) return auth;
    if (path.endsWith('/user_bean_inventory')) {
      if (route.request().method() === 'PATCH') {
        expect(url.searchParams.get('id')).toBe('eq.' + bag.id);
        expect(url.searchParams.get('user_id')).toBe('eq.' + user.id);
        const patch = route.request().postDataJSON();
        writes.push(patch);
        Object.assign(bag, patch);
        return reply(route, { id: bag.id });
      }
      expect(url.searchParams.get('archived_at')).toBe('is.null');
      return reply(route, [bag]);
    }
    if (path.endsWith('/rpc/recipes_for_coffee')) {
      expect(route.request().postDataJSON()).toEqual({ p_bean_id: bean.id }); calls.push(url);
      const style = url.searchParams.get('or')?.includes('serving_style.in.(iced,cold)') ? 'cold_or_iced' : url.searchParams.get('or')?.match(/serving_style.eq.(hot|iced|cold)/)?.[1];
      const method = url.searchParams.get('brew_method')?.replace(/^eq\./, '');
      const offset = Number(url.searchParams.get('offset') ?? 0);
      const matching = bagRecords.filter(row => { const serving = ['hot', 'iced', 'cold'].includes(row.serving_style) ? row.serving_style : row.source_brew_parameters.discovery.serving_style; return (!style || (style === 'cold_or_iced' ? ['iced','cold'].includes(serving) : serving === style)) && (!method || row.brew_method === method); });
      return reply(route, matching.slice(offset, offset + 30), 200, matching.length);
    }
    return reply(route, path.endsWith('/beans') ? [bean] : path.endsWith('/recipes') ? [records[0]] : []);
  });
  await page.goto('/'); await page.getByRole('button', { name: 'حسابي', exact: true }).click(); await signIn(page);
  await expect(page.getByTestId('account-screen')).toBeVisible();
  await openBrew(page);
  await page.getByRole('button', { name: 'بارد ومثلّج', exact: true }).click();
  await expect(page.getByText('وصفة بومب 100', { exact: true })).toBeVisible();
  await expect(page.getByText('وصفة بومب 0', { exact: true })).toHaveCount(0);
  expect(calls.at(-1)?.searchParams.get('offset')).toBe('0');
  await expect(page.getByText('وصفة بومب 101', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'الرئيسية', exact: true }).click();
  await page.getByRole('button', { name: /^أكياسي —/ }).click();
  await page.getByRole('button', { name: 'تعديل بيانات الكيس', exact: true }).click();
  await page.getByLabel('تاريخ التحميص YYYY-MM-DD', { exact: true }).fill('2025-12-01');
  await page.getByLabel('وزن الكيس الأصلي (غرام)', { exact: true }).fill('٢٥٠٫٥');
  await page.getByLabel('الكمية المتبقية (غرام)', { exact: true }).fill('٣٠٠');
  await page.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(page.getByText('أدخل وزنًا صحيحًا؛ المتبقي لا يتجاوز وزن الكيس الأصلي.', { exact: true })).toBeVisible();
  expect(writes).toHaveLength(0);
  await page.getByLabel('الكمية المتبقية (غرام)', { exact: true }).fill('١٨٫٥');
  await page.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0].original_weight_grams).toBe(250.5);
  expect(writes[0].remaining_weight_grams).toBe(18.5);
  await expect(page.getByRole('button', { name: 'تعديل بيانات الكيس', exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: /^أكياسي —/ }).click();
  await page.getByRole('button', { name: 'تعديل بيانات الكيس', exact: true }).click();
  await expect(page.getByLabel('تاريخ التحميص YYYY-MM-DD', { exact: true })).toHaveValue('2025-12-01');
  await expect(page.getByLabel('وزن الكيس الأصلي (غرام)', { exact: true })).toHaveValue('250.5');
});

for (const reader of ['device', 'smart'] as const) {
  test(`scanned bag details can be reviewed, saved and reopened using the ${reader} reader`, async ({ page }) => {
    test.setTimeout(120000);
    const bag = { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', user_id: user.id,
      legacy_bean_id: bean.id, roasted_product_id: null, original_weight_grams: 150,
      remaining_weight_grams: 70, roast_date: '2024-09-10', opened_at: null,
      updated_at: '2025-01-15T12:00:00Z', created_at: '2025-01-15T12:00:00Z', brew_count: 0 };
    let writes = 0, remoteReads = 0;
    await page.route('https://mobilefixture.supabase.co/**', route => {
      const url = new URL(route.request().url());
      const auth = authReply(route, url.pathname);
      if (auth) return auth;
      if (url.pathname.endsWith('/coffee-label-reader') && route.request().method() === 'POST') {
        remoteReads++;
        expect(reader).toBe('smart');
        expect(route.request().headers()['x-label-consent']).toBe('openai-label-v1:allow');
        return reply(route, { api: 1, reading: { fields: {
          roast_date: { value: '03/04/25', confidence: 'high' }, weight: { value: '٠٫٢٥٠٥ كغ', confidence: 'high' },
        }, notes: { value: [] } } });
      }
      if (url.pathname.endsWith('/user_bean_inventory')) {
        expect(url.searchParams.get('user_id')).toBe('eq.' + user.id);
        if (route.request().method() === 'PATCH') {
          expect(url.searchParams.get('id')).toBe('eq.' + bag.id);
          writes++;
          Object.assign(bag, route.request().postDataJSON());
          return reply(route, { id: bag.id });
        }
        return reply(route, [bag]);
      }
      return reply(route, url.pathname.endsWith('/beans') ? [bean] : []);
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'حسابي', exact: true }).click();
    await signIn(page);
    await expect(page.getByTestId('account-screen')).toBeVisible();
    async function editBag() {
      await page.getByRole('button', { name: 'الرئيسية', exact: true }).click();
      await page.getByRole('button', { name: /^أكياسي —/ }).click();
      await page.getByRole('button', { name: 'تعديل بيانات الكيس', exact: true }).click();
    }
    await editBag();
    const scan = page.getByRole('button', { name: 'قراءة بيانات الكيس', exact: true });
    const panel = page.getByTestId('coffee-label-scanner');
    await scan.click();
    await panel.getByRole('button', { name: 'إغلاق', exact: true }).click();
    const weight = page.getByLabel('وزن الكيس الأصلي (غرام)', { exact: true });
    const date = page.getByLabel('تاريخ التحميص YYYY-MM-DD', { exact: true });
    await expect(weight).toHaveValue('150');
    await scan.click();
    await panel.getByRole('button', { name: reader === 'device' ? 'لا، على جهازي فقط' : 'موافق، فعّلها', exact: true }).click();
    const image = await page.evaluate(() => {
      const canvas = document.createElement('canvas'); canvas.width = 1300; canvas.height = 500;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = 'white'; ctx.fillRect(0, 0, 1300, 500); ctx.fillStyle = 'black'; ctx.font = '52px Arial';
      ['Test Estate Coffee', 'Roast date: Nov 20 25', 'Net weight: 250.5 g'].forEach((line, i) => ctx.fillText(line, 60, 100 + 125 * i));
      return canvas.toDataURL().split(',')[1];
    });
    const chooser = page.waitForEvent('filechooser');
    await panel.getByRole('button', { name: 'اختيار صورة', exact: true }).click();
    await (await chooser).setFiles({ name: 'inventory.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') });
    if (reader === 'device') await panel.getByRole('button', { name: 'قراءة الصورة كاملة', exact: true }).click();
    await expect(panel).toHaveCount(0, { timeout: 90000 });
    const expectedDate = reader === 'device' ? '2025-11-20' : '2024-09-10';
    await expect(date).toHaveValue(expectedDate);
    await expect(weight).toHaveValue('250.5');
    await expect(page.getByLabel('الكمية المتبقية (غرام)', { exact: true })).toHaveValue('70');
    expect(remoteReads).toBe(reader === 'device' ? 0 : 1);
    expect(writes).toBe(0);
    await weight.fill('٢٤٩٫٥');
    await page.getByRole('button', { name: 'حفظ', exact: true }).click();
    await expect(page.getByRole('button', { name: 'تعديل بيانات الكيس', exact: true })).toBeVisible();
    expect(writes).toBe(1);
    await page.reload();
    await editBag();
    await expect(date).toHaveValue(expectedDate);
    await expect(weight).toHaveValue('249.5');
    await expect(page.getByLabel('الكمية المتبقية (غرام)', { exact: true })).toHaveValue('70');
  });
}

test('device storage failure is visible and does not report a recipe as saved', async ({ page }) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key.startsWith('beanmora-recipe-shelf-v1:')) throw new DOMException('Isolated fixture quota', 'QuotaExceededError');
      original.call(this, key, value);
    };
  });
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const path = new URL(route.request().url()).pathname;
    return reply(route, path.endsWith('/recipes') || path.endsWith('/rpc/search_public_recipes') ? [records[0]] : [], 200, 1);
  });
  await page.goto('/'); await openRecipeLibrary(page, 'ar');
  await page.getByRole('button', { name: 'وصفة بومب 0', exact: true }).click();
  await page.getByRole('button', { name: 'حفظ الوصفة على الجهاز', exact: true }).click();
  await expect(page.getByText(/تعذّر الحفظ/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'حفظ الوصفة على الجهاز', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'إزالة الوصفة من المحفوظة', exact: true })).toHaveCount(0);
});


test('restored pre-review saved recipes stay readable without republishing their old cover images', async ({ page }) => {
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const path = new URL(route.request().url()).pathname;
    return reply(route, path.endsWith('/recipes') || path.endsWith('/rpc/search_public_recipes') ? [records[42]] : [], 200, 1);
  });
  await page.goto('/'); await openRecipeLibrary(page, 'ar');
  await page.getByRole('button', { name: 'وصفة بومب 100', exact: true }).click();
  await page.getByRole('button', { name: 'حفظ الوصفة على الجهاز', exact: true }).click();
  await expect(page.getByRole('button', { name: 'إزالة الوصفة من المحفوظة', exact: true })).toBeEnabled();
  let oldCoverRequests = 0;
  await page.route('https://unreviewed-fixture.example/**', route => { oldCoverRequests++; return route.abort(); });
  const saved = await page.evaluate(() => {
    const key = Object.keys(localStorage).find(k => k.startsWith('beanmora-recipe-shelf-v1:'))!;
    const data = JSON.parse(localStorage.getItem(key)!);
    for (const entry of data.entries) for (const recipe of Object.values(entry.snapshots) as Record<string, unknown>[]) {
      delete recipe.contentRevision;
      recipe.coverUrl = 'https://unreviewed-fixture.example/recipe-cover.jpg';
    }
    const value = JSON.stringify(data); localStorage.setItem(key,value); return {key,value};
  });
  await page.reload();
  await page.getByRole('button', { name: 'وصفاتي المحفوظة', exact: true }).click();
  const shelf = page.getByTestId('saved-recipe-library');
  await expect(shelf.getByRole('button',{name:'وصفة بومب 100',exact:true})).toBeVisible();
  await shelf.getByRole('button',{name:'وصفة بومب 100',exact:true}).click();
  await expect(page.getByTestId('recipe-detail')).toContainText('288');
  await expect(page.getByTestId('recipe-detail')).toContainText('اتّبع خطوات المصدر.');
  expect(await page.evaluate(key=>localStorage.getItem(key),saved.key)).toBe(saved.value);
  expect(oldCoverRequests).toBe(0);
});

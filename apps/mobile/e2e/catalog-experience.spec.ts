import { openCoffeeShortcut } from './navigation';
import { setLanguage } from "./settings";
import { expect, test, type Route } from "@playwright/test";
const bean = {
  id: "12121212-1212-4212-8212-121212121212",
  slug: "locale-bean",
  name_ar: "بن التجربة",
  name_en: "Test coffee",
  description_ar: "تفاصيل البن بالعربية",
  description_en: "Coffee details in English",
  requires_review: false,
  is_published: true,
  suitable_for_v60: true,
  flavors: [],
  roaster_id: "roaster",
  roaster: { name_ar: "محمصة راوي", name_en: "Rawi Coffee" },
  images: [],
};
const recipe = {
  id: "34343434-3434-4434-8434-343434343434",
  title: "Test recipe",
  title_ar: "وصفة التجربة",
  brew_method: "v60",
  visibility: "public",
  recipe_type: "community",
  dose_grams: 15,
  water_grams: 250,
  notes: "English recipe notes",
  notes_ar: "ملاحظات الوصفة بالعربية",
  steps: [
    {
      step_number: 1,
      title: "Bloom",
      title_ar: "التزهير",
      description: "Pour water",
      description_ar: "صب الماء",
    },
  ],
  sources: [],
  equipment: [],
  flavor_notes: [],
};
const equipment = {
  id: "56565656-5656-4565-8565-565656565656",
  name: "Test grinder",
  category: "grinder",
  requires_review: false,
  suitable_brew_methods: ["v60"],
  brand: { name: "Fixture" },
  specifications: {
    catalog: {
      schema_version: 1,
      name_ar: "طاحونة التجربة",
      description_ar: "تفاصيل الطاحونة بالعربية",
      description_en: "Grinder details in English",
    },
  },
};
async function fixture(route: Route) {
  const path = new URL(route.request().url()).pathname;
  const rows = path.endsWith("/beans")
    ? [bean]
    : path.endsWith("/recipes") || path.endsWith("/rpc/search_public_recipes")
      ? [recipe]
      : path.endsWith("/equipment_models")
        ? [equipment]
        : path.endsWith("/roasters")
          ? [
              {
                id: "roaster",
                slug: "rawi",
                website_url: "https://example.com/rawi",
                source_url: "https://example.com/rawi",
                name_ar: "محمصة راوي",
                name_en: "Rawi Coffee",
                country: "Kuwait",
                requires_review: false,
              },
            ]
          : [];
  return route.fulfill({
    status: 200,
    contentType: "application/json",
    headers: {
      "content-range": rows.length
        ? `0-${rows.length - 1}/${rows.length}`
        : "*/0",
      "access-control-expose-headers": "content-range",
    },
    body: JSON.stringify(rows),
  });
}
test("switching language preserves each selected detail and translates in place", async ({
  page,
}) => {
  await page.route("https://mobilefixture.supabase.co/**", fixture);
  await page.goto("/");
  await page
    .getByRole("button", { name: "البن والإيحاءات", exact: true })
    .click();
  await page.getByRole("button", { name: "بن التجربة", exact: true }).click();
  await setLanguage(page, "en");
  await expect(
    page.getByRole("heading", { name: "Test coffee", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Coffee details in English", { exact: true }),
  ).toBeVisible();
  await setLanguage(page, "ar");
  await expect(
    page.getByRole("heading", { name: "بن التجربة", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByTestId("coffee-photo-unavailable").first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "رجوع", exact: true }).click();
  await page
    .getByRole("button", { name: "مكتبة الوصفات", exact: true })
    .click();
  await page.getByRole("button", { name: "وصفة التجربة", exact: true }).click();
  await setLanguage(page, "en");
  await expect(
    page.getByRole("heading", { name: "Test recipe", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Recipe and source details", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Brew method guide", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "Equipment", exact: true }).click();
  await page
    .getByRole("button", { name: /Test grinder/ })
    .first()
    .click();
  await setLanguage(page, "ar");
  await expect(
    page.getByRole("heading", { name: "طاحونة التجربة", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByTestId("equipment-model-information").getByText("تفاصيل الطاحونة بالعربية", { exact: true }),
  ).toBeVisible();
});
test("compact navigation and capsule systems fit 320px; guest contributions require login", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.route("https://mobilefixture.supabase.co/**", fixture);
  await page.goto("/");
  const nav = page.getByTestId("library-navigation");
  expect(await nav.evaluate((e) => e.clientWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.getByRole("button", { name: "الكبسولات", exact: true }).click();
  await page
    .getByRole("button", { name: "نظام الماكينة: كل الأنظمة", exact: true })
    .click();
  await page
    .getByRole("button", { name: "نسبريسو فيرتو", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "نظام الماكينة: نسبريسو فيرتو", exact: true }),
  ).toBeVisible();
  const catalog = page.getByTestId("capsule-catalog");
  const cards = catalog.getByTestId("capsule-product-card");
  await expect(cards.first()).toBeVisible();
  for (const card of await cards.all()) await expect(card).toContainText("نسبريسو فيرتو");
  await expect(catalog.getByText("نسبريسو أوريجينال", { exact: true })).toHaveCount(0);
  await expect(catalog.getByText("مصدر التوافق", { exact: true })).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await openCoffeeShortcut(page, 'إضافة بن');
  await expect(
    page.getByText("سجّل دخولك لإضافة وصفة أو بن وصورته.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "حفظ", exact: true }),
  ).toHaveCount(0);
});

test('coffee detail shares its source and tasting notes and keeps grind settings on screen', async ({ page }) => {
  const source = 'https://lacabra.com/products/kii';
  const coffee = {
    ...bean, name_ar: 'كي', name_en: 'Kii', source_url: source, origin_country: 'Kenya',
    process: 'washed', suitable_for_xbloom: true,
    roaster: { name_ar: 'لا كابرا', name_en: 'La Cabra', website_url: 'https://lacabra.com/' },
    flavors: ['Redcurrant', 'Black tea', 'Molasses'].map(flavor => ({ flavor })),
  };
  const machineRecipes = ['Studio', 'Original'].map((model, index) => ({
    ...recipe, id: index ? '98989898-9898-4989-8989-989898989898' : recipe.id,
    bean_id: coffee.id, title: 'Kii ' + model, title_ar: 'كي ' + model,
    brew_method: 'xbloom', grinder_setting: index ? '27' : '67',
    recipe_type: 'official_manufacturer', source_brew_parameters: { model },
    sources: [{ source_url: 'https://example.com/recipe', source_name: model, data_confidence: 'official' }],
  }));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: async (data: ShareData) => {
      document.body.dataset.sharedCoffee = JSON.stringify(data);
    } });
  });
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/beans')) return route.fulfill({ json: [coffee] });
    if (path.endsWith('/recipes') || path.endsWith('/rpc/recipes_for_coffee')) {
      return route.fulfill({ json: machineRecipes });
    }
    return fixture(route);
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'البن والإيحاءات', exact: true }).click();
  await page.getByRole('button', { name: 'كي', exact: true }).click();
  await expect(page.getByText('إيحاءات المحمصة', { exact: true }).first()).toBeVisible();
  await page.getByTestId('app-header').getByRole('button', { name: 'مشاركة', exact: true }).click();
  const shared = JSON.parse((await page.locator('body').getAttribute('data-shared-coffee'))!);
  expect(shared.url).toMatch(/^https:\/\/beanmora-mobile\.expo\.app\/(bean|product)\/[0-9a-f-]{36}$/);
  // Only the BeanMora link is shared, not the roaster's page.
  expect(shared.text).not.toContain(source);
  for (const word of ['كي', 'لا كابرا', 'كينيا', 'مغسول', 'كشمش أحمر', 'شاي أسود', 'دبس']) expect(shared.text).toContain(word);
  const footer = page.getByTestId('coffee-detail-sources');
  await expect(footer.getByRole('button')).toHaveCount(1);
  await page.evaluate(() => { window.open = (url) => {
    document.body.dataset.openedLink = String(url);
    return null;
  }; });
  await footer.getByRole('button', { name: 'موقع المحمصة' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-opened-link', 'https://lacabra.com/');
  const grind = page.getByTestId('coffee-grinder-settings');
  await grind.getByRole('button', { name: 'درجات الطحن لهذا البن' }).click();
  await expect(grind).toContainText('67');
  await expect(grind).toContainText('27');
  await expect(grind.getByRole('button')).toHaveCount(1);
  await page.getByRole('button', { name: /^جهاز xBloom/ }).click();
  await page.getByRole('button', { name: 'ستوديو', exact: true }).click();
  await expect(grind).toContainText('67');
  await expect(grind).not.toContainText('27');
});

test('roaster details link to the roaster website once', async ({ page }) => {
  await page.route('https://mobilefixture.supabase.co/**', fixture);
  await page.goto('/');
  await page.getByTestId('library-navigation').getByRole('button', { name: 'المحامص', exact: true }).click();
  await page.getByRole('button', { name: 'محمصة راوي', exact: true }).click();
  const website = page.getByRole('button', { name: 'موقع المحمصة', exact: true });
  await expect(website).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'مصدر معلومات المحمصة', exact: true })).toHaveCount(0);
  await page.evaluate(() => {
    window.open = url => { document.body.dataset.roasterWebsite = String(url); return null; };
  });
  await website.click();
  await expect(page.locator('body')).toHaveAttribute('data-roaster-website', 'https://example.com/rawi');
});

test('the coffee header saves, restores and removes a member favorite', async ({ page }) => {
  const user = { id: '33333333-3333-4333-8333-333333333333', aud: 'authenticated', role: 'authenticated',
    email: 'fixture@example.test', app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: {}, identities: [], created_at: '2026-09-01T00:00:00Z', is_anonymous: false };
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const token = [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: user.id, role: user.role,
    exp: Math.floor(Date.now() / 1000) + 3600 }), 'fixture_signature'].join('.');
  let saved = false;
  const writes: string[] = [];
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/token')) return route.fulfill({ json: { access_token: token,
      token_type: 'bearer', expires_in: 3600, refresh_token: 'isolated_refresh_fixture', user } });
    if (url.pathname.endsWith('/user')) return route.fulfill({ json: user });
    if (!url.pathname.endsWith('/bean_saves')) return fixture(route);
    const method = route.request().method();
    if (method === 'POST') {
      expect(route.request().postDataJSON()).toMatchObject({ user_id: user.id, bean_id: bean.id });
      saved = true;
      writes.push(method);
    } else if (method === 'DELETE') {
      expect(url.searchParams.get('bean_id')).toBe('eq.' + bean.id);
      expect(url.searchParams.get('user_id')).toBe('eq.' + user.id);
      saved = false;
      writes.push(method);
    }
    return route.fulfill({ json: saved ? [{ bean_id: bean.id }] : [] });
  });
  await page.goto('/');
  await setLanguage(page, 'en');
  await page.getByRole('button', { name: 'Account', exact: true }).click();
  await page.getByLabel('Email', { exact: true }).fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill('isolated-fixture-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByTestId('account-screen')).toBeVisible();
  const openBean = async () => {
    await page.getByTestId('bottom-navigation').getByRole('button', { name: 'Home', exact: true }).click();
    await page.getByRole('button', { name: 'Coffee & taste', exact: true }).click();
    await page.getByRole('button', { name: 'Test coffee', exact: true }).click();
  };
  const header = page.getByTestId('app-header');
  const save = header.getByRole('button', { name: 'Save: Test coffee', exact: true });
  const unsave = header.getByRole('button', { name: 'Unsave: Test coffee', exact: true });
  await openBean();
  await save.click();
  await expect(unsave).toBeVisible();
  await page.reload();
  await openBean();
  await unsave.click();
  await expect(save).toBeVisible();
  expect(writes).toEqual(['POST', 'DELETE']);
});

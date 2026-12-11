import { setLanguage } from './settings';
import { openBrew } from './navigation';
import { test, expect } from '@playwright/test';

const bean = {
  id:'77777777-7777-4777-8777-777777777773',slug:'isolated-coffee',name_en:'Isolated blend',name_ar:'خلطة التجربة',
  requires_review:false,is_published:true,suitable_for_xbloom:true,suitable_for_v60:true,
  source_url:'https://source-fixture.test/coffee',roaster:{name_en:'Fixture roaster',name_ar:'محمصة التجربة'},
  flavors:[{flavor:'Sweet citrus'},{flavor:'Cocoa'}],sensory_profile:{source_url:'https://source-fixture.test/coffee',body_description:'Full-bodied',body_description_ar:'ممتلئ'},
};
const recipes=Array.from({length:15},(_,i)=>({
  id:'88888888-8888-4888-8888-'+String(i).padStart(12,'0'),title:`Complete source program ${i}`,title_ar:`وصفة المصدر ${i}`,
  brew_method:'xbloom',visibility:'public',recipe_type:'community',bean_id:null,roasted_product_id:null,
  dose_grams:null,water_grams:null,water_temp_c:null,total_time_seconds:null,
  cover_image_url:i===1?'https://broken-photo.test/cover.jpg':null, cover_image_usage_status:'rights_confirmed',cover_image_permission_ref:'fixture-only-permission',
  source_brew_parameters:{dose:15,water_ml:225,grind_size:60,model:'Original',pours:[{volume:50,temperature:88},{volume:70,temperature:87},{volume:75,temperature:87},{volume:30,temperature:85}]},
  sources:[{source_url:'https://source-fixture.test/recipe/'+i,source_name:'Recipe publisher'}],steps:[],equipment:[],
}));

for (const width of [320,1536]) test(`xBloom covers, source facts, short pagination and honest sensory at ${width}px`,async({page},testInfo)=>{
  await page.setViewportSize({width,height:1024});
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://broken-photo.test/**',r=>r.abort());
  const pages:number[]=[];
  await page.route('https://mobilefixture.supabase.co/**',async route=>{
    const url=new URL(route.request().url());let data:unknown[]=[];
    if(url.pathname.endsWith('/beans')) data=[bean];
    if(url.pathname.endsWith('/rpc/search_public_recipes_v2')) {
      expect(route.request().postDataJSON().p_bean_id).toBe(bean.id);
      return route.fulfill({status:200,contentType:'application/json',headers:{'content-range':'*/0','access-control-expose-headers':'content-range'},body:'[]'});
    }
    if(url.pathname.endsWith('/rpc/search_public_recipes')){
      const limit=Number(url.searchParams.get('limit'));expect(limit).toBe(12);
      const offset=Number(url.searchParams.get('offset')||0);pages.push(offset);data=recipes.slice(offset,offset+limit);
      return route.fulfill({status:200,contentType:'application/json',headers:{'content-range':`${offset}-${offset+data.length-1}/${recipes.length}`,'access-control-expose-headers':'content-range'},body:JSON.stringify(data)});
    }
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
  });
  await page.goto('/');
  await page.getByRole('button',{name:'xBloom',exact:true}).first().click();
  await expect(page.getByTestId('method-picker')).toBeVisible();
  await expect(page.getByTestId('xbloom-hero-photo')).toHaveCount(0);
  const first=page.getByRole('button',{name:recipes[0].title_ar,exact:true});
  await expect(first).toContainText('15 g');await expect(first).toContainText('225 ml');
  await expect(first).toContainText('85–88°C');await expect(first).toContainText('60');
  await expect(first.getByTestId('method-photo-xbloom')).toBeVisible();
  await expect(page.getByRole('button',{name:recipes[1].title_ar,exact:true}).getByTestId('method-photo-xbloom')).toBeVisible();
  await expect(page.getByRole('button',{name:recipes[12].title_ar,exact:true})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:testInfo.outputPath(`xbloom-${width}.png`)});
  await page.getByRole('button',{name:'المزيد من الوصفات',exact:true}).click();
  await expect(page.getByRole('button',{name:recipes[14].title_ar,exact:true})).toBeVisible();
  expect(pages).toEqual([0,12]);
  await page.getByRole('button',{name:'الرئيسية',exact:true}).click();
  await page.getByRole('button',{name:bean.name_ar,exact:true}).click();
  const sensory=page.getByTestId('coffee-sensory');await expect(sensory).toContainText('ممتلئ');
  await expect(sensory).toContainText('حمضيات حلوة');await expect(sensory).toContainText('كاكاو');
  await expect(sensory.getByText('غير محددة',{exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'استكشف وصفات xBloom',exact:true})).toBeEnabled();
  await expect(page.getByText('—',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'استكشف وصفات xBloom',exact:true}).click();
  await expect(page.getByTestId('recipe-coffee-context')).toContainText(bean.name_ar);
  await expect(page.getByRole('button',{name:recipes[0].title_ar,exact:true})).toHaveCount(0);expect(errors).toEqual([]);
});

test('a sourced general starter is usable and remains clearly separated from an exact coffee recipe',async({page})=>{
  const guide={...recipes[0],id:'99999999-9999-4999-8999-999999999999',title:'General V60 guide',title_ar:'دليل V60 العام',brew_method:'v60',recipe_type:'official_manufacturer',dose_grams:15,water_grams:250,water_temp_c:92,total_time_seconds:180,source_brew_parameters:{},steps:[{step_number:1,title:'Bloom',title_ar:'التزهير',description:'Follow the published guide'}]};
  await page.route('https://mobilefixture.supabase.co/**',route=>{
    const url=new URL(route.request().url());
    const rows=url.pathname.endsWith('/beans')?[{...bean,suitable_for_xbloom:false}]:url.pathname.endsWith('/recipes')&&url.searchParams.get('source_coffee_name')==='is.null'?[guide]:[];
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(rows)});
  });
  await page.goto('/');await page.getByRole('button',{name:bean.name_ar,exact:true}).click();
  await expect(page.getByRole('heading',{name:'وصفة بداية عامة',exact:true})).toBeVisible();
  await expect(page.getByTestId('coffee-general-recipe')).toContainText('دليل عام');
  await expect(page.getByText('250 g',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'ابدأ التحضير مع V60',exact:true}).click();
  await expect(page.getByTestId('recipe-detail')).toContainText(guide.title_ar);
});

test('an owned bag keeps the xBloom source water unit and present facts in Brew my coffee',async({page})=>{
  const user={id:'33333333-3333-4333-8333-333333333333',aud:'authenticated',role:'authenticated',email:'bag-fixture@example.test',app_metadata:{provider:'email',providers:['email']},user_metadata:{},created_at:'2026-09-01T00:00:00Z',identities:[],is_anonymous:false};
  const encode=(v:object)=>Buffer.from(JSON.stringify(v)).toString('base64url');
  const token=`${encode({alg:'HS256',typ:'JWT'})}.${encode({sub:user.id,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})}.isolated_test_signature`;
  const recipe={...recipes[0],bean_id:bean.id};
  const bag={id:'66666666-6666-4666-8666-666666666666',user_id:user.id,legacy_bean_id:bean.id,roasted_product_id:null,remaining_weight_grams:250,last_grind_setting:'4.2',preferred_recipe_id:recipe.id,opened_at:'2026-10-01T00:00:00Z',updated_at:'2026-10-01T00:00:00Z'};
  const scopedMethods:(string|null)[]=[];
  await page.route('https://mobilefixture.supabase.co/**',route=>{
    const url=new URL(route.request().url());const path=url.pathname;let data:unknown=[];
    if(path.endsWith('/token'))data={access_token:token,token_type:'bearer',expires_in:3600,refresh_token:'isolated_refresh_fixture',user};
    else if(path.endsWith('/user'))data=user;
    else if(path.endsWith('/beans'))data=[bean];
    else if(path.endsWith('/recipes'))data=[recipe];
    else if(path.endsWith('/rpc/recipes_for_coffee')){
      expect(route.request().postDataJSON()).toEqual({p_bean_id:bean.id});
      const selectedMethod=url.searchParams.get('brew_method');scopedMethods.push(selectedMethod);
      data=!selectedMethod||selectedMethod==='eq.xbloom'?[recipe]:[];
    }
    else if(path.endsWith('/user_bean_inventory'))data=[bag];
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
  });
  await page.goto('/');
  await setLanguage(page, 'en');
  await page.getByRole('button',{name:'Account',exact:true}).click();
  await page.getByLabel('Email',{exact:true}).fill(user.email);
  await page.getByLabel('Password',{exact:true}).fill('isolated-fixture-password');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByTestId('account-screen')).toBeVisible();
  await openBrew(page);
  await expect(page.getByText('Last grind: 4.2',{exact:true})).toBeVisible();
  await expect(page.getByText('xBloom · Saved best recipe',{exact:true})).toBeVisible();
  const facts=page.getByTestId('bag-brew-facts');
  await expect(facts).toContainText('15 g');await expect(facts).toContainText('225 ml');
  await expect(facts).toContainText('85–88°C');await expect(facts).toContainText('60');
  await expect(facts.getByText('225 g',{exact:true})).toHaveCount(0);
  await expect(facts.getByText('—',{exact:true})).toHaveCount(0);
  expect(scopedMethods[0]).toBeNull();
  await page.getByRole('button',{name:'Choose brew method: xBloom',exact:true}).click();
  await page.getByRole('button',{name:'V60',exact:true}).click();
  await expect(page.getByText('No exact recipe matches these choices',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Choose brew method: V60',exact:true}).click();
  await page.getByRole('button',{name:'xBloom',exact:true}).click();
  await expect(facts).toContainText('225 ml');
  await page.getByRole('button',{name:'Start this recipe',exact:true}).click();
  await expect(page.getByTestId('recipe-detail')).toContainText(recipe.title);
});

test('the unlicensed Oasis bag photo stays hidden without requesting its source CDN',async({page})=>{
  const photo='https://images.squarespace-cdn.com/content/v1/5626184ce4b0581ff0294cfe/1593350415515-UAU8BG9WMUYTUTU2LK6P/image-asset.jpeg';
  const oasis={...bean,slug:'crossbridge-oasis-blend',name_ar:'أوايسس بليند',image_url:photo,image_kind:'packaging',image_usage_status:'source_linked'};
  let remotePhotoRequests=0;
  await page.route(photo,route=>{remotePhotoRequests++;return route.abort();});
  await page.route('https://mobilefixture.supabase.co/**',route=>{
    const path=new URL(route.request().url()).pathname;
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(path.endsWith('/beans')?[oasis]:[])});
  });
  await page.goto('/');await page.getByRole('button',{name:oasis.name_ar,exact:true}).click();
  const image=page.getByTestId('coffee-product-photo');
  await expect(image).toHaveCount(0);
  await expect(page.getByTestId('coffee-photo-unavailable')).toBeVisible();
  expect(remotePhotoRequests).toBe(0);
});

test('xBloom planner applies machine and cup choices and opens the selected source recipe', async ({ page }) => {
  const requests: { model: string; cup: string | null; serving: string }[] = [];
  const program = { ...recipes[0], serving_style: 'hot', source_brew_parameters: { ...recipes[0].source_brew_parameters, model: 'Studio', cup_type: 'Omni' } };
  await page.route('https://mobilefixture.supabase.co/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/recipes') && route.request().method() === 'HEAD') {
      return route.fulfill({ status: 200, headers: { 'content-range': '*/3312', 'access-control-expose-headers': 'content-range' }, body: '' });
    }
    if (url.pathname.endsWith('/rpc/search_public_recipes')) {
      const body = route.request().postDataJSON();
      if (body.p_model) requests.push({ model: body.p_model, cup: url.searchParams.get('source_brew_parameters->>cup_type'), serving: body.p_serving_style });
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '0-0/1', 'access-control-expose-headers': 'content-range' }, body: JSON.stringify([program]) });
    }
    return route.fulfill({ contentType: 'application/json', body: '[]' });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'xBloom', exact: true }).first().click();
  // The generator stays closed until the person opens it.
  await page.getByTestId('xbloom-planner').getByRole('button', { name: 'اصنع وصفة xBloom لبنّك', exact: true }).click();
  const planner = page.getByTestId('xbloom-planner');
  await planner.getByLabel('اسم البن أو المحمصة (اختياري)', { exact: true }).fill('فراولة');
  // The generator always ends with a recipe built from published ones.
  // Each choice is one line; its questions open in a bottom sheet.
  const sheet = page.getByTestId('xbloom-sheet');
  await planner.getByRole('button', { name: /^المشروب: حار · \u2066?240 ml\u2069?$/ }).click();
  await sheet.getByRole('button', { name: '300 ml', exact: true }).click();
  await sheet.getByRole('button', { name: 'تم', exact: true }).click();
  await expect(planner.getByRole('button', { name: /^المشروب: حار · \u2066?300 ml\u2069?$/ })).toBeVisible();
  await planner.getByRole('button', { name: 'الإيحاء: بدون', exact: true }).click();
  await sheet.getByRole('button', { name: 'فراولة', exact: true }).click();
  await sheet.getByRole('button', { name: 'تم', exact: true }).click();
  await planner.getByRole('button', { name: 'حضّر الوصفة', exact: true }).click();
  const generated = planner.getByTestId('xbloom-generated');
  await expect(generated).toBeVisible();
  await expect(generated).toContainText('20 g');
  await expect(generated).toContainText('300 ml');
  await expect(generated).toContainText('1:15');
  await expect(generated).not.toContainText('undefined');
  await expect(generated.getByRole('button', { name: 'افتح في xBloom', exact: true })).toBeVisible();
  requests.length = 0;
  // The generated card lists the recipes it builds on, behind its details.
  await generated.getByRole('button', { name: 'مصدر الأرقام، وماذا تفعل إذا لم يكن الطعم مضبوطًا', exact: true }).click();
  await expect(generated.getByRole('button', { name: program.title_ar, exact: true })).toBeVisible();
  await planner.getByRole('button', { name: 'عرض الوصفات المنشورة لهذه الإعدادات', exact: true }).click();
  await expect(planner.getByRole('heading', { name: program.title_ar, exact: true })).toBeVisible();
  expect(requests).toEqual([{ model: 'Studio', cup: 'ilike.Omni', serving: 'hot' }]);
  await expect(page.getByText('إجمالي وصفات xBloom: 3,312', { exact: true })).toBeVisible();
  await planner.getByRole('button', { name: 'تفاصيل الوصفة', exact: true }).click();
  await expect(page.getByTestId('recipe-detail')).toBeVisible();
  await expect(page.getByTestId('recipe-detail').getByTestId('method-photo-xbloom')).toBeVisible();
});

test('a search with no published match hands the coffee to the generator, which still returns a recipe', async ({ page }) => {
  const program = { ...recipes[0], serving_style: 'hot', source_brew_parameters: { dose: 15, water_ml: 240, grind_size: 55, model: 'Studio', cup_type: 'Omni',
    pours: [{ volume: 60, temperature: 93, pause_seconds: 20 }, { volume: 90, temperature: 92, pause_seconds: 15 }, { volume: 90, temperature: 90, pause_seconds: 10 }] } };
  await page.route('https://mobilefixture.supabase.co/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/recipes') && route.request().method() === 'HEAD') {
      return route.fulfill({ status: 200, headers: { 'content-range': '*/3312', 'access-control-expose-headers': 'content-range' }, body: '' });
    }
    if (url.pathname.endsWith('/rpc/search_public_recipes')) {
      const body = route.request().postDataJSON();
      // Nothing published is named like this coffee; the general pool for the machine exists.
      const found = body.p_query ? [] : [program];
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': found.length ? '0-0/1' : '*/0', 'access-control-expose-headers': 'content-range' }, body: JSON.stringify(found) });
    }
    return route.fulfill({ contentType: 'application/json', body: '[]' });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'xBloom', exact: true }).first().click();
  // The generator stays closed until the person opens it.
  await page.getByTestId('xbloom-planner').getByRole('button', { name: 'اصنع وصفة xBloom لبنّك', exact: true }).click();
  // A note with too few published recipes is invented on top of the general base, and says so.
  await page.getByTestId('xbloom-planner').getByRole('button', { name: 'الإيحاء: بدون', exact: true }).click();
  await page.getByTestId('xbloom-sheet').getByRole('button', { name: 'جوز الهند', exact: true }).click();
  await page.getByTestId('xbloom-sheet').getByRole('button', { name: 'تم', exact: true }).click();
  await page.getByLabel('ابحث عن وصفة', { exact: true }).fill('كوكونيت');
  await page.getByRole('button', { name: 'اصنع وصفة xBloom لـ«كوكونيت»', exact: true }).click();
  const generated = page.getByTestId('xbloom-planner').getByTestId('xbloom-generated');
  await expect(generated).toBeVisible();
  // The default 240 ml of water at the published 1:16.
  await expect(generated).toContainText('15 g');
  await expect(generated).toContainText('240 ml');
  await expect(generated).toContainText('1:16');
  await expect(generated).toContainText('وصفة مخترعة');
  await expect(generated).toContainText('«جوز الهند»');
  await expect(generated).not.toContainText('undefined');
});

test('a scanned bag with no published recipe nearby still gets a recipe from its origin and first note', async ({ page }) => {
  const program = { ...recipes[0], serving_style: 'hot', source_brew_parameters: { dose: 15, water_ml: 240, grind_size: 55, model: 'Studio', cup_type: 'Omni',
    pours: [{ volume: 60, temperature: 93, pause_seconds: 20 }, { volume: 90, temperature: 92, pause_seconds: 15 }, { volume: 90, temperature: 90, pause_seconds: 10 }] } };
  await page.route('https://mobilefixture.supabase.co/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/recipes') && route.request().method() === 'HEAD') {
      return route.fulfill({ status: 200, headers: { 'content-range': '*/3312', 'access-control-expose-headers': 'content-range' }, body: '' });
    }
    if (url.pathname.endsWith('/rpc/search_public_recipes')) {
      const body = route.request().postDataJSON();
      const found = body.p_query ? [] : [program];
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': found.length ? '0-0/1' : '*/0', 'access-control-expose-headers': 'content-range' }, body: JSON.stringify(found) });
    }
    // No published recipe matches the bag's label.
    return route.fulfill({ contentType: 'application/json', body: '[]' });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'xBloom', exact: true }).first().click();
  // The generator stays closed until the person opens it.
  await page.getByTestId('xbloom-planner').getByRole('button', { name: 'اصنع وصفة xBloom لبنّك', exact: true }).click();
  const planner = page.getByTestId('xbloom-planner');
  await planner.getByRole('button', { name: 'صوّر البن واختر الوصفة', exact: true }).click();
  const panel = page.getByTestId('coffee-label-scanner');
  // The reader choice is automatic; a guest reads on the device and sees no mode buttons.
  await expect(panel.getByRole('button', { name: 'قراءة ذكية', exact: true })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'على الجهاز', exact: true })).toHaveCount(0);
  await panel.getByLabel('اسم البن', { exact: true }).fill('بن تجربة');
  await panel.getByLabel('منشأ البن', { exact: true }).fill('إثيوبيا');
  await panel.getByLabel('الإيحاءات والطعم المكتوب على الكيس', { exact: true }).fill('فراولة، ياسمين');
  await panel.getByRole('button', { name: 'اعثر على أقرب وصفة', exact: true }).click();
  await panel.getByTestId('coffee-label-no-match').getByRole('button', { name: 'اصنع وصفة لهذا الكيس', exact: true }).click();
  await expect(panel).toHaveCount(0);
  const generated = planner.getByTestId('xbloom-generated');
  await expect(generated).toBeVisible();
  await expect(generated).toContainText('وصفة مخترعة');
  await expect(generated).toContainText('«فراولة»');
  await expect(generated).not.toContainText('undefined');
  await expect(planner.getByRole('button', { name: 'المنشأ: إثيوبيا', exact: true })).toBeVisible();
  await expect(planner.getByRole('button', { name: 'الإيحاء: فراولة', exact: true })).toBeVisible();
  await expect(planner.getByLabel('اسم البن أو المحمصة (اختياري)', { exact: true })).toHaveValue('بن تجربة');
});

test('Yemen is suggested for Yemeni Haraz, can be overridden, and reaches recipe generation', async ({ page }) => {
  const origins: (string | null)[] = [];
  await page.route('https://mobilefixture.supabase.co/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/rpc/search_public_recipes')) {
      const params = route.request().postDataJSON();
      if (params.p_model) origins.push(params.p_coffee_origin);
    }
    return route.fulfill({ contentType: 'application/json', body: '[]' });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'xBloom', exact: true }).first().click();
  // The generator stays closed until the person opens it.
  await page.getByTestId('xbloom-planner').getByRole('button', { name: 'اصنع وصفة xBloom لبنّك', exact: true }).click();
  const planner = page.getByTestId('xbloom-planner'), sheet = page.getByTestId('xbloom-sheet');
  await planner.getByLabel('اسم البن أو المحمصة (اختياري)', { exact: true }).fill('يمني حراز');
  await planner.getByRole('button', { name: 'المنشأ: اليمن', exact: true }).click();
  await expect(sheet.getByRole('button', { name: 'اليمن', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await sheet.getByRole('button', { name: 'لا أعرف / غير ذلك', exact: true }).click();
  await sheet.getByRole('button', { name: 'تم', exact: true }).click();
  await planner.getByRole('button', { name: 'المنشأ: لا أعرف', exact: true }).click();
  await sheet.getByRole('button', { name: 'اليمن', exact: true }).click();
  await sheet.getByRole('button', { name: 'تم', exact: true }).click();
  await planner.getByRole('button', { name: 'حضّر الوصفة', exact: true }).click();
  await expect.poll(() => origins).toContain('Yemen');
});

test('a roaster opens its full illustrated coffee list even when the global preview omits its beans', async ({ page }) => {
  const id = '99999999-9999-4999-8999-999999999999';
  const roaster = { id, slug: 'kiffa', name_ar: 'كفّة', name_en: 'Kiffa', country: 'SA', requires_review: false };
  const bag = { ...bean, name_ar: 'العوام', name_en: 'Al-Awam', roaster_id: id, roaster, origin_country: 'Yemen', is_published: true,
    image_url: 'https://image-fixture.test/awam.png', image_usage_status: 'rights_confirmed', image_permission_ref: 'fixture-only' };
  await page.route(bag.image_url, route => route.fulfill({ contentType: 'image/png',
    body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/iXkAAAAASUVORK5CYII=', 'base64') }));
  await page.route('https://mobilefixture.supabase.co/**', route => {
    const url = new URL(route.request().url());
    const rows = url.pathname.endsWith('/roasters') ? [roaster] :
      url.pathname.endsWith('/beans') && url.searchParams.get('roaster_id') === 'eq.' + id ? [bag] : [];
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(rows) });
  });
  await page.goto('/');
  await page.getByTestId('library-navigation').getByRole('button', { name: 'المحامص', exact: true }).click();
  await page.getByRole('button', { name: 'كفّة', exact: true }).click();
  const list = page.getByTestId('roaster-coffees');
  await expect(list.getByTestId('coffee-product-photo')).toBeVisible();
  await expect(list.getByTestId('coffee-photo-unavailable')).toHaveCount(0);
  await list.getByRole('button', { name: 'العوام', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'العوام', exact: true })).toBeVisible();
});


for (const logoState of ['available', 'broken', 'absent'] as const) {
  test(`roaster cards show only their own logo when it is ${logoState}`, async ({ page }) => {
    const id = '99999999-9999-4999-8999-999999999999';
    const logoUrl = 'https://image-fixture.test/kiffa-logo.png';
    const roaster = {
      id, slug: 'kiffa', name_ar: 'كفّة', name_en: 'Kiffa', country: 'SA', requires_review: false,
      logo_url: logoState === 'absent' ? null : logoUrl,
      logo_usage_status: 'rights_confirmed', logo_permission_ref: 'fixture-only',
    };
    const coffee = { ...bean, name_ar: 'العوام', roaster_id: id, roaster };
    if (logoState !== 'absent') {
      await page.route(logoUrl, route => logoState === 'broken' ? route.abort() : route.fulfill({
        contentType: 'image/png',
        body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/iXkAAAAASUVORK5CYII=', 'base64'),
      }));
    }
    await page.route('https://mobilefixture.supabase.co/**', route => {
      const { pathname } = new URL(route.request().url());
      const rows = pathname.endsWith('/roasters') ? [roaster] : pathname.endsWith('/beans') ? [coffee] : [];
      return route.fulfill({ json: rows });
    });

    await page.goto('/');
    await page.getByTestId('library-navigation').getByRole('button', { name: 'المحامص', exact: true }).click();
    const card = page.getByTestId('roasters-scroll').getByRole('button', { name: 'كفّة', exact: true });
    await expect(card.getByText('العوام', { exact: true })).toBeVisible();
    await expect(card.getByTestId('coffee-fallback-art')).toHaveCount(0);
    await expect(card.getByText('صورة توضيحية · BeanMora', { exact: true })).toHaveCount(0);
    if (logoState === 'available') {
      await expect(card.getByTestId('roaster-logo')).toHaveCount(1);
      await expect(card.getByLabel('شعار كفّة')).toBeVisible();
    } else {
      await expect(card.getByTestId('roaster-logo')).toHaveCount(0);
    }

    await card.click();
    const list = page.getByTestId('roaster-coffees');
    await expect(list.getByRole('button', { name: 'العوام', exact: true })).toBeVisible();
    if (logoState !== 'absent') {
      await expect(list.getByTestId('coffee-fallback-art')).toHaveCount(0);
      await expect(list.getByTestId('roaster-logo')).toHaveCount(logoState === 'available' ? 1 : 0);
    }
  });
}

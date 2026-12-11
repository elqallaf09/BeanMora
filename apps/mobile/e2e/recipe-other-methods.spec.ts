import { test,expect } from '@playwright/test';
import { openRecipeLibrary } from './navigation';
const recipe=(id:string,brew_method:string)=>({id,title:`Coconut ${brew_method}`,title_ar:`جوز الهند ${brew_method}`,visibility:'public',brew_method,recipe_type:'official_roaster',
 bean_id:null,roasted_product_id:null,flavor_notes:['coconut'],serving_style:'hot',dose_grams:15,water_grams:250,steps:[],sources:[],equipment:[],source_brew_parameters:{}});
const xbloom=[recipe('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','xbloom'),recipe('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','xbloom')];
const espresso=[recipe('cccccccc-cccc-4ccc-8ccc-cccccccccccc','espresso')];
test('an empty V60 search offers the brew methods that do have recipes',async({page})=>{
 await page.setViewportSize({width:390,height:1100});
 await page.route('https://mobilefixture.supabase.co/**',async route=>{
  const path=new URL(route.request().url()).pathname;let data:unknown[]=[];
  if(path.endsWith('/rpc/search_public_recipes')) {
   const args=route.request().postDataJSON();
   data=!args.p_query?[...xbloom,...espresso]:args.p_method==='v60'?[]:args.p_method==='xbloom'?xbloom:args.p_method?[]:[...xbloom,...espresso];
  }
  await route.fulfill({contentType:'application/json',headers:{'content-range':data.length?`0-${data.length-1}/${data.length}`:'*/0'},body:JSON.stringify(data)});
 });
 await page.goto('/');await openRecipeLibrary(page,'ar');
 await page.getByTestId('method-picker').getByRole('button',{name:'V60',exact:true}).click();
 await page.getByTestId('recipe-catalog').getByRole('textbox').first().fill('كوكونت');
 const hint=page.getByTestId('recipe-other-methods');
 await expect(hint).toBeVisible();
 await expect(hint.getByRole('button',{name:'xBloom 2',exact:true})).toBeVisible();
 await expect(hint.getByRole('button',{name:'إسبريسو 1',exact:true})).toBeVisible();
 await hint.getByRole('button',{name:'xBloom 2',exact:true}).click();
 await expect(page.getByRole('button',{name:'جوز الهند xbloom',exact:true}).first()).toBeVisible();
 await expect(hint).toHaveCount(0);
});

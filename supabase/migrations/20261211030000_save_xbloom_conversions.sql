-- A hand recipe converted for the xBloom is kept as its own public recipe on
-- the same coffee, so the next person finds it ready instead of converting
-- again. One saved conversion per source recipe, machine, dripper and serving.
create unique index if not exists recipes_one_xbloom_conversion
  on public.recipes ((source_brew_parameters->>'converted_from_recipe_id'), (source_brew_parameters->>'model'), (source_brew_parameters->>'cup_type'), serving_style)
  where source_brew_parameters ? 'converted_from_recipe_id';

create function private.save_xbloom_conversion(p_source uuid, p_brew jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := (select auth.uid());
  src public.recipes;
  existing uuid;
  new_id uuid := gen_random_uuid();
  model text := p_brew->>'model';
  cup text := p_brew->>'cup_type';
  serving text := p_brew->>'serving_style';
  dose numeric; water numeric; amount numeric := 0; grind numeric; first_temp numeric;
  p jsonb; pos int := 0; base_ar text; base_en text; seconds int;
begin
  if owner_id is null or coalesce((select auth.jwt()->>'is_anonymous'), 'true') <> 'false' then
    raise exception 'MEMBER_SIGN_IN_REQUIRED' using errcode = '42501';
  end if;
  select * into src from public.recipes r where r.id = p_source and r.visibility = 'public' and r.brew_method <> 'xbloom' and not coalesce(r.rights_suspended, false);
  if src.id is null then raise exception 'SOURCE_NOT_PUBLIC' using errcode = '22023'; end if;
  if model not in ('Studio', 'Original') or cup not in ('Omni', 'xPod') or serving not in ('hot', 'iced')
     or jsonb_typeof(p_brew->'pours') <> 'array' or jsonb_array_length(p_brew->'pours') not between 1 and 30 then
    raise exception 'INVALID_XBLOOM_DRAFT' using errcode = '22023';
  end if;
  select r.id into existing from public.recipes r
    where r.source_brew_parameters->>'converted_from_recipe_id' = p_source::text and r.source_brew_parameters->>'model' = model
      and r.source_brew_parameters->>'cup_type' = cup and r.serving_style = serving;
  if existing is not null then return existing; end if;
  dose := (p_brew->>'dose')::numeric; water := (p_brew->>'water_ml')::numeric; grind := (p_brew->>'grind_size')::numeric;
  if dose not between 5 and 30 or water not between 50 and 500 or grind is null or grind not between 1 and 80 then
    raise exception 'INVALID_XBLOOM_AMOUNTS' using errcode = '22023';
  end if;
  -- The grind comes from a published xBloom recipe for the same machine, dripper and serving.
  if not exists (select 1 from public.recipes r where r.id = (p_brew->>'adapted_from_recipe_id')::uuid and r.visibility = 'public' and r.brew_method = 'xbloom'
      and coalesce(r.source_brew_parameters->>'model', case when r.source_brew_parameters->>'source_model_code' = '1' then 'Studio' end) = model
      and lower(r.source_brew_parameters->>'cup_type') = lower(cup)
      and (case when serving = 'hot' then r.serving_style = 'hot' else r.serving_style in ('cold', 'iced') end)) then
    raise exception 'INCOMPATIBLE_XBLOOM_SOURCE' using errcode = '22023';
  end if;
  for p in select value from jsonb_array_elements(p_brew->'pours') loop
    if not coalesce(jsonb_typeof(p) = 'object' and (p->>'volume')::numeric > 0 and (p->>'volume')::numeric <= 500, false)
      or (p->>'temperature' is not null and (p->>'temperature')::numeric not between 70 and 99)
      or (p->>'flow_rate' is not null and (p->>'flow_rate')::numeric not between 0.1 and 20)
      or (p->>'pause_seconds' is not null and (p->>'pause_seconds')::numeric not between 0 and 600) then
      raise exception 'INVALID_XBLOOM_POUR' using errcode = '22023';
    end if;
    amount := amount + (p->>'volume')::numeric;
    first_temp := coalesce(first_temp, (p->>'temperature')::numeric);
  end loop;
  if abs(amount - water) > 0.01 then raise exception 'XBLOOM_WATER_MISMATCH' using errcode = '22023'; end if;
  seconds := nullif(p_brew->>'seconds', '')::int;
  base_ar := btrim(regexp_replace(coalesce(src.title_ar, src.title), '\s*·\s*[^·]+$', ''));
  base_en := btrim(regexp_replace(coalesce(src.title, src.title_ar), '\s*·\s*[^·]+$', ''));
  insert into public.recipes(id, user_id, title, title_ar, brew_method, recipe_type, visibility, content_language,
    dose_grams, water_grams, water_temp_c, total_time_seconds, grinder_setting, serving_style, bean_id, roasted_product_id,
    source_roaster_name, source_coffee_name, notes, notes_ar, source_brew_parameters)
  values (new_id, owner_id, base_en || ' · xBloom ' || model, base_ar || ' · xBloom ' || model, 'xbloom', 'community', 'public', src.content_language,
    dose, water, first_temp, case when seconds between 1 and 86400 then seconds end, grind::text, serving, src.bean_id, src.roasted_product_id,
    src.source_roaster_name, src.source_coffee_name,
    'Converted for xBloom ' || model || ' · ' || cup || ' from the hand recipe "' || src.title || '". Same coffee; grind taken from a published xBloom recipe.',
    'محوّلة لجهاز xBloom ' || model || ' · ' || cup || ' من الوصفة اليدوية «' || coalesce(src.title_ar, src.title) || '». نفس البن، والطحنة مأخوذة من وصفة xBloom منشورة.',
    (p_brew - 'serving_style' - 'seconds') || jsonb_build_object('converted_from_recipe_id', p_source::text, 'adapted', true, 'source_tier', 'community',
      'ratio', water / dose, 'poured_water_ml', amount, 'pour_sum_matches_stated_water', true));
  for p in select value from jsonb_array_elements(p_brew->'pours') loop
    pos := pos + 1;
    insert into public.recipe_steps(recipe_id, step_number, title, title_ar, description, description_ar)
    values (new_id, pos, 'Pour ' || pos, 'الصبة ' || pos,
      (p->>'volume') || ' ml' || coalesce(' · ' || (p->>'temperature') || '°C', '') || coalesce(' · ' || (p->>'flow_rate') || ' ml/s', '') || coalesce(' · pause ' || (p->>'pause_seconds') || 's', ''),
      (p->>'volume') || ' مل' || coalesce(' · ' || (p->>'temperature') || '°م', '') || coalesce(' · ' || (p->>'flow_rate') || ' مل/ث', '') || coalesce(' · توقف ' || (p->>'pause_seconds') || ' ث', ''));
  end loop;
  insert into public.recipe_sources(recipe_id, source_type, source_url, source_name, data_confidence)
    select new_id, 'user_submitted', s.source_url, s.source_name, 'community_submitted'
    from public.recipe_sources s where s.recipe_id = p_source and s.source_url is not null limit 1;
  return new_id;
exception when unique_violation then
  -- Someone saved the same conversion at the same moment: use theirs.
  select r.id into existing from public.recipes r
    where r.source_brew_parameters->>'converted_from_recipe_id' = p_source::text and r.source_brew_parameters->>'model' = model
      and r.source_brew_parameters->>'cup_type' = cup and r.serving_style = serving;
  return existing;
end $$;
revoke all on function private.save_xbloom_conversion(uuid, jsonb) from public, anon;
grant execute on function private.save_xbloom_conversion(uuid, jsonb) to authenticated;
create function public.save_xbloom_conversion(p_source uuid, p_brew jsonb)
returns uuid language sql security invoker set search_path = '' as $$ select private.save_xbloom_conversion(p_source, p_brew) $$;
revoke all on function public.save_xbloom_conversion(uuid, jsonb) from public, anon;
grant execute on function public.save_xbloom_conversion(uuid, jsonb) to authenticated;

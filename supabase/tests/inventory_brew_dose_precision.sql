-- Exercise the inventory trigger through brew log inserts; roll back all fixtures.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  bean_id_for_bag uuid := gen_random_uuid();
  bag_id uuid := gen_random_uuid();
  bag public.user_bean_inventory;
begin
  insert into auth.users(id, email, raw_user_meta_data)
    values (owner_id, 'bag-weight-' || owner_id || '@example.invalid', '{}');
  insert into public.beans(id, slug, name_ar, name_en, is_published)
    values (bean_id_for_bag, 'bag-weight-' || bean_id_for_bag, 'بن اختبار', 'Test coffee', false);
  insert into public.user_bean_inventory(id, user_id, legacy_bean_id, original_weight_grams, remaining_weight_grams)
    values (bag_id, owner_id, bean_id_for_bag, 250.5, 250.5);

  insert into public.brew_logs(user_id, bean_id, dose_grams) values (owner_id, bean_id_for_bag, 18.5);
  select * into strict bag from public.user_bean_inventory where id = bag_id;
  assert bag.original_weight_grams = 250.5 and bag.remaining_weight_grams = 232 and bag.brew_count = 1;

  insert into public.brew_logs(user_id, bean_id, dose_grams) values (owner_id, bean_id_for_bag, 18.25);
  select * into strict bag from public.user_bean_inventory where id = bag_id;
  assert bag.remaining_weight_grams = 213.75 and bag.brew_count = 2;

  insert into public.brew_logs(user_id, bean_id, dose_grams) values (owner_id, bean_id_for_bag, null);
  select * into strict bag from public.user_bean_inventory where id = bag_id;
  assert bag.remaining_weight_grams = 213.75;

  update public.user_bean_inventory set remaining_weight_grams = 18.5 where id = bag_id;
  insert into public.brew_logs(user_id, bean_id, dose_grams) values (owner_id, bean_id_for_bag, 19);
  select * into strict bag from public.user_bean_inventory where id = bag_id;
  assert bag.remaining_weight_grams = 0 and bag.original_weight_grams = 250.5;
end;
$$;
rollback;

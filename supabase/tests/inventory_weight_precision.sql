-- Decode the same JSON values PostgREST receives from the mobile bag editor.
do $$
declare
  bag public.user_bean_inventory;
begin
  select * into bag from jsonb_populate_record(null::public.user_bean_inventory,
    '{"original_weight_grams":250.5,"remaining_weight_grams":18.5,"roast_date":"2025-12-01"}');
  assert bag.original_weight_grams = 250.5;
  assert bag.remaining_weight_grams = 18.5;
  assert bag.roast_date = date '2025-12-01';
end;
$$;

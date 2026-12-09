-- Bag editors accept fractional grams. Keep existing whole-gram values and bounds.
alter table public.user_bean_inventory
  alter column original_weight_grams type numeric,
  alter column remaining_weight_grams type numeric,
  add constraint user_bean_inventory_weight_upper_bounds check (
    original_weight_grams <= 2147483647 and remaining_weight_grams <= 2147483647
  );

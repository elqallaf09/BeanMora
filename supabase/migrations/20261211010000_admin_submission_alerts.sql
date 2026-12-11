-- Admins hear about every coffee or roastery a member adds: an in-app
-- notification for each admin, and a push to each admin's registered phone
-- through the announcement delivery queue. Roastery requests can carry a logo.

alter table public.roaster_requests add column logo_path text
  check (logo_path is null or logo_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$');

alter table public.notifications drop constraint notifications_type_check,
  add constraint notifications_type_check check (type = any (array['like','comment','follow','recipe_save','reply',
    'new_recipe_from_followed','verification_approved','xbloom_sync_status','saved_recipe_updated','story_warning',
    'community_suspended','product_price_drop','product_back_in_stock','product_sold_out',
    'member_added_bean','member_added_roaster']));
alter table public.notifications drop constraint notifications_entity_type_check,
  add constraint notifications_entity_type_check check (entity_type = any (array['recipe','post','comment','profile',
    'xbloom_sync_job','story','roasted_product','bean','roaster_request']));

-- An admin's phone, proven by the same per-installation secret as test sends.
create table private.admin_alert_devices (
  admin_id uuid not null references auth.users(id) on delete cascade,
  token text not null unique references private.announcement_devices(token) on delete cascade,
  primary key (admin_id, token)
);
revoke all on private.admin_alert_devices from public, anon, authenticated;

create function private.register_admin_alert_device(p_token text, p_proof uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := auth.uid();
begin
  if owner_id is null or not private.has_role('admin') then return false; end if;
  if not exists (select 1 from private.announcement_devices where token = p_token
    and proof_hash = sha256(convert_to(p_proof::text, 'UTF8'))) then return false; end if;
  delete from private.admin_alert_devices where token = p_token and admin_id <> owner_id;
  insert into private.admin_alert_devices(admin_id, token) values (owner_id, p_token) on conflict do nothing;
  return true;
end $$;
create function public.register_admin_alert_device(p_token text, p_proof uuid) returns boolean
language sql security invoker set search_path = '' as $$
  select private.register_admin_alert_device(p_token, p_proof)
$$;
revoke all on function private.register_admin_alert_device(text, uuid), public.register_admin_alert_device(text, uuid) from public, anon;
grant execute on function private.register_admin_alert_device(text, uuid), public.register_admin_alert_device(text, uuid) to authenticated;

create function private.alert_admins(p_actor uuid, p_type text, p_entity_type text, p_entity uuid, p_what text, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare handle text; title text; body text; device record; preview uuid;
begin
  select coalesce('@' || nullif(username, ''), nullif(name, ''), 'عضو') into handle from public.profiles where id = p_actor;
  handle := coalesce(handle, 'عضو');
  title := left('الحساب: ' || handle, 80);
  body := left(p_what || ' «' || coalesce(nullif(btrim(p_name), ''), '—') || '»', 500);
  insert into public.notifications(user_id, actor_id, type, entity_type, entity_id)
    select ur.user_id, p_actor, p_type, p_entity_type, p_entity from public.user_roles ur
    where ur.role = 'admin' and ur.user_id <> p_actor;
  for device in select d.admin_id, d.token from private.admin_alert_devices d
    join public.user_roles ur on ur.user_id = d.admin_id and ur.role = 'admin' where d.admin_id <> p_actor loop
    preview := gen_random_uuid();
    insert into private.announcement_previews(id, admin_id, token, title, body) values (preview, device.admin_id, device.token, title, body);
    insert into private.announcement_deliveries(preview_id, token) values (preview, device.token);
  end loop;
end $$;
revoke all on function private.alert_admins(uuid, text, text, uuid, text, text) from public, anon, authenticated;

create function private.alert_admins_new_bean() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.created_by is not null then
    perform private.alert_admins(new.created_by, 'member_added_bean', 'bean', new.id, 'أضاف بن', coalesce(new.name_ar, new.name_en));
  end if;
  return null;
end $$;
create trigger alert_admins_new_bean after insert on public.beans
  for each row execute function private.alert_admins_new_bean();

create function private.alert_admins_new_roaster() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.alert_admins(new.user_id, 'member_added_roaster', 'roaster_request', new.id, 'أضاف محمصة', new.name);
  return null;
end $$;
create trigger alert_admins_new_roaster after insert on public.roaster_requests
  for each row execute function private.alert_admins_new_roaster();

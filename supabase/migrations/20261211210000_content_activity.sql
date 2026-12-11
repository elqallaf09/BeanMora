-- Who opened, used (started brewing) or shared a recipe, coffee or post.
-- One row per person (or per device for visitors without an account) per
-- item and action, so the counts are people, not taps.
create table if not exists private.content_activity (
  kind text not null check (kind in ('recipe', 'bean', 'product', 'post')),
  target uuid not null,
  action text not null check (action in ('view', 'use', 'share')),
  actor uuid references auth.users (id) on delete cascade,
  guest_key text check (guest_key is null or guest_key ~ '^[0-9a-f-]{36}$'),
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  check ((actor is null) <> (guest_key is null))
);
create unique index if not exists content_activity_member_once
  on private.content_activity (kind, target, action, actor) where actor is not null;
create unique index if not exists content_activity_guest_once
  on private.content_activity (kind, target, action, guest_key) where guest_key is not null;
create index if not exists content_activity_actor_recent
  on private.content_activity (actor, kind, last_at desc) where actor is not null;
alter table private.content_activity enable row level security;
revoke all on private.content_activity from public, anon, authenticated;

-- Only public, published items can be counted.
create or replace function private.content_is_public(p_kind text, p_target uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case p_kind
    when 'recipe' then exists (select 1 from public.recipes r where r.id = p_target and r.visibility = 'public')
    when 'bean' then exists (select 1 from public.beans b where b.id = p_target and b.is_published)
    when 'product' then exists (select 1 from public.roasted_products p where p.id = p_target)
    when 'post' then exists (select 1 from public.posts p where p.id = p_target and p.visibility = 'public' and not p.is_hidden)
    else false end
$$;

create or replace function private.record_content_activity(p_kind text, p_target uuid, p_action text, p_guest text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if p_action not in ('view', 'use', 'share') or (p_action = 'use' and p_kind <> 'recipe') then return false; end if;
  if not private.content_is_public(p_kind, p_target) then return false; end if;
  if me is not null then
    insert into private.content_activity (kind, target, action, actor) values (p_kind, p_target, p_action, me)
      on conflict (kind, target, action, actor) where actor is not null do update set last_at = now();
    return true;
  end if;
  if p_guest is null or p_guest !~ '^[0-9a-f-]{36}$' then return false; end if;
  -- A flood from one item's visitors without accounts stops counting for the day.
  if (select count(*) from private.content_activity a where a.kind = p_kind and a.target = p_target
      and a.guest_key is not null and a.last_at > now() - interval '1 day') >= 2000 then return false; end if;
  insert into private.content_activity (kind, target, action, guest_key) values (p_kind, p_target, p_action, p_guest)
    on conflict (kind, target, action, guest_key) where guest_key is not null do update set last_at = now();
  return true;
end $$;

create or replace function public.record_content_activity(p_kind text, p_target uuid, p_action text, p_guest text default null)
returns boolean language sql set search_path = '' as $$ select private.record_content_activity(p_kind, p_target, p_action, p_guest) $$;

-- Counts for a page or a list of cards: how many people viewed, used and shared.
create or replace function private.content_stats(p_kind text, p_ids uuid[])
returns table (target uuid, views bigint, uses bigint, shares bigint)
language sql stable security definer set search_path = '' as $$
  select t.id,
    count(*) filter (where a.action = 'view'),
    count(*) filter (where a.action = 'use'),
    count(*) filter (where a.action = 'share')
  from unnest(p_ids[1:200]) as t(id)
  left join private.content_activity a on a.kind = p_kind and a.target = t.id
  where private.content_is_public(p_kind, t.id)
  group by t.id
$$;
create or replace function public.content_stats(p_kind text, p_ids uuid[])
returns table (target uuid, views bigint, uses bigint, shares bigint)
language sql stable set search_path = '' as $$ select * from private.content_stats(p_kind, p_ids) $$;

-- The recipes a member opened and tried, newest first, for their profile.
-- Everyone can see them unless the profile is private (then followers only).
create or replace function private.member_recipe_activity(p_user uuid)
returns table (recipe_id uuid, opened_at timestamptz, used_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select v.target, v.last_at, u.last_at
  from private.content_activity v
  left join private.content_activity u on u.kind = 'recipe' and u.action = 'use' and u.actor = v.actor and u.target = v.target
  where private.can_view_member(p_user) and v.actor = p_user and v.kind = 'recipe' and v.action = 'view'
    and exists (select 1 from public.recipes r where r.id = v.target and r.visibility = 'public')
  order by greatest(v.last_at, coalesce(u.last_at, v.last_at)) desc
  limit 100
$$;
create or replace function public.member_recipe_activity(p_user uuid)
returns table (recipe_id uuid, opened_at timestamptz, used_at timestamptz)
language sql stable set search_path = '' as $$ select * from private.member_recipe_activity(p_user) $$;

revoke all on function private.content_is_public(text, uuid), private.record_content_activity(text, uuid, text, text),
  private.content_stats(text, uuid[]), private.member_recipe_activity(uuid) from public;
-- The public wrappers run as the caller, who may run only these three.
grant execute on function private.record_content_activity(text, uuid, text, text), private.content_stats(text, uuid[]),
  private.member_recipe_activity(uuid) to anon, authenticated;
grant execute on function public.record_content_activity(text, uuid, text, text), public.content_stats(text, uuid[]),
  public.member_recipe_activity(uuid) to anon, authenticated;

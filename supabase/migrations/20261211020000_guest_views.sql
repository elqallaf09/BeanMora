-- Visitors without an account who open a public profile or a story. They
-- have no identity, so each install sends a random key; the owner only sees
-- "a visitor without an account" and the time, never the key.
create table private.guest_views (
  kind text not null check (kind in ('profile', 'story')),
  target uuid not null,
  guest_key text not null check (guest_key ~ '^[0-9a-f-]{36}$'),
  owner_id uuid not null references auth.users(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (kind, target, guest_key)
);
create index guest_views_owner_idx on private.guest_views(owner_id, kind, viewed_at desc);
revoke all on private.guest_views from public, anon, authenticated;

create function private.record_guest_view(p_kind text, p_target uuid, p_guest text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare owner uuid;
begin
  -- Signed-in members are recorded by name through the existing functions.
  if (select auth.uid()) is not null or p_guest is null or p_guest !~ '^[0-9a-f-]{36}$' then return false; end if;
  if p_kind = 'profile' then
    select p.id into owner from public.profiles p where p.id = p_target and not p.is_private;
  elsif p_kind = 'story' then
    select s.user_id into owner from public.coffee_stories s join public.profiles p on p.id = s.user_id
      where s.id = p_target and s.status = 'approved' and s.expires_at > now()
        and not p.is_private and p.story_audience = 'everyone';
  end if;
  if owner is null then return false; end if;
  -- Keep a flood of made-up keys from filling the list: at most 500 a day per page.
  if (select count(*) from private.guest_views g where g.kind = p_kind and g.target = p_target
      and g.viewed_at > now() - interval '1 day') >= 500 then return false; end if;
  insert into private.guest_views(kind, target, guest_key, owner_id) values (p_kind, p_target, p_guest, owner)
    on conflict (kind, target, guest_key) do update set viewed_at = now();
  return true;
end $$;
revoke all on function private.record_guest_view(text, uuid, text) from public, authenticated;
grant execute on function private.record_guest_view(text, uuid, text) to anon;
create function public.record_guest_view(p_kind text, p_target uuid, p_guest text)
returns boolean language sql security invoker set search_path = '' as $$ select private.record_guest_view(p_kind, p_target, p_guest) $$;
revoke all on function public.record_guest_view(text, uuid, text) from public, authenticated;
grant execute on function public.record_guest_view(text, uuid, text) to anon;

-- The owner's list: times only (profiles: last 30 days), newest first.
create function private.guest_views_for(p_kind text, p_target uuid)
returns table (viewed_at timestamptz, total bigint) language sql stable security definer set search_path = '' as $$
  with mine as (
    select g.viewed_at from private.guest_views g
    where g.kind = p_kind and g.target = p_target and g.owner_id = (select auth.uid())
      and (p_kind = 'story' or g.viewed_at > now() - interval '30 days'))
  select m.viewed_at, (select count(*) from mine) from mine m order by m.viewed_at desc limit 50
$$;
revoke all on function private.guest_views_for(text, uuid) from public, anon;
grant execute on function private.guest_views_for(text, uuid) to authenticated;
create function public.guest_views_for(p_kind text, p_target uuid)
returns table (viewed_at timestamptz, total bigint) language sql stable security invoker set search_path = '' as $$ select * from private.guest_views_for(p_kind, p_target) $$;
revoke all on function public.guest_views_for(text, uuid) from public, anon;
grant execute on function public.guest_views_for(text, uuid) to authenticated;

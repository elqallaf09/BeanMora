-- Count successful, distinct registrations across both versions of the RPC.
-- Keep a hard project budget even if a caller changes IP or installation key.
create table private.announcement_registration_windows (
  hour timestamptz not null, source text not null, registrations int not null,
  primary key (hour, source)
);
revoke all on private.announcement_registration_windows from public, anon, authenticated;

create function private.count_announcement_registration() returns void
language plpgsql set search_path='' as $$
declare
  window_start timestamptz := date_bin(interval '1 hour',statement_timestamp(),timestamptz '2000-01-01 00:00:00+00');
  headers jsonb := coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb;
  ip text := coalesce(nullif(headers->>'cf-connecting-ip',''),nullif(trim(split_part(headers->>'x-forwarded-for',',',1)),''),'unknown');
  bucket text;
begin
  -- Normalize IPv6 privacy addresses to a single /64. Missing proxy metadata
  -- shares one bucket. The project limit is independent of all request headers.
  begin
    ip := network(set_masklen(ip::inet,case family(ip::inet) when 6 then 64 else 32 end))::text;
  exception when invalid_text_representation then ip := 'unknown'; end;
  delete from private.announcement_registration_windows where hour < window_start - interval '1 hour';
  foreach bucket in array array['project', encode(sha256(convert_to(extract(epoch from window_start)::text || '/' || ip,'UTF8')),'hex')] loop
    insert into private.announcement_registration_windows as w values (window_start,bucket,1)
      on conflict(hour,source) do update set registrations=w.registrations+1
        where w.registrations < case when bucket='project' then 1000 else 30 end;
    if not found then raise sqlstate 'PT429' using message='REGISTRATION_LIMIT'; end if;
  end loop;
end $$;
revoke all on function private.count_announcement_registration() from public,anon,authenticated;

-- A per-installation secret allows an opted-in native client to prove which
-- token belongs to this device without exposing the registry to administrators.
alter table private.announcement_devices add column proof_hash bytea;
create function private.sync_announcement_installation(p_previous text,p_token text,p_platform text,p_proof uuid)
returns void language plpgsql security definer set search_path='' as $$
declare proof bytea := sha256(convert_to(p_proof::text,'UTF8'));
begin
  if p_token is not null then
    insert into private.announcement_devices(token,platform,proof_hash) values(p_token,p_platform,proof)
      on conflict(token) do nothing;
    if found then
      perform private.count_announcement_registration();
    elsif proof is not null then
      -- An opted-in installation upgrading from the previous schema already
      -- possesses its unlisted token. Its first upgraded sync adds the proof.
      update private.announcement_devices set proof_hash=proof
        where token=p_token and proof_hash is null;
      if not exists(select 1 from private.announcement_devices where token=p_token and proof_hash=proof)
      then raise insufficient_privilege; end if;
    end if;
  end if;
  if p_previous is not null and p_previous is distinct from p_token then
    delete from private.announcement_devices where token=p_previous and (proof_hash is null or proof_hash=proof);
  end if;
end $$;
revoke all on function private.sync_announcement_installation(text,text,text,uuid) from public;
grant execute on function private.sync_announcement_installation(text,text,text,uuid) to anon,authenticated;
create or replace function private.sync_announcement_device(p_previous text,p_token text,p_platform text)
returns void language sql security definer set search_path='' as $$
  select private.sync_announcement_installation(p_previous,p_token,p_platform,null)
$$;
create function public.sync_announcement_installation(p_previous text,p_token text,p_platform text,p_proof uuid)
returns void language sql security invoker set search_path='' as $$
  select private.sync_announcement_installation(p_previous,p_token,p_platform,p_proof)
$$;
revoke all on function public.sync_announcement_installation(text,text,text,uuid) from public;
grant execute on function public.sync_announcement_installation(text,text,text,uuid) to anon,authenticated;

create table private.announcement_test_devices (
  admin_id uuid primary key references auth.users(id) on delete cascade,
  token text not null unique references private.announcement_devices(token) on delete cascade,
  expires_at timestamptz not null
);
create table private.announcement_previews (
  id uuid primary key, admin_id uuid not null references auth.users(id) on delete cascade,
  token text not null references private.announcement_devices(token) on delete cascade,
  title text not null check(length(btrim(title)) between 1 and 80),
  body text not null check(length(btrim(body)) between 1 and 500),
  recipe_id uuid references public.recipes(id) on delete set null
);
revoke all on private.announcement_test_devices,private.announcement_previews from public,anon,authenticated;

-- Test jobs have one private draft and exactly one destination. The public
-- announcement table and its read cursor are never touched by a preview.
alter table private.announcement_deliveries
  alter column announcement_id drop not null,
  add column preview_id uuid unique references private.announcement_previews(id) on delete cascade,
  add constraint announcement_delivery_kind check(num_nonnulls(announcement_id,preview_id)=1);

create function private.pair_announcement_test_device(p_token text,p_proof uuid) returns void
language plpgsql security definer set search_path='' as $$
declare owner_id uuid := auth.uid();
begin
  if owner_id is null or not private.has_role('admin') then raise insufficient_privilege; end if;
  perform 1 from private.announcement_devices where token=p_token
    and proof_hash=sha256(convert_to(p_proof::text,'UTF8')) for update;
  if not found then raise exception 'TEST_DEVICE_REQUIRED'; end if;
  delete from private.announcement_test_devices where token=p_token and admin_id<>owner_id;
  insert into private.announcement_test_devices(admin_id,token,expires_at)
    values(owner_id,p_token,now()+interval '15 minutes')
    on conflict(admin_id) do update set token=excluded.token,expires_at=excluded.expires_at;
end $$;
create function public.pair_announcement_test_device(p_token text,p_proof uuid) returns void
language sql security invoker set search_path='' as $$
  select private.pair_announcement_test_device(p_token,p_proof)
$$;

create function private.send_announcement_preview(p_id uuid,p_title text,p_body text,p_recipe_id uuid,p_expected_token text)
returns void language plpgsql security definer set search_path='' as $$
declare owner_id uuid := auth.uid(); destination text;
begin
  if owner_id is null or not private.has_role('admin') then raise insufficient_privilege; end if;
  select token into destination from private.announcement_test_devices
    where admin_id=owner_id and expires_at>now() and (p_expected_token is null or token=p_expected_token) for share;
  if not found then raise exception 'TEST_DEVICE_REQUIRED'; end if;
  if p_recipe_id is not null and not exists(select from public.recipes where id=p_recipe_id and visibility='public')
    then raise exception 'RECIPE_NOT_PUBLIC'; end if;
  insert into private.announcement_previews(id,admin_id,token,title,body,recipe_id)
    values(p_id,owner_id,destination,btrim(p_title),btrim(p_body),p_recipe_id) on conflict(id) do nothing;
  if not found then
    if not exists(select from private.announcement_previews where id=p_id and admin_id=owner_id and token=destination
      and title=btrim(p_title) and body=btrim(p_body) and recipe_id is not distinct from p_recipe_id)
    then raise exception 'REQUEST_ID_REUSED'; end if;
    return;
  end if;
  insert into private.announcement_deliveries(preview_id,token) values(p_id,destination);
end $$;
create function public.send_announcement_preview(p_id uuid,p_title text,p_body text,p_recipe_id uuid default null,p_expected_token text default null)
returns void language sql security invoker set search_path='' as $$
  select private.send_announcement_preview(p_id,p_title,p_body,p_recipe_id,p_expected_token)
$$;
revoke all on function private.pair_announcement_test_device(text,uuid), public.pair_announcement_test_device(text,uuid),
  private.send_announcement_preview(uuid,text,text,uuid,text),public.send_announcement_preview(uuid,text,text,uuid,text) from public,anon;
grant execute on function private.pair_announcement_test_device(text,uuid), public.pair_announcement_test_device(text,uuid),
  private.send_announcement_preview(uuid,text,text,uuid,text),public.send_announcement_preview(uuid,text,text,uuid,text) to authenticated;

create or replace function private.dispatch_announcement_batch(p_stage text, p_single boolean default false) returns void
language plpgsql set search_path='' as $$
declare ids bigint[]; payload jsonb; target text; rid bigint; access_token text;
begin
  select array_agg(id order by id) into ids from (
    select id from private.announcement_deliveries where stage=p_stage and request_id is null and due_at<=now()
      and (p_stage='receipt' or send_alone=p_single)
    order by due_at,id limit (case when p_single then 1 else 100 end) for update skip locked
  ) q;
  if ids is null then return; end if;
  if p_stage='send' then
    target := 'https://exp.host/--/api/v2/push/send';
    select jsonb_agg(jsonb_build_object('to',d.token,'title',coalesce(a.title,p.title),'body',coalesce(a.body,p.body),'sound','default',
      'channelId','announcements','data',case when p.id is null then jsonb_build_object('announcementId',a.id) else jsonb_build_object('announcementPreview',true) end) order by d.id)
      into payload from private.announcement_deliveries d left join public.announcements a on a.id=d.announcement_id
      left join private.announcement_previews p on p.id=d.preview_id where d.id=any(ids);
  else
    target := 'https://exp.host/--/api/v2/push/getReceipts';
    select jsonb_build_object('ids', jsonb_agg(ticket order by id)) into payload
      from private.announcement_deliveries where id=any(ids);
  end if;
  select decrypted_secret into access_token from vault.decrypted_secrets where name='beanmora_expo_push_access_token';
  rid := net.http_post(url:=target, body:=payload, headers:=jsonb_build_object('Content-Type','application/json') ||
    case when access_token is null then '{}'::jsonb else jsonb_build_object('Authorization','Bearer '||access_token) end,
    timeout_milliseconds:=15000);
  update private.announcement_deliveries d set request_id=rid, position=s.ord-1, attempts=attempts+1,
    due_at=now()+interval '10 minutes' from unnest(ids) with ordinality s(id,ord) where d.id=s.id;
end $$;

notify pgrst,'reload schema';

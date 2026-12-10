-- Announcements are public content, including for guest readers. Device tokens
-- and delivery outcomes stay outside PostgREST's exposed schema.
create table public.announcements (
  id uuid primary key,
  seq bigint generated always as identity unique,
  title text not null check (length(btrim(title)) between 1 and 80),
  body text not null check (length(btrim(body)) between 1 and 500),
  recipe_id uuid references public.recipes(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.announcements enable row level security;
revoke all on public.announcements from public, anon, authenticated;
grant select on public.announcements to anon, authenticated;
create policy "read published announcements" on public.announcements for select using (true);

create table private.announcement_devices (
  token text primary key check (token ~ '^(Expo|Exponent)PushToken\[[a-zA-Z0-9_-]{16,128}\]$'),
  platform text not null check (platform in ('ios','android'))
);
create table private.announcement_deliveries (
  id bigint generated always as identity primary key,
  announcement_id uuid not null references public.announcements on delete cascade,
  token text not null references private.announcement_devices on delete cascade,
  stage text not null default 'send' check (stage in ('send','receipt','accepted','failed','unknown')),
  attempts integer not null default 0,
  due_at timestamptz not null default now(),
  request_id bigint,
  position integer,
  ticket text,
  last_error text,
  send_alone boolean not null default false,
  unique (announcement_id, token)
);
create index announcement_deliveries_due on private.announcement_deliveries(stage, due_at)
  where stage in ('send','receipt');
revoke all on private.announcement_devices,private.announcement_deliveries from public,anon,authenticated;

-- Possession of the installation's unguessable token authorizes only its own
-- subscription. Guests can subscribe without creating a BeanMora account.
create function private.sync_announcement_device(p_previous text, p_token text, p_platform text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if p_previous is not null and p_previous is distinct from p_token then
    delete from private.announcement_devices where token = p_previous;
  end if;
  if p_token is not null then
    insert into private.announcement_devices(token, platform) values (p_token,p_platform)
      on conflict(token) do nothing;
  end if;
end $$;
create function public.sync_announcement_device(p_previous text, p_token text, p_platform text)
returns void language sql security invoker set search_path='' as $$
  select private.sync_announcement_device(p_previous,p_token,p_platform)
$$;
revoke all on function private.sync_announcement_device(text,text,text), public.sync_announcement_device(text,text,text) from public;
grant execute on function private.sync_announcement_device(text,text,text), public.sync_announcement_device(text,text,text) to anon,authenticated;

create function private.publish_announcement(p_id uuid,p_title text,p_body text,p_recipe_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.has_role('admin') then raise insufficient_privilege; end if;
  if p_recipe_id is not null and not exists(select 1 from public.recipes where id=p_recipe_id and visibility='public') then
    raise exception 'RECIPE_NOT_PUBLIC' using errcode='22023';
  end if;
  -- Readers store a sequence watermark. Allocate sequence numbers in commit order.
  perform pg_advisory_xact_lock(804926114);
  insert into public.announcements(id,title,body,recipe_id)
    values (p_id,btrim(p_title),btrim(p_body),p_recipe_id) on conflict(id) do nothing;
  if not found then
    if not exists(select 1 from public.announcements where id=p_id and title=btrim(p_title) and body=btrim(p_body)
        and recipe_id is not distinct from p_recipe_id) then raise exception 'REQUEST_ID_REUSED'; end if;
    return;
  end if;
  insert into private.announcement_deliveries(announcement_id,token) select p_id, token from private.announcement_devices;
end $$;
create function public.publish_announcement(p_id uuid,p_title text,p_body text,p_recipe_id uuid default null)
returns void language sql security invoker set search_path='' as $$
  select private.publish_announcement(p_id,p_title,p_body,p_recipe_id)
$$;
revoke all on function private.publish_announcement(uuid,text,text,uuid),public.publish_announcement(uuid,text,text,uuid) from public,anon;
grant execute on function private.publish_announcement(uuid,text,text,uuid),public.publish_announcement(uuid,text,text,uuid) to authenticated;

-- pg_net starts HTTP only after commit. Persist the request and its exact
-- Expo array positions in the same transaction. Each worker run is bounded.
create function private.dispatch_announcement_batch(p_stage text, p_single boolean default false) returns void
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
    select jsonb_agg(jsonb_build_object('to',d.token,'title',a.title,'body',a.body,'sound','default',
      'channelId','announcements','data',jsonb_build_object('announcementId',a.id)) order by d.id)
      into payload from private.announcement_deliveries d join public.announcements a on a.id=d.announcement_id where d.id=any(ids);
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

create function private.process_announcement_delivery(d private.announcement_deliveries, http_status int, result jsonb)
returns void language plpgsql set search_path='' as $$
declare item jsonb; err text; next_stage text := d.stage; next_ticket text := d.ticket;
  next_attempt int := d.attempts; delay interval := interval '2 minutes' * least(10,d.attempts);
begin
  item := case when d.stage='send' then result->'data'->d.position else result->'data'->d.ticket end;
  err := coalesce(item->'details'->>'error',result->'errors'->0->>'code');
  if err='DeviceNotRegistered' then
    delete from private.announcement_devices where token=d.token;
    return;
  elsif http_status=200 and item->>'status'='ok' and d.stage='receipt' then
    next_stage := 'accepted';
  elsif http_status=200 and item->>'status'='ok' and d.stage='send' and length(item->>'id')>0 then
    next_stage := 'receipt'; next_ticket := item->>'id'; next_attempt := 0; delay := interval '15 minutes';
  elsif d.stage='send' and http_status=400 and err='PUSH_TOO_MANY_EXPERIENCE_IDS' and not d.send_alone then
    -- Expo rejects the entire batch if a submitted token belongs to another
    -- project. Isolate this batch so other subscribers still receive the post.
    update private.announcement_deliveries set send_alone=true, request_id=null,
      position=null, due_at=now(), last_error=err where id=d.id;
    return;
  elsif (http_status=429 or http_status between 500 and 599 or err='MessageRateExceeded'
      or (d.stage='receipt' and (http_status is null or (http_status=200 and item is null)))) and d.attempts<6 then
    err := coalesce(err,'RETRY');
  elsif d.stage='send' and (http_status is null or (http_status=200 and item is null)) then
    -- A lost acknowledgement might already have delivered a notification.
    -- Preserve the in-app copy and avoid resending that ambiguous request.
    next_stage := 'unknown'; err := 'NO_ACK';
  else
    next_stage := 'failed'; err := coalesce(err,'HTTP_'||http_status::text,'NO_RECEIPT');
  end if;
  update private.announcement_deliveries set stage=next_stage,request_id=null,position=null,ticket=next_ticket,
    attempts=next_attempt,due_at=now()+delay,last_error=left(err,120) where id=d.id;
end $$;

create function private.tick_announcements() returns void language plpgsql security definer set search_path='' as $$
declare batch record; job private.announcement_deliveries; result jsonb;
begin
  if not pg_try_advisory_xact_lock(804926113) then return; end if;
  for batch in
    select distinct d.request_id, r.status_code,r.content,r.timed_out,r.error_msg
    from private.announcement_deliveries d left join net._http_response r on r.id=d.request_id
    where d.request_id is not null and (r.id is not null or d.due_at<=now())
    order by d.request_id limit 12
  loop
    begin result := batch.content::jsonb;
    exception when invalid_text_representation then result := null; end;
    for job in select * from private.announcement_deliveries where request_id=batch.request_id loop
      perform private.process_announcement_delivery(job,case when batch.timed_out or batch.error_msg is not null then null else batch.status_code end,result);
    end loop;
  end loop;
  perform private.dispatch_announcement_batch('receipt');
  perform private.dispatch_announcement_batch('send');
  -- Keep ordinary traffic flowing while recovering previously rejected batches.
  for i in 1..5 loop perform private.dispatch_announcement_batch('send',true); end loop;
end $$;
revoke all on function private.dispatch_announcement_batch(text,boolean),
  private.process_announcement_delivery(private.announcement_deliveries,int,jsonb),private.tick_announcements() from public,anon,authenticated;
select cron.schedule('beanmora-announcements','* * * * *','select private.tick_announcements()');
notify pgrst,'reload schema';

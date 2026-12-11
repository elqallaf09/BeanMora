-- Coffee-only media: posts and stories publish only files the coffee check
-- (edge function check-coffee-media) allowed. Files uploaded before this
-- migration keep working.
create table public.media_content_checks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  bucket_id text not null check (bucket_id in ('post-media','coffee-stories')),
  object_path text not null check (length(object_path) < 300),
  object_id uuid not null,
  media_type text not null check (media_type in ('image','video')),
  allowed boolean not null,
  category text not null check (length(category) <= 40),
  reason text check (length(reason) <= 300),
  frames smallint not null default 0 check (frames between 0 and 3),
  checked_at timestamptz not null default clock_timestamp()
);
create index media_content_checks_object_idx on public.media_content_checks(bucket_id, object_path, checked_at desc);
create index media_content_checks_owner_idx on public.media_content_checks(owner_id, checked_at desc);
alter table public.media_content_checks enable row level security;
create policy "members read their own media checks" on public.media_content_checks
  for select to authenticated using (owner_id = (select auth.uid()));
revoke all on public.media_content_checks from anon, authenticated;
grant select on public.media_content_checks to authenticated;
grant all on public.media_content_checks to service_role;

-- The cut-off is fixed when this migration runs.
create table private.media_check_cutoff (single boolean primary key default true check (single), cutoff timestamptz not null);
insert into private.media_check_cutoff(cutoff) values (now());
revoke all on private.media_check_cutoff from public, anon, authenticated;

create or replace function public.media_object_identity(p_bucket text, p_path text, p_owner uuid)
returns uuid language sql stable set search_path='' as $$
  select o.id from storage.objects o
  where o.bucket_id = p_bucket and p_bucket in ('post-media','coffee-stories')
    and o.name = p_path and split_part(p_path,'/',1) = p_owner::text
$$;
revoke all on function public.media_object_identity(text,text,uuid) from public, anon, authenticated;
grant execute on function public.media_object_identity(text,text,uuid) to service_role;

create or replace function public.record_media_content_check(p_owner uuid, p_bucket text, p_path text, p_object_id uuid,
  p_media_type text, p_allowed boolean, p_category text, p_reason text, p_frames int)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
  -- The verdict belongs to the exact object that was downloaded and checked.
  if not exists(select 1 from storage.objects o where o.id = p_object_id and o.bucket_id = p_bucket and o.name = p_path
      and split_part(p_path,'/',1) = p_owner::text) then
    raise exception 'MEDIA_OBJECT_CHANGED';
  end if;
  insert into public.media_content_checks(owner_id,bucket_id,object_path,object_id,media_type,allowed,category,reason,frames)
  values (p_owner,p_bucket,p_path,p_object_id,p_media_type,p_allowed,left(p_category,40),left(p_reason,300),p_frames)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.record_media_content_check(uuid,text,text,uuid,text,boolean,text,text,int) from public, anon, authenticated;
grant execute on function public.record_media_content_check(uuid,text,text,uuid,text,boolean,text,text,int) to service_role;

create or replace function private.media_allowed(p_bucket text, p_path text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from storage.objects o where o.bucket_id = p_bucket and o.name = p_path
      and o.created_at < (select cutoff from private.media_check_cutoff))
  or coalesce((
    select c.allowed and c.object_id = (select o.id from storage.objects o where o.bucket_id = p_bucket and o.name = p_path)
    from public.media_content_checks c
    where c.bucket_id = p_bucket and c.object_path = p_path
    order by c.checked_at desc limit 1), false)
$$;
revoke all on function private.media_allowed(text,text) from public, anon;
grant execute on function private.media_allowed(text,text) to authenticated, service_role;

-- Members (directly or through save_community_post) can only attach allowed files.
create or replace function private.enforce_coffee_post_media()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if current_user not in ('authenticated','anon') then return new; end if;
  if tg_op = 'UPDATE' and new.url is not distinct from old.url then return new; end if;
  if new.url not like 'storage://post-media/%' then raise exception 'MEDIA_NOT_ALLOWED' using errcode = '42501'; end if;
  if not private.media_allowed('post-media', substr(new.url, 22)) then raise exception 'MEDIA_NOT_COFFEE' using errcode = '42501'; end if;
  return new;
end $$;
create trigger post_media_coffee_only before insert or update of url on public.post_media
  for each row execute function private.enforce_coffee_post_media();

create or replace function private.enforce_coffee_post_primary_media()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if current_user not in ('authenticated','anon') or new.primary_media_path is null then return new; end if;
  if tg_op = 'UPDATE' and new.primary_media_path is not distinct from old.primary_media_path then return new; end if;
  if not private.media_allowed('post-media', new.primary_media_path) then raise exception 'MEDIA_NOT_COFFEE' using errcode = '42501'; end if;
  return new;
end $$;
create trigger posts_primary_media_coffee_only before insert or update of primary_media_path on public.posts
  for each row execute function private.enforce_coffee_post_primary_media();

create or replace function private.enforce_coffee_story_media()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if current_user not in ('authenticated','anon') then return new; end if;
  if tg_op = 'UPDATE' and new.media_path is not distinct from old.media_path then return new; end if;
  if not private.media_allowed('coffee-stories', new.media_path) then raise exception 'MEDIA_NOT_COFFEE' using errcode = '42501'; end if;
  return new;
end $$;
create trigger coffee_stories_coffee_only before insert or update of media_path on public.coffee_stories
  for each row execute function private.enforce_coffee_story_media();

-- Cost records for the check, beside the assistant's.
alter table public.coffee_assistant_api_usage drop constraint coffee_assistant_api_usage_feature_check;
alter table public.coffee_assistant_api_usage add constraint coffee_assistant_api_usage_feature_check
  check (feature = any (array['coffee_expert','coffee_label','media_check']));
alter table public.coffee_assistant_api_usage drop constraint coffee_assistant_api_usage_operation_check;
alter table public.coffee_assistant_api_usage add constraint coffee_assistant_api_usage_operation_check
  check (operation = any (array['coffee_plan','coffee_plan_retry','coffee_evidence','coffee_evidence_retry','coffee_label_read','coffee_research','coffee_label_lookup','media_check']));

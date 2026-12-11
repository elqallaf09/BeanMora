-- A member's phone hears about a new private message, a comment on their
-- post or recipe, and a reply to their comment. The push travels through the
-- announcement delivery queue, so it needs no new sender or secret.

-- Which signed-in member an opted-in installation belongs to. The row goes
-- with the installation: signing out or changing account removes the device.
create table private.member_push_devices (
  user_id uuid not null references auth.users(id) on delete cascade,
  token text not null unique references private.announcement_devices(token) on delete cascade,
  primary key (user_id, token)
);
revoke all on private.member_push_devices from public, anon, authenticated;

create function private.register_member_push_device(p_token text, p_proof uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := auth.uid();
begin
  if owner_id is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then return false; end if;
  if not exists (select 1 from private.announcement_devices where token = p_token
    and proof_hash = sha256(convert_to(p_proof::text, 'UTF8'))) then return false; end if;
  delete from private.member_push_devices where token = p_token and user_id <> owner_id;
  insert into private.member_push_devices(user_id, token) values (owner_id, p_token) on conflict do nothing;
  return true;
end $$;
create function public.register_member_push_device(p_token text, p_proof uuid) returns boolean
language sql security invoker set search_path = '' as $$
  select private.register_member_push_device(p_token, p_proof)
$$;
revoke all on function private.register_member_push_device(text, uuid), public.register_member_push_device(text, uuid) from public, anon;
grant execute on function private.register_member_push_device(text, uuid), public.register_member_push_device(text, uuid) to authenticated;

-- What a tap opens. A queued push without it stays a plain test preview.
alter table private.announcement_previews add column data jsonb;

create or replace function private.dispatch_announcement_batch(p_stage text, p_single boolean default false)
returns void language plpgsql set search_path = '' as $$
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
      'channelId','announcements','data',case when p.id is null then jsonb_build_object('announcementId',a.id)
        else coalesce(p.data, jsonb_build_object('announcementPreview',true)) end) order by d.id)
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

create function private.push_member(p_user uuid, p_actor uuid, p_body text, p_data jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare title text; device record; preview uuid;
begin
  if p_user is null or p_user = p_actor then return; end if;
  if exists (select 1 from public.blocks where blocker_id = p_user and blocked_id = p_actor) then return; end if;
  -- Finished pushes to this member are of no further use.
  delete from private.announcement_previews p using private.announcement_deliveries d
    where p.admin_id = p_user and p.data is not null and d.preview_id = p.id
      and d.stage in ('accepted', 'failed', 'unknown');
  select coalesce(nullif(btrim(name), ''), '@' || nullif(username, '')) into title from public.profiles where id = p_actor;
  title := left(coalesce(title, 'BeanMora'), 80);
  for device in select token from private.member_push_devices where user_id = p_user loop
    preview := gen_random_uuid();
    insert into private.announcement_previews(id, admin_id, token, title, body, data)
      values (preview, p_user, device.token, title, left(p_body, 500), p_data);
    insert into private.announcement_deliveries(preview_id, token) values (preview, device.token);
  end loop;
end $$;
revoke all on function private.push_member(uuid, uuid, text, jsonb) from public, anon, authenticated;

create function private.push_direct_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare recipient uuid;
begin
  select case when user_a = new.sender_id then user_b else user_a end into recipient
    from public.direct_conversations where id = new.conversation_id;
  perform private.push_member(recipient, new.sender_id,
    case new.kind when 'audio' then '🎙 رسالة صوتية'
      when 'post' then coalesce(nullif(btrim(new.body), ''), 'شارك معك منشوراً')
      else new.body end,
    jsonb_build_object('kind', 'message', 'conversationId', new.conversation_id));
  return null;
-- A notification must never stop the message itself from being sent.
exception when others then return null;
end $$;
create trigger push_direct_message after insert on public.direct_messages
  for each row execute function private.push_direct_message();

create function private.push_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid; parent_author uuid; target jsonb;
begin
  if new.is_hidden then return null; end if;
  target := case when new.post_id is not null then jsonb_build_object('kind', 'comment', 'postId', new.post_id)
    else jsonb_build_object('kind', 'comment', 'recipeId', new.recipe_id) end;
  if new.parent_comment_id is not null then
    select user_id into parent_author from public.comments where id = new.parent_comment_id;
    perform private.push_member(parent_author, new.user_id, 'ردّ على تعليقك: ' || new.body, target);
  end if;
  if new.post_id is not null then select user_id into owner_id from public.posts where id = new.post_id;
  else select user_id into owner_id from public.recipes where id = new.recipe_id; end if;
  if owner_id is distinct from parent_author then
    perform private.push_member(owner_id, new.user_id,
      case when new.post_id is not null then 'علّق على منشورك: ' else 'علّق على وصفتك: ' end || new.body, target);
  end if;
  return null;
exception when others then return null;
end $$;
create trigger push_comment after insert on public.comments
  for each row execute function private.push_comment();

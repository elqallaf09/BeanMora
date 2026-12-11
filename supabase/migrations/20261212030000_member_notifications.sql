-- Member activity is private. One source row produces one bell item, even
-- when the recipient has no phone or has declined system notifications.
alter table public.comments add column reply_to_comment_id uuid references public.comments(id) on delete set null;
create index comments_reply_target on public.comments(reply_to_comment_id) where reply_to_comment_id is not null;
alter table public.notifications
  add column source_message_id uuid references public.direct_messages(id) on delete cascade,
  add column source_comment_id uuid references public.comments(id) on delete cascade,
  drop constraint notifications_type_check, drop constraint notifications_entity_type_check,
  add constraint notifications_type_check check (type in ('like','comment','follow','recipe_save','reply',
    'new_recipe_from_followed','verification_approved','xbloom_sync_status','saved_recipe_updated','story_warning',
    'community_suspended','product_price_drop','product_back_in_stock','product_sold_out',
    'member_added_bean','member_added_roaster','direct_message')),
  add constraint notifications_entity_type_check check (entity_type in ('recipe','post','comment','profile',
    'xbloom_sync_job','story','roasted_product','bean','roaster_request','conversation'));
create unique index notifications_source_message on public.notifications(source_message_id) where source_message_id is not null;
create unique index notifications_source_comment on public.notifications(source_comment_id) where source_comment_id is not null;
-- Clients may acknowledge a notification, never redirect an existing push.
revoke all on public.notifications from anon, authenticated;
grant select, delete, update(is_read) on public.notifications to authenticated;

-- Consent belongs to a particular account on a particular proven installation.
-- A social-only registration does not subscribe the member to broadcasts.
alter table private.announcement_devices add column broadcasts boolean not null default true;
create table private.social_devices (
  token text primary key references private.announcement_devices(token) on delete cascade,
  member_id uuid not null references auth.users(id) on delete cascade,
  locale text not null check(locale in ('ar','en','fr','ja','it','es','pt-BR','zh-CN')),
  unique(member_id,token)
);
revoke all on private.social_devices from public,anon,authenticated;
alter table private.announcement_deliveries
  drop constraint announcement_delivery_kind,
  add column notification_id uuid references public.notifications(id) on delete cascade,
  add column recipient_id uuid,
  add constraint social_destination foreign key (recipient_id,token)
    references private.social_devices(member_id,token) on delete cascade,
  add constraint announcement_delivery_kind check (
    num_nonnulls(announcement_id,preview_id,notification_id)=1 and
    (notification_id is null)=(recipient_id is null)),
  add unique(notification_id,token);
create index social_queue_recipient on private.announcement_deliveries(recipient_id,token) where recipient_id is not null;

create function private.sync_social_installation(p_owner uuid, p_previous text, p_token text, p_platform text,
  p_proof uuid, p_locale text, p_broadcasts boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or p_owner is distinct from auth.uid() or p_proof is null
    or not private.social_member_active(p_owner) then raise insufficient_privilege; end if;
  perform private.sync_announcement_installation(p_previous,p_token,p_platform,p_proof);
  update private.announcement_devices set broadcasts=p_broadcasts
    where token=p_token and proof_hash=sha256(convert_to(p_proof::text,'UTF8'));
  if not found then raise insufficient_privilege; end if;
  -- A reassignment invalidates the old account's pending deliveries atomically.
  delete from private.social_devices where token=p_token and member_id<>p_owner;
  insert into private.social_devices(token,member_id,locale) values(p_token,p_owner,p_locale)
    on conflict(token) do update set locale=excluded.locale;
  if not p_broadcasts then
    delete from private.announcement_deliveries where token=p_token and announcement_id is not null;
    delete from private.admin_alert_devices where token=p_token;
  end if;
end $$;
create function public.sync_social_installation(p_owner uuid,p_previous text,p_token text,p_platform text,
  p_proof uuid,p_locale text,p_broadcasts boolean) returns void
language sql security invoker set search_path='' as $$
  select private.sync_social_installation(p_owner,p_previous,p_token,p_platform,p_proof,p_locale,p_broadcasts)
$$;
revoke all on function private.sync_social_installation(uuid,text,text,text,uuid,text,boolean),
  public.sync_social_installation(uuid,text,text,text,uuid,text,boolean) from public,anon;
grant execute on function private.sync_social_installation(uuid,text,text,text,uuid,text,boolean),
  public.sync_social_installation(uuid,text,text,text,uuid,text,boolean) to authenticated;

-- No client supplies a recipient. Resolve it from the actual conversation,
-- public post or the exact comment being answered within the same thread.
create function private.notify_member_activity() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  actor uuid; recipient uuid; target uuid; event_type text; notice uuid;
  message_id uuid; comment_id uuid; post_author uuid;
begin
  if tg_table_name='direct_messages' then
    actor := new.sender_id;
    target := new.conversation_id;
    select case when user_a=actor then user_b else user_a end into recipient
      from public.direct_conversations where id=target and actor in (user_a,user_b);
    if recipient is null or not private.can_send_direct(actor,recipient) then return null; end if;
    message_id := new.id;
    event_type := 'direct_message';
  else
    actor := new.user_id;
    target := new.post_id;
    if target is null or new.is_hidden then return null; end if;
    select user_id into post_author from public.posts where id=target and visibility='public' and not is_hidden;
    if not found then return null; end if;
    comment_id := new.id;
    if new.parent_comment_id is null then
      recipient := post_author;
      event_type := 'comment';
    else
      select c.user_id into recipient from public.comments c
        join public.comments root on root.id=new.parent_comment_id and root.post_id=target
          and not root.is_hidden and root.parent_comment_id is null
        where c.id=coalesce(new.reply_to_comment_id,root.id) and not c.is_hidden and c.post_id=target
          and (c.id=root.id or c.parent_comment_id=root.id);
      event_type := 'reply';
    end if;
  end if;
  if recipient is null or recipient=actor or auth.uid() is distinct from actor
    or not private.social_member_active(actor) or not private.social_member_active(recipient)
    or exists(select 1 from public.blocks where (blocker_id=actor and blocked_id=recipient)
      or (blocker_id=recipient and blocked_id=actor)) then return null; end if;

  insert into public.notifications(user_id,actor_id,type,entity_type,entity_id,source_message_id,source_comment_id)
    values(recipient,actor,event_type,case when message_id is null then 'post' else 'conversation' end,
           target,message_id,comment_id) returning id into notice;
  insert into private.announcement_deliveries(notification_id,recipient_id,token)
    select notice,recipient,token from private.social_devices where member_id=recipient for key share;
  return null;
end $$;
revoke all on function private.notify_member_activity() from public,anon,authenticated;
create trigger notify_direct after insert on public.direct_messages
  for each row execute function private.notify_member_activity();
create trigger notify_post_comment after insert on public.comments
  for each row when (new.post_id is not null) execute function private.notify_member_activity();

-- Remove obsolete activity from the bell and its pending device jobs.
create function private.remove_social_activity() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='blocks' then
    delete from public.notifications where type in ('direct_message','comment','reply') and
      ((user_id=new.blocker_id and actor_id=new.blocked_id) or (user_id=new.blocked_id and actor_id=new.blocker_id));
  elsif tg_table_name='comments' then
    delete from public.notifications where source_comment_id=new.id
      or source_comment_id in (select id from public.comments where parent_comment_id=new.id or reply_to_comment_id=new.id);
  else
    delete from public.notifications where entity_type='post' and entity_id=new.id and source_comment_id is not null;
  end if;
  return null;
end $$;
revoke all on function private.remove_social_activity() from public,anon,authenticated;
create trigger remove_blocked_activity after insert on public.blocks for each row execute function private.remove_social_activity();
create trigger remove_hidden_comment_activity after update of is_hidden on public.comments
  for each row when (new.is_hidden) execute function private.remove_social_activity();
create trigger remove_hidden_post_activity after update of is_hidden,visibility on public.posts
  for each row when (new.is_hidden or new.visibility<>'public') execute function private.remove_social_activity();
create or replace function private.publish_announcement(p_id uuid,p_title text,p_body text,p_recipe_id uuid)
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
  insert into private.announcement_deliveries(announcement_id,token) select p_id, token from private.announcement_devices where broadcasts;
end $$;

-- Only an opaque notification ID crosses the push boundary. Resolve sender
-- and destination under the signed-in recipient's normal read policies.
create function private.social_push_body(kind text, lang text) returns text
language sql immutable strict set search_path='' as $$
  select (case lang
    when 'ar' then array['لديك رسالة خاصة جديدة','علّق أحد الأعضاء على منشورك','ردّ أحد الأعضاء على تعليقك']
    when 'fr' then array['Nouveau message privé','Nouveau commentaire sur votre publication','Nouvelle réponse à votre commentaire']
    when 'es' then array['Nuevo mensaje privado','Han comentado tu publicación','Han respondido a tu comentario']
    when 'it' then array['Nuovo messaggio privato','Nuovo commento al tuo post','Nuova risposta al tuo commento']
    when 'ja' then array['新しいメッセージがあります','投稿にコメントが届きました','コメントに返信が届きました']
    when 'pt-BR' then array['Nova mensagem privada','Novo comentário na sua publicação','Nova resposta ao seu comentário']
    when 'zh-CN' then array['你有一条新私信','有人评论了你的帖子','有人回复了你的评论']
    else array['New private message','Someone commented on your post','Someone replied to your comment']
  end)[case kind when 'direct_message' then 1 when 'comment' then 2 when 'reply' then 3 end]
$$;
revoke all on function private.social_push_body(text,text) from public,anon,authenticated;

-- Keep the same transport, receipt processing, batching and retry semantics.
create or replace function private.dispatch_announcement_batch(p_stage text, p_single boolean default false) returns void
language plpgsql set search_path='' as $$
declare ids bigint[]; payload jsonb; target text; rid bigint; access_token text;
begin
  if p_stage='send' and not p_single then
    -- Never requeue a notification that was read while Expo was unavailable.
    delete from private.announcement_deliveries d using public.notifications n
      where d.notification_id=n.id and d.stage='send' and d.request_id is null
        and (n.is_read or n.actor_id is null or n.created_at < now()-interval '24 hours'
          or exists (select 1 from public.blocks b where
            (b.blocker_id=n.actor_id and b.blocked_id=n.user_id) or
            (b.blocker_id=n.user_id and b.blocked_id=n.actor_id)));
  end if;
  select array_agg(id order by id) into ids from (
    select id from private.announcement_deliveries where stage=p_stage and request_id is null and due_at<=now()
      and (p_stage='receipt' or send_alone=p_single)
    order by due_at,id limit (case when p_single then 1 else 100 end) for update skip locked
  ) q;
  if ids is null then return; end if;
  if p_stage='send' then
    target := 'https://exp.host/--/api/v2/push/send';
    select jsonb_agg(jsonb_build_object('to',d.token,'title',coalesce(a.title,p.title,'BeanMora'),
      'body',coalesce(a.body,p.body,private.social_push_body(n.type,s.locale)),'sound','default',
      'channelId',case when n.id is null then 'announcements' else 'social' end,
      'data',case when n.id is not null then jsonb_build_object('notificationId',n.id)
        when p.id is null then jsonb_build_object('announcementId',a.id)
        else jsonb_build_object('announcementPreview',true) end) order by d.id)
      into payload from private.announcement_deliveries d left join public.announcements a on a.id=d.announcement_id
      left join private.announcement_previews p on p.id=d.preview_id
      left join public.notifications n on n.id=d.notification_id
      left join private.social_devices s on s.token=d.token and s.member_id=d.recipient_id
      where d.id=any(ids);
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


-- The existing once-a-minute receipt worker continues unchanged. Wake it
-- earlier only when an unsent personal notification is actually due.
select cron.schedule('beanmora-social-outbox','10 seconds',
  $job$select private.tick_announcements() where exists (
    select 1 from private.announcement_deliveries
    where stage='send' and notification_id is not null and request_id is null and due_at<=now()
  )$job$);
create function public.unread_activity_counts() returns jsonb
language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('total',count(*),'messages',count(*) filter(where type='direct_message'))
  from public.notifications where user_id=(select auth.uid()) and not is_read
$$;
revoke all on function public.unread_activity_counts() from public,anon;
grant execute on function public.unread_activity_counts() to authenticated;

notify pgrst,'reload schema';

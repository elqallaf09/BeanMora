-- A comment on a member's recipe reaches the recipe's author the same way a
-- comment on a post does, and a failed notification never blocks the message
-- or comment that caused it.
create or replace function private.notify_member_activity() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  actor uuid; recipient uuid; target uuid; event_type text; notice uuid;
  message_id uuid; comment_id uuid; author uuid; kind text;
begin
  if tg_table_name='direct_messages' then
    actor := new.sender_id;
    target := new.conversation_id;
    select case when user_a=actor then user_b else user_a end into recipient
      from public.direct_conversations where id=target and actor in (user_a,user_b);
    if recipient is null or not private.can_send_direct(actor,recipient) then return null; end if;
    message_id := new.id;
    event_type := 'direct_message';
    kind := 'conversation';
  else
    actor := new.user_id;
    if new.is_hidden or num_nonnulls(new.post_id,new.recipe_id)<>1 then return null; end if;
    if new.post_id is not null then
      target := new.post_id; kind := 'post';
      select user_id into author from public.posts where id=target and visibility='public' and not is_hidden;
    else
      target := new.recipe_id; kind := 'recipe';
      select user_id into author from public.recipes where id=target and visibility='public' and not rights_suspended;
    end if;
    if not found then return null; end if;
    comment_id := new.id;
    if new.parent_comment_id is null then
      recipient := author;
      event_type := 'comment';
    else
      select c.user_id into recipient from public.comments c
        join public.comments root on root.id=new.parent_comment_id
          and root.post_id is not distinct from new.post_id and root.recipe_id is not distinct from new.recipe_id
          and not root.is_hidden and root.parent_comment_id is null
        where c.id=coalesce(new.reply_to_comment_id,root.id) and not c.is_hidden
          and c.post_id is not distinct from new.post_id and c.recipe_id is not distinct from new.recipe_id
          and (c.id=root.id or c.parent_comment_id=root.id);
      event_type := 'reply';
    end if;
  end if;
  if recipient is null or recipient=actor or auth.uid() is distinct from actor
    or not private.social_member_active(actor) or not private.social_member_active(recipient)
    or exists(select 1 from public.blocks where (blocker_id=actor and blocked_id=recipient)
      or (blocker_id=recipient and blocked_id=actor)) then return null; end if;

  insert into public.notifications(user_id,actor_id,type,entity_type,entity_id,source_message_id,source_comment_id)
    values(recipient,actor,event_type,kind,target,message_id,comment_id) returning id into notice;
  insert into private.announcement_deliveries(notification_id,recipient_id,token)
    select notice,recipient,token from private.social_devices where member_id=recipient for key share;
  return null;
exception when others then
  -- The message or comment is what the member asked for; keep it.
  raise warning 'member notification skipped: %', sqlerrm;
  return null;
end $$;
drop trigger notify_post_comment on public.comments;
create trigger notify_comment after insert on public.comments
  for each row execute function private.notify_member_activity();

create or replace function private.remove_social_activity() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='blocks' then
    delete from public.notifications where type in ('direct_message','comment','reply') and
      ((user_id=new.blocker_id and actor_id=new.blocked_id) or (user_id=new.blocked_id and actor_id=new.blocker_id));
  elsif tg_table_name='comments' then
    delete from public.notifications where source_comment_id=new.id
      or source_comment_id in (select id from public.comments where parent_comment_id=new.id or reply_to_comment_id=new.id);
  else
    delete from public.notifications where entity_type=(case tg_table_name when 'recipes' then 'recipe' else 'post' end)
      and entity_id=new.id and source_comment_id is not null;
  end if;
  return null;
end $$;
create trigger remove_hidden_recipe_activity after update of visibility,rights_suspended on public.recipes
  for each row when (new.visibility<>'public' or new.rights_suspended) execute function private.remove_social_activity();

create or replace function private.social_push_body(kind text, lang text) returns text
language sql immutable strict set search_path='' as $$
  select (case lang
    when 'ar' then array['لديك رسالة خاصة جديدة','علّق أحد الأعضاء على منشورك','ردّ أحد الأعضاء على تعليقك','علّق أحد الأعضاء على وصفتك']
    when 'fr' then array['Nouveau message privé','Nouveau commentaire sur votre publication','Nouvelle réponse à votre commentaire','Nouveau commentaire sur votre recette']
    when 'es' then array['Nuevo mensaje privado','Han comentado tu publicación','Han respondido a tu comentario','Han comentado tu receta']
    when 'it' then array['Nuovo messaggio privato','Nuovo commento al tuo post','Nuova risposta al tuo commento','Nuovo commento alla tua ricetta']
    when 'ja' then array['新しいメッセージがあります','投稿にコメントが届きました','コメントに返信が届きました','レシピにコメントが届きました']
    when 'pt-BR' then array['Nova mensagem privada','Novo comentário na sua publicação','Nova resposta ao seu comentário','Novo comentário na sua receita']
    when 'zh-CN' then array['你有一条新私信','有人评论了你的帖子','有人回复了你的评论','有人评论了你的配方']
    else array['New private message','Someone commented on your post','Someone replied to your comment','Someone commented on your recipe']
  end)[case kind when 'direct_message' then 1 when 'comment' then 2 when 'reply' then 3 when 'recipe_comment' then 4 end]
$$;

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
      'body',coalesce(a.body,p.body,private.social_push_body(case when n.type='comment' and n.entity_type='recipe' then 'recipe_comment' else n.type end,s.locale)),'sound','default',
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

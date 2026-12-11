-- Run on a local migrated database. No live tokens or outbound requests.
begin;
do $$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
  chat uuid:=gen_random_uuid(); msg uuid:=gen_random_uuid(); post uuid:=gen_random_uuid();
  root uuid:=gen_random_uuid(); answer uuid:=gen_random_uuid(); nested uuid:=gen_random_uuid();
  token_a text:='ExpoPushToken[memberFixture00000001]';
  token_b text:='ExpoPushToken[memberFixture00000002]';
  proof uuid:=gen_random_uuid(); notice uuid; n integer;
begin
  insert into auth.users(id,email,is_anonymous) select id,id::text||'@example.invalid',false from unnest(array[a,b,c]) id;
  insert into public.posts(id,user_id,body) values(post,b,'Coffee today');
  insert into public.direct_conversations(id,user_a,user_b) values(chat,least(a,b),greatest(a,b));
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'is_anonymous',false)::text,true);
  set local role authenticated;
  perform public.sync_social_installation(b,null,token_b,'ios',proof,'ar',false);
  perform public.sync_social_installation(b,token_b,token_b,'ios',proof,'ar',false);
  reset role;
  assert not (select broadcasts from private.announcement_devices where token=token_b),'social opt-in is not ad consent';
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'is_anonymous',false)::text,true);
  perform public.sync_social_installation(a,null,token_a,'android',gen_random_uuid(),'en',true);
  insert into public.direct_messages(id,sender_id,conversation_id,kind,body) values(msg,a,chat,'text','Do not push this message');
  update public.direct_messages set body='Edited' where id=msg;
  select id into strict notice from public.notifications where source_message_id=msg and actor_id=a
    and user_id=b and type='direct_message' and entity_id=chat;
  assert (select count(*)=1 from private.announcement_deliveries where notification_id=notice),'duplicate delivery';
  assert exists(select from private.announcement_deliveries where notification_id=notice and recipient_id=b and token=token_b),'wrong device';
  set local role authenticated;
  assert not exists(select from public.notifications where id=notice),'sender must not see private recipient alerts';
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'is_anonymous',false)::text,true);
  assert public.unread_activity_counts()=jsonb_build_object('total',1,'messages',1),'unread count';
  assert not has_column_privilege('authenticated','public.notifications','entity_id','UPDATE'),'notification destination must be immutable';
  update public.notifications set is_read=true where id=notice;
  assert public.unread_activity_counts()=jsonb_build_object('total',0,'messages',0),'badge did not clear';
  reset role;
  delete from public.direct_messages where id=msg;
  assert not exists(select from private.announcement_deliveries where notification_id=notice),'deleted message queued';
  assert not exists(select from public.notifications where id=notice),'deleted message in bell';
  insert into public.comments(user_id,post_id,body) values(b,post,'Own comment');
  assert not exists(select from public.notifications where user_id=b and actor_id=b),'self alert';
  perform set_config('request.jwt.claim.sub',a::text,true);
  insert into public.comments(id,user_id,post_id,body) values(root,a,post,'Question');
  assert exists(select from private.announcement_deliveries d join public.notifications t on d.notification_id=t.id
    where t.source_comment_id=root and d.recipient_id=b and d.token=token_b),'comment push missing';
  assert exists(select from public.notifications where source_comment_id=root and type='comment' and user_id=b and entity_id=post),'post owner missing';
  perform set_config('request.jwt.claim.sub',c::text,true);
  insert into public.comments(id,user_id,post_id,parent_comment_id,body) values(answer,c,post,root,'First answer');
  assert exists(select from private.announcement_deliveries d join public.notifications t on d.notification_id=t.id
    where t.source_comment_id=answer and d.recipient_id=a and d.token=token_a),'reply push missing';
  assert exists(select from public.notifications where source_comment_id=answer and type='reply' and user_id=a),'wrong reply recipient';
  perform set_config('request.jwt.claim.sub',b::text,true);
  insert into public.comments(id,user_id,post_id,parent_comment_id,reply_to_comment_id,body)
    values(nested,b,post,root,answer,'Answer to the reply');
  assert exists(select from public.notifications where source_comment_id=nested and user_id=c and type='reply'),'nested reply was misdirected';
  assert not exists(select from private.announcement_deliveries where recipient_id=c),'unsubscribed recipient pushed';
  assert private.social_push_body('reply','ar')='ردّ أحد الأعضاء على تعليقك','wrong Arabic reply';
  perform public.sync_announcement_installation(token_b,null,'ios',proof);
  assert not exists(select from private.announcement_deliveries where recipient_id=b),'sign-out left a queued job';
  assert exists(select from public.notifications where user_id=b and source_comment_id=root),'opt-out lost in-app alert';
  perform public.sync_social_installation(b,null,token_b,'ios',proof,'ar',false);
  insert into public.blocks(blocker_id,blocked_id) values(b,a);
  perform set_config('request.jwt.claim.sub',a::text,true);
  insert into public.comments(user_id,post_id,body) values(a,post,'After block');
  assert not exists(select from public.notifications where actor_id=a and user_id=b),'blocked activity visible';
  assert not exists(select from private.announcement_deliveries where recipient_id=b),'blocked activity queued';
  update public.posts set is_hidden=true where id=post;
  select count(*) into n from public.notifications where entity_id=post;
  assert n=0,'hidden content has notifications';
end $$;
rollback;

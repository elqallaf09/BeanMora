-- Run in a migrated local database. Rollback also discards any pg_net requests.
begin;
create temporary table announcement_fixture (admin_id uuid, member_id uuid, campaign uuid);
insert into announcement_fixture select gen_random_uuid(),gen_random_uuid(),gen_random_uuid();
grant select on announcement_fixture to anon,authenticated;
insert into auth.users(id,email,raw_user_meta_data,is_anonymous)
select id,id::text||'@announcements.invalid',jsonb_build_object('username','ann_'||left(id::text,12)),false
from (select admin_id id from announcement_fixture union all select member_id from announcement_fixture) u;
insert into public.user_roles(user_id,role) select admin_id,'admin' from announcement_fixture;
insert into public.user_roles(user_id,role) select member_id,'moderator' from announcement_fixture;

set local role anon;
select public.sync_announcement_device(null,'ExpoPushToken[aaaaaaaaaaaaaaa1]','ios');
select public.sync_announcement_device(null,'ExpoPushToken[bbbbbbbbbbbbbbb2]','android');
do $$begin
  begin perform public.publish_announcement(gen_random_uuid(),'Forbidden','Forbidden'); raise exception 'Guest published';
  exception when insufficient_privilege then null; end;
  begin perform * from private.announcement_devices; raise exception 'Guest read device tokens';
  exception when insufficient_privilege then null; end;
end$$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub',member_id::text,true) from announcement_fixture;
do $$begin
  begin perform public.publish_announcement(gen_random_uuid(),'Forbidden','Forbidden'); raise exception 'Moderator published';
  exception when insufficient_privilege then null; end;
  begin insert into public.announcements(id,title,body) values(gen_random_uuid(),'Forbidden','Forbidden'); raise exception 'Member bypassed RPC';
  exception when insufficient_privilege then null; end;
end$$;
select set_config('request.jwt.claim.sub',admin_id::text,true) from announcement_fixture;
select public.publish_announcement(campaign,' Fixture ',' First post ') from announcement_fixture;
select public.publish_announcement(campaign,'Fixture','First post') from announcement_fixture;
reset role;
do $$declare jobs integer; begin
  select count(*) into jobs from private.announcement_deliveries d join announcement_fixture f on f.campaign=d.announcement_id
    where token in ('ExpoPushToken[aaaaaaaaaaaaaaa1]','ExpoPushToken[bbbbbbbbbbbbbbb2]');
  if jobs<>2 then raise exception 'Wrong number of push jobs after retry: %',jobs; end if;
end$$;
set local role anon;
select public.sync_announcement_device('ExpoPushToken[bbbbbbbbbbbbbbb2]',null,'android');
do $$begin
  if not exists(select 1 from public.announcements a join announcement_fixture f on a.id=f.campaign
      where a.title='Fixture' and a.body='First post') then raise exception 'Guest without push cannot read announcement'; end if;
end$$;
reset role;
do $$declare d private.announcement_deliveries; begin
  if exists(select from private.announcement_deliveries where token='ExpoPushToken[bbbbbbbbbbbbbbb2]') then
    raise exception 'Opted-out device still queued'; end if;
  select j.* into strict d from private.announcement_deliveries j join announcement_fixture f on f.campaign=j.announcement_id
    where token='ExpoPushToken[aaaaaaaaaaaaaaa1]';
  d.position:=0; d.attempts:=1;
  perform private.process_announcement_delivery(d,400,'{"errors":[{"code":"PUSH_TOO_MANY_EXPERIENCE_IDS"}]}');
  if not (select send_alone and stage='send' and request_id is null from private.announcement_deliveries where id=d.id) then
    raise exception 'Mixed-project batch did not isolate recipients'; end if;
  perform private.process_announcement_delivery(d,200,'{"data":[{"status":"ok","id":"receipt-1"}]}');
  select * into d from private.announcement_deliveries where id=d.id;
  if d.stage<>'receipt' or d.ticket<>'receipt-1' then raise exception 'Ticket not retained'; end if;
  perform private.process_announcement_delivery(d,200,'{"data":{"receipt-1":{"status":"ok"}}}');
  if (select stage from private.announcement_deliveries where id=d.id)<>'accepted' then raise exception 'Receipt not processed'; end if;
  perform private.process_announcement_delivery(d,200,'{"data":{"receipt-1":{"status":"error","details":{"error":"DeviceNotRegistered"}}}}');
  if exists(select from private.announcement_devices where token=d.token) then raise exception 'Invalid token retained'; end if;
end$$;
rollback;

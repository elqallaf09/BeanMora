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
-- The administrator may select a single proven installation for previews.
set local role anon;
select public.sync_announcement_installation(null,'ExpoPushToken[previewdevice0001]','ios','12345678-0000-4000-8000-000000000001');
select public.sync_announcement_installation(null,'ExpoPushToken[previewdevice0002]','android','12345678-0000-4000-8000-000000000002');
do $$begin
  begin perform public.send_announcement_preview(gen_random_uuid(),'x','y'); raise exception 'Guest could send preview';
  exception when insufficient_privilege then null; end;
end$$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub',member_id::text,true) from announcement_fixture;
do $$begin
  begin perform public.pair_announcement_test_device('ExpoPushToken[previewdevice0001]','12345678-0000-4000-8000-000000000001'); raise exception 'Moderator paired phone';
  exception when insufficient_privilege then null; end;
end$$;
select set_config('request.jwt.claim.sub',admin_id::text,true) from announcement_fixture;
do $$begin
  begin perform public.pair_announcement_test_device('ExpoPushToken[previewdevice0001]',gen_random_uuid()); raise exception 'Wrong proof accepted';
  exception when sqlstate 'P0001' then if sqlerrm<>'TEST_DEVICE_REQUIRED' then raise; end if; end;
  begin perform public.send_announcement_preview(gen_random_uuid(),'x','y'); raise exception 'Preview without phone accepted';
  exception when sqlstate 'P0001' then if sqlerrm<>'TEST_DEVICE_REQUIRED' then raise; end if; end;
end$$;
select public.pair_announcement_test_device('ExpoPushToken[previewdevice0001]','12345678-0000-4000-8000-000000000001');
do $$begin
  begin perform public.send_announcement_preview(gen_random_uuid(),'x','y',null,'ExpoPushToken[previewdevice0002]'); raise exception 'Different phone accepted';
  exception when sqlstate 'P0001' then if sqlerrm<>'TEST_DEVICE_REQUIRED' then raise; end if; end;
end$$;
select public.send_announcement_preview(campaign,'Preview','Private draft') from announcement_fixture;
select public.send_announcement_preview(campaign,'Preview','Private draft') from announcement_fixture;
reset role;
do $$begin
  if (select count(*) from private.announcement_deliveries d join announcement_fixture f on f.campaign=d.preview_id)<>1 or
     not exists(select from private.announcement_deliveries d join announcement_fixture f on f.campaign=d.preview_id
       where token='ExpoPushToken[previewdevice0001]' and announcement_id is null) then raise exception 'Preview was not isolated or retry duplicated it'; end if;
end$$;
set local role anon;
do $$begin
  if exists(select from public.announcements where title='Preview') then raise exception 'Preview in public feed'; end if;
  begin perform * from private.announcement_previews; raise exception 'Guest read private draft';
  exception when insufficient_privilege then null; end;
end$$;
reset role;
update private.announcement_test_devices set expires_at=now()-interval '1 minute'
  where admin_id=(select admin_id from announcement_fixture);
set local role authenticated;
do $$begin
  begin perform public.send_announcement_preview(gen_random_uuid(),'x','y'); raise exception 'Expired phone accepted';
  exception when sqlstate 'P0001' then if sqlerrm<>'TEST_DEVICE_REQUIRED' then raise; end if; end;
end$$;
reset role;

-- The existing and upgraded endpoints share one atomic quota. Renewals and
-- unsubscriptions remain available after a new-registration budget is spent.
set local role anon;
select set_config('request.headers','{"cf-connecting-ip":"192.0.2.1"}',true);
select public.sync_announcement_device(null,'ExpoPushToken['||lpad(i::text,16,'x')||']','android') from generate_series(1,30)i;
do $$begin
  begin perform public.sync_announcement_installation(null,'ExpoPushToken[overbudget000001]','android',gen_random_uuid());
    raise exception 'Exceeded address budget'; exception when sqlstate 'PT429' then null; end;
end$$;
select public.sync_announcement_device(null,'ExpoPushToken[xxxxxxxxxxxxxxx1]','android');
select public.sync_announcement_device('ExpoPushToken[xxxxxxxxxxxxxxx1]',null,'android');
reset role;
update private.announcement_registration_windows set registrations=1000 where source='project';
set local role anon;
select set_config('request.headers','{"cf-connecting-ip":"198.51.100.20"}',true);
do $$begin
  begin perform public.sync_announcement_device(null,'ExpoPushToken[overbudget000002]','ios');
    raise exception 'Exceeded project budget'; exception when sqlstate 'PT429' then null; end;
end$$;
reset role;
do $$begin
  if exists(select from private.announcement_devices where token in
    ('ExpoPushToken[xxxxxxxxxxxxxxx1]','ExpoPushToken[overbudget000001]','ExpoPushToken[overbudget000002]')) then raise exception 'Unexpected persisted device'; end if;
end$$;
rollback;

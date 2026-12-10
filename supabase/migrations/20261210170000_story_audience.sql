-- Members choose who sees their stories: everyone (within their profile's
-- privacy) or only accepted followers. Enforced for reads, media and views.
alter table public.profiles add column story_audience text not null default 'everyone'
  check (story_audience in ('everyone', 'followers'));
grant update (story_audience) on public.profiles to authenticated;

create function private.can_view_story(p_author uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_author = (select auth.uid()) or (
    private.can_view_member(p_author) and exists (
      select 1 from public.profiles p where p.id = p_author and (
        p.story_audience = 'everyone' or (
          coalesce((select auth.jwt() ->> 'is_anonymous'), 'true') = 'false' and exists (
            select 1 from public.follows f where f.following_id = p_author
              and f.follower_id = (select auth.uid()) and f.status = 'accepted')))))
$$;
revoke all on function private.can_view_story(uuid) from public;
grant execute on function private.can_view_story(uuid) to anon, authenticated;

drop policy "reviewed stories follow privacy and expiry" on public.coffee_stories;
create policy "reviewed stories follow privacy, audience and expiry" on public.coffee_stories
  for select to anon, authenticated using (
    (status = 'approved' and expires_at > now() and private.can_view_story(user_id))
    or user_id = (select auth.uid())
    or (select private.can_review_coffee_stories()));

create or replace function private.record_coffee_story_view(p_story_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $function$
declare viewer uuid := (select auth.uid()); author uuid;
begin
  if viewer is null or coalesce((select auth.jwt() ->> 'is_anonymous'), 'true') <> 'false' or not private.social_member_active(viewer) then return false; end if;
  select s.user_id into author from public.coffee_stories s where s.id = p_story_id and s.status = 'approved' and s.expires_at > now();
  if author is null or author = viewer or not private.can_view_story(author) or
     exists (select 1 from public.blocks b where (b.blocker_id = viewer and b.blocked_id = author) or (b.blocker_id = author and b.blocked_id = viewer)) then return false; end if;
  insert into public.coffee_story_views(story_id, viewer_id) values (p_story_id, viewer) on conflict (story_id, viewer_id) do nothing;
  return true;
end $function$;

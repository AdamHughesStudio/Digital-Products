-- PlusFore: tidy ups from Supabase's security check.
--
-- 1. Functions that only run as triggers, and the word check they use, can't be called directly
--    through the API any more. Triggers still run them: Postgres checks that right only when a
--    trigger is created, not each time it fires.
-- 2. golfer_profiles no longer reads auth.users itself. Whether a golfer is banned comes from a
--    small helper, so the view exposes nothing from the sign in tables.
-- 3. is_admin can only be called by signed in golfers.

revoke execute on function public.check_message_words() from public, anon, authenticated;
revoke execute on function public.check_profile_words() from public, anon, authenticated;
revoke execute on function public.check_text_words() from public, anon, authenticated;
revoke execute on function public.guard_profile() from public, anon, authenticated;
revoke execute on function public.report_evidence() from public, anon, authenticated;
revoke execute on function public.has_blocked_word(text) from public, anon, authenticated;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create or replace function public.is_banned(golfer uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from auth.users u
    where u.id = golfer and u.banned_until is not null and u.banned_until > now()
  );
$$;
revoke execute on function public.is_banned(uuid) from public, anon;
-- the view calls it as the golfer reading it, so signed in golfers need to be able to run it
grant execute on function public.is_banned(uuid) to authenticated;

create or replace view public.golfer_profiles
with (security_barrier = true)
as
select
  p.id,
  p.username,
  p.first_name,
  case when p.id = auth.uid() or p.show_surname then p.last_name else left(p.last_name, 1) end as last_name,
  p.handicap,
  p.handicap_verified,
  case when p.id = auth.uid() or p.show_home_club then p.home_club end as home_club,
  p.bio,
  p.location_name,
  case when p.id = auth.uid() then p.location_lat else round(p.location_lat::numeric, 2)::double precision end as location_lat,
  case when p.id = auth.uid() then p.location_lng else round(p.location_lng::numeric, 2)::double precision end as location_lng,
  p.radius_miles,
  p.photo_path,
  p.show_surname,
  p.show_home_club,
  p.created_at,
  p.updated_at
from public.profiles p
where auth.uid() is not null
  and not public.is_banned(p.id);

revoke all on public.golfer_profiles from public, anon;
grant select on public.golfer_profiles to authenticated;

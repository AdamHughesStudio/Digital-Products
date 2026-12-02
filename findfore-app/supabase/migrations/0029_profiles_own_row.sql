-- PlusFore: other golfers' profiles are now read through golfer_profiles (0028), which applies
-- their privacy choices, so the profiles table only shows a golfer their own row (admins see all).
-- Applied after the app release that reads golfer_profiles.

drop policy if exists "profiles are visible to signed in golfers" on public.profiles;
drop policy if exists "golfers see their own profile" on public.profiles;
create policy "golfers see their own profile" on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_admin());

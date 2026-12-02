-- PlusFore: finding golfers the phone hasn't downloaded, and lighter loading.
--
-- The app used to download the newest 1,000 profiles and search only those. These functions let it
-- ask the server instead, and load only the golfers it needs:
--   search_golfers(q, lim)      Friends search across every golfer
--   golfer_by_username(handle)  a shared plusfore/u/username link
--   nearby_golfers(lat, lng, lim) the golfers nearest a point, for "Golfers near you"
--   golfer_stats(ids)           friends and games played for just the golfers on the phone
--
-- Each reads golfer_profiles (0028), so a hidden surname still shows only its initial, a hidden home
-- club is still empty (and can't be searched for), locations stay rounded, and banned golfers stay
-- out. They are security definer only so they can check blocks both ways (public.is_blocked is not
-- open to golfers); the view's own masking depends on auth.uid(), which is the caller here too.

-- ---------- search ----------

create or replace function public.search_golfers(q text, lim integer default 20)
returns setof public.golfer_profiles
language sql stable security definer set search_path = public as $$
  with words as (
    select w
    from regexp_split_to_table(lower(trim(replace(coalesce(q, ''), '@', ''))), '\s+') as w
    where w <> ''
  ),
  first_word as (select w from words limit 1)
  select gp.*
  from public.golfer_profiles gp
  where auth.uid() is not null
    and char_length(trim(replace(coalesce(q, ''), '@', ''))) >= 2
    and gp.id <> auth.uid()
    and not public.is_blocked(auth.uid(), gp.id)
    -- every word appears in the username, first name, surname (as shown) or home club (as shown)
    and not exists (
      select 1 from words
      where position(words.w in lower(concat_ws(' ', gp.username, gp.first_name, gp.last_name, gp.home_club))) = 0
    )
  order by
    (lower(gp.username) = (select w from first_word)) desc,
    (position((select w from first_word) in lower(gp.username)) = 1) desc,
    (position((select w from first_word) in lower(gp.first_name)) = 1) desc,
    gp.first_name, gp.last_name
  limit least(greatest(coalesce(lim, 20), 1), 50);
$$;
revoke execute on function public.search_golfers(text, integer) from anon, public;
grant execute on function public.search_golfers(text, integer) to authenticated;

-- ---------- a shared profile link ----------

-- A golfer who has blocked you isn't found. One you have blocked still is, so their profile page
-- (where you can unblock them) opens as before.
create or replace function public.golfer_by_username(handle text)
returns setof public.golfer_profiles
language sql stable security definer set search_path = public as $$
  select gp.*
  from public.golfer_profiles gp
  where auth.uid() is not null
    and lower(gp.username) = lower(trim(replace(coalesce(handle, ''), '@', '')))
    and not exists (select 1 from public.blocks b where b.blocker = gp.id and b.blocked = auth.uid())
  limit 1;
$$;
revoke execute on function public.golfer_by_username(text) from anon, public;
grant execute on function public.golfer_by_username(text) to authenticated;

-- ---------- golfers nearby ----------

-- Nearest first by a flat earth distance, which is plenty at UK and Ireland scale. Golfers with no
-- location come last. Excludes you and anyone either side has blocked.
create or replace function public.nearby_golfers(lat double precision, lng double precision, lim integer default 200)
returns setof public.golfer_profiles
language sql stable security definer set search_path = public as $$
  select gp.*
  from public.golfer_profiles gp
  where auth.uid() is not null
    and gp.id <> auth.uid()
    and not public.is_blocked(auth.uid(), gp.id)
  order by
    (gp.location_lat is null or gp.location_lng is null),
    power(gp.location_lat - lat, 2) + power((gp.location_lng - lng) * cos(radians(lat)), 2),
    gp.created_at desc
  limit least(greatest(coalesce(lim, 200), 1), 500);
$$;
revoke execute on function public.nearby_golfers(double precision, double precision, integer) from anon, public;
grant execute on function public.nearby_golfers(double precision, double precision, integer) to authenticated;

-- ---------- friend and game counts ----------

-- How many friends each golfer has and how many games they've played (hosted or confirmed, not
-- cancelled, tee time passed), for just the golfers asked about. Counts only, never who; the
-- same numbers friend_counts (0011) and the public line ups already give.
create or replace function public.golfer_stats(ids uuid[])
returns table (golfer uuid, friends integer, games integer)
language sql stable security definer set search_path = public as $$
  with wanted as (
    select distinct unnest(ids[1:1000]) as id
  )
  select
    w.id,
    (select count(*)::integer from public.friendships f
       where f.status = 'accepted' and (f.requester = w.id or f.addressee = w.id)),
    (select count(*)::integer from public.games g
       where not g.cancelled and g.tee_time < now()
         and (g.host_id = w.id or exists (
           select 1 from public.game_requests r
           where r.game_id = g.id and r.golfer_id = w.id and r.status = 'accepted')))
  from wanted w
  where auth.uid() is not null;
$$;
revoke execute on function public.golfer_stats(uuid[]) from anon, public;
grant execute on function public.golfer_stats(uuid[]) to authenticated;

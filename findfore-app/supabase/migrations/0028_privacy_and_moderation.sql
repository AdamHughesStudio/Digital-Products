-- PlusFore: launch fixes for privacy and moderation.
--
-- 1. Other golfers' profiles are read through golfer_profiles, which applies each golfer's own
--    choices: a hidden surname shows only its initial, a hidden home club isn't sent at all, and
--    home locations are rounded to about a kilometre. Banned golfers disappear from it. The
--    profiles table itself is closed to other golfers in 0029.
-- 2. Only admins can mark a handicap as verified.
-- 3. A report keeps a copy of what was reported (recent messages the reporter could see, the bio
--    and the photo), so admins can judge it, and admins can take a golfer's photo down.
-- 4. Messages, names, bios, game descriptions and request notes are checked against a list of slurs before they're saved.

-- ---------- 1. what other golfers can see ----------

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
  and not exists (
    select 1 from auth.users u
    where u.id = p.id and u.banned_until is not null and u.banned_until > now()
  );

revoke all on public.golfer_profiles from public, anon;
grant select on public.golfer_profiles to authenticated;

-- the profiles table is closed to other golfers in 0029, once the app reads this view

-- ---------- 2. verified handicaps ----------

create or replace function public.guard_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- admins, the server (service role) and the database console may set it; a golfer signed in
  -- through the app keeps what they had
  if auth.uid() is not null and coalesce(auth.role(), '') <> 'service_role' and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.handicap_verified := false;
    else
      new.handicap_verified := old.handicap_verified;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before insert or update on public.profiles
  for each row execute function public.guard_profile();

-- ---------- 3. reports keep what was reported ----------

alter table public.reports add column if not exists evidence jsonb;

create or replace function public.report_evidence()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  msgs jsonb;
  prof jsonb;
begin
  select coalesce(jsonb_agg(m order by m.created_at desc), '[]'::jsonb) into msgs
  from (
    select ms.id, ms.body, ms.created_at, ms.game_id
    from public.messages ms
    where ms.sender_id = new.reported
      and (
        (ms.game_id is null and new.reporter in (ms.dm_low, ms.dm_high))
        or exists (select 1 from public.games g where g.id = ms.game_id and g.host_id = new.reporter)
        or exists (select 1 from public.game_requests r where r.game_id = ms.game_id and r.golfer_id = new.reporter and r.status = 'accepted')
      )
    order by ms.created_at desc
    limit 30
  ) m;
  select jsonb_build_object('first_name', p.first_name, 'last_name', p.last_name, 'username', p.username,
                            'bio', p.bio, 'photo_path', p.photo_path, 'home_club', p.home_club)
    into prof from public.profiles p where p.id = new.reported;
  new.evidence := jsonb_build_object('profile', prof, 'messages', msgs, 'captured_at', now());
  return new;
end $$;

drop trigger if exists reports_evidence on public.reports;
create trigger reports_evidence before insert on public.reports
  for each row execute function public.report_evidence();

-- admins can take a golfer's photo down (the app then shows their initials)
create or replace function public.admin_remove_photo(golfer uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only';
  end if;
  update public.profiles set photo_path = null where id = golfer;
end $$;

revoke all on function public.admin_remove_photo(uuid) from public, anon;
grant execute on function public.admin_remove_photo(uuid) to authenticated;

-- ---------- 4. slurs are stopped before they're saved ----------

create table if not exists public.blocked_words (
  word text primary key
);
alter table public.blocked_words enable row level security;
-- no policies: only the server and the checks below can read the list

insert into public.blocked_words (word) values
  ('nigger'), ('niggers'), ('nigga'), ('niggas'), ('paki'), ('pakis'), ('chink'), ('chinks'),
  ('spic'), ('spics'), ('kike'), ('kikes'), ('wog'), ('wogs'), ('gook'), ('gooks'), ('coon'), ('coons'),
  ('raghead'), ('ragheads'), ('towelhead'), ('towelheads'), ('gyppo'), ('gyppos'), ('pikey'), ('pikeys'),
  ('faggot'), ('faggots'), ('dyke'), ('dykes'), ('tranny'), ('trannies'),
  ('retard'), ('retards'), ('spastic'), ('spastics'), ('mong'), ('mongs')
on conflict do nothing;

create or replace function public.has_blocked_word(t text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(t, '') <> '' and exists (
    select 1 from public.blocked_words w where lower(t) ~ ('\m' || w.word || '\M')
  );
$$;

create or replace function public.check_message_words()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.has_blocked_word(new.body) then
    raise exception 'This message has language that isn''t allowed on PlusFore' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists messages_words on public.messages;
create trigger messages_words before insert or update on public.messages
  for each row execute function public.check_message_words();

create or replace function public.check_profile_words()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.has_blocked_word(new.first_name) or public.has_blocked_word(new.last_name)
     or public.has_blocked_word(new.username) or public.has_blocked_word(new.bio)
     or public.has_blocked_word(new.home_club) then
    raise exception 'Your profile has language that isn''t allowed on PlusFore' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists profiles_words on public.profiles;
create trigger profiles_words before insert or update on public.profiles
  for each row execute function public.check_profile_words();

create or replace function public.check_text_words()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  t text;
begin
  -- one field per table, each read only on its own table
  if tg_table_name = 'games' then
    t := new.description;
  elsif tg_table_name = 'game_requests' then
    t := new.message;
  elsif tg_table_name = 'friendships' then
    t := new.note;
  end if;
  if public.has_blocked_word(t) then
    raise exception 'This has language that isn''t allowed on PlusFore' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists games_words on public.games;
create trigger games_words before insert or update of description on public.games
  for each row execute function public.check_text_words();
drop trigger if exists game_requests_words on public.game_requests;
create trigger game_requests_words before insert or update of message on public.game_requests
  for each row execute function public.check_text_words();
drop trigger if exists friendships_words on public.friendships;
create trigger friendships_words before insert or update of note on public.friendships
  for each row execute function public.check_text_words();

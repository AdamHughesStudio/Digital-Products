-- Clubs can list an open from the website (getplusfore.app/list-your-open).
--
-- Each submission becomes a competition lead (source 'club-form'), so it goes through the same
-- admin check as every other lead and is only published once someone has confirmed it. The
-- contact details stay in open_submissions, which only admins can read. Nobody can write to
-- either table directly: submit_open checks every field first and caps how often it can be used.

create table if not exists public.open_submissions (
  id uuid primary key default gen_random_uuid(),
  lead_id text references public.competition_leads(id) on delete set null,
  club_id text references public.clubs(id),
  club_name text not null check (char_length(club_name) between 2 and 120),
  contact_name text not null check (char_length(contact_name) between 2 and 80),
  contact_email text not null check (char_length(contact_email) <= 160 and contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  contact_role text check (char_length(contact_role) <= 80),
  title text not null check (char_length(title) between 3 and 140),
  starts_on date not null,
  ends_on date,
  details text check (char_length(details) <= 1000),
  page_url text check (char_length(page_url) <= 500 and page_url ~* '^https?://'),
  created_at timestamptz not null default now()
);

alter table public.open_submissions enable row level security;
drop policy if exists "admins can see open submissions" on public.open_submissions;
create policy "admins can see open submissions" on public.open_submissions for select using (public.is_admin());

create or replace function public.submit_open(
  club_name text, club_id text, contact_name text, contact_email text, contact_role text,
  title text, starts_on date, ends_on date, gender text, seniors boolean, juniors boolean,
  details text, page_url text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  sub uuid;
  lead text;
  club public.clubs%rowtype;
  t text := btrim(title);
  e text := lower(btrim(contact_email));
begin
  if starts_on < current_date or starts_on > current_date + 500 then
    raise exception 'The date must be between today and about 16 months ahead';
  end if;
  if ends_on is not null and (ends_on < starts_on or ends_on > starts_on + 14) then
    raise exception 'The end date must be within two weeks of the start';
  end if;
  if coalesce(gender, 'mixed') not in ('men', 'women', 'mixed') then
    raise exception 'Unknown entry';
  end if;
  if page_url is not null and btrim(page_url) <> '' and btrim(page_url) !~* '^https?://' then
    raise exception 'The link must start with http';
  end if;
  -- someone filling the form in by hand sends a handful; anything more is not a club
  if (select count(*) from public.open_submissions s where s.contact_email = e and s.created_at > now() - interval '1 day') >= 15
     or (select count(*) from public.open_submissions s where s.created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Too many opens sent today. Email us instead.';
  end if;

  if club_id is not null then
    select * into club from public.clubs k where k.id = submit_open.club_id and k.active;
  end if;

  insert into public.open_submissions (club_id, club_name, contact_name, contact_email, contact_role, title, starts_on, ends_on, details, page_url)
  values (club.id, btrim(club_name), btrim(contact_name), e, nullif(btrim(contact_role), ''), t, starts_on, ends_on, nullif(btrim(details), ''), nullif(btrim(page_url), ''))
  returning id into sub;

  lead := 'f-' || substr(md5(sub::text), 1, 16);
  insert into public.competition_leads (id, source, source_ref, source_club, region, club_id, title, starts_on, gender, seniors, juniors, check_url, status)
  values (lead, 'club-form', sub::text, coalesce(club.name, btrim(club_name)), club.region, club.id, t, starts_on, coalesce(gender, 'mixed'),
          coalesce(seniors, false), coalesce(juniors, false), nullif(btrim(page_url), ''), case when club.id is null then 'unmatched' else 'new' end);
  update public.open_submissions set lead_id = lead where id = sub;
  return sub;
end $$;

revoke all on function public.submit_open from public;
grant execute on function public.submit_open to anon, authenticated;

-- tell admins straight away, the same way reports do
drop trigger if exists open_submissions_push on public.open_submissions;
create trigger open_submissions_push after insert on public.open_submissions for each row execute function public.push_event();

-- an open a club listed itself says so, instead of pointing at a booking page
create or replace function public.review_leads(lead_ids text[], verdict text, checked_url text default null)
returns integer language plpgsql security definer set search_path = public as $function$
declare n integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Only admins can review leads';
  end if;
  if verdict not in ('confirmed', 'not_found', 'new') then
    raise exception 'Unknown verdict %', verdict;
  end if;

  if verdict = 'confirmed' then
    insert into public.competitions (id, club_id, host, lat, lng, title, starts_on, ends_on, gender, seniors, juniors, entry_url, source_url, notes, confirmed)
    select 'c-' || l.id, l.club_id, coalesce(k.name, l.source_club), k.lat, k.lng, l.title, l.starts_on, s.ends_on, l.gender, l.seniors, l.juniors,
           coalesce(checked_url, l.check_url), coalesce(checked_url, l.check_url),
           case when l.source = 'club-form' then 'Listed by the club.' else 'Entry is through the club''s booking page.' end, true
      from public.competition_leads l
      left join public.clubs k on k.id = l.club_id
      left join public.open_submissions s on l.source = 'club-form' and s.lead_id = l.id
     where l.id = any (lead_ids) and l.club_id is not null and coalesce(checked_url, l.check_url) is not null
    on conflict (id) do update set active = true, entry_url = excluded.entry_url, source_url = excluded.source_url, updated_at = now();

    update public.competition_leads
       set status = 'confirmed', competition_id = 'c-' || id, reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now(),
           check_url = coalesce(checked_url, check_url)
     where id = any (lead_ids) and club_id is not null and coalesce(checked_url, check_url) is not null;
    get diagnostics n = row_count;
  else
    update public.competitions set active = false, updated_at = now()
     where id in (select 'c-' || id from public.competition_leads where id = any (lead_ids) and status = 'confirmed');
    update public.competition_leads
       set status = verdict, competition_id = null, reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
     where id = any (lead_ids);
    get diagnostics n = row_count;
  end if;
  return n;
end;
$function$;

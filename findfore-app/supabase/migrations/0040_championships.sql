-- PlusFore: the national championships, so the evening reminders job can see them.
--
-- The app lists championships from src/data/events.ts (CHAMPIONSHIPS) and golfers save them in
-- saved_competitions by that id, but the reminders job only reads competitions (club opens), so a
-- saved championship never got a reminder. This table holds just the dates the job needs.
--
-- KEEP IN STEP with CHAMPIONSHIPS in src/data/events.ts: when a championship is added there, or its
-- dates or entry dates change, change it here too with a new migration (the upsert below can be
-- copied). Entry dates stay empty until the association publishes them, as in the app.

create table if not exists public.championships (
  id text primary key check (char_length(id) between 1 and 80),
  association text not null check (association in ('scotland', 'england', 'ireland', 'wales')),
  title text not null,
  venue text not null,
  starts_on date not null,
  days integer not null check (days between 1 and 14),
  provisional boolean not null default false,
  entry_opens date,
  entry_closes date,
  updated_at timestamptz not null default now()
);
create index if not exists championships_entry_opens_idx on public.championships (entry_opens);
create index if not exists championships_entry_closes_idx on public.championships (entry_closes);

-- published fixture dates, readable by anyone; only the service role writes
alter table public.championships enable row level security;
drop policy if exists "anyone can read championships" on public.championships;
create policy "anyone can read championships" on public.championships for select to anon, authenticated using (true);

insert into public.championships (id, association, title, venue, starts_on, days, provisional) values
  ('ire-open-2027', 'ireland', 'Irish Men’s Amateur Open Championship', 'Enniscrone', '2027-04-02', 3, false),
  ('eng-brabazon-2027', 'england', 'English Men’s Open Amateur Stroke Play (Brabazon Trophy)', 'Alwoodley', '2027-05-20', 4, false),
  ('eng-mid-2027', 'england', 'English Men’s Open Mid-Amateur Championship', 'Blackmoor', '2027-07-02', 3, true),
  ('eng-amateur-2027', 'england', 'English Men’s Amateur Championship', 'Sherwood Forest', '2027-07-27', 5, true)
on conflict (id) do update set
  association = excluded.association, title = excluded.title, venue = excluded.venue,
  starts_on = excluded.starts_on, days = excluded.days, provisional = excluded.provisional,
  entry_opens = excluded.entry_opens, entry_closes = excluded.entry_closes, updated_at = now();

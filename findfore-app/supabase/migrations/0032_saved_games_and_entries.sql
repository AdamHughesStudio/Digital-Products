-- PlusFore: saved games and entered competitions, kept on the account rather than one phone.
--
-- Both follow saved_competitions (0020), but are private: a golfer only ever sees and changes their
-- own rows. A saved game points at a real game, so it goes when the game is deleted. An entered
-- competition is a club open's id from competitions or a national championship's id from the app,
-- so it is text with no foreign key, like saved_competitions.

create table if not exists public.saved_games (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  game_id uuid not null references public.games (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, game_id)
);
create index if not exists saved_games_game_idx on public.saved_games (game_id);

alter table public.saved_games enable row level security;

drop policy if exists "see your own saved games" on public.saved_games;
create policy "see your own saved games" on public.saved_games
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "save games for yourself" on public.saved_games;
create policy "save games for yourself" on public.saved_games
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "unsave your own games" on public.saved_games;
create policy "unsave your own games" on public.saved_games
  for delete to authenticated using (user_id = auth.uid());

create table if not exists public.entered_competitions (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  event_id text not null check (char_length(event_id) between 1 and 80),
  created_at timestamptz not null default now(),
  primary key (user_id, event_id)
);

alter table public.entered_competitions enable row level security;

drop policy if exists "see your own entries" on public.entered_competitions;
create policy "see your own entries" on public.entered_competitions
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "enter for yourself" on public.entered_competitions;
create policy "enter for yourself" on public.entered_competitions
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "remove your own entries" on public.entered_competitions;
create policy "remove your own entries" on public.entered_competitions
  for delete to authenticated using (user_id = auth.uid());

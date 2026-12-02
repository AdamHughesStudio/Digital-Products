-- PlusFore: after-round feedback, kept privately on the account.
--
-- After a round a golfer can say whether each playing partner showed up and whether they would play
-- with them again. It is written once, by its author, about someone they really played with. The
-- author can read their own; admins can read it to spot patterns (repeated no shows); nobody can
-- read what was said about them, admins included. Nobody can change or delete it from the app.

create table if not exists public.round_feedback (
  author uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  subject uuid not null references public.profiles (id) on delete cascade,
  game_id uuid not null references public.games (id) on delete cascade,
  showed_up boolean,
  thumbs text check (thumbs in ('up', 'down')),
  created_at timestamptz not null default now(),
  primary key (author, game_id, subject),
  check (author <> subject),
  check (showed_up is not null or thumbs is not null)
);
create index if not exists round_feedback_subject_idx on public.round_feedback (subject, created_at desc);
create index if not exists round_feedback_game_idx on public.round_feedback (game_id);

-- both golfers were in the game (host or confirmed), and it has been played
create or replace function public.played_together(game uuid, a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.games g where g.id = game and not g.cancelled and g.tee_time < now())
     and public.in_game_chat(game, a)
     and public.in_game_chat(game, b);
$$;
revoke execute on function public.played_together(uuid, uuid, uuid) from anon, public;
grant execute on function public.played_together(uuid, uuid, uuid) to authenticated;

alter table public.round_feedback enable row level security;

drop policy if exists "give feedback on golfers you played with" on public.round_feedback;
create policy "give feedback on golfers you played with" on public.round_feedback
  for insert to authenticated with check (
    author = auth.uid() and subject <> auth.uid() and public.played_together(game_id, auth.uid(), subject)
  );

drop policy if exists "see feedback you gave" on public.round_feedback;
create policy "see feedback you gave" on public.round_feedback
  for select to authenticated using (author = auth.uid());

drop policy if exists "admins see feedback, never about themselves" on public.round_feedback;
create policy "admins see feedback, never about themselves" on public.round_feedback
  for select to authenticated using (public.is_admin() and subject <> auth.uid());

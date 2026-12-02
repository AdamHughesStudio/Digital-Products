-- PlusFore: the App Store review account's sign in (api/review-sign-in.js) counts failed codes, so
-- nobody can guess the code by trying many at once. Only the server writes or reads this.

create table if not exists public.review_attempts (
  at timestamptz not null default now()
);
create index if not exists review_attempts_at_idx on public.review_attempts (at);
alter table public.review_attempts enable row level security;
-- no policies: only the service role, on the server, can use it

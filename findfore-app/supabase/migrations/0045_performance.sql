-- PlusFore: performance tidy from Supabase's check.
--
-- 1. Indexes for foreign keys that had none, so lookups and deletes that follow them stay quick.
-- 2. Access rules read the signed in golfer once per query, not once per row: auth.uid() becomes
--    (select auth.uid()). What each rule allows is unchanged; only how often it's worked out.

create index if not exists blocks_blocked_idx on public.blocks (blocked);
create index if not exists competition_leads_club_idx on public.competition_leads (club_id);
create index if not exists competition_leads_competition_idx on public.competition_leads (competition_id);
create index if not exists competition_leads_reviewed_by_idx on public.competition_leads (reviewed_by);
create index if not exists course_submissions_user_idx on public.course_submissions (user_id);
create index if not exists message_reactions_user_idx on public.message_reactions (user_id);
create index if not exists messages_dm_high_idx on public.messages (dm_high);
create index if not exists messages_dm_low_idx on public.messages (dm_low);
create index if not exists messages_sender_idx on public.messages (sender_id);
create index if not exists open_submissions_club_idx on public.open_submissions (club_id);
create index if not exists open_submissions_lead_idx on public.open_submissions (lead_id);
create index if not exists reports_reported_idx on public.reports (reported);
create index if not exists reports_reporter_idx on public.reports (reporter);
create index if not exists reports_resolved_by_idx on public.reports (resolved_by);

do $$
declare
  p record;
  q text;
  c text;
begin
  for p in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (qual ~ 'auth\.uid\(\)' or with_check ~ 'auth\.uid\(\)')
  loop
    -- wrap each bare auth.uid() once (a fresh database has none wrapped yet)
    q := regexp_replace(p.qual, '(?<!select )auth\.uid\(\)', '(select auth.uid())', 'gi');
    c := regexp_replace(p.with_check, '(?<!select )auth\.uid\(\)', '(select auth.uid())', 'gi');
    if p.qual is not null and p.with_check is not null then
      execute format('alter policy %I on %I.%I using (%s) with check (%s)', p.policyname, p.schemaname, p.tablename, q, c);
    elsif p.qual is not null then
      execute format('alter policy %I on %I.%I using (%s)', p.policyname, p.schemaname, p.tablename, q);
    else
      execute format('alter policy %I on %I.%I with check (%s)', p.policyname, p.schemaname, p.tablename, c);
    end if;
  end loop;
end $$;

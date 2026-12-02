-- PlusFore: "Seems to be under 18" as a report reason, as PlusFore is for adults only.

alter table public.reports drop constraint if exists reports_reason_check;
alter table public.reports add constraint reports_reason_check
  check (reason in ('no_show', 'inappropriate', 'spam', 'misuse', 'underage', 'other'));

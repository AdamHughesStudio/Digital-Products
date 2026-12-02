-- PlusFore: deleting an admin's account failed, because competition_leads.reviewed_by pointed at
-- auth.users with no on delete rule. The lead now stays, with its reviewer cleared.
--
-- The constraint was created inline (0017), so its name was chosen by Postgres. This finds every
-- foreign key on competition_leads.reviewed_by by what it does, not by name, drops it, and adds one
-- with a known name.

do $$
declare
  c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_attribute att on att.attrelid = con.conrelid and att.attnum = any (con.conkey)
    where con.conrelid = 'public.competition_leads'::regclass
      and con.contype = 'f'
      and att.attname = 'reviewed_by'
  loop
    execute format('alter table public.competition_leads drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.competition_leads
  add constraint competition_leads_reviewed_by_fkey
  foreign key (reviewed_by) references auth.users (id) on delete set null;

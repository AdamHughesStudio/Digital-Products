-- PlusFore: championships are listed only once their dates are confirmed. The app leaves out any
-- championship marked provisional in src/data/events.ts, so the reminders table drops them too.
-- When England Golf confirms the Mid-Amateur and Amateur dates, add them back here (with
-- provisional = false) and drop their provisional flag in events.ts.

delete from public.championships where provisional;

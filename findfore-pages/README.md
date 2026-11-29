# Opens pages for getplusfore.app

`build_opens_pages.py` writes the public "Golf opens in ..." pages on the website from PlusFore's
opens data: `findfore/opens.html` lists every area, and `findfore/opens/<area>.html` lists that
area's opens month by month, each linking to the open in the app and to the club's own page. It
also adds them to `findfore/sitemap.xml`.

    python3 -I findfore-pages/build_opens_pages.py

The website is plain HTML with no build step, so run this after each opens run (or the weekly
check) and commit the result. Past opens drop off each time it runs.

England is split into its nine official regions, looked up from each club's map position with
postcodes.io and kept in `areas.json`, so only new clubs are looked up. Scotland, Wales, Northern
Ireland and Ireland get a page each once they have at least 5 opens.

`FORM_LIVE` turns the "List your open" links from email into the website form. Set it to True once
migration `findfore-app/supabase/migrations/0027_open_submissions.sql` is applied.

## List your open form

`list-your-open.html` is the form clubs use to send an open. It is kept here, not in `findfore/`,
until migration 0027 is applied, so it can't be found half working. To switch it on:

1. Apply `findfore-app/supabase/migrations/0027_open_submissions.sql` (creates `open_submissions`
   and `submit_open`, and lets `review_leads` publish club submissions as "Listed by the club.").
2. Copy `list-your-open.html` into `findfore/`, add `https://getplusfore.app/list-your-open` to
   `findfore/sitemap.xml`, set `FORM_LIVE = True` in `build_opens_pages.py` and rebuild the pages.
3. Add a short section to `findfore/privacy.html`: the form sends the club, contact name, email,
   role and open details to our database (Supabase), they're used only to check and list the open,
   and only admins can see the contact details. Update its Last updated date.

Each submission becomes a competition lead (source `club-form`) on the app's Competition leads
screen, which shows who sent it. Admins get a push notification when one arrives.

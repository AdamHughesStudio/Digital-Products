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

`FORM_LIVE` turns the "List your open" links from email into the website form. It is True now that
migration `findfore-app/supabase/migrations/0027_open_submissions.sql` is applied.

## List your open form

`list-your-open.html` is the form clubs use to send an open. It went live on 29 November 2026:
migration 0027 is applied, the page is copied to `findfore/list-your-open.html`, it is in the
sitemap, `FORM_LIVE` is True and the privacy policy covers it. Edit it here and copy it across.

Each submission becomes a competition lead (source `club-form`) on the app's Competition leads
screen, which shows who sent it. Admins get a push notification when one arrives.

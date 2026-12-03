# Data-checks tools

Reusable scripts for the runs logged in `data-checks/README.md`: the opens second pass, retries of
sites that failed, and hole counts. Python 3 standard library only, plus `pdftotext`
(poppler-utils) for reading PDFs. They only read from the database; every change is a SQL file you
read and run yourself.

| File | What it does |
| --- | --- |
| `common.py` | Shared code: Supabase reads, the polite fetcher, page text, dates |
| `fetch.py` | Fetch any list of pages into a work folder |
| `select_clubs.py` | Choose the clubs for a run |
| `opens_find.py` | Opens step 1: find and save each club's opens pages, write a text dump per club |
| `opens_build.py` | Opens step 2: check reviewed opens, write `insert.sql` and `added.csv` |
| `holes_find.py` | Holes step 1: list every sentence that names a number of holes |
| `holes_build.py` | Holes step 2: verify reviewed picks, write `update.sql` and the evidence CSV |

Run every script with `python3 -I`, from any folder. `--help` on each gives its options.

## Rules

- Club's own sites only. Booking and listing platforms are never fetched or followed: BRS,
  ClubV1, HowDidiDo, IntelligentGolf (including its pages on a club's own subdomain, such as
  `members.club.co.uk/competition2.php`), dotgolf, Golf Genius, Golf Empire and the others in
  `BLOCKED` in `common.py`. Add to that list; never take anything off it.
- A club's own domain can itself be built on DotGolf, IntelligentGolf or ClubV1. The fetcher spots
  this in the first page's scripts, styles or "website by" credit, throws that page away and never
  asks the host again (`PLATFORM_BUILT` in `common.py`). Plain links out to a booking site are fine.
- robots.txt is read first for every site and obeyed. No robots.txt (a 4xx answer) means no rules.
  If robots.txt answers with a server error, or the site doesn't answer at all, the site is skipped
  and the report says why.
- One request at a time per site, 2 seconds apart, user agent `PlusFore/1.0 (+https://getplusfore.app)`,
  a 30 second timeout and one retry.
- Record only what the page says. Never guess, fill in or tidy up a name, date or fee.
- Opens: see `data-checks/EXTRACT-opens.md`. A year must be certain. Invitation days that need a
  member to invite you are not opens. County championships, qualifying and placeholder entries are
  not club opens. A fee of £100 or more with no basis goes in the notes (the builder does this).
- Hole counts: only from a present tense statement on the club's own page about the course as it
  is now. Not from history, green fees, competitions, quotes, booking pages or plans. A site shared
  by several courses counts only if it states this club's total.
- Every database change sets `updated_at = now()` so phones pick it up (the SQL written here does).

## Work folder

Every run takes `--work DIR`, a folder **outside the repo** (the scripts refuse one inside it). Use
a new folder for each run. It holds:

- `pages/`: every page fetched, raw (`.html`, `.pdf`, `.xml`) and as text (`.txt`), listed in
  `pages/index.json`. Pages already saved are reused; pass `--refresh` to fetch again.
- `reports/<step>-<time>.json`: one per fetch step, with each URL's outcome: `ok`,
  `robots_blocked`, `robots_unreadable`, `unreachable`, `http_error`, `refused_platform` or `bad_url`,
  and the reason.
- `opens/` and `holes/`: the outputs described below.
- `areas-cache.json`: English regions looked up for `--region`.

Only two things go in the repo after a run: the evidence CSV (`added.csv` renamed, or the holes
evidence file) and a dated entry in `data-checks/README.md` saying what was done, the counts, and
what was held back and why.

## Choosing clubs

Only active clubs with a website are chosen. Filters combine.

```
python3 -I select_clubs.py --work W --country england --region "North West,North East,Yorkshire" --no-future-opens --out W/clubs.json
python3 -I select_clubs.py --work W --country scotland,wales --holes-null --out W/clubs.json
python3 -I select_clubs.py --work W --ids osm-w123,osm-r456 --out W/clubs.json
python3 -I select_clubs.py --work W --ids-file ids.txt --out W/clubs.json
python3 -I select_clubs.py --work W --failed-from W/reports/opens-homepages-....json --out W/retry.json
```

- `--country`: england, scotland, wales, ireland (ireland covers the Republic and Northern Ireland).
- `--region`: England's nine ONS regions (`North West`, `North East`, `Yorkshire`, `East Midlands`,
  `West Midlands`, `East of England`, `London`, `South East`, `South West`), or `Scotland`, `Wales`,
  `Northern Ireland`, `Ireland`. English regions come from each club's map position via postcodes.io
  (only coordinates are sent), as `findfore-pages/build_opens_pages.py` does.
- `--no-future-opens`: no active open from today on. `--holes-null`: no hole count.
- `--failed-from REPORT`: the clubs none of whose pages were read in that report.
- `--limit N`: the first N, for a trial run.

## Opens second pass

1. Choose the clubs (usually `--country england --region ... --no-future-opens`).
2. Find and save their pages:

   ```
   python3 -I opens_find.py W/clubs.json --work W --after 2026-12-03
   ```

   For each club it reads the homepage, picks its own opens, fixtures, diary, calendar, events and
   competitions pages and PDFs from the links (menus included), searches the sitemap when the
   homepage has none, reads those pages, then follows PDFs and opens links found on them. It writes
   `W/opens/dumps/<club_id>.md` (every page read, lines holding a date marked `>>`, and any opens
   links that go to a booking platform), `W/opens/summary.csv` (one row per club),
   `W/opens/extract-todo.txt` (the dumps with dates after the cut-off) and
   `W/opens/extract-template.json`.
3. Extract. A person or an agent reads each dump in `extract-todo.txt` and follows
   `data-checks/EXTRACT-opens.md` (put today's date in it first). A dump can hold several pages:
   each starts with `## SOURCE_URL:`, which is the `source_url` for opens taken from it. Record the
   weekday the page gives in `weekday`. Write JSON files shaped like `extract-template.json`.
4. Check and build:

   ```
   python3 -I opens_build.py W/opens/extract-*.json --work W --after 2026-12-03
   ```

   It holds back, with the reason: dates not after `--after` or over 500 days ahead, a weekday on the
   page that doesn't match the date, a year in the title that differs from the date's, titles with
   "invitation", values PlusFore doesn't allow, booking platform sources, unknown or hidden clubs,
   titles not found in the saved page, opens already live for that club on that day, and repeats.
   Ids are made as `build_opens_insert.py` made them, so reruns never add an open twice.
5. Read `W/opens/build/added.csv`. Look again at anything held back for a year or weekday (an old
   list relabelled with a new year still has matching weekdays if the calendars agree, as 2021 and
   2027 do). Opens held back as "already listed" may be a second event in an open week: add those by
   hand if they differ. Then run `W/opens/build/insert.sql` yourself.
6. Copy `added.csv` into the repo as `data-checks/second-pass-<area>-<date>.csv` and add the log
   entry to `data-checks/README.md`.

## Retrying sites that failed

```
python3 -I select_clubs.py --work W2 --failed-from W/reports/opens-homepages-<time>.json --out W2/retry.json
python3 -I opens_find.py W2/retry.json --work W2 --after 2026-12-03
```

Use a new work folder, so earlier failures are fetched again, then carry on from step 3 above.
Some sites drop requests on some days: try again another day before giving up.

## Hole counts

1. Choose the clubs: `select_clubs.py --country ... --holes-null`.
2. Read their sites:

   ```
   python3 -I holes_find.py W/clubs.json --work W
   ```

   It reads the homepage and up to three of the club's own course pages (the course, course guide,
   scorecard), never booking, fees, history or news pages, and writes `W/holes/review.md` (every
   sentence naming a number of holes, with warnings such as `history`, `past tense`, `fees`,
   `competition`, `quote`, `future`, and `SHARED SITE`) and `W/holes/picks-draft.csv` (only where
   the `holes.py` rule fires: one of 9, 18, 27 or 36 named at least twice and no other).
3. Review. Copy the draft to `W/holes/picks.csv`. Check every row against `review.md` and delete
   what is wrong (the rule fires on a 9 hole starter course next to an 18 hole main course, for
   example). Add the counts you take by eye with `how` = `read by eye`. The phrase must be copied
   word for word from the page.
4. Verify and build:

   ```
   python3 -I holes_build.py W/holes/picks.csv --work W --evidence data-checks/<place>-holes-<date>.csv
   ```

   A pick is kept only if its page is saved, the phrase is on it, the phrase names that number, and
   the club is active with no hole count yet. Rejected picks are printed and kept in
   `W/holes/rejected.csv`.
5. Run `W/holes/update.sql` yourself, then add the log entry to `data-checks/README.md`.

## Fetching anything else

```
python3 -I fetch.py urls.json --work W --run name
```

`urls.json` is a list of addresses or of `{"url": ..., "club_id": ...}`. Same rules, same reports.

## Limits

- Pages are read as the server sends them, with no browser, so a page that builds its list with
  JavaScript reads nearly empty. Those clubs show in `summary.csv` with pages read but no dates; check
  them by hand, or read them with `competitions-poc/fetch.js` (which uses a browser and the same rules).
- Sites with a broken certificate are reported as unreachable rather than read insecurely.

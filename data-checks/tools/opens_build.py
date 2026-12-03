"""Opens second pass, step 2: check reviewed extracted opens and write insert.sql and added.csv.

    python3 -I opens_build.py extract-*.json --work W --after 2026-12-03 [--out-dir W/opens/build]

Each JSON file has {"opens": [...]} in the shape data-checks/EXTRACT-opens.md describes, plus
"weekday": the weekday the page gives for the date ("Thursday", "Thu") or null. "fee" and
"max handicap" are taken as fee_gbp and max_handicap.

An open is held back (listed in added.csv with the reason) when:
  - its start date is missing, not later than --after, or more than 500 days ahead;
  - the weekday the page gives does not match the date;
  - a year in the title differs from the date's year (clubs reuse last year's titles: check the page);
  - the title says "invitation" (invitation days need a member to invite you; check by hand);
  - the title or notes say the date is provisional, TBC or not yet confirmed (only confirmed dates
    are listed; a fee or tee time still to be confirmed is fine);
  - a value is not one PlusFore allows (format, gender, entry, fee basis, entry status);
  - the source is a booking platform, or the club is unknown or hidden;
  - with --work, the source page is saved but the title can't be found in its text;
  - the live competitions table already has an open for that club on that day (an open week can
    run two events a day: check these and add them by hand if they differ);
  - it repeats another record in the same batch.
Ids are 'c-' plus the first 16 hex characters of md5("club_id|starts_on|lower(title)"), as
data-checks/build_opens_insert.py makes them, so a rerun never adds the same open twice.

Nothing is written to the database: run insert.sql yourself once you have read added.csv.
"""
import argparse
import csv
import datetime as dt
import hashlib
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import BLOCKED, clubs_by_id, find_page, in_list, load_index, norm, page_text, parse_date, supabase_get, weekday_matches, work_dir  # noqa: E402

FORMATS = {'stableford', 'stroke', 'scramble', 'greensomes', 'fourball', 'matchplay', 'foursomes', 'other'}
GENDERS = {'men', 'women', 'mixed'}
ENTRIES = {'individual', 'pairs', 'teams'}
BASES = {'per person', 'per pair', 'per team'}
STATUSES = {'open', 'closing', 'full', 'waiting_list', 'ballot', 'closed', 'not_open'}
DASH = re.compile('[\\u2013\\u2014]')  # en and em dashes
# wording that means the date itself isn't fixed yet (a fee or tee time still to come is fine)
UNCONFIRMED_DATE = re.compile(
    r'(?<!capped )\bprovisional(ly)?\b(?!\s*(capped|cap|handicap))|(?<!registration )(?<!entry )(?<!closing )\bdate\s*(is\s*)?(tbc|tba|tbd|to be (confirmed|announced))'
    r'|\bdate marked tbc|\bpencilled\b|\btentative\b|\bdate (to follow|not (yet )?confirmed)'
    r'|\bsubject to (date )?confirmation\b', re.I)


def make_id(o):
    return 'c-' + hashlib.md5(f"{o['club_id']}|{o['starts_on']}|{o['title'].lower()}".encode()).hexdigest()[:16]


def tidy(o):
    """Field names and small fixes the old builder made too."""
    o = dict(o)
    if 'fee_gbp' not in o and 'fee' in o:
        o['fee_gbp'] = o.pop('fee')
    if 'max_handicap' not in o:
        o['max_handicap'] = o.pop('max handicap', o.pop('max_hcp', None))
    if o.get('fee_basis') == 'per player':
        o['fee_basis'] = 'per person'
    for k in ('title', 'notes'):
        if o.get(k):
            o[k] = DASH.sub('-', o[k]) if k == 'title' else re.sub(r'\s*[\u2013\u2014]\s*', ', ', o[k])
            o[k] = o[k].strip()
    # an entry link may point at the club's booking system (golfers enter there; it is never
    # fetched), but never at Golf Empire
    if o.get('entry_url') and re.search('golfempire', o['entry_url'], re.I):
        o['entry_url'] = None
    # a fee of £100 or more with no basis could be a team price: keep it in the notes instead
    if o.get('fee_gbp') is not None and float(o['fee_gbp']) >= 100 and not o.get('fee_basis') and o.get('entry') != 'individual':
        amount = f"£{float(o['fee_gbp']):g}"
        extra = f'Entry fee {amount} (the page does not say whether per person or per team).'
        o['notes'] = f"{o['notes']} {extra}" if o.get('notes') else extra
        o['fee_gbp'] = None
    return o


def problems(o, after, index, work):
    why = []
    start = parse_date(o.get('starts_on'))
    if not start:
        return ['bad or missing start date']
    if start <= after:
        why.append(f'not after the cut-off {after}')
    if start > dt.date.today() + dt.timedelta(days=500):
        why.append('more than 500 days ahead, hold for a later run')
    if o.get('ends_on'):
        end = parse_date(o['ends_on'])
        if not end:
            why.append('bad end date')
        elif end < start:
            why.append('ends before it starts')
    if not weekday_matches(o.get('weekday'), start):
        why.append(f"page says {o['weekday']} but {start} is a {start.strftime('%A')}")
    title = o.get('title') or ''
    if not title:
        why.append('no title')
    years = set(re.findall(r'\b(20\d\d)\b', title))
    if years and years != {str(start.year)}:
        why.append(f"title says {'/'.join(sorted(years))} but the date is in {start.year}")
    if re.search(r'invitation', title, re.I):
        why.append('invitation day: only add if the page says visitors can enter without a member')
    # PlusFore lists confirmed dates only
    if UNCONFIRMED_DATE.search(title) or UNCONFIRMED_DATE.search(o.get('notes') or ''):
        why.append('date not confirmed (provisional or TBC): only confirmed dates are listed')
    for k, allowed in (('format', FORMATS), ('entry', ENTRIES), ('fee_basis', BASES), ('entry_status', STATUSES)):
        if o.get(k) is not None and o[k] not in allowed:
            why.append(f'{k}={o[k]} not allowed')
    if o.get('gender') not in GENDERS:
        why.append(f"gender={o.get('gender')} not allowed")
    if not o.get('source_url'):
        why.append('no source_url')
    elif BLOCKED.search(o['source_url']):
        why.append('source is a booking platform')
    elif work:
        page = find_page(work, o['source_url'], index)
        if page and title and norm(title).lower() not in norm(page_text(work, page)).lower():
            why.append('title not found in the saved page')
    return why


def q(v):
    if v is None:
        return 'null'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    return "'" + str(v).replace("'", "''") + "'"


def insert_sql(opens):
    rows = []
    for o in opens:
        vals = [o['id'], o['club_id'], o['title'], o['starts_on'], o.get('ends_on'), o['gender'], bool(o.get('seniors')), bool(o.get('juniors')),
                o.get('format'), o.get('holes'), o.get('entry'), o.get('fee_gbp'), o.get('fee_basis'), o.get('max_handicap'), o.get('start_time'),
                o.get('entry_url'), o['source_url'], o.get('notes'), o.get('entry_status'), o.get('entry_opens'), o.get('entry_closes')]
        rows.append('(' + ','.join(q(v) for v in vals) + ')')
    return """insert into public.competitions (id,club_id,host,lat,lng,title,starts_on,ends_on,gender,seniors,juniors,format,holes,entry,fee_gbp,fee_basis,max_handicap,start_time,entry_url,source_url,notes,entry_status,entry_opens,entry_closes,confirmed,active,first_seen,last_seen,updated_at)
select v.id,v.club_id,c.name,c.lat,c.lng,v.title,v.starts_on::date,v.ends_on::date,v.gender,v.seniors,v.juniors,v.format,v.holes::int,v.entry,v.fee::numeric,v.fee_basis,v.maxh::numeric,v.start_time,v.entry_url,v.source_url,v.notes,v.entry_status,v.eo::date,v.ec::date,true,true,now(),now(),now()
from (values
""" + ',\n'.join(rows) + """
) as v(id,club_id,title,starts_on,ends_on,gender,seniors,juniors,format,holes,entry,fee,fee_basis,maxh,start_time,entry_url,source_url,notes,entry_status,eo,ec)
join public.clubs c on c.id=v.club_id and c.active
where not exists (select 1 from public.competitions k where k.club_id=v.club_id and k.starts_on=v.starts_on::date and k.active)
on conflict (id) do nothing
returning id;
"""


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('files', nargs='+')
    ap.add_argument('--after', required=True, help='opens must start later than this date (YYYY-MM-DD)')
    ap.add_argument('--work', help='work folder: titles are checked against the saved pages, outputs go here')
    ap.add_argument('--out-dir', help='default WORK/opens/build')
    a = ap.parse_args()
    after = dt.date.fromisoformat(a.after)
    if not (a.work or a.out_dir):
        raise SystemExit('give --work or --out-dir')
    out_dir = a.out_dir or work_dir(a.work, 'opens', 'build')
    os.makedirs(out_dir, exist_ok=True)
    index = load_index(a.work) if a.work else {}

    records = []
    for path in a.files:
        records += [tidy(o) for o in json.load(open(path)).get('opens', [])]
    clubs = clubs_by_id({o.get('club_id') for o in records if o.get('club_id')})

    # what is already live for these clubs from the cut-off on
    live = {}
    ids = sorted(clubs)
    for i in range(0, len(ids), 100):
        for k in supabase_get(f'competitions?select=club_id,starts_on,title&active=eq.true&starts_on=gt.{after}&club_id={in_list(ids[i:i + 100])}'):
            live.setdefault((k['club_id'], k['starts_on']), []).append(k['title'])

    added, held, seen = [], [], set()
    for o in records:
        why = problems(o, after, index, a.work)
        club = clubs.get(o.get('club_id'))
        if not club or not club['active']:
            why.append('club not found or hidden')
        if not why:
            o['id'] = make_id(o)
            if o['id'] in seen:
                why.append('repeats another record in this batch')
            elif (o['club_id'], o['starts_on']) in live:
                why.append('already listed for this club on this day: ' + '; '.join(live[(o['club_id'], o['starts_on'])]))
            seen.add(o['id'])
        o['_club'] = club['name'] if club else ''
        (held if why else added).append((o, '; '.join(why)))

    opens = [o for o, _ in added]
    open(os.path.join(out_dir, 'insert.sql'), 'w').write(insert_sql(opens) if opens else '-- nothing to add\n')
    with open(os.path.join(out_dir, 'added.csv'), 'w', newline='') as fh:
        w = csv.writer(fh)
        w.writerow(['status', 'club_id', 'club', 'starts_on', 'title', 'fee_gbp', 'source_url', 'reason'])
        for status, group in (('added', added), ('held back', held)):
            for o, why in sorted(group, key=lambda x: (x[0]['_club'], x[0].get('starts_on') or '')):
                w.writerow([status, o.get('club_id'), o['_club'], o.get('starts_on'), o.get('title'),
                            '' if o.get('fee_gbp') is None else f"{float(o['fee_gbp']):g}", o.get('source_url'), why])
    print(f'{len(opens)} opens ready at {len({o["club_id"] for o in opens})} clubs, {len(held)} held back')
    print(f'  {out_dir}/insert.sql  (not run: read added.csv, then run it yourself)')
    print(f'  {out_dir}/added.csv')
    for o, why in held:
        print(f"  held: {o['_club'] or o.get('club_id')} {o.get('starts_on')} {o.get('title')!r}: {why}")


if __name__ == '__main__':
    main()

"""Choose the clubs for a run, read only from Supabase, and write them to a JSON file.

    python3 -I select_clubs.py --work W --country england --region "North West,North East" --no-future-opens --out W/clubs.json
    python3 -I select_clubs.py --work W --country scotland --holes-null --limit 3 --out W/clubs.json
    python3 -I select_clubs.py --work W --ids osm-w1,osm-w2 --out W/retry.json
    python3 -I select_clubs.py --work W --failed-from W/reports/opens-homepages-....json --out W/retry.json

Only active clubs with a website are chosen. Filters combine (all must hold).

Areas: England is split into its nine ONS regions, looked up from each club's map position with
postcodes.io (only coordinates are sent), exactly as findfore-pages/build_opens_pages.py does. The
lookups are cached in WORK/areas-cache.json, seeded from findfore-pages/areas.json. Elsewhere the
area is the club's region: Scotland, Wales, Northern Ireland or Ireland.
"""
import argparse
import datetime as dt
import json
import os
import sys
import urllib.request
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import REPO, supabase_get, work_dir  # noqa: E402

ENGLAND = {  # slug -> ONS region name, the slugs used for the opens pages
    'north-west': 'North West', 'north-east': 'North East', 'yorkshire': 'Yorkshire and The Humber',
    'east-midlands': 'East Midlands', 'west-midlands': 'West Midlands', 'east-of-england': 'East of England',
    'london': 'London', 'south-east': 'South East', 'south-west': 'South West',
}
OTHER = {'scotland': 'Scotland', 'wales': 'Wales', 'northern-ireland': 'Northern Ireland', 'ireland': 'Ireland'}


def area_name(s):
    key = s.strip().lower().replace(' ', '-').replace('-and-the-humber', '').replace('the-', '')
    for table in (ENGLAND, OTHER):
        if key in table:
            return table[key]
        for v in table.values():
            if v.lower() == s.strip().lower():
                return v
    raise SystemExit(f'unknown region {s!r}; use one of: ' + ', '.join([*ENGLAND.values(), *OTHER.values()]))


def english_regions(clubs, cache_path):
    """ONS region for each English club from postcodes.io, as build_opens_pages.english_regions (cached)."""
    seed = os.path.join(REPO, 'findfore-pages', 'areas.json')
    cache = json.load(open(seed)) if os.path.exists(seed) else {}
    if os.path.exists(cache_path):
        cache.update(json.load(open(cache_path)))
    todo = [c for c in clubs if c['id'] not in cache and c.get('lat') is not None]
    for i in range(0, len(todo), 100):
        batch = todo[i:i + 100]
        body = json.dumps({'geolocations': [{'longitude': c['lng'], 'latitude': c['lat'], 'limit': 1, 'radius': 2000} for c in batch]}).encode()
        req = urllib.request.Request('https://api.postcodes.io/postcodes', data=body, headers={'Content-Type': 'application/json'})
        for c, r in zip(batch, json.load(urllib.request.urlopen(req, timeout=60))['result']):
            hit = (r.get('result') or [None])[0]
            if hit and hit.get('region'):
                cache[c['id']] = hit['region']
    json.dump(cache, open(cache_path, 'w'), indent=0, sort_keys=True)
    out = {}
    for c in clubs:
        if c['id'] in cache:
            out[c['id']] = cache[c['id']]
        else:  # no postcode within 2 km: take the region of the nearest club that has one
            near = min((o for o in clubs if o['id'] in cache and o.get('lat') is not None and c.get('lat') is not None),
                       key=lambda o: (o['lat'] - c['lat']) ** 2 + (o['lng'] - c['lng']) ** 2, default=None)
            out[c['id']] = cache[near['id']] if near else None
    return out


def failed_clubs(report_path):
    """Club ids in a fetch report with no page read at all (every URL for them failed)."""
    rep = json.load(open(report_path))
    ok = {r.get('club_id') for r in rep['results'] if r['outcome'] == 'ok'}
    return sorted({r['club_id'] for r in rep['results'] if r.get('club_id') and r['club_id'] not in ok})


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--work', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--country', help='comma list: england, scotland, wales, ireland (ireland includes Northern Ireland)')
    ap.add_argument('--region', help='comma list of areas, e.g. "North West,Yorkshire" or "Northern Ireland"')
    ap.add_argument('--no-future-opens', action='store_true', help='only clubs with no active open from today on')
    ap.add_argument('--holes-null', action='store_true', help='only clubs with no hole count')
    ap.add_argument('--ids', help='comma list of club ids')
    ap.add_argument('--ids-file', help='file with one club id per line (or a JSON list of ids or clubs)')
    ap.add_argument('--failed-from', help="a fetch report: take the clubs none of whose pages were read")
    ap.add_argument('--limit', type=int)
    a = ap.parse_args()
    work_dir(a.work)

    q = 'clubs?select=id,name,town,country,region,lat,lng,website,holes&active=eq.true&website=not.is.null&order=id'
    if a.country:
        q += '&country=in.(' + ','.join(x.strip().lower() for x in a.country.split(',')) + ')'
    if a.holes_null:
        q += '&holes=is.null'
    clubs = supabase_get(q)

    ids = set()
    if a.ids:
        ids |= {x.strip() for x in a.ids.split(',') if x.strip()}
    if a.ids_file:
        text = open(a.ids_file).read().strip()
        if text.startswith('['):
            ids |= {x if isinstance(x, str) else (x.get('id') or x.get('club_id')) for x in json.loads(text)}
        else:
            ids |= {ln.strip() for ln in text.splitlines() if ln.strip() and not ln.startswith('#')}
    if a.failed_from:
        ids |= set(failed_clubs(a.failed_from))
    if a.ids or a.ids_file or a.failed_from:
        clubs = [c for c in clubs if c['id'] in ids]

    if a.no_future_opens:
        today = dt.date.today().isoformat()
        busy = {o['club_id'] for o in supabase_get(f'competitions?select=club_id&active=eq.true&starts_on=gte.{today}')}
        clubs = [c for c in clubs if c['id'] not in busy]

    english = [c for c in clubs if c['region'] == 'England']
    regions = english_regions(english, os.path.join(work_dir(a.work), 'areas-cache.json')) if english and a.region else {}
    for c in clubs:
        c['area'] = regions.get(c['id']) if c['region'] == 'England' else c['region']
    if a.region:
        wanted = {area_name(x) for x in a.region.split(',') if x.strip()}
        clubs = [c for c in clubs if c['area'] in wanted]
    if a.limit:
        clubs = clubs[:a.limit]

    json.dump(clubs, open(a.out, 'w'), indent=1)
    print(f'{len(clubs)} clubs written to {a.out}')
    for k, n in Counter(c['area'] or c['region'] for c in clubs).most_common():
        print(f'  {k}: {n}')
    if ids:
        missing = ids - {c['id'] for c in clubs}
        if missing:
            print(f'  {len(missing)} of the ids asked for were left out by the other filters (or are hidden, or have no website)')


if __name__ == '__main__':
    main()

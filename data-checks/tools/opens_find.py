"""Opens second pass, step 1: find and save each club's own opens pages, ready for extraction.

    python3 -I opens_find.py W/clubs.json --work W [--after 2026-12-03] [--max-pages 8] [--refresh]

For every club:
  1. its homepage is fetched (robots.txt obeyed, booking platforms refused);
  2. candidate pages are picked from the homepage's links (menus included): opens, open days and
     weeks, fixtures, diary, calendar, events and competitions pages, and PDFs that look like
     opens or fixtures lists (the same patterns as competitions-poc/classify.py);
  3. clubs with no candidate are searched through their own sitemap (from robots.txt, or /sitemap.xml);
  4. candidates are fetched, then one more step follows PDFs and opens links found on them.

Writes, under W/opens/:
  dumps/<club_id>.md   every page read for the club, with lines holding a date marked ">>"
  summary.csv          one row per club: homepage outcome, pages read, pages with future dates
  extract-todo.txt     the dumps worth reading (a full date after the cut-off, or a later year,
                       on a page other than the homepage)
  extract-template.json  an empty extraction file listing those clubs
Fetch reports (ok / robots / http error / unreachable per URL) are in W/reports/.
"""
import argparse
import csv
import datetime as dt
import json
import os
import re
import sys
import urllib.parse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import BLOCKED, DATE, DELAY, YEAR, Fetcher, full_dates, page_links, page_text, same_site, work_dir  # noqa: E402

# from competitions-poc/classify.py
OPENS = re.compile(r'\bopens?\b|open[ -_]?comp|opencompetition|open[ -_]?(days?|weeks?|events?)|\bam[ -]?am\b|pro[ -]?am', re.I)
NOT_OPENS = re.compile(r'opening|open ?hours|now open|open to|course (is )?open|course status|result', re.I)
FIXTURES = re.compile(r'fixture|diary|calendar|events?\b|competitions?', re.I)
NOT_FIXTURES = re.compile(r'function|wedding|catering|clubhouse|social|private|corporate|result|christmas party|conference', re.I)
NOT_PDFS = re.compile(r'member|application|\bforms?\b|menu|wedding|function|tariff|price|accounts|agm|minutes|policy|safeguard|handbook|scorecard', re.I)
NOT_PAGES = re.compile(r'\.(jpe?g|png|gif|webp|svg|zip|docx?|xlsx?|mp4|ics)($|\?)|/wp-admin|/login|/my-account|/cart|/feed/?$|/tag/|/author/', re.I)


def candidates(home_url, links, cutoff_year):
    """Ranked own-site links worth reading, and any opens links that go to a booking platform."""
    picks, platform = {}, set()
    for text, href in links:
        href = href.split('#')[0]
        label = f'{text} {urllib.parse.unquote(href)}'
        if not href.startswith('http') or NOT_PAGES.search(href):
            continue
        if BLOCKED.search(href):
            if OPENS.search(label) and not NOT_OPENS.search(text):
                platform.add(href)
            continue
        if not same_site(href, home_url) or href.rstrip('/') == home_url.rstrip('/'):
            continue
        is_pdf = bool(re.search(r'\.pdf($|\?)', href, re.I))
        name = text + ' ' + urllib.parse.unquote(href.rsplit('/', 1)[-1])
        if OPENS.search(label) and not NOT_OPENS.search(text):
            rank = 0
        elif FIXTURES.search(label) and not NOT_FIXTURES.search(label):
            rank = 1
        elif is_pdf and not NOT_PDFS.search(label) and any(int(y) >= cutoff_year for y in re.findall(r'20\d\d', name)):
            rank = 2  # a PDF whose name or link text carries this season's year (upload folders don't count)
        else:
            continue
        if is_pdf:
            rank -= 0.5  # PDFs are often the season's list
        picks[href] = min(rank, picks.get(href, 9))
    return sorted(picks, key=lambda u: (picks[u], len(u))), sorted(platform)


def sitemap_locs(xml):
    return [u.strip() for u in re.findall(r'<loc>\s*(.*?)\s*</loc>', xml, re.I | re.S)]


COPYRIGHT = re.compile(r'\u00a9|copyright|all rights reserved', re.I)


def mark_dates(text, cutoff):
    """The page text with every line holding a date marked ">>", the number of such lines, and
    whether the page looks to hold future dates: a full date after the cut-off, or a year after the
    cut-off's year somewhere other than a copyright line."""
    out, dated, future_year = [], 0, False
    for line in text.splitlines():
        if not COPYRIGHT.search(line):
            if any(int(y) > cutoff.year for y in YEAR.findall(line)) or any(d > cutoff for d in full_dates(line)):
                future_year = True
        if DATE.search(line):
            dated += 1
            out.append('>> ' + line)
        else:
            out.append('   ' + line)
    return '\n'.join(out), dated, future_year


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('clubs')
    ap.add_argument('--work', required=True)
    ap.add_argument('--after', default=dt.date.today().isoformat(), help='cut-off date (default today)')
    ap.add_argument('--max-pages', type=int, default=8, help='most candidate pages per club')
    ap.add_argument('--delay', type=float, default=DELAY)
    ap.add_argument('--refresh', action='store_true')
    a = ap.parse_args()
    cutoff = dt.date.fromisoformat(a.after)
    out = work_dir(a.work, 'opens')
    dumps = work_dir(a.work, 'opens', 'dumps')
    clubs = json.load(open(a.clubs))
    f = Fetcher(a.work, delay=a.delay, refresh=a.refresh)

    # 1. homepages
    res, _ = f.fetch_all([{'url': c['website'], 'club_id': c['id']} for c in clubs], 'opens-homepages')
    home = {r['club_id']: r for r in res}

    # 2. candidates from the homepage's links
    cands, platform = {}, {}
    for c in clubs:
        r = home.get(c['id'])
        if r and r['outcome'] == 'ok':
            entry = f.index[r['url']]
            cands[c['id']], platform[c['id']] = candidates(entry['loaded_url'], page_links(a.work, entry), cutoff.year)

    # 3. sitemaps for clubs with nothing on the homepage
    need = [c for c in clubs if home.get(c['id'], {}).get('outcome') == 'ok' and not cands.get(c['id'])]
    maps = []
    for c in need:
        loaded = f.index[home[c['id']]['url']]['loaded_url']
        root = '{0.scheme}://{0.netloc}'.format(urllib.parse.urlparse(loaded))
        for sm in (f.sitemaps_for(loaded) or [root + '/sitemap.xml'])[:2]:
            maps.append({'url': sm, 'club_id': c['id']})
    for level in (1, 2):  # a sitemap index points to more sitemaps: read one level down
        if not maps:
            break
        res, _ = f.fetch_all(maps, f'opens-sitemaps-{level}')
        maps = []
        for r in res:
            if r['outcome'] != 'ok':
                continue
            xml = page_text(a.work, f.index[r['url']])
            locs = sitemap_locs(xml)
            if '<sitemapindex' in xml:
                subs = [u for u in locs if re.search(r'page|post|event|fixture|competition', u, re.I)] or locs
                maps += [{'url': u, 'club_id': r['club_id']} for u in subs[:3]]
            else:
                links = [('', u) for u in locs]
                more, _ = candidates(r['url'], links, cutoff.year)
                cands[r['club_id']] = list(dict.fromkeys(cands.get(r['club_id'], []) + more))

    # 4. candidate pages, then one step on to PDFs and opens links they point to
    todo = [{'url': u, 'club_id': cid} for cid, urls in cands.items() for u in urls[:a.max_pages]]
    res, _ = f.fetch_all(todo, 'opens-pages')
    read = {}
    for r in res:
        if r['outcome'] == 'ok':
            read.setdefault(r['club_id'], []).append(r['url'])
    follow = []
    for cid, urls in read.items():
        seen = set(urls) | set(cands.get(cid, []))
        extra = []
        for u in urls:
            e = f.index[u]
            more, plat = candidates(e['loaded_url'], page_links(a.work, e), cutoff.year)
            platform[cid] = sorted(set(platform.get(cid, [])) | set(plat))
            extra += [m for m in more if m not in seen and (OPENS.search(m) or m.lower().endswith('.pdf'))]
        follow += [{'url': m, 'club_id': cid} for m in list(dict.fromkeys(extra))[:3]]
    if follow:
        res, _ = f.fetch_all(follow, 'opens-follow')
        for r in res:
            if r['outcome'] == 'ok':
                read.setdefault(r['club_id'], []).append(r['url'])

    # 5. dumps and summary
    rows, todo_files, template = [], [], []
    for c in clubs:
        h = home.get(c['id'], {'outcome': 'not tried', 'reason': ''})
        pages = ([h['url']] if h['outcome'] == 'ok' else []) + read.get(c['id'], [])
        parts, future_pages = [], 0
        shown = set()
        for u in dict.fromkeys(pages):
            e = f.index[u]
            if e['loaded_url'] in shown:
                continue  # two links that land on the same page
            shown.add(e['loaded_url'])
            marked, dated, future = mark_dates(page_text(a.work, e), cutoff)
            if future and dated and u != h.get('url'):
                future_pages += 1
            parts.append(f"\n\n## SOURCE_URL: {e['loaded_url']}\n(fetched as {u}; {e['kind']}; {dated} lines with dates;"
                         f" {'looks to hold dates after the cut-off' if future else 'no date or year after the cut-off'})\n\n{marked}")
        dump = os.path.join(dumps, f"{c['id']}.md")
        head = (f"CLUB_ID: {c['id']}\nCLUB: {c['name']}\nWEBSITE: {c['website']}\nCUT-OFF: opens after {cutoff.isoformat()}\n"
                f"Homepage: {h['outcome']} {h.get('reason', '')}\n")
        if platform.get(c['id']):
            head += 'Opens links to booking platforms (never fetched): ' + ', '.join(platform[c['id']]) + '\n'
        open(dump, 'w').write(head + ''.join(parts) + '\n')
        if future_pages:
            todo_files.append(dump)
            template.append({'club_id': c['id'], 'found': 0, 'comment': ''})
        rows.append({'club_id': c['id'], 'name': c['name'], 'area': c.get('area') or c.get('region'), 'website': c['website'],
                     'homepage': h['outcome'], 'reason': h.get('reason', ''), 'candidates': len(cands.get(c['id'], [])),
                     'pages_read': len(read.get(c['id'], [])), 'future_pages': future_pages,
                     'platform_links': ' '.join(platform.get(c['id'], [])), 'dump': dump})

    with open(os.path.join(out, 'summary.csv'), 'w', newline='') as fh:
        w = csv.DictWriter(fh, fieldnames=list(rows[0]) if rows else ['club_id'])
        w.writeheader()
        w.writerows(rows)
    open(os.path.join(out, 'extract-todo.txt'), 'w').write('\n'.join(todo_files) + '\n')
    json.dump({'opens': [], 'skipped': [], 'pages': template}, open(os.path.join(out, 'extract-template.json'), 'w'), indent=1)
    ok = sum(1 for r in rows if r['homepage'] == 'ok')
    print(f'{len(rows)} clubs, {ok} homepages read, {sum(1 for r in rows if r["pages_read"])} with candidate pages read,'
          f' {len(todo_files)} with pages holding dates after the cut-off (see {out}/extract-todo.txt)')


if __name__ == '__main__':
    main()

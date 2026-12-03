"""Hole counts, step 2: verify reviewed picks against the saved pages and write the update and evidence.

    python3 -I holes_build.py W/holes/picks.csv --work W --evidence data-checks/<place>-holes-<date>.csv

picks.csv has the columns id,holes,url,phrase,how (how is "holes.py" or "read by eye"). A pick is
kept only if:
  - the page at url was saved in this work folder (by holes_find.py or fetch.py);
  - the phrase appears in that page's saved text (spaces, case and curly quotes evened out);
  - the phrase names that number of holes (as digits or a word);
  - the club is active and still has no hole count in the live table;
  - the club is picked once.
Writes W/holes/update.sql (not run: run it yourself) and the evidence CSV (id,name,holes,url,phrase,how),
the one file that goes in the repo. Rejected picks are printed with their reason and kept in
W/holes/rejected.csv.
"""
import argparse
import csv
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import clubs_by_id, find_page, load_index, norm, page_text, work_dir  # noqa: E402
from holes_find import HOLES, count_of  # noqa: E402


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('picks')
    ap.add_argument('--work', required=True)
    ap.add_argument('--evidence', required=True, help='evidence CSV to write (the file that goes in the repo)')
    a = ap.parse_args()
    out = work_dir(a.work, 'holes')
    index = load_index(a.work)
    picks = list(csv.DictReader(open(a.picks, newline='')))
    clubs = clubs_by_id(p['id'].strip() for p in picks if p.get('id'))

    kept, rejected, seen = [], [], set()
    for p in picks:
        cid, url, how = p['id'].strip(), p['url'].strip(), (p.get('how') or '').strip()
        phrase = re.sub(r'\s+', ' ', p.get('phrase') or '').strip()
        why = []
        try:
            holes = int(p['holes'])
        except (TypeError, ValueError):
            holes = None
            why.append('holes is not a number')
        page = find_page(a.work, url, index)
        if not page:
            why.append('page not saved in this work folder')
        elif not phrase or norm(phrase).lower() not in norm(page_text(a.work, page)).lower():
            why.append('phrase not found in the saved page')
        if holes is not None and holes not in {count_of(m) for m in HOLES.findall(phrase)}:
            why.append(f'phrase does not name {holes} holes')
        club = clubs.get(cid)
        if not club:
            why.append('club not found')
        elif not club['active']:
            why.append('club is hidden')
        elif club['holes'] is not None:
            why.append(f"club already has {club['holes']} holes")
        if cid in seen:
            why.append('club picked twice')
        if how not in ('holes.py', 'read by eye'):
            why.append('how should be "holes.py" or "read by eye"')
        seen.add(cid)
        row = {'id': cid, 'name': club['name'] if club else '', 'holes': p['holes'], 'url': url, 'phrase': phrase, 'how': how}
        if why:
            rejected.append(dict(row, reason='; '.join(why)))
        else:
            kept.append(row)

    cols = ['id', 'name', 'holes', 'url', 'phrase', 'how']
    with open(a.evidence, 'w', newline='') as fh:
        w = csv.DictWriter(fh, fieldnames=cols)
        w.writeheader()
        w.writerows(kept)
    with open(os.path.join(out, 'rejected.csv'), 'w', newline='') as fh:
        w = csv.DictWriter(fh, fieldnames=cols + ['reason'])
        w.writeheader()
        w.writerows(rejected)
    sql = os.path.join(out, 'update.sql')
    if kept:
        values = ',\n'.join(f"('{r['id']}',{int(r['holes'])})" for r in kept)
        open(sql, 'w').write('update public.clubs c set holes=v.h, updated_at=now()\nfrom (values\n' + values +
                             '\n) v(id,h)\nwhere c.id=v.id and c.holes is null and c.active\nreturning c.id;\n')
    else:
        open(sql, 'w').write('-- nothing to update\n')
    print(f'{len(kept)} hole counts verified, {len(rejected)} rejected')
    print(f'  {sql}  (not run: run it yourself)\n  {a.evidence}')
    for r in rejected:
        print(f"  rejected: {r['name'] or r['id']}: {r['reason']}")


if __name__ == '__main__':
    main()

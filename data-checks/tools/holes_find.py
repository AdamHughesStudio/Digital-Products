"""Hole counts, step 1: read each club's own site and list every sentence that names a number of holes.

    python3 -I holes_find.py W/clubs.json --work W [--max-pages 3] [--refresh]

The homepage is read, then up to --max-pages of the club's own course pages linked from it
("the course", "course guide", "scorecard", "layout"...). Booking, fees, history and news pages
are not followed. robots.txt is obeyed and booking platforms are never fetched.

Writes, under W/holes/:
  review.md        each club with every candidate sentence, its URL and warning tags
  review.json      the same, for scripts
  picks-draft.csv  id,holes,url,phrase,how: a row only where the holes.py rule fires (the page
                   names one of 9, 18, 27, 36 at least twice and no other count); "how" is holes.py.
                   Read every row against review.md, delete what is wrong, add what you pick by
                   eye with how = "read by eye", then give the file to holes_build.py.
"""
import argparse
import csv
import json
import os
import re
import sys
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import BLOCKED, DELAY, Fetcher, page_links, page_text, same_site, work_dir  # noqa: E402

WORDS = {'nine': 9, 'ten': 10, 'eleven': 11, 'twelve': 12, 'thirteen': 13, 'fourteen': 14, 'fifteen': 15,
         'sixteen': 16, 'eighteen': 18, 'twenty-seven': 27, 'twenty seven': 27, 'thirty-six': 36, 'thirty six': 36,
         'fifty-four': 54, 'fifty four': 54}
# holes.py's pattern, widened to the other counts seen in earlier runs (10, 12, 13, 14, 54 ...)
HOLES = re.compile(r'\b(\d{1,2}|' + '|'.join(w.replace(' ', '[- ]') for w in WORDS if '-' not in w) + r')[- ]?holes?\b', re.I)
RULE_COUNTS = {9, 18, 27, 36}  # holes.py takes only these

COURSE_LINK = re.compile(r'\bcourse\b|the-course|our-course|course-guide|hole-by-hole|scorecard|layout|\bthe links\b|/golf/?$', re.I)
NOT_COURSE = re.compile(r'book|tee-?time|green-?fee|fees|price|rates|visitor|histor|news|blog|result|competition|open|event|'
                        r'society|societ|wedding|function|member|shop|lesson|academy|vacanc|contact|login|status', re.I)

# warning tags for sentences: the rules say present tense statements only, no history, fees,
# competitions, quotes or booking text
TAGS = {
    'history': re.compile(r'\b(founded|established|histor\w*|originally|opened in|laid out in|extended|in (18|19)\d\d|until \d{4}|was (built|designed|opened|extended))\b', re.I),
    'past tense': re.compile(r'\b(was|were|had|used to)\b', re.I),
    'fees': re.compile(r'[£€]|\bfees?\b|\bprices?\b|\brates?\b|per round|green fee', re.I),
    'competition': re.compile(r'\bopen\b|competition|stableford|medal|championships\b|qualif|winner|tournament|scored', re.I),
    'booking': re.compile(r'\bbook\b|booking|tee time', re.I),
    'quote': re.compile(r'["“”]|\bsaid\b|\bsays\b', re.I),
    'future': re.compile(r'\b(will|planned|plans|proposed|coming soon|next year|when complete)\b', re.I),
}


def count_of(m):
    s = m.lower().replace(' ', '-')
    return int(s) if s.isdigit() else WORDS.get(s, WORDS.get(s.replace('-', ' ')))


def clause(sentence):
    """The part of a sentence around its first hole count, cut at commas and the like: a short phrase
    for the picks file that is still word for word from the page."""
    m = HOLES.search(sentence)
    start = max(sentence.rfind(c, 0, m.start()) for c in ',;:(') + 1
    ends = [i for i in (sentence.find(c, m.end()) for c in ',;:)') if i != -1]
    return sentence[start:min(ends) if ends else len(sentence)].strip()


def sentences(text):
    for line in text.splitlines():
        line = re.sub(r'\[([^\]]*)\]\([^)]*\)', r'\1', line).strip()  # links back to their words
        for s in re.split(r'(?<=[.!?])\s+', line):
            if HOLES.search(s):
                yield s.strip()[:400]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('clubs')
    ap.add_argument('--work', required=True)
    ap.add_argument('--max-pages', type=int, default=3)
    ap.add_argument('--delay', type=float, default=DELAY)
    ap.add_argument('--refresh', action='store_true')
    a = ap.parse_args()
    out = work_dir(a.work, 'holes')
    clubs = json.load(open(a.clubs))
    shared = Counter(c['website'].rstrip('/').lower() for c in clubs)
    f = Fetcher(a.work, delay=a.delay, refresh=a.refresh)

    res, _ = f.fetch_all([{'url': c['website'], 'club_id': c['id']} for c in clubs], 'holes-homepages')
    home = {r['club_id']: r for r in res}
    more = []
    for c in clubs:
        r = home.get(c['id'])
        if not r or r['outcome'] != 'ok':
            continue
        e = f.index[r['url']]
        picks = []
        for text, href in page_links(a.work, e):
            href = href.split('#')[0]
            label = f'{text} {href}'
            if (href.startswith('http') and same_site(href, e['loaded_url']) and not BLOCKED.search(href)
                    and COURSE_LINK.search(label) and not NOT_COURSE.search(label) and href.rstrip('/') != e['loaded_url'].rstrip('/')):
                picks.append(href)
        more += [{'url': u, 'club_id': c['id']} for u in list(dict.fromkeys(picks))[:a.max_pages]]
    res2, _ = f.fetch_all(more, 'holes-course-pages') if more else ([], None)

    pages = {}
    for r in res + res2:
        if r['outcome'] == 'ok':
            pages.setdefault(r['club_id'], []).append(r['url'])

    review, drafts = [], []
    for c in clubs:
        h = home.get(c['id'], {'outcome': 'not tried'})
        item = {'id': c['id'], 'name': c['name'], 'website': c['website'], 'homepage': h['outcome'],
                'reason': h.get('reason', ''), 'shared_site': shared[c['website'].rstrip('/').lower()] > 1, 'pages': []}
        for u in pages.get(c['id'], []):
            e = f.index[u]
            text = page_text(a.work, e)
            found = []
            for s in dict.fromkeys(sentences(text)):
                counts = sorted({count_of(m) for m in HOLES.findall(s)} - {None})
                found.append({'sentence': s, 'counts': counts, 'tags': [t for t, rx in TAGS.items() if rx.search(s)]})
            # the holes.py rule, counting only 9, 18, 27 and 36 as it does
            nums = Counter(n for n in (count_of(m) for m in HOLES.findall(text)) if n in RULE_COUNTS)
            rule = None
            if len(nums) == 1:
                n, times = nums.most_common(1)[0]
                if times >= 2:
                    rule = n
            item['pages'].append({'url': e['loaded_url'], 'holes_rule': rule, 'candidates': found})
            if rule and not item['shared_site'] and found:
                best = next((x for x in found if not x['tags']), found[0])
                drafts.append({'id': c['id'], 'holes': rule, 'url': e['loaded_url'], 'phrase': clause(best['sentence']), 'how': 'holes.py'})
        review.append(item)

    json.dump(review, open(os.path.join(out, 'review.json'), 'w'), indent=1)
    md = ['# Hole counts to review', '',
          'Take a count only from a present tense statement on the club\'s own page about the course as it is now.',
          'Skip history, fees, competitions, quotes, booking text, plans, and sites shared by several courses',
          'unless the page states the total for this club.', '']
    for it in review:
        md.append(f"## {it['name']} ({it['id']})")
        md.append(f"{it['website']}  homepage: {it['homepage']} {it['reason']}" + ('  SHARED SITE' if it['shared_site'] else ''))
        for p in it['pages']:
            md.append(f"\n{p['url']}" + (f"  [holes.py rule: {p['holes_rule']}]" if p['holes_rule'] else ''))
            for x in p['candidates']:
                md.append(f"- {x['counts']} {x['sentence']}" + (f"  [{', '.join(x['tags'])}]" if x['tags'] else ''))
            if not p['candidates']:
                md.append('- (no sentence names a number of holes)')
        md.append('')
    open(os.path.join(out, 'review.md'), 'w').write('\n'.join(md))
    # the draft is rewritten on every run, so review a copy (picks.csv), never the draft itself
    draft = os.path.join(out, 'picks-draft.csv')
    with open(draft, 'w', newline='') as fh:
        w = csv.DictWriter(fh, fieldnames=['id', 'holes', 'url', 'phrase', 'how'])
        w.writeheader()
        w.writerows(drafts)
    with_cands = sum(1 for it in review if any(p['candidates'] for p in it['pages']))
    print(f"{len(review)} clubs, {sum(1 for it in review if it['pages'])} sites read, {with_cands} with candidate sentences,"
          f" {len(drafts)} draft picks by the holes.py rule")
    print(f'  {out}/review.md\n  {draft}  (copy it to picks.csv, review, then run holes_build.py)')


if __name__ == '__main__':
    main()

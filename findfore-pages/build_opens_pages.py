"""
Build the public "Golf opens in ..." pages on getplusfore.app from PlusFore's opens data.

    python3 -I findfore-pages/build_opens_pages.py

Writes findfore/opens.html (every area, with counts) and one page per area under findfore/opens/,
then lists them in findfore/sitemap.xml. Run it after each opens run and commit the result: the
site is plain HTML with no build step, so the pages are only as fresh as the last run.

England is split into its nine official regions, looked up once per club from its map position
with postcodes.io (only coordinates are sent) and kept in areas.json, so later runs only look up new
clubs. Scotland, Wales, Northern Ireland and Ireland are one page each, once they have at least 5 opens.
"""
import datetime as dt
import html
import json
import os
import re
import urllib.request

ROOT = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.join(ROOT, '..', 'findfore')
AREAS = os.path.join(ROOT, 'areas.json')
REST = 'https://dmdpywaljmowdylkgrzp.supabase.co/rest/v1'
KEY = 'sb_publishable_qRXnkBeP_yV5ZTbEEj_Q2g_6EcXLXEt'  # the app's public read key
BASE = 'https://getplusfore.app'
# set to True once the submit_open database function is live (migration 0027)
FORM_LIVE = True
LIST = '/list-your-open' if FORM_LIVE else 'mailto:adam@adamhughes.studio?subject=Our%20club%20opens'

ENGLAND = {
    'North West': ('north-west', 'the North West'),
    'North East': ('north-east', 'the North East'),
    'Yorkshire and The Humber': ('yorkshire', 'Yorkshire and the Humber'),
    'East Midlands': ('east-midlands', 'the East Midlands'),
    'West Midlands': ('west-midlands', 'the West Midlands'),
    'East of England': ('east-of-england', 'the East of England'),
    'London': ('london', 'London'),
    'South East': ('south-east', 'the South East'),
    'South West': ('south-west', 'the South West'),
}
NATIONS = {
    'Scotland': ('scotland', 'Scotland'),
    'Wales': ('wales', 'Wales'),
    'Northern Ireland': ('northern-ireland', 'Northern Ireland'),
    'Ireland': ('ireland', 'Ireland'),
}


def get(path):
    rows, offset = [], 0
    while True:
        req = urllib.request.Request(f'{REST}/{path}&limit=1000&offset={offset}', headers={'apikey': KEY, 'Authorization': f'Bearer {KEY}'})
        page = json.load(urllib.request.urlopen(req, timeout=60))
        rows += page
        if len(page) < 1000:
            return rows
        offset += 1000


def english_regions(clubs):
    """ONS region for each English club, from postcodes.io, cached in areas.json"""
    cache = json.load(open(AREAS)) if os.path.exists(AREAS) else {}
    todo = [c for c in clubs if c['id'] not in cache]
    for i in range(0, len(todo), 100):
        batch = todo[i:i + 100]
        body = json.dumps({'geolocations': [{'longitude': c['lng'], 'latitude': c['lat'], 'limit': 1, 'radius': 2000} for c in batch]}).encode()
        req = urllib.request.Request('https://api.postcodes.io/postcodes', data=body, headers={'Content-Type': 'application/json'})
        res = json.load(urllib.request.urlopen(req, timeout=60))['result']
        for c, r in zip(batch, res):
            hit = (r.get('result') or [None])[0]
            if hit and hit.get('region'):
                cache[c['id']] = hit['region']
    # a club with no postcode within 2 km takes the region of the nearest club that has one
    for c in clubs:
        if c['id'] not in cache:
            near = min((o for o in clubs if o['id'] in cache), key=lambda o: (o['lat'] - c['lat']) ** 2 + (o['lng'] - c['lng']) ** 2, default=None)
            if near:
                cache[c['id']] = cache[near['id']]
    json.dump(cache, open(AREAS, 'w'), indent=0, sort_keys=True)
    return cache


def e(s):
    return html.escape(s or '', quote=True)


def day(iso):
    d = dt.date.fromisoformat(iso)
    return d, f"{d.strftime('%a')} {d.day} {d.strftime('%b')}"


def fee_text(o):
    if o.get('fee_gbp') is None:
        return ''
    f = float(o['fee_gbp'])
    amount = f'£{f:g}' if f != int(f) else f'£{int(f)}'
    return f"{amount} {o['fee_basis']}" if o.get('fee_basis') else amount


WHO = {'men': 'Men', 'women': 'Women', 'mixed': ''}


def tags(o):
    t = [WHO.get(o.get('gender') or '', '')]
    if o.get('seniors'):
        t.append('Seniors')
    if o.get('juniors'):
        t.append('Juniors')
    if o.get('entry') in ('pairs', 'teams'):
        t.append(o['entry'].capitalize())
    return [x for x in t if x]


def head(title, desc, path, back=('/opens', 'All areas')):
    return f'''<!doctype html>
<html lang="en-GB">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>{e(title)}</title>
  <meta name="description" content="{e(desc)}" />
  <meta name="theme-color" content="#0F1A14" />
  <meta name="robots" content="index, follow" />
  <link rel="canonical" href="{BASE}{path}" />
  <meta property="og:title" content="{e(title)}" />
  <meta property="og:description" content="{e(desc)}" />
  <meta property="og:url" content="{BASE}{path}" />
  <meta property="og:image" content="{BASE}/assets/og-image.jpg" />
  <link rel="icon" href="/favicon.ico" sizes="48x48" />
  <link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-32.png" />
  <link rel="apple-touch-icon" sizes="180x180" href="/assets/apple-touch-icon.png" />
  <link rel="stylesheet" href="/assets/fonts.css" />
  <link rel="stylesheet" href="/assets/legal.css" />
  <link rel="stylesheet" href="/assets/opens.css" />
</head>
<body>
  <header class="topbar">
    <div class="topbar__inner">
      <a href="/" aria-label="PlusFore home"><img src="/assets/plusfore-logo-light.png" alt="PlusFore" width="1785" height="330" /></a>
      <a class="topbar__back" href="{back[0]}">{back[1]}</a>
    </div>
  </header>
'''


FOOT_T = '''
  <footer class="footer">
    <div class="footer__inner">
      <span>© PlusFore 2026</span>
      <nav class="footer__links" aria-label="Site">
        <a href="/opens">Opens</a>
        <a href="LISTHREF">List your open</a>
        <a href="/support">Support</a>
        <a href="/app-privacy">App Privacy Policy</a>
        <a href="/terms">Terms of Use</a>
      </nav>
    </div>
  </footer>
</body>
</html>
'''


FOOT = FOOT_T.replace('LISTHREF', LIST)


# Between rebuilds, opens that have finished hide themselves in the visitor's browser, and so do
# months left with nothing in them. Without the script everything still shows, as built.
HIDE_PAST = '''  <script>
    (function () {
      var d = new Date(), today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      document.querySelectorAll('li.open[data-last]').forEach(function (li) { if (li.getAttribute('data-last') < today) li.hidden = true; });
      document.querySelectorAll('ol.opens').forEach(function (ol) {
        if (!ol.querySelector('li.open:not([hidden])')) { ol.hidden = true; var h = ol.previousElementSibling; if (h && h.tagName === 'H2') h.hidden = true; }
      });
    })();
  </script>
'''


def area_page(slug, name, opens, clubs, today):
    years = sorted({o['starts_on'][:4] for o in opens})
    span = years[0] if len(years) == 1 else f'{years[0]} and {years[-1]}'
    n_clubs = len({o['club_id'] for o in opens})
    title = f'Golf opens in {name}, {span} | PlusFore'
    desc = f'{len(opens)} open golf competitions at {n_clubs} clubs in {name}: dates, formats and entry fees from each club’s own page.'
    out = [head(title, desc, f'/opens/{slug}')]
    out.append(f'''  <main>
    <div class="wrap hero">
      <p class="eyebrow">Golf opens</p>
      <h1>Opens in <span class="mark">{e(name)}</span></h1>
      <p class="lede">{len(opens)} open competitions at {n_clubs} clubs, taken from each club’s own opens page.</p>
      <p class="updated">Updated {today.day} {today.strftime('%B %Y')}. Always check the club’s page before you enter or travel.</p>
    </div>
    <div class="wrap content">
''')
    month = None
    ld = []
    for o in opens:
        d, label = day(o['starts_on'])
        m = d.strftime('%B %Y')
        if m != month:
            if month:
                out.append('      </ol>\n')
            out.append(f'      <h2>{m}</h2>\n      <ol class="opens">\n')
            month = m
        c = clubs.get(o['club_id'], {})
        where = c.get('name') or o.get('host') or ''
        town = c.get('town') or ''
        meta = ' · '.join(x for x in [*tags(o), fee_text(o)] if x)
        end = f" to {day(o['ends_on'])[1]}" if o.get('ends_on') and o['ends_on'] != o['starts_on'] else ''
        last = o.get('ends_on') or o['starts_on']
        out.append(f'''        <li class="open" data-last="{e(last)}">
          <p class="open__date">{label}{end}</p>
          <div>
            <h3><a href="/open/{e(o['id'])}">{e(o['title'])}</a></h3>
            <p class="open__club">{e(where)}{', ' + e(town) if town and town.lower() not in where.lower() else ''}</p>
            {f'<p class="open__meta">{e(meta)}</p>' if meta else ''}
            <p class="open__links"><a href="/open/{e(o['id'])}">See it in PlusFore</a> <a href="{e(o['source_url'])}" rel="nofollow noopener">Club’s page</a></p>
          </div>
        </li>
''')
        ev = {'@type': 'SportsEvent', 'name': o['title'], 'startDate': o['starts_on'], 'url': f"{BASE}/open/{o['id']}", 'sport': 'Golf',
              'eventStatus': 'https://schema.org/EventScheduled', 'eventAttendanceMode': 'https://schema.org/OfflineEventAttendanceMode',
              'location': {'@type': 'Place', 'name': where, 'address': {'@type': 'PostalAddress', 'addressLocality': town or where, 'addressCountry': 'IE' if c.get('region') == 'Ireland' else 'GB'},
                           **({'geo': {'@type': 'GeoCoordinates', 'latitude': c['lat'], 'longitude': c['lng']}} if c.get('lat') else {})},
              'organizer': {'@type': 'Organization', 'name': where, **({'url': c['website']} if c.get('website') else {})}}
        if o.get('ends_on'):
            ev['endDate'] = o['ends_on']
        ld.append(ev)
    out.append('      </ol>\n')
    out.append(('''      <section class="callout">
        <h2>Never miss an open</h2>
        <p>Save the opens you like in the PlusFore app and we’ll remind you the evening before entries open, and two days before they close.</p>
        <p><a href="/">Get PlusFore</a></p>
      </section>
      <p class="small">Run a club and want your opens here? <a href="LISTHREF">List your open</a>.</p>
    </div>
  </main>
''').replace('LISTHREF', LIST))
    out.append(f'  <script type="application/ld+json">{json.dumps({"@context": "https://schema.org", "@graph": ld[:300]}, ensure_ascii=False)}</script>\n')
    out.append(HIDE_PAST)
    out.append(FOOT)
    return ''.join(out)


def index_page(areas, today):
    total = sum(n for _, _, n, _ in areas)
    clubs = sum(c for _, _, _, c in areas)
    out = [head('Golf opens in the UK and Ireland | PlusFore', f'{total:,} open golf competitions at {clubs} clubs across England, Scotland and Wales, area by area.', '/opens', ('/', 'Get the app'))]
    out.append(f'''  <main>
    <div class="wrap hero">
      <p class="eyebrow">Golf opens</p>
      <h1>Find an <span class="mark">open</span></h1>
      <p class="lede">{total:,} open competitions at {clubs} clubs, taken from each club’s own opens page.</p>
      <p class="updated">Updated {today.day} {today.strftime('%B %Y')}.</p>
    </div>
    <div class="wrap content">
      <ul class="areas">
''')
    for slug, name, n, c in areas:
        out.append(f'        <li><a href="/opens/{slug}"><span>{e(re.sub(r'^the ', '', name))}</span><span class="areas__count">{n} opens at {c} clubs</span></a></li>\n')
    out.append('''      </ul>
      <p class="small">Run a club and want your opens here? <a href="LISTHREF">List your open</a>.</p>
    </div>
  </main>
'''.replace('LISTHREF', LIST))
    out.append(FOOT)
    return ''.join(out)


def main():
    today = dt.date.today()
    opens = get(f"competitions?select=id,club_id,host,title,starts_on,ends_on,gender,seniors,juniors,entry,fee_gbp,fee_basis,source_url&active=eq.true&starts_on=gte.{today.isoformat()}&order=starts_on,id")
    ids = sorted({o['club_id'] for o in opens if o.get('club_id')})
    clubs = {}
    for i in range(0, len(ids), 150):
        part = ','.join(f'"{x}"' for x in ids[i:i + 150])
        for c in get(f'clubs?select=id,name,town,region,lat,lng,website&id=in.({part})'):
            clubs[c['id']] = c
    english = english_regions([c for c in clubs.values() if c['region'] == 'England' and c.get('lat')])
    groups = {}
    for o in opens:
        c = clubs.get(o['club_id'])
        if not c:
            continue
        key = ENGLAND.get(english.get(c['id'])) if c['region'] == 'England' else NATIONS.get(c['region'])
        if key:
            groups.setdefault(key, []).append(o)
    os.makedirs(os.path.join(SITE, 'opens'), exist_ok=True)
    for f in os.listdir(os.path.join(SITE, 'opens')):
        if f.endswith('.html'):
            os.remove(os.path.join(SITE, 'opens', f))
    order = [*NATIONS.values(), *ENGLAND.values()]
    areas = []
    for slug, name in sorted(groups, key=lambda k: (k not in ENGLAND.values(), k[1].replace('the ', ''))):
        rows = groups[(slug, name)]
        if len(rows) < 5:  # too thin to be worth a page yet
            continue
        open(os.path.join(SITE, 'opens', f'{slug}.html'), 'w').write(area_page(slug, name, rows, clubs, today))
        areas.append((slug, name, len(rows), len({o['club_id'] for o in rows})))
    open(os.path.join(SITE, 'opens.html'), 'w').write(index_page(areas, today))
    # sitemap: keep the existing pages and add these
    sm = os.path.join(SITE, 'sitemap.xml')
    text = open(sm).read()
    text = re.sub(r'\s*<url>\s*<loc>https://getplusfore\.app/opens[^<]*</loc>.*?</url>', '', text, flags=re.S)
    extra = ''.join(f'\n  <url>\n    <loc>{BASE}/opens{"/" + s if s else ""}</loc>\n    <lastmod>{today.isoformat()}</lastmod>\n  </url>' for s in ['', *[a[0] for a in areas]])
    text = text.replace('</urlset>', extra + '\n</urlset>')
    open(sm, 'w').write(text)
    print(len(opens), 'opens,', len(areas), 'area pages:', ', '.join(f'{a[0]} {a[2]}' for a in areas))


if __name__ == '__main__':
    main()

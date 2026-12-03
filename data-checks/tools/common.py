"""Shared pieces for the data-checks tools: Supabase reads, the polite fetcher, page text and dates.

Nothing here writes to the database. Every tool takes a work folder (outside the repo) where raw
pages, text, reports and outputs are kept.
"""
import datetime as dt
import gzip
import hashlib
import html
import json
import os
import re
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser

TOOLS = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(TOOLS, '..', '..'))

REST = 'https://dmdpywaljmowdylkgrzp.supabase.co/rest/v1'
KEY = 'sb_publishable_qRXnkBeP_yV5ZTbEEj_Q2g_6EcXLXEt'  # the app's public read key

UA = 'PlusFore/1.0 (+https://getplusfore.app)'
ROBOTS_AGENT = 'plusforebot'  # a robots.txt group for "PlusFore" or "PlusForeBot" applies to us
DELAY = 2.0  # seconds between requests to the same host
TIMEOUT = 30
MAX_BYTES = 15 * 1024 * 1024

# Booking and listing platforms whose terms rule out scraping. Never fetched, never followed.
# Same list as competitions-poc/fetch.js, plus the other platforms named in the READMEs.
# The last line catches IntelligentGolf systems on a club's own subdomain (members.club.co.uk/competition2.php).
BLOCKED = re.compile(
    r'howdidido\.com|clubv1|brsgolf\.com|dotgolf|intelligentgolf|golfempire|golfgenius\.com'
    r'|golfshake\.com|myclubaccount\.|golfmanager\.|teeofftimes|golfnow\.|chronogolf\.|tee-?times\.|masterscoreboard|clubsystems'
    r'|/competition2?\.php|/opencomp\w*\.php|/memberbooking/|/visitorbooking/|/login\.php', re.I)

# A club's own domain can be built on one of those platforms (DotGolf and IntelligentGolf run many
# club sites). The first page from such a host shows it in its scripts, styles or credits: that page
# is thrown away and the host is never asked again.
PLATFORM_BUILT = re.compile(
    rb'''(?:<script[^>]+src|<link[^>]+href|<img[^>]+src)\s*=\s*["'][^"']*(?:dotgolf|intelligentgolf|clubv1)\.[a-z.]+/'''
    rb'|(?:powered by|website by|built by)[^<]{0,40}(?:dotgolf|intelligent ?golf|club ?v1)', re.I)


# ---------------------------------------------------------------------------------------------
# Work folder and Supabase

def work_dir(path, *sub):
    """The work folder (made if missing). It must sit outside the repo: only evidence goes in git."""
    full = os.path.abspath(path)
    if full == REPO or full.startswith(REPO + os.sep):
        raise SystemExit(f'work folder {full} is inside the repo; use a folder outside it')
    d = os.path.join(full, *sub)
    os.makedirs(d, exist_ok=True)
    return d


def supabase_get(path):
    """Read rows from the public REST API (read only), 1000 at a time."""
    rows, offset = [], 0
    sep = '&' if '?' in path else '?'
    while True:
        req = urllib.request.Request(f'{REST}/{path}{sep}limit=1000&offset={offset}',
                                     headers={'apikey': KEY, 'Authorization': f'Bearer {KEY}'})
        page = json.load(urllib.request.urlopen(req, timeout=60))
        rows += page
        if len(page) < 1000:
            return rows
        offset += 1000


def in_list(values):
    """A PostgREST in.(...) list, quoted."""
    return 'in.(' + ','.join('"' + str(v).replace('"', '') + '"' for v in values) + ')'


def clubs_by_id(ids):
    out = {}
    ids = sorted(set(ids))
    for i in range(0, len(ids), 150):
        for c in supabase_get(f'clubs?select=id,name,active,holes,website&id={in_list(ids[i:i + 150])}'):
            out[c['id']] = c
    return out


def load_clubs(path):
    return json.load(open(path))


# ---------------------------------------------------------------------------------------------
# robots.txt (ported from competitions-poc/fetch.js: our own group if there is one, else "*",
# and the longest matching rule wins, as RFC 9309)

def parse_robots(text):
    groups, cur, last_agent, sitemaps = [], None, False, []
    for raw in text.splitlines():
        line = re.sub(r'#.*', '', raw).strip()
        m = re.match(r'^([a-z-]+)\s*:\s*(.*)$', line, re.I)
        if not m:
            continue
        key, val = m.group(1).lower(), m.group(2).strip()
        if key == 'sitemap':
            sitemaps.append(val)
        elif key == 'user-agent':
            if not last_agent:
                cur = {'agents': [], 'rules': []}
                groups.append(cur)
            cur['agents'].append(val.lower())
            last_agent = True
        else:
            last_agent = False
            if cur is not None and key in ('allow', 'disallow'):
                cur['rules'].append((key == 'allow', val))
    mine = next((g for g in groups if any(a != '*' and a in ROBOTS_AGENT for a in g['agents'])), None)
    star = next((g for g in groups if '*' in g['agents']), None)
    return {'rules': (mine or star or {'rules': []})['rules'], 'sitemaps': sitemaps}


def robots_allows(rules, path):
    best = None
    for allow, rule in rules:
        if not rule:
            continue
        pattern = '^' + re.escape(rule).replace(r'\*', '.*')
        if pattern.endswith(r'\$'):
            pattern = pattern[:-2] + '$'
        if re.match(pattern, path):
            if best is None or len(rule) > len(best[1]) or (len(rule) == len(best[1]) and allow):
                best = (allow, rule)
    return best is None or best[0]


# ---------------------------------------------------------------------------------------------
# Page text: visible text with links written as [text](address), as fetch.js does

SKIP_TAGS = {'script', 'style', 'noscript', 'svg', 'iframe', 'template', 'head'}
BLOCK_TAGS = {'p', 'div', 'br', 'li', 'tr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'section', 'article',
              'header', 'footer', 'nav', 'ul', 'ol', 'table', 'dt', 'dd', 'main', 'aside', 'form', 'hr'}


class PageText(HTMLParser):
    def __init__(self, base):
        super().__init__(convert_charrefs=True)
        self.base, self.out, self.links, self.skip, self.link, self.title, self.in_title = base, [], [], 0, None, '', False

    def handle_starttag(self, tag, attrs):
        if tag in SKIP_TAGS:
            self.skip += 1
        if tag == 'title':
            self.in_title = True
        if tag in BLOCK_TAGS:
            self.out.append('\n')
        if tag in ('td', 'th'):
            self.out.append(' | ')
        if tag == 'a':
            href = dict(attrs).get('href') or ''
            if href and not href.startswith(('#', 'mailto:', 'tel:', 'javascript:')):
                self.link = [urllib.parse.urljoin(self.base, href.strip()), len(self.out)]

    def handle_endtag(self, tag):
        if tag in SKIP_TAGS and self.skip:
            self.skip -= 1
        if tag == 'title':
            self.in_title = False
        if tag in BLOCK_TAGS:
            self.out.append('\n')
        if tag == 'a' and self.link:
            href, start = self.link
            text = re.sub(r'\s+', ' ', ''.join(self.out[start:])).strip()
            self.links.append((text, href))
            if text and href.startswith('http'):
                self.out[start:] = [f'[{text}]({href})']
            self.link = None

    def handle_data(self, data):
        if self.in_title:
            self.title += data
        elif not self.skip:
            self.out.append(data)


def html_to_text(raw, base):
    p = PageText(base)
    try:
        p.feed(raw)
        p.close()
    except Exception:
        pass
    text = ''.join(p.out).replace('\xa0', ' ')
    lines = [re.sub(r'[ \t]+', ' ', ln).strip() for ln in text.splitlines()]
    text = re.sub(r'\n{3,}', '\n\n', '\n'.join(lines)).strip()
    return p.title.strip(), text, p.links


def pdf_to_text(path):
    """PDF text with table layout kept (pdftotext, poppler-utils), as fetch.js does."""
    try:
        out = subprocess.run(['pdftotext', '-layout', '-enc', 'UTF-8', path, '-'], capture_output=True, timeout=120).stdout
    except (OSError, subprocess.TimeoutExpired):
        return ''
    text = out.decode('utf-8', 'replace').replace('\f', '\n')
    return re.sub(r'\n{3,}', '\n\n', re.sub(r'[ \t]+$', '', text, flags=re.M)).strip()


def decode(body, content_type):
    m = re.search(r'charset=([\w-]+)', content_type or '', re.I) or re.search(rb'<meta[^>]+charset=["\']?([\w-]+)', body[:4000], re.I)
    enc = m.group(1) if m else 'utf-8'
    enc = enc.decode() if isinstance(enc, bytes) else enc
    try:
        return body.decode(enc, 'replace')
    except LookupError:
        return body.decode('utf-8', 'replace')


def norm(s):
    """Whitespace, non-breaking spaces, dashes and curly quotes evened out, for comparing phrases."""
    s = (s or '').replace('\xa0', ' ').replace('’', "'").replace('‘', "'").replace('“', '"').replace('”', '"')
    s = s.replace('\u2013', '-').replace('\u2014', '-')
    return re.sub(r'\s+', ' ', html.unescape(s)).strip()


def host_of(url):
    return urllib.parse.urlparse(url).netloc.lower()


def same_site(a, b):
    return host_of(a).removeprefix('www.') == host_of(b).removeprefix('www.')


# ---------------------------------------------------------------------------------------------
# The polite fetcher

class Refused(Exception):
    pass


class NoPlatformRedirects(urllib.request.HTTPRedirectHandler):
    """Follow redirects, but never onto a booking or listing platform."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if BLOCKED.search(newurl):
            raise Refused(f'sent on to a booking platform ({host_of(newurl)})')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


OPENER = urllib.request.build_opener(NoPlatformRedirects())


class Fetcher:
    """Fetch pages politely and keep them in WORK/pages.

    - Booking and listing platforms (BLOCKED) are refused outright.
    - robots.txt is read first for every host. No robots.txt (4xx) means no rules; a server error
      (robots_unreadable) or no answer at all (unreachable), after one retry, means the whole site
      is skipped, and the report says why.
    - One request at a time per host, DELAY seconds apart; a few hosts run side by side.
    - One retry after a timeout, a dropped connection or a 5xx/429 answer.
    - Pages already saved in this work folder are reused unless refresh=True.
    """

    def __init__(self, work, delay=DELAY, timeout=TIMEOUT, refresh=False, parallel=4):
        self.work, self.delay, self.timeout, self.refresh, self.parallel = work, delay, timeout, refresh, parallel
        self.pages = work_dir(work, 'pages')
        self.reports = work_dir(work, 'reports')
        self.index_path = os.path.join(self.pages, 'index.json')
        self.index = json.load(open(self.index_path)) if os.path.exists(self.index_path) else {}
        self.robots, self.robots_why = {}, {}
        self.platform_hosts = set()  # club domains found to be built on a blocked platform
        self.lock = threading.Lock()
        self.host_locks = {}

    # -- one request
    def _get(self, url):
        req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Language': 'en-GB,en;q=0.8'})
        with OPENER.open(req, timeout=self.timeout) as res:
            return res.status, res.geturl(), res.headers.get('Content-Type', ''), res.read(MAX_BYTES)

    def _host_lock(self, host):
        with self.lock:
            return self.host_locks.setdefault(host, threading.Lock())

    def _robots(self, url):
        """Rules for this URL's host, or None when robots.txt can't be read."""
        p = urllib.parse.urlparse(url)
        origin = f'{p.scheme}://{p.netloc}'
        with self._host_lock('robots:' + origin):
            if origin not in self.robots:
                found, why = None, ''
                for attempt in range(2):
                    try:
                        status, _, _, body = self._get(origin + '/robots.txt')
                        found = parse_robots(decode(body, ''))
                        break
                    except urllib.error.HTTPError as e:
                        if 400 <= e.code < 500:
                            found = {'rules': [], 'sitemaps': []}
                            break
                        why = f'robots_unreadable:robots.txt answered HTTP {e.code}'
                    except Refused:
                        found = {'rules': [], 'sitemaps': []}  # robots.txt redirected away: no rules for this host
                        break
                    except Exception as e:
                        why = 'unreachable:no answer when asked for robots.txt (' + (type(e).__name__ + ': ' + str(e))[:150] + ')'
                    time.sleep(self.delay)
                self.robots[origin] = found
                self.robots_why[origin] = why
                time.sleep(self.delay)
            return self.robots[origin]

    def sitemaps_for(self, url):
        r = self._robots(url)
        return (r or {}).get('sitemaps', [])

    def _save(self, url, final, status, ctype, body):
        key = hashlib.sha1(url.encode()).hexdigest()[:16]
        is_pdf = 'application/pdf' in ctype.lower() or body[:5] == b'%PDF-'
        is_xml = 'xml' in ctype.lower() or re.search(r'\.xml(\.gz)?$', final, re.I)
        if final.lower().endswith('.gz') or body[:2] == b'\x1f\x8b':
            try:
                body = gzip.decompress(body)
            except OSError:
                pass
        raw = os.path.join(self.pages, key + ('.pdf' if is_pdf else '.xml' if is_xml else '.html'))
        open(raw, 'wb').write(body)
        if is_pdf:
            kind, title, text = 'pdf', os.path.basename(urllib.parse.urlparse(final).path), pdf_to_text(raw)
        elif is_xml:
            kind, title, text = 'xml', '', decode(body, ctype)
        else:
            kind = 'html'
            title, text, _ = html_to_text(decode(body, ctype), final)
        txt = os.path.join(self.pages, key + '.txt')
        open(txt, 'w').write(f'URL: {url}\nLOADED: {final}\nSTATUS: {status}\nTITLE: {title}\n\n{text}\n')
        entry = {'url': url, 'loaded_url': final, 'status': status, 'kind': kind, 'title': title,
                 'raw': os.path.basename(raw), 'text': os.path.basename(txt), 'fetched': dt.datetime.now().isoformat(timespec='seconds')}
        with self.lock:
            self.index[url] = entry
        return entry

    def fetch_one(self, url):
        """Fetch one URL with every rule applied. Returns (outcome, details)."""
        if BLOCKED.search(url):
            return 'refused_platform', {'reason': 'booking or listing platform, never fetched'}
        if not self.refresh and url in self.index:
            return 'ok', dict(self.index[url], reason='already saved in this work folder')
        if host_of(url) in self.platform_hosts:
            return 'refused_platform', {'reason': 'this club site is built on a booking platform, never fetched'}
        rules = self._robots(url)
        if rules is None:
            p = urllib.parse.urlparse(url)
            outcome, why = self.robots_why.get(f'{p.scheme}://{p.netloc}', 'robots_unreadable:').split(':', 1)
            return outcome, {'reason': why + '; robots.txt could not be read, so the site was skipped'}
        p = urllib.parse.urlparse(url)
        if not robots_allows(rules['rules'], (p.path or '/') + ('?' + p.query if p.query else '')):
            return 'robots_blocked', {'reason': 'robots.txt disallows this page'}
        last = None
        tries = [url, url]
        if url.startswith('http://'):
            tries[1] = 'https://' + url[7:]  # some sites only answer over HTTPS
        for attempt, u in enumerate(tries):
            if attempt:
                time.sleep(self.delay * 2)
            try:
                status, final, ctype, body = self._get(u)
            except Refused as e:
                return 'refused_platform', {'reason': str(e)}
            except urllib.error.HTTPError as e:
                last = ('http_error', {'http_status': e.code, 'reason': f'HTTP {e.code}'})
                if e.code < 500 and e.code != 429:
                    return last
                continue
            except Exception as e:
                last = ('unreachable', {'reason': (type(e).__name__ + ': ' + str(e))[:200]})
                continue
            if not same_site(final, url):
                other = self._robots(final)
                fp = urllib.parse.urlparse(final)
                if other is None or not robots_allows(other['rules'], fp.path or '/'):
                    return 'robots_blocked', {'reason': f'redirected to {host_of(final)}, whose robots.txt does not allow it'}
            if PLATFORM_BUILT.search(body[:400000]):
                with self.lock:
                    self.platform_hosts.update({host_of(url), host_of(final)})
                return 'refused_platform', {'reason': 'site is built on a booking platform (found in its page): page discarded, host not asked again'}
            return 'ok', self._save(url, final, status, ctype, body)
        return last

    # -- many requests
    def fetch_all(self, items, run):
        """items: list of {"url": ..., "club_id": ...} (or plain URLs). Writes WORK/reports/<run>-<time>.json."""
        items = [{'url': x} if isinstance(x, str) else x for x in items]
        by_host, results = {}, []
        for it in items:
            u = (it.get('url') or '').strip()
            if not re.match(r'^https?://', u, re.I):
                results.append(dict(it, outcome='bad_url', reason='not a web address'))
                continue
            by_host.setdefault(host_of(u), []).append(dict(it, url=u))
        started = dt.datetime.now()
        done = [0]
        total = sum(len(v) for v in by_host.values())

        def run_host(host_items):
            out, asked = [], False
            with self._host_lock(host_of(host_items[0]['url'])):
                for it in host_items:
                    cached = not self.refresh and it['url'] in self.index
                    if asked and not cached:
                        time.sleep(self.delay)
                    asked = asked or not cached
                    outcome, info = self.fetch_one(it['url'])
                    out.append(dict(it, outcome=outcome, **{k: v for k, v in info.items() if k != 'url'}))
                    with self.lock:
                        done[0] += 1
                        if done[0] % 25 == 0:
                            print(f'  {run}: {done[0]}/{total}', flush=True)
            return out

        with ThreadPoolExecutor(self.parallel) as pool:
            for out in pool.map(run_host, by_host.values()):
                results += out
        json.dump(self.index, open(self.index_path, 'w'), indent=0)
        counts = {}
        for r in results:
            counts[r['outcome']] = counts.get(r['outcome'], 0) + 1
        report = {'run': run, 'started': started.isoformat(timespec='seconds'),
                  'finished': dt.datetime.now().isoformat(timespec='seconds'), 'user_agent': UA,
                  'counts': counts, 'results': results}
        path = os.path.join(self.reports, f"{run}-{started.strftime('%Y%m%d-%H%M%S')}.json")
        json.dump(report, open(path, 'w'), indent=1)
        print(f'{run}: ' + ', '.join(f'{k} {v}' for k, v in sorted(counts.items())) + f'  (report {path})')
        return results, path


# ---------------------------------------------------------------------------------------------
# Reading saved pages back

def load_index(work):
    p = os.path.join(work, 'pages', 'index.json')
    return json.load(open(p)) if os.path.exists(p) else {}


def find_page(work, url, index=None):
    """The saved entry for a URL (also matched on the address it ended up at, and with or without a final slash)."""
    index = index if index is not None else load_index(work)
    want = {url, url.rstrip('/'), url.rstrip('/') + '/'}
    for e in index.values():
        if e['url'] in want or e['loaded_url'] in want or e['loaded_url'].rstrip('/') in want:
            return e
    return None


def page_text(work, entry):
    text = open(os.path.join(work, 'pages', entry['text'])).read()
    return text.split('\n\n', 1)[1] if '\n\n' in text else text


def page_links(work, entry):
    if entry['kind'] != 'html':
        return []
    raw = open(os.path.join(work, 'pages', entry['raw']), 'rb').read()
    return html_to_text(decode(raw, ''), entry['loaded_url'])[2]


# ---------------------------------------------------------------------------------------------
# Dates

MONTHS = r'(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*'
DATE = re.compile(
    r'\b\d{1,2}(st|nd|rd|th)?\s+(of\s+)?' + MONTHS + r'\b'
    r'|\b' + MONTHS + r'\s+\d{1,2}(st|nd|rd|th)?\b'
    r'|\b\d{1,2}[/.]\d{1,2}[/.](20)?\d\d\b'
    r'|\b20\d\d-\d\d-\d\d\b', re.I)
YEAR = re.compile(r'\b(20[2-3]\d)\b')
MONTH_NO = {m: i + 1 for i, m in enumerate(['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'])}
FULL_DATE = re.compile(
    r'\b(?P<d1>\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(?P<m1>' + MONTHS + r')\.?,?\s+(?P<y1>20\d\d)\b'
    r'|\b(?P<m2>' + MONTHS + r')\.?\s+(?P<d2>\d{1,2})(?:st|nd|rd|th)?,?\s+(?P<y2>20\d\d)\b'
    r'|\b(?P<d3>\d{1,2})[/.](?P<m3>\d{1,2})[/.](?P<y3>20\d\d|\d\d)\b'
    r'|\b(?P<y4>20\d\d)-(?P<m4>\d\d)-(?P<d4>\d\d)\b', re.I)


def full_dates(line):
    """Dates written with a year on this line (day first, as UK pages write them)."""
    out = []
    for m in FULL_DATE.finditer(line):
        g = m.groupdict()
        for n in '1234':
            if g['y' + n]:
                y, mo, d = g['y' + n], g['m' + n], g['d' + n]
                y = int(y) + (2000 if len(y) == 2 else 0)
                mo = MONTH_NO.get(mo[:3].lower()) if not mo.isdigit() else int(mo)
                try:
                    out.append(dt.date(y, mo, int(d)))
                except (TypeError, ValueError):
                    pass
    return out
WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']


def weekday_matches(stated, day):
    """Does a weekday written on the page ("Thu", "Thursday") match this date?"""
    s = (stated or '').strip().lower()[:3]
    return not s or WEEKDAYS[day.weekday()].startswith(s)


def parse_date(s):
    try:
        return dt.date.fromisoformat(s)
    except (TypeError, ValueError):
        return None

"""Fetch a list of pages politely into a work folder (the other tools use the same fetcher).

    python3 -I fetch.py urls.json --work ~/work/run1 [--run name] [--delay 2] [--refresh]

urls.json is a JSON list of addresses, or of {"url": ..., "club_id": ...} objects. Raw pages and
their text go to WORK/pages (index.json lists them); WORK/reports/<run>-<time>.json gives each URL's
outcome: ok, robots_blocked, robots_unreadable, http_error, unreachable, refused_platform or bad_url.
"""
import argparse
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import DELAY, Fetcher, work_dir  # noqa: E402

ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument('urls')
ap.add_argument('--work', required=True)
ap.add_argument('--run', default='fetch')
ap.add_argument('--delay', type=float, default=DELAY)
ap.add_argument('--refresh', action='store_true', help='fetch again even if already saved')
a = ap.parse_args()

work_dir(a.work)
Fetcher(a.work, delay=a.delay, refresh=a.refresh).fetch_all(json.load(open(a.urls)), a.run)

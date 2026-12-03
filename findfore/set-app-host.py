"""Move PlusFore's web app to a new address in one step.

    python3 findfore/set-app-host.py app.getplusfore.app

Updates the website's forwarding rules (findfore/vercel.json), the address the phone apps call
(findfore-app/src/constants/site.ts), and makes the old address forward to the new one
(findfore-app/vercel.json), so old links keep working. Run it only once the new address is added to
the findfore-app project in Vercel (Settings, Domains) and shows as valid. Then commit and push; the
phone apps pick up the change in their next build.
"""
import json
import os
import re
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SITE_VERCEL = os.path.join(ROOT, 'findfore', 'vercel.json')
APP_VERCEL = os.path.join(ROOT, 'findfore-app', 'vercel.json')
SITE_TS = os.path.join(ROOT, 'findfore-app', 'src', 'constants', 'site.ts')
HOST = re.compile(r'^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$')


def main():
    if len(sys.argv) != 2 or not HOST.match(sys.argv[1]):
        sys.exit('Give the new address without https://, for example: app.getplusfore.app')
    new = sys.argv[1]

    ts = open(SITE_TS).read()
    m = re.search(r"export const APP_HOST = '([^']+)';", ts)
    if not m:
        sys.exit('Could not find APP_HOST in site.ts')
    old = m.group(1)
    if old == new:
        sys.exit(f'The app already lives at {new}')
    open(SITE_TS, 'w').write(ts.replace(m.group(0), f"export const APP_HOST = '{new}';"))

    site = json.load(open(SITE_VERCEL))
    moved = 0
    for r in site.get('redirects', []):
        d = r.get('destination', '')
        if d.startswith(f'https://{old}/'):
            r['destination'] = d.replace(f'https://{old}/', f'https://{new}/', 1)
            moved += 1
    json.dump(site, open(SITE_VERCEL, 'w'), indent=2)
    open(SITE_VERCEL, 'a').write('\n')

    # pages at the old address forward to the new one, so links people already have keep working.
    # Server routes (/api/...) aren't forwarded: the database and older phone builds call them at the
    # old address, and both addresses serve the same app.
    app = json.load(open(APP_VERCEL))
    redirects = [r for r in app.get('redirects', []) if not any(h.get('type') == 'host' for h in r.get('has', []))]
    redirects.insert(0, {'source': '/((?!api/).*)', 'has': [{'type': 'host', 'value': old}], 'destination': f'https://{new}/$1', 'permanent': True})
    app = {**app, 'redirects': redirects}
    json.dump(app, open(APP_VERCEL, 'w'), indent=2)
    open(APP_VERCEL, 'a').write('\n')

    print(f'Moved from {old} to {new}: {moved} website links, the phone apps, and a forward from the old address.')
    print('Next: check Supabase, Authentication, URL Configuration lists the new address, then commit and push.')


if __name__ == '__main__':
    main()

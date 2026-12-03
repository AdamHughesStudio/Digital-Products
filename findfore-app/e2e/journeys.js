/**
 * PlusFore journey checks. Builds nothing itself: point it at a web build, and it serves it, opens
 * it in Chromium and walks the journeys that matter most before a release. Supabase is never
 * called: every request to it is answered here with made-up data, so no real account is touched.
 *
 *   npx expo export -p web --output-dir e2e/.build
 *   node e2e/journeys.js e2e/.build
 *
 * Needs Playwright with Chromium (npm i -D playwright && npx playwright install chromium, unless
 * it's already on the machine). Exits non-zero if any check fails.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(process.argv[2] || 'e2e/.build');
const PORT = 8790;
const BASE = `http://localhost:${PORT}`;
const REF = 'dmdpywaljmowdylkgrzp';
const ME = '11111111-2222-4333-8444-555555555555';
const OTHER = '66666666-7777-4888-8999-aaaaaaaaaaaa';

// ---------- a static server with the app's route fallback ----------

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
function serve() {
  return http
    .createServer((req, res) => {
      const url = decodeURIComponent(req.url.split('?')[0]);
      let file = path.join(ROOT, url);
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(ROOT, 'index.html');
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    })
    .listen(PORT);
}

// ---------- made-up Supabase ----------

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (sub, email) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, email, role: 'authenticated', aud: 'authenticated', exp: 4102444800 })}.sig`;
const user = (id, email) => ({ id, email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-11-01T00:00:00Z' });
const session = (id, email) => ({ access_token: jwt(id, email), refresh_token: 'r', expires_in: 3600, expires_at: 4102444800, token_type: 'bearer', user: user(id, email) });
const profileRow = (id, first, last, username, extra = {}) => ({ id, username, first_name: first, last_name: last, handicap: 12.4, handicap_verified: false, home_club: 'Haggs Castle Golf Club', bio: '', location_name: 'Glasgow', location_lat: 55.86, location_lng: -4.25, radius_miles: 25, photo_path: 'x/p.jpg', show_surname: true, show_home_club: true, created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z', ...extra });
const ago = (m) => new Date(Date.now() - m * 60000).toISOString();

// a signed in golfer with a photo, past the location prompt, as the app keeps them on the phone
const SIGNED_IN_STATE = `{
  const j = JSON.parse(localStorage.getItem('findfore:state'));
  j.meId = 'me';
  j.golfers.me = { ...j.golfers['g-ryan'], id: 'me', firstName: 'Test', lastName: 'Golfer', username: 'testgolfer', photoUri: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' };
  // first-time help sheets would sit over the page
  j.dismissedTips = ['intro-game-v1', 'intro-competition-v1'];
  localStorage.setItem('findfore:state', JSON.stringify(j));
  localStorage.setItem('findfore:location-asked', '1');
}`;

async function open(browser, { signedIn = false, routes = {}, init } = {}) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(`https://${REF}.supabase.co/**`, async (r) => {
    const u = new URL(r.request().url());
    const key = `${r.request().method()} ${u.pathname}`;
    for (const [pattern, answer] of Object.entries(routes)) {
      if (key.startsWith(pattern)) {
        const out = typeof answer === 'function' ? answer(u) : answer;
        return r.fulfill({ status: out.status ?? 200, contentType: 'application/json', body: JSON.stringify(out.body ?? out) });
      }
    }
    if (u.pathname === '/auth/v1/user' && signedIn) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(user(ME, 'test@example.invalid')) });
    const read = r.request().method() === 'GET' || u.pathname.startsWith('/rest/v1/rpc');
    return r.fulfill({ status: read ? 200 : 201, contentType: 'application/json', body: '[]' });
  });
  await page.goto(`${BASE}/welcome`);
  await page.waitForTimeout(1500);
  await page.evaluate(
    ({ key, value, init }) => {
      if (value) localStorage.setItem(key, value);
      if (init) new Function(init)();
    },
    { key: `sb-${REF}-auth-token`, value: signedIn ? JSON.stringify(session(ME, 'test@example.invalid')) : null, init },
  );
  return { page, errors };
}

const text = (page) => page.innerText('body');
async function waitForText(page, re, ms = 9000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (re.test(await text(page))) return true;
    await page.waitForTimeout(250);
  }
  return false;
}

// ---------- the journeys ----------

const CHECKS = [
  ['Sign up asks age first; 18+ goes on to the email step', async (b) => {
    const { page, errors } = await open(b);
    await page.goto(`${BASE}/welcome`);
    await page.getByText('Sign up', { exact: true }).first().click({ timeout: 15000 });
    if (!(await waitForText(page, /Are you 18 or over\?/))) throw new Error('no age question');
    await page.getByText('I’m 18 or over', { exact: true }).click();
    if (!(await waitForText(page, /What’s your email\?/))) throw new Error('no email step after 18+');
    if (!/I’m 18 or over and agree/.test(await text(page))) throw new Error('agreement box lost its age wording');
    return errors;
  }],
  ['Under 18 at sign up is stopped, and stays stopped', async (b) => {
    const { page, errors } = await open(b);
    await page.goto(`${BASE}/welcome`);
    await page.getByText('Sign up', { exact: true }).first().click({ timeout: 15000 });
    await page.getByText('I’m under 18', { exact: true }).click();
    if (!(await waitForText(page, /over 18s only/))) throw new Error('no under 18 page');
    await page.goto(`${BASE}/welcome`);
    await page.getByText('Sign up', { exact: true }).first().click({ timeout: 15000 });
    if (!(await waitForText(page, /over 18s only/))) throw new Error('could sign up again straight after saying under 18');
    return errors;
  }],
  ['Log in with an unknown email does not create an account', async (b) => {
    let created = null;
    const { page, errors } = await open(b, { routes: { 'POST /auth/v1/otp': () => ({ status: 422, body: { code: 422, error_code: 'otp_disabled', msg: 'Signups not allowed for otp' } }) } });
    page.on('request', (r) => { if (r.url().includes('/auth/v1/otp')) created = (r.postDataJSON() || {}).create_user; });
    await page.goto(`${BASE}/welcome`);
    await page.getByText('Log in', { exact: true }).first().click({ timeout: 15000 });
    await page.getByPlaceholder('you@example.com').fill('nobody@example.invalid');
    await page.getByText('Send my code', { exact: true }).click();
    if (!(await waitForText(page, /couldn’t find an account/))) throw new Error('no "couldn’t find an account" message');
    if (created !== false) throw new Error(`log in asked to create users (${created})`);
    return errors;
  }],
  ['Signed in without the current terms gets a full page that blocks the app', async (b) => {
    const { page, errors } = await open(b, { signedIn: true, init: SIGNED_IN_STATE, routes: { 'GET /rest/v1/terms_acceptances': [] } });
    await page.goto(`${BASE}/`);
    if (!(await waitForText(page, /Before you carry on/, 12000))) throw new Error('no terms page');
    await page.getByText('I’m under 18', { exact: true }).click();
    if (!(await waitForText(page, /Delete my account/))) throw new Error('under 18 has no delete option');
    return errors;
  }],
  ['Hosting a game that fails to save keeps the form and says why', async (b) => {
    const { page, errors } = await open(b, { signedIn: true, init: SIGNED_IN_STATE, routes: {
      'GET /rest/v1/terms_acceptances': [{ version: 'any' }],
      'GET /rest/v1/profiles': [profileRow(ME, 'Test', 'Golfer', 'testgolfer')],
      'POST /rest/v1/games': { status: 503, body: { message: 'unavailable' } },
    } });
    await page.goto(`${BASE}/post/game`);
    await page.waitForTimeout(6500);
    await page.locator('text=Golf Club').first().click();
    await page.getByText('Sat', { exact: true }).first().click();
    await page.getByText('Continue', { exact: true }).last().click();
    await page.getByText('Host this game', { exact: true }).last().click();
    if (!(await waitForText(page, /Couldn’t host your game/))) throw new Error('no failure message');
    if (!/Host a game/.test(await text(page))) throw new Error('left the form after a failed save');
    return errors;
  }],
  ['A message that did not send says so, with a retry', async (b) => {
    const init = SIGNED_IN_STATE + `{
      const j = JSON.parse(localStorage.getItem('findfore:state')); const id = 'chat-dm-g-james-me';
      j.conversations[id] = { id, participantIds: ['g-james', 'me'], lastReadAt: {} };
      j.messages = j.messages.concat([{ id: 'x1', conversationId: id, senderId: 'me', body: 'See you there', createdAt: new Date().toISOString(), failed: true }]);
      localStorage.setItem('findfore:state', JSON.stringify(j));
    }`;
    const { page, errors } = await open(b, { init });
    await page.goto(`${BASE}/chat/chat-dm-g-james-me`);
    if (!(await waitForText(page, /Not sent\. Tap to try again/))) throw new Error('no "Not sent" note');
    return errors;
  }],
  ['Admin reports show what was said, with remove and ban', async (b) => {
    const { page, errors } = await open(b, { signedIn: true, init: SIGNED_IN_STATE, routes: {
      'GET /rest/v1/terms_acceptances': [{ version: 'any' }],
      'POST /rest/v1/rpc/is_admin': true,
      'GET /rest/v1/reports': [{ id: 'r1', reporter: ME, reported: OTHER, reason: 'underage', note: 'Says he is 15', created_at: ago(30), evidence: { profile: { bio: 'Year 10', photo_path: 'x/p.jpg' }, messages: [{ id: 'm1', body: 'I’m only 15 but I play off 9', created_at: ago(40) }] } }],
      'GET /rest/v1/profiles': (u) => (u.search.includes('in.') ? [profileRow(OTHER, 'Sam', 'Young', 'samy'), profileRow(ME, 'Test', 'Golfer', 'testgolfer')] : [profileRow(ME, 'Test', 'Golfer', 'testgolfer')]),
    } });
    await page.goto(`${BASE}/admin/reports`);
    if (!(await waitForText(page, /Seems to be under 18/))) throw new Error('report reason not shown');
    const t = await text(page);
    for (const want of ['I’m only 15', 'Remove', 'Ban golfer', 'Take their photo down']) if (!t.includes(want)) throw new Error(`missing "${want}"`);
    return errors;
  }],
  ['Notifications: friend requests in a bar at the top, then Today', async (b) => {
    const init = SIGNED_IN_STATE + `{
      const j = JSON.parse(localStorage.getItem('findfore:state'));
      j.notifications = [{ id: 'n1', kind: 'request_received', title: 'Ryan wants to join your game', body: 'Dundonald Links, Saturday at 9:10', golferId: 'g-ryan', href: '/', createdAt: new Date().toISOString(), read: false }];
      localStorage.setItem('findfore:state', JSON.stringify(j));
      localStorage.setItem('findfore:friends', JSON.stringify({ friends: [], incoming: [{ golferId: 'g-tom', createdAt: new Date().toISOString() }, { golferId: 'g-hannah', createdAt: new Date().toISOString() }], outgoing: [] }));
    }`;
    const { page, errors } = await open(b, { init });
    await page.goto(`${BASE}/notifications`);
    if (!(await waitForText(page, /2 friend requests/))) throw new Error('no friend requests bar');
    const t = await text(page);
    if (!/TODAY/i.test(t) || !t.includes('Ryan wants to join your game')) throw new Error('no Today section with the notification');
    return errors;
  }],
  ['Accepting a friend request makes you friends', async (b) => {
    const init = SIGNED_IN_STATE + `{
      localStorage.setItem('findfore:friends', JSON.stringify({ friends: [], incoming: [{ golferId: 'g-tom', createdAt: new Date().toISOString() }], outgoing: [] }));
    }`;
    const { page, errors } = await open(b, { init });
    await page.goto(`${BASE}/friends`);
    await page.getByText('Accept', { exact: true }).first().click({ timeout: 15000 });
    if (!(await waitForText(page, /You and Tom are now friends/))) throw new Error('no confirmation after accepting');
    return errors;
  }],
  ['Blocking a golfer from their profile', async (b) => {
    const { page, errors } = await open(b, { init: SIGNED_IN_STATE });
    await page.goto(`${BASE}/golfer/g-ryan`);
    await page.getByLabel('More options: report or block Ryan').click({ timeout: 15000 });
    await page.getByText('Block Ryan', { exact: true }).click();
    if (!(await waitForText(page, /Ryan is blocked/))) throw new Error('no blocked confirmation');
    return errors;
  }],
  ['Saving a championship puts it in My season', async (b) => {
    const { page, errors } = await open(b, { init: SIGNED_IN_STATE });
    await page.goto(`${BASE}/championship/ire-open-2027`);
    await page.getByText('Save', { exact: true }).first().click({ timeout: 15000 });
    if (!(await waitForText(page, /Saved to My season/))) throw new Error('no "Saved to My season"');
    return errors;
  }],
  ['The map filters by a chosen range of dates', async (b) => {
    const { page, errors } = await open(b, { init: SIGNED_IN_STATE });
    await page.goto(`${BASE}/map?layer=events`);
    await page.getByLabel('Select dates', { exact: true }).click({ timeout: 15000 });
    // two days on the calendar: the start, then a later end
    const days = page.getByRole('button', { name: /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} [A-Z][a-z]{2}$/ });
    await page.getByLabel('Next month').click();
    await days.nth(2).click();
    await days.nth(9).click();
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'map-dates-picker.png') });
    await page.getByRole('button', { name: /^Show / }).click();
    await page.waitForTimeout(600);
    if (!(await waitForText(page, /\d+ [A-Z][a-z]{2} to [A-Z][a-z]{2} \d+ [A-Z][a-z]{2}/))) throw new Error('the chip does not show the chosen range');
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'map-dates-chosen.png') });
    return errors;
  }],
  ['Edit profile offers areas in Wales and Ireland', async (b) => {
    const { page, errors } = await open(b, { init: SIGNED_IN_STATE });
    await page.goto(`${BASE}/profile/edit`);
    if (!(await waitForText(page, /Your area/))) throw new Error('no area picker');
    const t = await text(page);
    for (const want of ['Wales', 'Ireland', 'Cardiff', 'Dublin', 'Belfast']) if (!t.includes(want)) throw new Error(`area list is missing ${want}`);
    return errors;
  }],
  ['Signed out elsewhere: the message shows once the launch animation ends', async (b) => {
    const { page, errors } = await open(b);
    await page.goto(`${BASE}/welcome?signedout=1`);
    if (!(await waitForText(page, /You’ve been signed out/, 10000))) throw new Error('no signed out message');
    return errors;
  }],
];

(async () => {
  if (!fs.existsSync(path.join(ROOT, 'index.html'))) {
    console.error(`No web build at ${ROOT}. Run: npx expo export -p web --output-dir e2e/.build`);
    process.exit(2);
  }
  const server = serve();
  const browser = await chromium.launch();
  let failed = 0;
  for (const [name, run] of CHECKS) {
    try {
      const errors = await run(browser);
      if (errors && errors.length) throw new Error(`page errors: ${errors.join(' | ').slice(0, 300)}`);
      console.log(`PASS  ${name}`);
    } catch (e) {
      failed++;
      console.log(`FAIL  ${name}\n      ${e.message.split('\n')[0]}`);
    }
  }
  await browser.close();
  server.close();
  console.log(failed ? `\n${failed} of ${CHECKS.length} checks failed` : `\nAll ${CHECKS.length} checks passed`);
  process.exit(failed ? 1 : 0);
})();

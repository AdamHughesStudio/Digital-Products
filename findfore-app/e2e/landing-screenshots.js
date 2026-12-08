/**
 * Recaptures the app screenshots used on the landing page, from the live web app
 * (findfore-app.vercel.app) with its real clubs and opens, signed in locally as the demo golfer
 * (nothing is sent to any account). Saves 780 x 1520 PNGs into the folder given, ready to be
 * resized to 700 x 1364 JPEGs in assets/.
 *
 *   node findfore-app/e2e/landing-screenshots.js /path/to/output
 *
 * Needs Playwright with Chromium.
 */
const path = require('path');
const { chromium } = require('playwright');

const BASE = 'https://findfore-app.vercel.app';
const OUT = path.resolve(process.argv[2] || '.');
const SHOTS = [
  ['app-map', '/map'], // desktop hero
  ['app-home', '/'],
  ['app-events', '/?cat=competitions'],
  ['app-club', '/club/osm-w269353306'], // Gleneagles
];
const DEMO = () => {
  const j = JSON.parse(localStorage.getItem('findfore:state'));
  j.meId = 'me';
  j.golfers.me = { ...j.golfers['g-ryan'], id: 'me' };
  j.dismissedTips = [...(j.dismissedTips || []), 'intro-game-v1', 'intro-competition-v1'];
  localStorage.setItem('findfore:state', JSON.stringify(j));
  localStorage.setItem('findfore:location-asked', '1');
};

(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2 })).newPage();
  await page.goto(`${BASE}/welcome`);
  await page.waitForTimeout(2500);
  await page.evaluate(DEMO);
  for (const [name, url] of SHOTS) {
    await page.goto(BASE + url);
    await page.waitForTimeout(12000); // lists fill in gradually
    await page.evaluate(() => document.querySelectorAll('*').forEach((e) => { if (e.scrollTop > 0) e.scrollTop = 0; }));
    await page.waitForTimeout(3000);
    await page.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    console.log(name);
  }
  await browser.close();
})();

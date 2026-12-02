// Saves each slide in slides.html as a PNG at Apple's iPhone sizes.
// Usage: node export.js   (writes to export/<size>/NN-name.png)
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const NAMES = ['find-a-game', 'spare-space', 'club-opens', 'my-season', 'group-chat', 'golfers'];
// 6.9 inch is the one Apple requires; it scales the rest down from it. 6.5 inch is kept for older listings.
const SIZES = [
  { label: '6.9in', w: 1320, h: 2868 },
  { label: '6.5in', w: 1284, h: 2778 },
];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 3000 }, deviceScaleFactor: 1 });
  await page.goto('file://' + path.join(__dirname, 'slides.html'));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  const base = path.join(__dirname, 'export', SIZES[0].label);
  fs.mkdirSync(base, { recursive: true });
  for (let i = 0; i < NAMES.length; i++) {
    const file = path.join(base, `${String(i + 1).padStart(2, '0')}-${NAMES[i]}.png`);
    await page.locator(`#s${i + 1}`).screenshot({ path: file });
    console.log('saved', path.relative(__dirname, file));
  }
  // the smaller sizes: the same slides drawn scaled to the width, with the few spare pixels cut from the bottom
  for (const size of SIZES.slice(1)) {
    const k = size.w / SIZES[0].w;
    const small = await browser.newPage({ viewport: { width: 1400, height: 3000 }, deviceScaleFactor: k });
    await small.goto('file://' + path.join(__dirname, 'slides.html'));
    await small.evaluate(() => document.fonts.ready);
    await small.waitForTimeout(500);
    const dir = path.join(__dirname, 'export', size.label);
    fs.mkdirSync(dir, { recursive: true });
    for (let i = 0; i < NAMES.length; i++) {
      const file = path.join(dir, `${String(i + 1).padStart(2, '0')}-${NAMES[i]}.png`);
      const box = await small.locator(`#s${i + 1}`).boundingBox();
      await small.screenshot({ path: file, fullPage: true, clip: { x: box.x, y: box.y, width: SIZES[0].w, height: (size.h + 0.5) / k } });
      console.log('saved', path.relative(__dirname, file));
    }
    await small.close();
  }
  await browser.close();
})();

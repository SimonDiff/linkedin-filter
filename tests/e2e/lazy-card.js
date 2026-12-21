// End-to-end check for one case: only LinkedIn's own ads are hidden, and the
// ad card sits far down the page, laid out lazily. Its frame must still go,
// or it shows as a second outline round our line (seen on the live site with
// v0.7.1: card 53.6px = line + its 8px margin + the card's 1px border).
//   node tests/e2e/lazy-card.js
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const EXT = path.resolve(__dirname, '../..');
const MOCK = fs.readFileSync(path.join(__dirname, 'mock-feed.html'), 'utf8');

(async () => {
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'lf-lazy-')), {
    headless: true, channel: 'chromium', args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  try {
    await ctx.route('https://www.linkedin.com/**', (r) => r.fulfill({ contentType: 'text/html', body: MOCK }));
    await ctx.route('https://media.licdn.com/**', (r) => r.fulfill({ status: 404 }));
    const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
    await worker.evaluate(() => chrome.storage.sync.set({ settings: {}, keywords: [] }));
    const page = await ctx.newPage();
    await page.goto('https://www.linkedin.com/feed/');
    await page.waitForTimeout(1500);
    const card = await page.$eval('#card-ad5', (c) => ({ shell: c.dataset.lfShell, border: getComputedStyle(c).borderTopWidth, line: !!c.querySelector(':scope > .lf-bar') }));
    assert.deepEqual(card, { shell: '', border: '0px', line: true }, `lazily laid-out ad card: ${JSON.stringify(card)}`);
    console.log('ok lazily laid-out ad card has no frame');
  } finally {
    await ctx.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });

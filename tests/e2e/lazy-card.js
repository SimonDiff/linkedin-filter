// End-to-end check for one case: only LinkedIn's own ads are hidden, and the
// ad card sits far down the page, laid out lazily. Our line must still take
// the card as its frame (no outline, margin or radius of its own), or two
// outlines show (seen on the live site with v0.7.1: card 53.6px = line + its
// 8px margin + the card's 1px border).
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
    const card = await page.$eval('#card-ad5', (c) => { const l = getComputedStyle(c.querySelector(':scope > .lf-bar').shadowRoot.querySelector('.bar')); return { border: getComputedStyle(c).borderTopWidth, line: [l.boxShadow, l.marginBottom].join(' ') }; });
    assert.deepEqual(card, { border: '1px', line: 'none 0px' }, `lazily laid-out ad card: ${JSON.stringify(card)}`);
    console.log('ok lazily laid-out ad card has one frame');
  } finally {
    await ctx.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });

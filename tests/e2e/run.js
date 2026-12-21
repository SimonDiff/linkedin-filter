// End-to-end check: loads the unpacked extension in Chromium, serves
// mock-feed.html in place of www.linkedin.com, and checks what gets hidden.
// Needs Playwright (not a dependency of the extension itself):
//   npx playwright install chromium   (once)
//   node tests/e2e/run.js [--shots <dir>]
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const EXT = path.resolve(__dirname, '../..');
const MOCK = fs.readFileSync(path.join(__dirname, 'mock-feed.html'), 'utf8');
const PROFILE = fs.readFileSync(path.join(__dirname, 'mock-profile.html'), 'utf8');
const pageFor = (p) => (p.startsWith('/in/') ? PROFILE : p.startsWith('/company/') ? COMPANY : MOCK);
const COMPANY = fs.readFileSync(path.join(__dirname, 'mock-company.html'), 'utf8');
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

(async () => {
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'lf-')), {
    headless: true,
    channel: 'chromium', // the full browser: the headless shell can't load extensions
    viewport: { width: 1200, height: 1100 },
    deviceScaleFactor: shots ? 2 : 1,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  await ctx.route('https://www.linkedin.com/**', (r) => r.fulfill({ contentType: 'text/html', body: pageFor(new URL(r.request().url()).pathname) }));
  await ctx.route('https://media.licdn.com/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');

  await worker.evaluate(() => chrome.storage.sync.set({
    keywords: [{ id: 'k1', value: 'crypto', scope: 'all', enabled: true }],
    profiles: [{ id: 'p1', value: 'https://www.linkedin.com/in/spammy-guru/', scope: 'all', enabled: true }],
  }));

  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('https://www.linkedin.com/feed/');
  await page.waitForSelector('[data-lf-state]', { state: 'attached' });
  await page.waitForTimeout(400);
  // First, before anything scrolls or clicks: a card laid out lazily (far
  // down the page) must lose its frame too, as on the live site (v0.7.1 left
  // it there: card 53.6px = line + its 8px margin + the 1px border).
  assert.equal(await page.$eval('#card-ad5 > .lf-bar', (b) => b.hasAttribute('data-in-card')), true, 'lazily laid-out card: line uses the card as its frame on first load');

  const st = (sel) => page.$eval(sel, (el) => {
    const host = el.closest('[data-lf-state]');
    // The bar sits right before the hidden box, never inside it (no box in a box).
    const bar = host && host.previousElementSibling && host.previousElementSibling.classList.contains('lf-bar') ? host.previousElementSibling : null;
    if (host && host.querySelector('.lf-bar')) throw new Error('bar inside the hidden box');
    return { state: host ? host.dataset.lfState : null, text: bar ? bar.shadowRoot.querySelector('.text').textContent : null };
  });
  const check = async (sel, state, text) => {
    const s = await st(sel);
    assert.equal(s.state, state, `${sel}: state ${s.state}`);
    if (text) assert.match(s.text, text, `${sel}: ${s.text}`);
    console.log('ok', sel, s.state || 'visible', s.text ? `· ${s.text}` : '');
  };

  await check('#p-crypto', 'collapsed', /^Post hidden · mentions “crypto”$/);
  await check('#p-person', 'collapsed', /^Post hidden · by Growth Guru$/);
  await check('#p-ad', 'collapsed', /^Ad hidden$/);
  // The ad's empty frame after it would draw a second line under the bar.
  assert.equal(await page.$eval('#ad-frame > .card', (c) => c.getBoundingClientRect().height), 0, 'empty frame after the ad is hidden');
  await page.$eval('#ad-frame > .card', (c) => { c.textContent = 'Now with content'; });
  await page.waitForTimeout(500);
  assert.ok(await page.$eval('#ad-frame > .card', (c) => c.getBoundingClientRect().height) > 0, 'a frame that fills up comes back');
  await page.$eval('#ad-frame > .card', (c) => { c.textContent = ''; });
  await page.waitForTimeout(500);
  await check('#p-ok p', null); // keyword only in a comment, person only @mentioned
  await check('#c-crypto', 'collapsed', /^Comment hidden · mentions “crypto”$/);
  await check('#c-ok', null);
  // A post whose comments sit next to it in the card: they go with it.
  await check('#p-it', 'collapsed', /mentions “crypto”/);
  assert.equal(await page.isVisible('#c-it'), false, 'comments of a hidden post are hidden too');
  assert.equal(await page.$eval('#card-it', (c) => c.closest('[data-lf-state]').dataset.lfState), 'collapsed');
  // Same, when the card also holds a reactions row and comments LinkedIn
  // doesn't label as such: the whole card goes, no outline around the bar.
  await check('#p-ad2', 'collapsed', /^Ad hidden$/);
  // LinkedIn's real card (DevTools dump): the bordered card goes with the
  // ad, so its border can't show as a second line round ours.
  await check('#p-ad4', 'collapsed', /^Ad hidden$/);
  await check('#p-offer', 'collapsed', /^LinkedIn offer hidden$/);
  await check('#p-ad5', 'collapsed', /^Ad hidden$/);
  assert.equal(await page.$eval('#card-offer > .lf-bar', (b) => b.hasAttribute('data-in-card')), true, 'offer line uses the card as its frame');
  // LinkedIn's lazy list must stay as it is, or it stops loading posts: no
  // list item hidden, nothing of ours put between them. The card's frame is
  // made invisible instead, so ours is the only outline.
  assert.equal(await page.$eval('#card-ad4', (c) => !c.closest('[data-lf-state]') && c.querySelector(':scope > .lf-bar') !== null), true, 'line sits inside the real card, card itself not hidden');
  // One frame only, LinkedIn's, the same hidden or shown: our line draws none.
  const frame = () => page.$eval('#card-ad4', (c) => { const cs = getComputedStyle(c), l = getComputedStyle(c.querySelector(':scope > .lf-bar').shadowRoot.querySelector('.bar')); return { card: [cs.borderTopWidth, cs.borderRadius, cs.backgroundColor].join(' '), line: [l.boxShadow, l.borderRadius, l.marginBottom].join(' ') }; });
  const hiddenFrame = await frame();
  assert.deepEqual(hiddenFrame, { card: '1px 8px rgb(255, 255, 255)', line: 'none 0px 0px' }, `frame while hidden: ${JSON.stringify(hiddenFrame)}`);
  assert.equal(await page.$$eval('[data-lazy-mount-id]', (l) => l.filter((x) => x.closest('[data-lf-state]')).length), 0, 'no lazy list item hidden');
  assert.equal(await page.$$eval('[data-testid="mainFeed"] > .lf-bar + [data-lazy-mount-id]', (l) => l.length), 0, 'nothing of ours between the lazy list items');
  // LinkedIn spaces the feed with a flex gap: the line gets the same 8px
  // above and below as any post, not 8px plus its own margin.
  const gaps = await page.evaluate(() => {
    const line = document.getElementById('card-ad4').getBoundingClientRect(); // LinkedIn's card is the frame
    const boxOf = (n) => { const d = [n, ...n.querySelectorAll('*')].find((x) => getComputedStyle(x).display !== 'contents' && x.getBoundingClientRect().height); return d && d.getBoundingClientRect(); };
    const item = document.getElementById('card-ad4').closest('[data-lazy-mount-id]');
    let p = item.previousElementSibling, n = item.nextElementSibling;
    while (p && !boxOf(p)) p = p.previousElementSibling;
    while (n && !boxOf(n)) n = n.nextElementSibling;
    return [Math.round(line.top - boxOf(p).bottom), Math.round(boxOf(n).top - line.bottom)];
  });
  assert.deepEqual(gaps, [8, 8], `gaps above and below the line: ${gaps}`);
  // Shown again: the line becomes the card's header, with no gap and no
  // second frame between it and the post.
  await page.$eval('#card-ad4 > .lf-bar', (b) => b.shadowRoot.querySelector('.show').click());
  await page.waitForTimeout(200);
  const shown = await page.$eval('#card-ad4', (c) => {
    const host = c.querySelector(':scope > .lf-bar'), line = host.shadowRoot.querySelector('.bar').getBoundingClientRect();
    return { inCard: host.hasAttribute('data-in-card'), gap: Math.round(c.querySelector('#p-ad4 .pad').getBoundingClientRect().top - line.bottom), frame: getComputedStyle(c).borderTopWidth };
  });
  assert.deepEqual(shown, { inCard: true, gap: 0, frame: '1px' }, `shown ad: ${JSON.stringify(shown)}`);
  assert.equal((await frame()).card, hiddenFrame.card, 'the card frame does not change on Show');
  await page.$eval('#card-ad4 > .lf-bar', (b) => b.shadowRoot.querySelector('.show').click());
  await page.waitForTimeout(200);
  assert.equal(await page.$eval('#card-ad2', (c) => !!c.closest('[data-lf-state]')), true, 'the ad card goes too, no second outline');
  await check('#p-it2', 'collapsed', /mentions “crypto”/);
  assert.equal(await page.isVisible('#c-it2'), false, 'comments in the card are hidden');
  assert.equal(await page.$eval('#card-it2', (c) => !!c.closest('[data-lf-state]')), true, 'the whole card is hidden');
  // A card drawn by a pseudo-element, with an empty strip under the post:
  // the whole card goes, so no empty outline is left under the line.
  assert.equal(await page.$eval('#card-ps', (c) => c.dataset.lfState), 'collapsed', 'pseudo-element card is hidden whole');
  assert.equal(await page.$eval('#card-ps', (c) => !!c.querySelector('.lf-bar')), false, 'bar is outside the pseudo-element card');
  assert.equal(await page.$eval('#card-it2', (c) => !c.closest('[data-lf-state]').querySelector('.lf-bar')), true, 'the bar is outside the card');
  await check('#r-games', 'collapsed', /^Puzzle games hidden$/);
  await check('#r-ad', 'collapsed', /^Ad hidden$/);
  await check('#r-follow', null);
  assert.equal(await page.$eval('#r-follow', (el) => !el.closest('[data-lf-state]')), true);

  // Nothing keeps changing once things are hidden (the ad box used to flicker
  // between three states forever).
  const flips = await page.evaluate(() => new Promise((done) => {
    let n = 0;
    const mo = new MutationObserver((ms) => { n += ms.filter((m) => m.attributeName === 'data-lf-state' || m.type === 'childList').length; });
    mo.observe(document.querySelector('aside'), { attributes: true, childList: true, subtree: true });
    setTimeout(() => { mo.disconnect(); done(n); }, 1500);
  }));
  assert.equal(flips, 0, `rail kept changing: ${flips} mutations`);
  console.log('ok rail is stable');

  // The chip next to "Select feed view" shows the count.
  const chip = await page.$eval('.lf-chip', (c) => c.shadowRoot.querySelector('button').textContent.trim());
  assert.equal(chip, "10 posts, 1 comment, 2 boxes hidden");
  // On the same line as "Select feed view", at the left.
  const [chipBox, ctlBox] = await page.evaluate(() => [document.querySelector('.lf-chip'), [...document.querySelectorAll('main button')].find((b) => /Select feed view/.test(b.textContent))].map((e) => e.getBoundingClientRect().toJSON()));
  assert.ok(Math.abs((chipBox.top + chipBox.height / 2) - (ctlBox.top + ctlBox.height / 2)) < 3, 'chip not on the same line');
  assert.ok(chipBox.right < ctlBox.left, 'chip not on the left');
  console.log('ok chip:', chip);
  if (shots) await page.screenshot({ path: path.join(shots, 'collapsed.png') });

  // Show / Hide.
  await page.$eval('#p-crypto', (el) => el.closest('[data-lf-state]').previousElementSibling.shadowRoot.querySelector('.show').click());
  await check('#p-crypto', 'revealed', /^Showing hidden post · mentions “crypto”$/);
  assert.equal(await page.isVisible('#p-crypto'), true);

  // The "More" menu gets our item, which opens the settings.
  await page.click('#more');
  await page.waitForSelector('[data-lf-menu-item]');
  const item = await page.$eval('[data-lf-menu-item]', (el) => ({ text: el.textContent.trim(), svg: !!el.querySelector('[data-lf-icon]'), href: el.getAttribute('href') }));
  assert.deepEqual(item, { text: 'DiffFilter', svg: true, href: null });
  console.log('ok menu item');
  if (shots) await page.screenshot({ path: path.join(shots, 'menu.png'), clip: { x: 500, y: 0, width: 500, height: 260 } });
  await page.click('[data-lf-menu-item]');
  await page.waitForSelector('#lf-settings', { state: 'attached' });
  assert.equal(await page.$eval('#more', (b) => b.getAttribute('aria-expanded')), 'false');
  await page.waitForTimeout(2500); // stats are written every 2 s
  const dialogText = await page.$eval('#lf-settings', (h) => h.shadowRoot.textContent);
  assert.match(dialogText, /crypto/);
  // Every tab draws, and People holds the profile rules.
  const tabs = {};
  for (const id of ['content', 'people', 'media', 'ads', 'general']) {
    tabs[id] = await page.$eval('#lf-settings', (h, id) => { h.shadowRoot.querySelector(`#tab-${id}`).click(); return [...h.shadowRoot.querySelectorAll('.body h2')].map((x) => x.textContent).join(', '); }, id);
  }
  assert.deepEqual(tabs, {
    content: 'Keywords, Languages, Emojis', people: 'People and pages, Badges', media: 'AI images, Pictures',
    ads: 'Ads and boxes', general: 'When something is hidden, Sync, Stats',
  });
  await page.$eval('#lf-settings', (h) => h.shadowRoot.querySelector('#tab-people').click());
  assert.match(await page.$eval('#lf-settings', (h) => h.shadowRoot.textContent), /spammy-guru/);
  if (shots) await page.screenshot({ path: path.join(shots, 'settings-tabs.png') });
  await page.$eval('#lf-settings', (h) => h.shadowRoot.querySelector('#tab-content').click());
  // Keyword composer: helpers and "Case sensitive" on top inside the box,
  // the text with where on its right, then Add; the case setting is saved on the rule.
  assert.equal(await page.$eval('#lf-settings', (h) => !!h.shadowRoot.querySelector('.composer > .ops + .composer-line > input + select.in-field') && !!h.shadowRoot.querySelector('.composer > .composer-line + .composer-foot > .btn.primary') && !!h.shadowRoot.querySelector('.composer > .ops .ops-end .switch input[aria-label="Case sensitive"]')), true, 'keyword field layout');
  await page.$eval('#lf-settings', (h) => { const r = h.shadowRoot; r.querySelector('.ops-end .switch input').click(); const i = r.querySelector('.composer-line > input'); i.value = 'NFT'; i.dispatchEvent(new Event('input')); r.querySelector('.composer .btn.primary').click(); });
  await page.waitForTimeout(300);
  const nft = (await worker.evaluate(() => LF.store.load())).keywords.find((k) => k.value === 'NFT');
  assert.equal(nft && nft.caseSensitive, true, 'case-sensitive rule saved');
  assert.equal(await page.$eval('#lf-settings', (h) => [...h.shadowRoot.querySelectorAll('li.rule')].some((li) => li.textContent.includes('NFT') && li.querySelector('.chip.cs'))), true, 'Aa chip on the rule');
  await worker.evaluate(() => LF.store.load().then((s) => LF.store.save({ ...s, keywords: s.keywords.filter((k) => k.value !== 'NFT') })));
  await page.waitForTimeout(300);
  // Emoji count: − and + buttons, digits only.
  const emojiNow = async () => (await worker.evaluate(() => LF.store.load())).emoji;
  const before = await emojiNow();
  await page.$eval('#lf-settings', (h) => h.shadowRoot.querySelector('.stepper button[aria-label="More"]').click());
  await page.waitForTimeout(300);
  assert.deepEqual(await emojiNow(), { mode: 'more', max: before.max + 1 });
  await page.locator('#lf-settings .stepper input').fill('');
  await page.locator('#lf-settings .stepper input').pressSequentially('x7b');
  assert.equal(await page.locator('#lf-settings .stepper input').inputValue(), '7');
  await page.locator('#lf-settings .stepper input').press('Enter');
  await page.waitForTimeout(300);
  assert.equal((await emojiNow()).max, 7);
  await worker.evaluate((e) => LF.store.load().then((s) => LF.store.save({ ...s, emoji: e })), before);
  await page.waitForTimeout(300);
  console.log('ok settings dialog');
  if (shots) {
    await page.reload();
    await page.waitForSelector('[data-lf-state]', { state: 'attached' });
    await page.evaluate(() => globalThis.dispatchEvent(new Event('lf-noop')));
    await page.click('#more');
    await page.click('[data-lf-menu-item]');
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(shots, 'settings.png') });
  }

  // Stats were recorded once per item (a reload doesn't count them again).
  const stats = await worker.evaluate(() => chrome.storage.local.get('stats').then((r) => r.stats));
  assert.equal(stats.total, 13, `stats total ${stats.total}`);
  console.log('ok stats', JSON.stringify(Object.values(stats.days)[0]));

  // Turning on "Add to your feed", avatar hiding and remove mode.
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.sync.get('settings');
    await chrome.storage.sync.set({ settings: { ...(settings || {}), mode: 'remove', panels: { games: true, railAds: true, promoted: true, follow: true }, avatars: { people: true, logos: false } } });
  });
  await page.waitForTimeout(600);
  await page.keyboard.press('Escape');
  await check('#p-crypto', 'removed');
  await check('#r-follow', 'removed');
  assert.equal(await page.isVisible('#p-crypto'), false);
  const content = await page.$eval('#p-ok img', (img) => getComputedStyle(img).content);
  assert.match(content, /^url\("data:image\/svg\+xml/);
  console.log('ok remove mode and avatars');
  if (shots) await page.screenshot({ path: path.join(shots, 'removed.png') });

  // Pause: everything comes back.
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.sync.get('settings');
    await chrome.storage.sync.set({ settings: { ...settings, enabled: false } });
  });
  await page.waitForTimeout(600);
  assert.equal(await page.$$eval('[data-lf-state]', (els) => els.length), 0);
  console.log('ok paused');

  // The "Hide posts" button on a profile adds and removes a people rule.
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.sync.get('settings');
    await chrome.storage.sync.set({ settings: { ...settings, enabled: true } });
  });
  await page.goto('https://www.linkedin.com/in/new-person/');
  await page.waitForSelector('.lf-profile-btn', { state: 'attached' });
  const btnText = () => page.$eval('.lf-profile-btn', (b) => b.shadowRoot.querySelector('button').textContent.trim());
  assert.equal(await btnText(), 'Hide posts');
  assert.equal(await page.$eval('.lf-profile-btn', (b) => b.parentElement.classList.contains('actions')), true);
  if (shots) await page.screenshot({ path: path.join(shots, 'profile.png'), clip: { x: 300, y: 0, width: 600, height: 200 } });
  await page.$eval('.lf-profile-btn', (b) => b.shadowRoot.querySelector('button').click());
  await page.waitForTimeout(400);
  assert.equal(await btnText(), 'Posts hidden');
  const prof = await worker.evaluate(() => chrome.storage.sync.get('profiles').then((r) => r.profiles.map((p) => p.value)));
  assert.ok(prof.includes('https://www.linkedin.com/in/new-person/'));
  // On their own page their posts stay, with a banner saying why.
  await page.waitForSelector('.lf-banner', { state: 'attached' });
  await page.waitForTimeout(500);
  assert.equal(await page.$eval('#own-post', (el) => !!el.closest('[data-lf-state]')), false, 'their own post is shown on their page');
  assert.match(await page.$eval('.lf-banner', (b) => b.shadowRoot.textContent), /Posts and comments by New Person are hidden in your other feeds/);
  assert.equal(await page.$eval('.lf-banner', (b) => b.nextElementSibling.matches('section.card')), true, 'banner above the header card');
  if (shots) await page.screenshot({ path: path.join(shots, 'profile-banner.png'), clip: { x: 220, y: 0, width: 840, height: 330 } });
  await page.$eval('.lf-banner', (b) => b.shadowRoot.querySelector('button').click());
  await page.waitForSelector('#lf-settings', { state: 'attached' });
  assert.equal(await page.$eval('#lf-settings', (h) => h.shadowRoot.querySelector('#tab-people').getAttribute('aria-selected')), 'true');
  assert.equal(await page.$eval('#lf-settings', (h) => !!h.shadowRoot.querySelector('li.rule.focus')), true, 'the rule is highlighted');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  if (shots) await page.screenshot({ path: path.join(shots, 'profile-on.png'), clip: { x: 300, y: 0, width: 600, height: 200 } });
  await page.$eval('.lf-profile-btn', (b) => b.shadowRoot.querySelector('button').click());
  await page.waitForTimeout(400);
  assert.equal(await btnText(), 'Hide posts');
  assert.equal(await page.$('.lf-banner'), null, 'banner gone with the rule');
  console.log('ok profile button');

  // Company pages: "+ Follow" with an icon, "Visit website" with hidden text, an icon-only More.
  await page.goto('https://www.linkedin.com/company/acme/');
  await page.waitForSelector('.lf-profile-btn', { state: 'attached' });
  assert.equal(await btnText(), 'Hide posts');
  assert.equal(await page.$eval('.lf-profile-btn', (b) => b.parentElement.classList.contains('row')), true);
  if (shots) await page.screenshot({ path: path.join(shots, 'company.png'), clip: { x: 300, y: 0, width: 700, height: 200 } });
  await page.$eval('.lf-profile-btn', (b) => b.shadowRoot.querySelector('button').click());
  await page.waitForTimeout(400);
  const comp = await worker.evaluate(() => chrome.storage.sync.get('profiles').then((r) => r.profiles.map((p) => p.value)));
  assert.ok(comp.includes('https://www.linkedin.com/company/acme/'), JSON.stringify(comp));
  await page.$eval('.lf-profile-btn', (b) => b.shadowRoot.querySelector('button').click());
  await page.waitForTimeout(400);
  console.log('ok company button');

  // Languages, emojis, badges.
  await page.goto('https://www.linkedin.com/feed/');
  await page.waitForSelector('[data-lf-state]', { state: 'attached' });
  const setOpts = (patch) => worker.evaluate(async (patch) => {
    const { settings } = await chrome.storage.sync.get('settings');
    await chrome.storage.sync.set({ settings: { ...settings, mode: 'collapse', ...patch } });
  }, patch);
  await check('#p-de', null);
  await check('#p-emoji', null);
  await check('#p-premium', null);
  await setOpts({ language: { mode: 'only', langs: ['en'] }, emoji: { mode: 'more', max: 3 }, badges: { premium: true, icons: true } });
  await page.waitForTimeout(800);
  await check('#p-de', 'collapsed', /^Post hidden · in German$/);
  await check('#p-emoji', 'collapsed', /^Post hidden · has 5 emojis$/); // the 🚀 in the name doesn't count
  await check('#p-premium', 'collapsed', /^Post hidden · by a Premium member$/);
  await check('#p-ok p', null); // English stays
  await check('#p-crypto', 'collapsed', /mentions “crypto”/); // keywords still come first
  assert.equal(await page.$eval('#badge-premium', (b) => getComputedStyle(b).display), 'none');
  await setOpts({ language: { mode: 'hide', langs: ['de'] }, emoji: { mode: 'any', max: 3 }, badges: { premium: false, icons: true } });
  await page.waitForTimeout(800);
  await check('#p-de', 'collapsed', /in German/);
  await check('#p-premium', null);
  assert.equal(await page.$eval('#badge-premium', (b) => getComputedStyle(b).display), 'none', 'badge hidden, post shown');
  await setOpts({ language: { mode: 'off', langs: [] }, emoji: { mode: 'off', max: 3 }, badges: {} });
  await page.waitForTimeout(800);
  await check('#p-de', null);
  await check('#p-emoji', null);
  assert.notEqual(await page.$eval('#badge-premium', (b) => getComputedStyle(b).display), 'none');
  console.log('ok languages, emojis, badges');

  // People rules can also hide posts that @mention them.
  const setMatch = (match) => worker.evaluate(async (match) => {
    const { profiles } = await chrome.storage.sync.get('profiles');
    await chrome.storage.sync.set({ profiles: profiles.map((p) => (p.value.includes('spammy-guru') ? { ...p, match } : p)) });
  }, match);
  const okState = () => page.$eval('#p-ok', (el) => {
    const host = el.closest('[data-lf-state]');
    const bar = host && host.previousElementSibling;
    return host ? `${host.dataset.lfState} · ${bar.shadowRoot.querySelector('.text').textContent}` : 'visible';
  });
  await setMatch('both');
  await page.waitForTimeout(800);
  assert.equal(await okState(), 'collapsed · Post hidden · mentions Growth Guru');
  await check('#p-person', 'collapsed', /^Post hidden · by Growth Guru$/); // still by them
  await setMatch('mentions');
  await page.waitForTimeout(800);
  await check('#p-person', null);
  assert.equal(await okState(), 'collapsed · Post hidden · mentions Growth Guru');
  await setMatch('by');
  await page.waitForTimeout(800);
  assert.equal(await okState(), 'visible');
  console.log('ok people: by them, mentioning them');

  // AI images: a grey box in place of the image, or the whole post hidden.
  await check('#p-ai', null);
  await setOpts({ aiImages: { mode: 'image' } });
  await page.waitForTimeout(800);
  await check('#p-ai', null); // the post stays
  assert.equal(await page.$eval('#ai-media', (m) => m.dataset.lfAi), 'hidden');
  assert.equal(await page.$eval('#ai-media img', (i) => getComputedStyle(i).visibility), 'hidden');
  assert.match(await page.$eval('#ai-media', (m) => getComputedStyle(m, '::after').content), /AI-generated image hidden by DiffFilter/);
  assert.equal(await page.$eval('#p-ai .actor img', (i) => getComputedStyle(i).visibility), 'visible', 'profile picture untouched');
  if (shots) await (await page.$('#p-ai')).screenshot({ path: path.join(shots, 'ai-image.png') });
  await page.click('#ai-media');
  assert.equal(await page.$eval('#ai-media img', (i) => getComputedStyle(i).visibility), 'visible', 'click shows it');
  await setOpts({ aiImages: { mode: 'post' } });
  await page.waitForTimeout(800);
  await check('#p-ai', 'collapsed', /^Post hidden · has an AI-generated image$/);
  await check('#p-de', null);
  await setOpts({ aiImages: { mode: 'off' } });
  await page.waitForTimeout(800);
  await check('#p-ai', null);
  console.log('ok AI images');

  // Sync off: settings move to this computer and the page follows them there.
  await worker.evaluate(() => LF.store.setSync(false));
  assert.equal((await worker.evaluate(() => chrome.storage.local.get('syncOff'))).syncOff, true);
  await worker.evaluate(async () => { const s = await LF.store.load(); s.emoji = { mode: 'any', max: 3 }; s.keywords.push({ id: 'loc', value: 'geduld', scope: 'all', enabled: true }); await LF.store.save(s); });
  await page.waitForTimeout(800);
  await check('#p-emoji', 'collapsed', /has 5 emojis/);
  await check('#p-de', 'collapsed', /mentions “geduld”/);
  const syncedKw = await worker.evaluate(() => chrome.storage.sync.get('keywords').then((r) => r.keywords.map((k) => k.value)));
  assert.ok(!syncedKw.includes('geduld'), 'not synced while off');
  // On again: this computer's rules join the synced ones.
  await worker.evaluate(() => LF.store.setSync(true));
  const back = await worker.evaluate(() => chrome.storage.sync.get(['keywords', 'settings']));
  assert.ok(back.keywords.some((k) => k.value === 'geduld'));
  assert.equal(back.settings.emoji.mode, 'any');
  await worker.evaluate(async () => { const s = await LF.store.load(); s.emoji = { mode: 'off', max: 3 }; s.keywords = s.keywords.filter((k) => k.id !== 'loc'); await LF.store.save(s); });
  await page.waitForTimeout(800);
  await check('#p-de', null);
  console.log('ok sync switch');

  // Stats sync: this computer's counts go to its own sync keys, other computers'
  // keys are added up in the settings, and Reset clears them all.
  const dev = await worker.evaluate(() => chrome.storage.local.get('deviceId').then((r) => r.deviceId));
  assert.ok(dev, 'the background made a device id');
  await worker.evaluate(() => LF.store.pushSync());
  const mine = await worker.evaluate((d) => chrome.storage.sync.get([`lfs.${d}`, `lfs.${d}.d`]), dev);
  const local = await worker.evaluate(() => chrome.storage.local.get('stats').then((r) => r.stats));
  assert.equal(mine[`lfs.${dev}`].total, local.total);
  const today = Object.values(local.days)[0];
  assert.match(mine[`lfs.${dev}.d`], new RegExp(`^\\d{6}\\.${today.post || 0}\\.${today.comment || 0}\\.${today.panel || 0}$`));
  await worker.evaluate(() => chrome.storage.sync.set({ 'lfs.othercomputer': { since: '2026-01-01', total: 10, rules: {} }, 'lfs.othercomputer.d': '260101.10.0.0' }));
  const opts = await ctx.newPage();
  await opts.goto(`chrome-extension://${new URL(worker.url()).host}/src/options.html`);
  await opts.waitForTimeout(800);
  await opts.evaluate(() => document.getElementById('app').shadowRoot.querySelector('#tab-general').click());
  const statsText = await opts.evaluate(() => document.getElementById('app').shadowRoot.querySelector('section.stats').textContent);
  assert.match(statsText, /Added up from 2 computers/);
  assert.match(statsText, new RegExp(`${local.total + 10}since`));
  await worker.evaluate(() => LF.store.resetStats());
  await opts.waitForTimeout(800);
  const after = await worker.evaluate(() => chrome.storage.sync.get(null));
  assert.equal(after['lfs.othercomputer'], undefined);
  assert.equal(after[`lfs.${dev}`].total, 0);
  assert.match(await opts.evaluate(() => document.getElementById('app').shadowRoot.querySelector('section.stats').textContent), /0since/);
  await opts.close();
  // A reset made on another computer clears this one's counts too.
  const cleared = await worker.evaluate(async () => {
    await chrome.storage.local.set({ stats: { since: '2026-12-01', total: 4, days: { '2026-12-01': { post: 4 } }, rules: {} } });
    await chrome.storage.sync.set({ lfsReset: Date.now() + 1000 });
    return (await LF.store.loadStats()).total;
  });
  assert.equal(cleared, 0);
  console.log('ok stats sync');


  // Reloading the extension while LinkedIn stays open: the old copy in the
  // page must go quiet, not throw "Extension context invalidated".
  await page.goto('https://www.linkedin.com/feed/');
  await page.waitForSelector('[data-lf-state]', { state: 'attached' });
  const consoleLines = [];
  page.on('console', (m) => consoleLines.push(m.text()));
  await page.evaluate(() => {
    // A new matching post, so a stats write is queued (written after 2 s)...
    const feed = document.querySelector('[data-testid="mainFeed"]');
    const item = document.createElement('div');
    item.innerHTML = '<div class="card" id="p-late"><a href="/in/late/">Late</a><p data-view-name="feed-commentary">More crypto news</p></div>';
    feed.append(item);
  });
  await page.waitForTimeout(400);
  await worker.evaluate(() => chrome.runtime.reload()).catch(() => {}); // ...and the extension reloads before it
  await page.waitForTimeout(3000);
  await page.evaluate(() => document.querySelector('[data-testid="mainFeed"]').append(document.createElement('div'))); // more page changes
  await page.click('#more');
  await page.waitForTimeout(800);
  const invalid = consoleLines.filter((l) => /context invalidated/i.test(l));
  assert.deepEqual(invalid, [], 'errors after the extension was reloaded');
  assert.ok(consoleLines.some((l) => /extension was reloaded/.test(l)), 'the old copy noticed the reload');
  console.log('ok survives an extension reload');

  assert.deepEqual(errors, [], JSON.stringify(errors));
  await ctx.close();
  console.log('All e2e checks passed.');
})().catch((e) => { console.error(e); process.exit(1); });

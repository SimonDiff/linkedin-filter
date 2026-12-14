// Ways in from LinkedIn's own interface: an item in the top bar's "More"
// menu (on every page), and a small counter next to the feed's
// "Select feed view" control (on the home feed). Both open the settings dialog.
(function (root) {
  const { CONFIG, rules: R, store } = root.LF;
  const log = (...a) => console.debug('[LF]', ...a);

  // Funnel, drawn like LinkedIn's 2026 outline icons.
  const ICON = (size) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-lf-icon><path d="M3.5 5h17l-6.5 7.5V19l-4 1.5v-8z"/></svg>`;

  // ---- The settings dialog ------------------------------------------------------

  let dialogHost = null;
  function closeSettings() {
    if (!dialogHost) return;
    dialogHost.remove();
    dialogHost = null;
    document.removeEventListener('keydown', onKey, true);
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.stopPropagation(); closeSettings(); }
  }
  // After the extension is reloaded, this old copy can't reach its settings
  // any more: say so instead of failing silently.
  function toast(text) {
    const t = document.createElement('div');
    t.textContent = text;
    Object.assign(t.style, {
      position: 'fixed', left: '50%', bottom: '24px', transform: 'translateX(-50%)', zIndex: '2147483000',
      background: '#1d2226', color: '#fff', font: '14px/1.4 -apple-system, system-ui, sans-serif', padding: '10px 16px', borderRadius: '8px',
      boxShadow: '0 4px 12px rgba(0,0,0,.3)',
    });
    document.body.append(t);
    setTimeout(() => t.remove(), 5000);
  }

  function openSettings(opts = {}) {
    if (!store.alive()) { toast(`${CONFIG.name} was updated. Reload the page to use it.`); return; }
    if (dialogHost) return;
    dialogHost = document.createElement('div');
    dialogHost.id = 'lf-settings';
    const sr = dialogHost.attachShadow({ mode: 'open' });
    sr.innerHTML = `<style>
      :host { all: initial; }
      .backdrop { position: fixed; inset: 0; z-index: 2147483000; background: rgba(0,0,0,.75); display: flex; align-items: flex-start; justify-content: center; padding: 48px 16px; }
      .dialog { width: 100%; max-width: 600px; border-radius: 8px; overflow: hidden; background: #fff; box-shadow: 0 4px 24px rgba(0,0,0,.3); }
    </style><div class="backdrop"><div class="dialog" role="dialog" aria-modal="true" aria-label="${CONFIG.name} settings"></div></div>`;
    const backdrop = sr.querySelector('.backdrop');
    backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) closeSettings(); });
    root.LF.settingsUI.render(sr.querySelector('.dialog'), { onClose: closeSettings, tab: opts.tab, focusRule: opts.focusRule });
    document.body.append(dialogHost);
    document.addEventListener('keydown', onKey, true);
    setTimeout(() => { const c = sr.querySelector('.close'); if (c) c.focus(); }, 50);
  }

  // ---- "More" menu item ------------------------------------------------------------

  const textOf = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim();
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };

  function isMoreButton(el) {
    if (!el || !el.closest('header, nav, #global-nav, [role="banner"]')) return false;
    return CONFIG.navMoreLabel.test(textOf(el)) || CONFIG.navMoreLabel.test((el.getAttribute('aria-label') || '').trim());
  }

  function findMenu(btn) {
    const id = btn.getAttribute('aria-controls');
    const byId = id && document.getElementById(id);
    if (byId && visible(byId)) return byId;
    const br = btn.getBoundingClientRect();
    let best = null;
    let bestD = Infinity;
    for (const m of document.querySelectorAll(CONFIG.navMenuSelector)) {
      if (!visible(m) || m.closest('#lf-settings')) continue;
      if (!m.querySelector('a, [role="menuitem"], button')) continue;
      const r = m.getBoundingClientRect();
      if (r.top < br.top) continue; // menus open below the button
      const d = Math.abs(r.left + r.width / 2 - (br.left + br.width / 2)) + (r.top - br.bottom);
      if (d < bestD) { best = m; bestD = d; }
    }
    return best;
  }

  function closeMenu(btn) {
    if (btn.getAttribute('aria-expanded') === 'true') btn.click();
    else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  }

  // Copies the menu's last item, so ours looks like the rest of LinkedIn's
  // menu, then swaps its text and icon. Falls back to a plain item.
  function addMenuItem(menu, btn) {
    if (menu.querySelector('[data-lf-menu-item]')) return;
    const items = [...menu.querySelectorAll('[role="menuitem"], a[href], li')].filter(visible);
    let item;
    if (items.length) {
      let row = items[items.length - 1];
      while (row.parentElement && row.parentElement !== menu && row.parentElement.children.length === 1) row = row.parentElement;
      item = row.cloneNode(true);
      for (const n of [item, ...item.querySelectorAll('*')]) {
        n.removeAttribute('id');
        n.removeAttribute('href');
        n.removeAttribute('data-test-id');
        n.removeAttribute('aria-current');
      }
      const leaves = [...item.querySelectorAll('*')].filter((n) => !n.children.length && textOf(n) && !n.closest('svg'));
      leaves.sort((a, b) => textOf(b).length - textOf(a).length);
      if (leaves.length) {
        leaves[0].textContent = CONFIG.name;
        for (const l of leaves.slice(1)) l.textContent = '';
      } else {
        item.textContent = CONFIG.name;
      }
      const art = item.querySelector('svg, img');
      if (art) {
        const size = parseFloat(art.getAttribute('width')) || Math.round(art.getBoundingClientRect().width) || 24;
        const tmp = document.createElement('span');
        tmp.innerHTML = ICON(size);
        art.replaceWith(tmp.firstChild);
      }
      row.after(item);
    } else {
      item = document.createElement('div');
      item.innerHTML = `${ICON(20)}<span>${CONFIG.name}</span>`;
      Object.assign(item.style, { display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 16px', cursor: 'pointer', font: '14px/1.4 -apple-system, system-ui, sans-serif', color: 'rgba(0,0,0,.75)' });
      menu.append(item);
    }
    item.dataset.lfMenuItem = '';
    item.setAttribute('role', item.getAttribute('role') || 'menuitem');
    item.setAttribute('tabindex', '0');
    item.title = `${CONFIG.name} settings`;
    item.style.cursor = 'pointer';
    const go = (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeMenu(btn);
      openSettings();
    };
    item.addEventListener('click', go);
    item.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') go(e); });
    log('added menu item');
  }

  function watchMoreMenu() {
    document.addEventListener('click', (e) => {
      const btn = e.target.closest && e.target.closest('button, a, [role="button"]');
      if (!isMoreButton(btn) || !store.alive()) return;
      let tries = 0;
      const poll = () => {
        const menu = findMenu(btn);
        if (menu) addMenuItem(menu, btn);
        else if (++tries < 20) setTimeout(poll, 75);
      };
      setTimeout(poll, 30);
    }, true);
  }

  // ---- Feed chip ----------------------------------------------------------------

  let chip = null;
  function makeChip() {
    const host = document.createElement('span');
    host.className = 'lf-chip';
    host.style.cssText = 'display:inline-flex;align-items:center;margin-right:8px;vertical-align:middle;flex:none;'; // replaced in placeChip when it can sit on the row
    const sr = host.attachShadow({ mode: 'open' });
    sr.innerHTML = `<style>
      :host { all: initial; display: inline-flex; }
      button { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; padding: 2px 6px; border-radius: 4px;
        font: 12px/1.33 -apple-system, system-ui, "Segoe UI", Roboto, sans-serif; color: var(--color-text-low-emphasis, rgba(0,0,0,.6)); white-space: nowrap; }
      button:hover { background: rgba(0,0,0,.08); color: rgba(0,0,0,.9); }
      button:focus-visible { outline: 2px solid #0a66c2; }
      b { font-weight: 600; color: var(--color-text, rgba(0,0,0,.9)); font-variant-numeric: tabular-nums; }
    </style><button type="button" title="${CONFIG.name} settings">${ICON(14)}<span class="t"></span></button>`;
    sr.querySelector('button').addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openSettings(); });
    return host;
  }

  // "4 posts hidden", "3 posts, 1 comment hidden", "1 box hidden".
  const NOUNS = [['post', 'post', 'posts'], ['comment', 'comment', 'comments'], ['panel', 'box', 'boxes']];
  function setChipCount(n, kinds) {
    if (!chip) return;
    const t = chip.shadowRoot.querySelector('.t');
    t.textContent = '';
    const parts = NOUNS.map(([k, one, many]) => [(kinds || {})[k] || 0, one, many]).filter(([c]) => c);
    if (n && parts.length) {
      parts.forEach(([c, one, many], i) => {
        const b = document.createElement('b');
        b.textContent = c;
        t.append(i ? ', ' : '', b, ` ${c === 1 ? one : many}`);
      });
      t.append(' hidden');
    } else t.textContent = CONFIG.name;
  }

  // The page colour behind `el`, so the chip can sit on LinkedIn's divider
  // line and cut it, the way "Select feed view" does on the right.
  function canvasBehind(el) {
    for (let a = el; a; a = a.parentElement) {
      const c = getComputedStyle(a).backgroundColor;
      if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) return c;
    }
    return '#f4f2ee';
  }

  // On the same line as "Select feed view", at the left end: the chip goes
  // into the full-width row that holds the control, pinned to its left edge.
  function placeChip(n, kinds) {
    if (chip && chip.isConnected) { setChipCount(n, kinds); return; }
    const control = [...document.querySelectorAll('main button, main [role="button"]')].find((b) => CONFIG.feedViewLabel.test(textOf(b)));
    if (!control) return;
    chip = chip || makeChip();
    let row = null;
    for (let a = control.parentElement, i = 0; a && i < 6 && !a.matches('main'); a = a.parentElement, i++) {
      const r = a.getBoundingClientRect();
      if (r.width >= 360 && r.height <= 64) { row = a; break; }
    }
    if (row) {
      if (getComputedStyle(row).position === 'static') row.style.position = 'relative';
      chip.style.cssText = `position:absolute;left:0;top:50%;transform:translateY(-50%);z-index:1;display:inline-flex;align-items:center;padding-right:8px;background:${canvasBehind(row)};`;
      row.append(chip);
    } else {
      let c = control;
      while (c.parentElement && c.parentElement.children.length === 1 && !c.parentElement.matches('main')) c = c.parentElement;
      c.before(chip);
    }
    setChipCount(n, kinds);
    log('added feed chip');
  }

  // ---- Button on profile and page headers ----------------------------------------

  // Next to Follow / Message / More on a person's profile or a company,
  // showcase or school page: one click hides everything they post.
  let profileBtn = null;
  let profiles = [];
  // Header buttons of people and pages. Prefix match: company pages say
  // "+ Follow", "Visit website (opens in a new window)", "View jobs"…
  const ACTION = /^(Follow|Following|Message|Connect|Pending|More|Visit website|View jobs|Contact us|Learn more|Sign up|Register|Segui|Messaggio|Collegati|In attesa|Altro|Visita il sito web|Visualizza offerte di lavoro)\b/i;
  const actionText = (b) => textOf(b).replace(/^[^\p{L}]+/u, '');
  const OWN_PROFILE = /^(Add profile section|Enhance profile|Open to|Aggiungi sezione del profilo|Disponibile per)/i;

  const ruleFor = (key) => profiles.find((r) => R.parseProfile(r.value).key === key);

  function makeProfileButton() {
    const host = document.createElement('span');
    host.className = 'lf-profile-btn';
    host.style.cssText = 'display:inline-flex;align-items:center;flex:none;';
    const sr = host.attachShadow({ mode: 'open' });
    sr.innerHTML = `<style>
      :host { all: initial; display: inline-flex; }
      button { all: unset; box-sizing: border-box; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 14px 0 12px; border-radius: 16px;
        font: 600 16px/1 -apple-system, system-ui, "Segoe UI", Roboto, sans-serif; color: rgba(0,0,0,.75); box-shadow: inset 0 0 0 1px rgba(0,0,0,.6); white-space: nowrap; transition: background .15s, box-shadow .15s; }
      button:hover { background: rgba(0,0,0,.08); box-shadow: inset 0 0 0 2px rgba(0,0,0,.75); color: rgba(0,0,0,.9); }
      button:focus-visible { outline: 2px solid #0a66c2; outline-offset: 2px; }
      button.on { background: #ffe3f6; color: #b0007f; box-shadow: inset 0 0 0 1px #fd2ec0; }
      button.on:hover { background: #ffd0ef; box-shadow: inset 0 0 0 2px #fd2ec0; }
    </style><button type="button">${ICON(16)}<span class="t"></span></button>`;
    sr.querySelector('button').addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const key = host.dataset.key;
      await store.update((s) => {
        if (s.profiles.some((r) => R.parseProfile(r.value).key === key)) s.profiles = s.profiles.filter((r) => R.parseProfile(r.value).key !== key);
        else s.profiles = [...s.profiles, { id: store.newId(), value: `https://www.linkedin.com/${key}/`, scope: 'all', enabled: true }];
        return s;
      });
    });
    return host;
  }

  function updateProfileButton() {
    if (!profileBtn) return;
    const key = profileBtn.dataset.key;
    const r = ruleFor(key);
    const on = !!(r && r.enabled !== false);
    const person = key.startsWith('in/');
    const b = profileBtn.shadowRoot.querySelector('button');
    b.classList.toggle('on', on);
    b.querySelector('.t').textContent = on ? 'Posts hidden' : 'Hide posts';
    b.title = on
      ? `${CONFIG.name} hides ${person ? 'their' : 'this page’s'} posts and comments. Click to show them again.`
      : `Hide ${person ? 'their' : 'this page’s'} posts and comments with ${CONFIG.name}. ${person ? 'They won’t know.' : ''}`.trim();
  }

  function placeProfileButton() {
    const key = /^\/(in|company|showcase|school)\//.test(location.pathname) ? R.profileKey(location.pathname) : null;
    if (profileBtn && (!key || profileBtn.dataset.key !== key)) { profileBtn.remove(); profileBtn = null; }
    if (!key) return;
    if (profileBtn && profileBtn.isConnected) { updateProfileButton(); return; }
    const top = (el) => el.getBoundingClientRect().top + scrollY;
    const scope = document.querySelector('main') || document.body;
    const buttons = [...scope.querySelectorAll('button, a[role="button"], a[href]')]
      .filter((b) => top(b) < 900 && visible(b) && !b.closest('header, nav, aside, .lf-profile-btn'));
    if (buttons.some((b) => OWN_PROFILE.test(textOf(b)))) return; // your own profile
    const actions = buttons.filter((b) => ACTION.test(actionText(b)) || ACTION.test((b.getAttribute('aria-label') || '').trim()));
    if (!actions.length) return;
    profileBtn = profileBtn || makeProfileButton();
    profileBtn.dataset.key = key;
    // The row holding the first two header buttons; with a single button
    // (some pages only have Follow), right after it.
    let a = actions[0];
    while (a.parentElement && a.parentElement !== scope && actions.filter((x) => a.parentElement.contains(x)).length < 2) a = a.parentElement;
    if (actions.length > 1 && a.parentElement && a.parentElement !== scope) {
      a.parentElement.append(profileBtn);
    } else {
      let b = actions[0];
      while (b.parentElement && b.parentElement !== scope && b.parentElement.children.length === 1) b = b.parentElement;
      profileBtn.style.marginLeft = '8px';
      b.after(profileBtn);
    }
    updateProfileButton();
    log('added profile button for', key);
  }

  // ---- Banner on a hidden person's or page's own pages ----------------------------
  // Their rule doesn't apply here (see scanner.js), so say so, with a way to
  // change it.
  let banner = null;
  function placeBanner() {
    const key = /^\/(in|company|showcase|school)\//.test(location.pathname) ? R.profileKey(location.pathname) : null;
    const r = key && ruleFor(key);
    if (!r || r.enabled === false) { if (banner) { banner.remove(); banner = null; } return; }
    const main = document.querySelector('main');
    if (!main) return;
    if (!banner) {
      banner = document.createElement('div');
      banner.className = 'lf-banner';
      const sr = banner.attachShadow({ mode: 'open' });
      sr.innerHTML = `<style>
        :host { all: initial; display: block; margin: 0 0 8px; }
        .b { display: flex; align-items: center; gap: 10px; padding: 10px 16px; border-radius: 8px; background: #fff;
          box-shadow: 0 0 0 1px rgba(140,140,140,.2), inset 4px 0 0 #fd2ec0;
          font: 14px/1.4 -apple-system, system-ui, "Segoe UI", Roboto, sans-serif; color: rgba(0,0,0,.75); }
        .b svg { flex: none; color: #b0007f; }
        .t { flex: 1; min-width: 0; }
        button { all: unset; cursor: pointer; font-weight: 600; color: #0a66c2; padding: 4px 8px; border-radius: 4px; white-space: nowrap; }
        button:hover { background: rgba(10,102,194,.1); text-decoration: underline; }
        button:focus-visible { outline: 2px solid #0a66c2; }
      </style><div class="b" role="note">${ICON(20)}<span class="t"></span><button type="button">Change in settings</button></div>`;
      sr.querySelector('button').addEventListener('click', (e) => {
        e.preventDefault();
        openSettings({ tab: 'people', focusRule: banner.dataset.rule });
      });
    }
    const h1 = main.querySelector('h1');
    const name = (h1 && textOf(h1).slice(0, 60)) || key.split('/')[1];
    const what = { mentions: `Posts and comments that mention ${name}`, both: `Posts and comments by or mentioning ${name}` }[r.match] || `Posts and comments by ${name}`;
    banner.dataset.rule = r.id;
    banner.shadowRoot.querySelector('.t').textContent = `${what} are hidden in your other feeds. Here on ${key.startsWith('in/') ? 'their' : 'this'} page, you see everything.`;
    // Above the profile header card (or at the top of the page).
    const card = profileBtn && profileBtn.isConnected && profileBtn.closest('section, .artdeco-card, [data-view-name*="profile"]');
    const anchor = card && main.contains(card) ? card : main.firstElementChild;
    if (anchor && banner.nextElementSibling !== anchor && anchor !== banner) anchor.before(banner);
  }

  function start() {
    store.onDead(() => {
      // Leave the page as it is, minus our buttons that can no longer work.
      closeSettings();
      if (chip) chip.remove();
      if (profileBtn) profileBtn.remove();
      if (banner) banner.remove();
      for (const el of document.querySelectorAll('[data-lf-menu-item]')) el.remove();
    });
    watchMoreMenu();
    store.load().then((s) => { profiles = s.profiles; placeProfileButton(); placeBanner(); });
    store.onChange((s) => { profiles = s.profiles; updateProfileButton(); placeBanner(); });
    root.LF.scanner.onCount((n, kinds) => { placeChip(n, kinds); placeProfileButton(); placeBanner(); });
  }

  root.LF = Object.assign(root.LF || {}, { nav: { start, openSettings, closeSettings }, openSettings });
})(globalThis);

// Ways in from LinkedIn's own interface: an item in the top bar's "More"
// menu (on every page), and a small counter next to the feed's
// "Select feed view" control (on the home feed). Both open the settings dialog.
(function (root) {
  const { CONFIG } = root.LF;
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
  function openSettings() {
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
    root.LF.settingsUI.render(sr.querySelector('.dialog'), { onClose: closeSettings });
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
      if (!isMoreButton(btn)) return;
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
    host.style.cssText = 'display:inline-flex;align-items:center;margin-right:8px;vertical-align:middle;flex:none;';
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

  function setChipCount(n) {
    if (!chip) return;
    const t = chip.shadowRoot.querySelector('.t');
    t.textContent = '';
    if (n) {
      const b = document.createElement('b');
      b.textContent = n;
      t.append(b, ' hidden');
    } else t.textContent = CONFIG.name;
  }

  function placeChip(n) {
    if (chip && chip.isConnected) { setChipCount(n); return; }
    const control = [...document.querySelectorAll('main button, main [role="button"]')].find((b) => CONFIG.feedViewLabel.test(textOf(b)));
    if (!control) return;
    let c = control;
    while (c.parentElement && c.parentElement.children.length === 1 && !c.parentElement.matches('main')) c = c.parentElement;
    chip = chip || makeChip();
    c.before(chip);
    setChipCount(n);
    log('added feed chip');
  }

  function start() {
    watchMoreMenu();
    root.LF.scanner.onCount(placeChip);
  }

  root.LF = Object.assign(root.LF || {}, { nav: { start, openSettings, closeSettings }, openSettings });
})(globalThis);

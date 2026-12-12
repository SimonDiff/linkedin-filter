// Finds posts, comments and right-rail panels as LinkedIn adds them, checks
// them against the rules, and collapses or removes the ones that match.
(function (root) {
  const { CONFIG, rules: R, store } = root.LF;
  // Diagnostics go to console.debug (DevTools "Verbose" level), prefixed [LF].
  const log = (...a) => console.debug('[LF]', ...a);

  const POST = CONFIG.postSelector;
  const COMMENT = CONFIG.commentSelector;
  const POST_EXCLUDE = `${CONFIG.postExclude},${COMMENT},script,style`;
  const COMMENT_EXCLUDE = `${COMMENT},.lf-bar,button,[contenteditable="true"],script,style`;

  let settings = null;
  let compiled = [];
  let version = 0; // bumped on every settings change, so everything is judged again
  const state = new WeakMap(); // element -> { fp, version, hit, revealed }
  const countListeners = new Set();

  // A grey head-and-shoulders, in place of profile pictures.
  const SILHOUETTE = `url("data:image/svg+xml,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" fill="#d9dde3"/><circle cx="24" cy="19" r="8" fill="#a3abb5"/><path d="M8 44c2-9 8.5-13 16-13s14 4 16 13z" fill="#a3abb5"/></svg>'
  )}")`;
  const LOGO = `url("data:image/svg+xml,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" fill="#d9dde3"/><path d="M14 36V16h12v6h8v14z" fill="#a3abb5"/></svg>'
  )}")`;
  const prefixed = (prefix, list) => list.split(',').map((s) => `${prefix} ${s.trim()}`).join(',\n');

  const CSS = `
    [data-lf-state="collapsed"], [data-lf-state="removed"] { display: none !important; }
    .lf-bar { display: block; }
    ${prefixed('html[data-lf-avatars~="people"]', CONFIG.avatarImage)} { content: ${SILHOUETTE} !important; }
    ${prefixed('html[data-lf-avatars~="logos"]', CONFIG.logoImage)} { content: ${LOGO} !important; }
  `;

  function injectStyle() {
    if (document.getElementById('lf-style')) return;
    const style = document.createElement('style');
    style.id = 'lf-style';
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  // ---- Reading an item ------------------------------------------------------

  // True when `node` sits inside a part of `el` that `exclude` matches (but
  // not when the match is `el` itself or something around it).
  function excluded(node, el, exclude) {
    const ex = node.closest(exclude);
    return !!ex && ex !== el && el.contains(ex);
  }

  function ownText(el, exclude) {
    const parts = [];
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (n.parentElement && !excluded(n.parentElement, el, exclude)) parts.push(n.nodeValue);
    }
    return parts.join(' ');
  }

  // Authors and actors: every person or page link outside the excluded parts
  // and outside the written text (links there are @mentions).
  function profilesIn(el, exclude) {
    const out = [];
    const skip = `${exclude},${CONFIG.bodySelector}`;
    for (const a of el.querySelectorAll(CONFIG.profileLinkSelector)) {
      if (excluded(a, el, skip)) continue;
      const key = R.profileKey(a.getAttribute('href'));
      if (key) out.push({ key, name: (a.textContent || a.getAttribute('aria-label') || '').trim() });
    }
    return out;
  }

  // True if a short text leaf (no child elements) in `el` matches `re`.
  function hasLabel(el, re, exclude) {
    for (const n of el.querySelectorAll('span, p, a, div, li, h2, h3, h4')) {
      if (n.children.length) continue;
      const t = n.textContent.trim();
      if (t && t.length < 40 && re.test(t) && !excluded(n, el, `${exclude},${CONFIG.bodySelector}`)) return true;
    }
    return false;
  }

  // Cheap check for "this element now shows something else" (LinkedIn reuses
  // elements as you scroll). Our bars live in shadow roots, so they don't count.
  const fingerprint = (el) => `${el.textContent.length}:${el.getElementsByTagName('a').length}`;

  function itemKey(el, kind, text) {
    const holder = [el, ...el.querySelectorAll('[data-urn], [data-id], [componentkey]')].slice(0, 6);
    for (const n of holder) {
      for (const attr of ['data-urn', 'data-id', 'componentkey']) {
        const v = n.getAttribute && n.getAttribute(attr);
        if (v && /urn:li:/.test(v)) return `${kind}:${v.match(/urn:li:[^,\s)]+/)[0]}`;
      }
    }
    return `${kind}:${R.hash(R.normalize(text).slice(0, 400))}`;
  }

  // ---- Judging ----------------------------------------------------------------

  function judgePost(el) {
    const p = settings.panels;
    if (p.promoted && hasLabel(el, CONFIG.promotedLabel, POST_EXCLUDE)) return { ruleId: 'panel:promoted', label: 'promoted post', reason: 'it’s an ad' };
    if (p.suggested && hasLabel(el, CONFIG.suggestedLabel, POST_EXCLUDE)) return { ruleId: 'panel:suggested', label: 'suggested post', reason: 'suggested by LinkedIn' };
    const item = { kind: 'post', text: ownText(el, POST_EXCLUDE), profiles: profilesIn(el, POST_EXCLUDE) };
    const r = R.evaluate(item, compiled);
    return r ? { ruleId: r.id, label: R.describe(r), reason: reasonFor(r, item), text: item.text } : null;
  }

  function judgeComment(el) {
    const item = { kind: 'comment', text: ownText(el, COMMENT_EXCLUDE), profiles: profilesIn(el, COMMENT_EXCLUDE) };
    const r = R.evaluate(item, compiled);
    return r ? { ruleId: r.id, label: R.describe(r), reason: reasonFor(r, item), text: item.text } : null;
  }

  // The short "why" in the collapsed line: mentions “crypto”, by Jane Doe.
  function reasonFor(rule, item) {
    if (rule.type === 'profile') {
      const key = R.parseProfile(rule.value).key;
      const named = (item.profiles || []).find((p) => p.key === key && p.name);
      const name = named ? named.name.split(/[•·\n|]/)[0].replace(/\s+/g, ' ').trim().slice(0, 40) : '';
      return `by ${name || key.split('/')[1]}`;
    }
    const v = String(rule.value).trim();
    return /^"?[^"+|*/-]+"?$/.test(v) ? `mentions “${v.replace(/"/g, '')}”` : `matches “${v}”`;
  }

  // ---- Right-rail panels --------------------------------------------------------

  // From something inside a rail module (its heading, a link) up to the
  // module's own box: the first ancestor that holds more than that one thing,
  // is card-sized, and sits next to other modules.
  function moduleFor(node, rail) {
    const own = (node.textContent || '').trim().length;
    let el = node;
    while (el.parentElement && el.parentElement !== rail && !/^(ASIDE|MAIN|BODY|HTML)$/.test(el.parentElement.tagName)) {
      const parent = el.parentElement;
      const roomy = (el.textContent || '').trim().length > own + 15;
      const h = el.getBoundingClientRect().height;
      if (roomy && parent.children.length > 1 && (h === 0 || h >= 80)) break;
      el = parent;
    }
    // Never take a whole column, or anything holding the feed.
    if (el === rail || el.querySelector('main, [data-testid="mainFeed"]')) return null;
    if (el.getBoundingClientRect().height > 1200) return null;
    return el;
  }

  function findPanels() {
    const found = new Map(); // module -> panel
    let rails = [...document.querySelectorAll(CONFIG.railSelector)];
    // Unknown layout: any <aside> in the right half of the window.
    if (!rails.length) rails = [...document.querySelectorAll('aside')].filter((a) => a.getBoundingClientRect().left > innerWidth / 2);
    rails = rails.filter((r) => !rails.some((o) => o !== r && o.contains(r)));
    for (const panel of CONFIG.panels) {
      if (!settings.panels[panel.id]) continue;
      for (const el of document.querySelectorAll(panel.selector)) {
        const rail = el.closest('aside');
        const mod = el.tagName === 'IFRAME' ? rail && moduleFor(el, rail) : el;
        if (mod && !found.has(mod)) found.set(mod, panel);
      }
      for (const rail of rails) {
        const hits = [];
        for (const n of rail.querySelectorAll('h2, h3, h4, p, span, div, a')) {
          if (n.children.length || n.closest('.lf-bar')) continue;
          const t = n.textContent.trim();
          if (t && t.length < 40 && panel.headings.test(t)) hits.push(n);
        }
        if (panel.has) hits.push(...rail.querySelectorAll(panel.has));
        for (const n of hits) {
          // Once a module is hidden, keep it: measuring it again while it's
          // collapsed would pick a different box, and the two would take
          // turns being hidden forever.
          const mod = n.closest('[data-lf-kind="panel"]') || moduleFor(n, rail);
          // Skip modules inside one we already have.
          if (mod && ![...found.keys()].some((m) => m.contains(mod))) found.set(mod, panel);
        }
      }
    }
    return found;
  }

  // ---- Collapsing -----------------------------------------------------------------

  const ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 5h17l-6.5 7.5V19l-4 1.5v-8z"/></svg>';
  const BAR_CSS = `
    :host { all: initial; display: block; }
    .bar {
      display: flex; align-items: center; gap: 8px; box-sizing: border-box;
      font: 14px/1.4 -apple-system, system-ui, "Segoe UI", Roboto, sans-serif;
      color: var(--color-text-low-emphasis, rgba(0,0,0,.6));
    }
    .bar.post, .bar.panel {
      padding: 10px 16px; margin: 0 0 8px; border-radius: 8px;
      background: var(--color-background-container, #fff);
      box-shadow: 0 0 0 1px var(--color-border-faint, rgba(140,140,140,.2));
    }
    .bar.revealed { margin-bottom: 0; border-bottom-left-radius: 0; border-bottom-right-radius: 0; }
    .bar.comment { font-size: 12px; padding: 6px 0 6px 4px; }
    .icon { display: inline-flex; flex: none; opacity: .8; }
    .text { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .bar.panel .text { white-space: normal; }
    .text b { font-weight: 600; color: var(--color-text, rgba(0,0,0,.75)); }
    button {
      all: unset; cursor: pointer; flex: none; font-weight: 600; font-size: inherit;
      color: var(--color-text-low-emphasis, rgba(0,0,0,.6)); padding: 2px 8px; border-radius: 4px;
    }
    button:hover { background: rgba(0,0,0,.08); color: rgba(0,0,0,.9); }
    button:focus-visible { outline: 2px solid #0a66c2; }
    button.show { color: #0a66c2; }
    button.show:hover { background: rgba(10,102,194,.1); color: #004182; }
  `;

  function makeBar(el, kind) {
    const host = document.createElement('div');
    host.className = 'lf-bar';
    const sr = host.attachShadow({ mode: 'open' });
    sr.innerHTML = `<style>${BAR_CSS}</style><div class="bar ${kind}"><span class="icon">${ICON}</span><span class="text"></span><button class="show" type="button"></button><button class="gear" type="button" title="${CONFIG.name} settings" aria-label="${CONFIG.name} settings">⋯</button></div>`;
    sr.querySelector('.show').addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const st = state.get(el);
      if (!st) return;
      st.revealed = !st.revealed;
      apply(el, st);
    });
    sr.querySelector('.gear').addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (root.LF.openSettings) root.LF.openSettings();
    });
    return host;
  }

  // The box to hide for an item: the item itself, or the outermost wrapper
  // that holds nothing else (often that wrapper draws the white card). The
  // collapsed line goes right before it, so it replaces the whole card
  // instead of sitting inside it as a box in a box.
  const STOP = 'main, aside, body, [data-testid="mainFeed"], [componentkey*="MAIN_FEED"]';
  function slotFor(el) {
    let s = el;
    for (let i = 0; i < 6; i++) {
      const p = s.parentElement;
      if (!p || p.matches(STOP)) break;
      const kids = [...p.children].filter((c) => !c.classList.contains('lf-bar') && c.tagName !== 'STYLE' && c.tagName !== 'SCRIPT');
      if (kids.length !== 1) break;
      s = p;
    }
    return s;
  }

  const bars = new WeakMap(); // item -> { bar, slot }

  function clearItem(el) {
    const b = bars.get(el);
    if (b) {
      b.bar.remove();
      delete b.slot.dataset.lfState;
      bars.delete(el);
    }
    delete el.dataset.lfState;
    delete el.dataset.lfKind;
  }

  function apply(el, st) {
    if (!st.hit || !settings.enabled) { clearItem(el); return; }
    el.dataset.lfKind = st.kind;
    let b = bars.get(el);
    const slot = (b && b.slot.isConnected && b.slot.contains(el)) ? b.slot : slotFor(el);
    if (b && b.slot !== slot) { delete b.slot.dataset.lfState; b.bar.remove(); b = null; }
    if (!b) { b = { bar: makeBar(el, st.kind), slot }; bars.set(el, b); }
    if (settings.mode === 'remove') {
      b.bar.remove();
      slot.dataset.lfState = 'removed';
      return;
    }
    const bar = b.bar;
    bar.lfTarget = slot;
    if (slot.previousSibling !== bar) slot.before(bar);
    const sr = bar.shadowRoot;
    // "Post hidden · mentions “crypto”", "Comment hidden · by Jane Doe",
    // "Puzzle games hidden". Once shown: "Showing hidden post · …".
    const text = sr.querySelector('.text');
    text.textContent = '';
    const strong = document.createElement('b');
    if (st.kind === 'panel') {
      strong.textContent = st.revealed ? `Showing ${st.hit.title.toLowerCase()}` : `${st.hit.title} hidden`;
      text.append(strong);
    } else {
      const noun = st.kind === 'comment' ? 'comment' : 'post';
      strong.textContent = st.revealed ? `Showing hidden ${noun}` : `${noun[0].toUpperCase()}${noun.slice(1)} hidden`;
      text.append(strong, ` · ${st.hit.reason || st.hit.label}`);
    }
    bar.title = `Hidden by ${CONFIG.name}: ${st.hit.label}`;
    sr.querySelector('.show').textContent = st.revealed ? 'Hide again' : 'Show';
    sr.querySelector('.bar').classList.toggle('revealed', !!st.revealed && st.kind !== 'comment');
    slot.dataset.lfState = st.revealed ? 'revealed' : 'collapsed';
  }

  // Bars whose item LinkedIn removed or moved.
  function sweepBars() {
    for (const bar of document.querySelectorAll('.lf-bar')) {
      const t = bar.lfTarget;
      if (!t || !t.isConnected) bar.remove();
      else if (bar.nextSibling !== t && t.dataset.lfState && t.dataset.lfState !== 'removed') t.before(bar);
    }
  }

  function handle(el, kind, panelHit) {
    const fp = fingerprint(el);
    const prev = state.get(el);
    if (prev && prev.fp === fp && prev.version === version && prev.kind === kind) return;
    let hit = null;
    if (settings.enabled) {
      if (kind === 'post') hit = judgePost(el);
      else if (kind === 'comment') hit = judgeComment(el);
      else hit = panelHit;
    }
    const same = prev && prev.hit && hit && prev.hit.ruleId === hit.ruleId;
    const st = { fp, version, kind, hit, revealed: same ? prev.revealed : false };
    state.set(el, st);
    apply(el, st);
    // Count it once: when it first gets hidden, not when it's judged again.
    if (hit && !same && settings.trackStats) {
      store.recordHit({ kind, ruleId: hit.ruleId, label: hit.label, key: itemKey(el, kind, hit.text || hit.label) });
      log('hid', kind, 'for', hit.label, el);
    }
  }

  // ---- Scanning -----------------------------------------------------------------------

  function scan() {
    if (!settings) return;
    for (const el of document.querySelectorAll(POST)) {
      // When post selectors nest, the outermost one is the post.
      if (el.parentElement && el.parentElement.closest(POST)) continue;
      handle(el, 'post');
    }
    for (const el of document.querySelectorAll(COMMENT)) handle(el, 'comment');

    const panels = settings.enabled ? findPanels() : new Map();
    for (const [el, panel] of panels) handle(el, 'panel', { ruleId: `panel:${panel.id}`, label: panel.label, title: panel.title });
    // Panels whose option was turned off, or that no longer match.
    for (const el of document.querySelectorAll('[data-lf-kind="panel"]')) {
      if (!panels.has(el)) {
        state.delete(el);
        apply(el, { hit: null });
      }
    }
    sweepBars();
    const n = count();
    for (const fn of countListeners) fn(n);
  }

  // How many items on this page are hidden right now.
  function count() {
    return document.querySelectorAll('[data-lf-kind]').length;
  }

  let timer = null;
  function schedule() {
    if (timer || !observer) return;
    timer = setTimeout(() => {
      timer = null;
      if (!store.alive()) return;
      try { scan(); } catch (e) { log('scan failed', e); }
    }, CONFIG.scanDelay);
  }

  function applyGlobal() {
    const a = [];
    if (settings.enabled && settings.avatars.people) a.push('people');
    if (settings.enabled && settings.avatars.logos) a.push('logos');
    if (a.length) document.documentElement.dataset.lfAvatars = a.join(' ');
    else delete document.documentElement.dataset.lfAvatars;
  }

  function update(next) {
    settings = next;
    compiled = R.compile(settings);
    version += 1;
    applyGlobal();
    schedule();
  }

  let observer = null;
  function stop() {
    if (observer) observer.disconnect();
    observer = null;
    clearTimeout(timer);
    timer = null;
    countListeners.clear();
  }

  function start(initial) {
    injectStyle();
    update(initial);
    observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    store.onDead(stop);
    schedule();
    log('watching, rules:', compiled.length);
  }

  root.LF = Object.assign(root.LF || {}, {
    scanner: { start, update, count, onCount: (fn) => countListeners.add(fn), rescan: schedule },
  });
})(globalThis);

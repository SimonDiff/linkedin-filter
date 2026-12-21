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
  let needs = {}; // what the current rules need to read: { body, lang, badges }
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
    [data-lf-state="collapsed"], [data-lf-state="removed"], [data-lf-ghost] { display: none !important; }
    [data-lf-shell] { background: transparent !important; border-color: transparent !important; border-width: 0 !important; box-shadow: none !important; outline: none !important; }
    .lf-bar { display: block; }
    ${prefixed('html[data-lf-avatars~="people"]', CONFIG.avatarImage)} { content: ${SILHOUETTE} !important; }
    ${prefixed('html[data-lf-avatars~="logos"]', CONFIG.logoImage)} { content: ${LOGO} !important; }
    html[data-lf-badges] [data-lf-badge] { display: none !important; }
    html[data-lf-ai-images] [data-lf-ai="hidden"] { position: relative !important; cursor: pointer; }
    html[data-lf-ai-images] [data-lf-ai="hidden"] > * { visibility: hidden !important; }
    html[data-lf-ai-images] [data-lf-ai="hidden"]::after {
      content: ${JSON.stringify(`AI-generated image hidden by ${CONFIG.name}`)} "\\A" "Click to show";
      white-space: pre; position: absolute; inset: 0; z-index: 2; display: flex; align-items: center; justify-content: center;
      text-align: center; background: #e9e5df; color: rgba(0,0,0,.6); font: 600 14px/1.5 -apple-system, system-ui, sans-serif;
      min-height: 80px; border-radius: inherit;
    }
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

  // People and pages @mentioned in the written text (outside the excluded parts).
  function mentionsIn(el, exclude) {
    const out = [];
    for (const a of el.querySelectorAll(CONFIG.profileLinkSelector)) {
      if (excluded(a, el, exclude) || !a.closest(CONFIG.bodySelector) || !el.contains(a.closest(CONFIG.bodySelector))) continue;
      const key = R.profileKey(a.getAttribute('href'));
      if (key) out.push({ key, name: (a.textContent || '').trim() });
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

  // Just the written text (for languages and emojis: names, headlines and
  // LinkedIn's own buttons would get in the way). Empty if there's none.
  function bodyText(el, exclude) {
    const parts = [];
    for (const b of el.querySelectorAll(CONFIG.bodySelector)) {
      if (excluded(b, el, exclude) || (b.parentElement && b.parentElement.closest(CONFIG.bodySelector) && el.contains(b.parentElement.closest(CONFIG.bodySelector)))) continue;
      parts.push(b.textContent);
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  }

  // LinkedIn offers "See translation" when the text isn't in the page's language.
  function offersTranslation(el) {
    for (const b of el.querySelectorAll('button, [role="button"]')) {
      if (!excluded(b, el, COMMENT) && CONFIG.translateLabel.test(b.textContent.trim())) return true;
    }
    return false;
  }

  // Author badges in the item's own header (not in its comments or text).
  // Badge icons and labels found are marked, for "hide the badges".
  function badgesOf(el) {
    const found = [];
    const skip = `${COMMENT},${CONFIG.bodySelector}`;
    for (const [id, b] of Object.entries(CONFIG.badges)) {
      let hit = false;
      for (const n of el.querySelectorAll(b.icons)) {
        if (excluded(n, el, skip) || n.querySelector('a, button, p') || n.textContent.trim().length > 30) continue;
        hit = true;
        n.dataset.lfBadge = id;
      }
      for (const n of el.querySelectorAll('span, a, div, li')) {
        if (n.children.length) continue;
        const t = n.textContent.trim();
        if (t && t.length < 30 && b.text.test(t) && !excluded(n, el, skip)) { hit = true; n.dataset.lfBadge = id; }
      }
      if (hit) found.push(id);
    }
    return found;
  }

  // Languages, from Chrome's own detector (offline, built into Chrome). It
  // answers asynchronously, so the item is judged again once it knows.
  const PENDING = Symbol('pending');
  const langCache = new Map(); // text hash -> 'en' | '' (unknown) | PENDING
  const langWaiting = new Map(); // text hash -> Set of elements to judge again
  function detectLanguage(text) {
    return new Promise((resolve) => {
      try {
        chrome.i18n.detectLanguage(text, (r) => {
          void chrome.runtime.lastError;
          const top = r && r.languages && r.languages[0];
          resolve(top && top.language !== 'und' && (r.isReliable || top.percentage >= 70) ? R.baseLang(top.language) : '');
        });
      } catch (e) { resolve(''); }
    });
  }
  function languageOf(el, text) {
    if (text.length < 25) return ''; // too short to tell
    const key = R.hash(text.slice(0, 800));
    const known = langCache.get(key);
    if (known !== undefined && known !== PENDING) return known;
    if (!langWaiting.has(key)) langWaiting.set(key, new Set());
    langWaiting.get(key).add(el);
    if (known === PENDING) return undefined;
    if (langCache.size > 5000) langCache.clear();
    langCache.set(key, PENDING);
    detectLanguage(text.slice(0, 2000)).then((lang) => {
      langCache.set(key, lang);
      for (const e of langWaiting.get(key) || []) { const st = state.get(e); if (st) st.version = -1; }
      langWaiting.delete(key);
      schedule();
    });
    return undefined;
  }

  // ---- AI images ----------------------------------------------------------------
  // The Content Credentials badge sits on top of the image. The image's box is
  // the closest wrapper around the badge that also holds a picture (not a
  // profile picture or logo).
  const NOT_MEDIA = `${CONFIG.avatarImage},${CONFIG.logoImage}`;
  function aiImageBoxes(root, stopAt) {
    const out = new Set();
    for (const m of root.querySelectorAll(CONFIG.aiImageMarker)) {
      for (let n = m.parentElement; n && n !== stopAt && n !== document.body; n = n.parentElement) {
        if (n.matches(POST) || n.matches(COMMENT)) break; // never the whole item
        const img = [...n.querySelectorAll('img, video')].find((i) => !m.contains(i) && !i.matches(NOT_MEDIA));
        if (img) { out.add(n); break; }
      }
    }
    return [...out];
  }
  const hasAiImage = (el) => aiImageBoxes(el, el).some((box) => !excluded(box, el, COMMENT));

  // "Hide the image": mark each box; CSS greys it out. A click shows it.
  function markAiImages() {
    if (!settings.enabled || settings.aiImages.mode !== 'image') return;
    for (const box of aiImageBoxes(document, null)) if (!box.dataset.lfAi) box.dataset.lfAi = 'hidden';
  }
  document.addEventListener('click', (e) => {
    const box = e.target.closest && e.target.closest('[data-lf-ai="hidden"]');
    if (!box || !document.documentElement.hasAttribute('data-lf-ai-images')) return;
    e.preventDefault();
    e.stopPropagation();
    box.dataset.lfAi = 'shown';
  }, true);

  // What the rules look at: text, authors, and (only when a rule needs them)
  // the written text, its language and the author's badges.
  function readItem(el, kind, exclude) {
    const item = { kind, text: ownText(el, exclude), profiles: profilesIn(el, exclude), mentions: mentionsIn(el, exclude) };
    if (needs.body || needs.lang) item.body = bodyText(el, exclude);
    if (needs.lang) {
      item.lang = languageOf(el, item.body || item.text);
      item.foreign = offersTranslation(el);
      item.uiLang = document.documentElement.lang || navigator.language;
    }
    if (needs.badges) item.badges = badgesOf(el);
    if (needs.ai) item.aiImage = hasAiImage(el);
    return item;
  }

  function judged(r, item) {
    return r ? { ruleId: r.id, label: R.describe(r), detail: R.describe(r, item), reason: reasonFor(r, item), text: item.text } : null;
  }

  // Cheap check for "this element now shows something else" (LinkedIn reuses
  // elements as you scroll). Our bars live in shadow roots, so they don't count.
  const fingerprint = (el) => `${el.textContent.length}:${el.getElementsByTagName('a').length}:${el.getElementsByTagName('img').length}`;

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

  // On someone's own profile or activity pages, their own rules don't apply:
  // you went there to see their stuff (the page shows a banner instead).
  const pageOwner = () => (/^\/(in|company|showcase|school)\//.test(location.pathname) ? R.profileKey(location.pathname) : null);
  let owner = null;
  let here = { version: -1, rules: [] };
  function rulesHere() {
    if (here.version !== version) here = { version, rules: owner ? compiled.filter((r) => !(r.type === 'profile' && r.key === owner)) : compiled };
    return here.rules;
  }

  // A card from LinkedIn itself, not a post: nobody wrote it (no author
  // link), and its picture is one of LinkedIn's promo images or every link
  // just goes back to the feed.
  function isOffer(el) {
    if (el.querySelector(CONFIG.authorLink)) return false;
    if (el.querySelector(CONFIG.offerImage)) return true;
    const links = [...el.querySelectorAll('a[href]')];
    return links.length > 0 && links.every((a) => { try { return new URL(a.href, location.href).pathname.replace(/\/$/, '') === '/feed'; } catch { return false; } });
  }

  function judgePost(el) {
    const p = settings.panels;
    if (p.promoted && hasLabel(el, CONFIG.promotedLabel, POST_EXCLUDE)) return { ruleId: 'panel:promoted', label: 'promoted post', title: 'Ad', reason: 'it’s an ad', text: ownText(el, POST_EXCLUDE) };
    if (p.offers && isOffer(el)) return { ruleId: 'panel:offers', label: 'LinkedIn offer', title: 'LinkedIn offer', reason: 'LinkedIn’s own offer', text: ownText(el, POST_EXCLUDE) };
    if (p.suggested && hasLabel(el, CONFIG.suggestedLabel, POST_EXCLUDE)) return { ruleId: 'panel:suggested', label: 'suggested post', title: 'Suggested post', reason: 'suggested by LinkedIn', text: ownText(el, POST_EXCLUDE) };
    const item = readItem(el, 'post', POST_EXCLUDE);
    return judged(R.evaluate(item, rulesHere()), item);
  }

  function judgeComment(el) {
    const item = readItem(el, 'comment', COMMENT_EXCLUDE);
    return judged(R.evaluate(item, rulesHere()), item);
  }

  // The short "why" in the collapsed line: mentions “crypto”, by Jane Doe.
  function reasonFor(rule, item) {
    if (rule.type === 'badge') return { premium: 'by a Premium member', creator: 'by a Creator', influencer: 'by an Influencer' }[rule.badge];
    if (rule.type === 'emoji') {
      const n = R.countEmoji(item.body != null ? item.body : item.text);
      return n === 1 ? 'has an emoji' : `has ${n} emojis`;
    }
    if (rule.type === 'aiImage') return 'has an AI-generated image';
    if (rule.type === 'language') return item.lang ? `in ${R.languageName(item.lang)}` : 'in another language';
    if (rule.type === 'profile') {
      const key = R.parseProfile(rule.value).key;
      const by = (rule.match || 'by') !== 'mentions' && (item.profiles || []).some((p) => p.key === key);
      const named = (by ? item.profiles : item.mentions || []).find((p) => p.key === key && p.name);
      const name = named ? named.name.split(/[•·\n|]/)[0].replace(/\s+/g, ' ').trim().slice(0, 40) : '';
      return `${by ? 'by' : 'mentions'} ${name || key.split('/')[1]}`;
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
    :host([data-gap]) .bar { margin-bottom: 0; }
    :host([data-in-card]) .bar.revealed { margin: 0; box-shadow: none; border-radius: 0; background: transparent; border-bottom: 1px solid var(--color-border-faint, rgba(140,140,140,.2)); }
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
  // Never past the feed itself. (Not [componentkey*="MAIN_FEED"]: on LinkedIn the
  // post's own card and its wrapper carry that key too, so it stopped us
  // right at the card and left its border round our line.)
  // Nor past the feed's own list item: LinkedIn's lazy list keeps track of
  // its items (and loads more) through them, and hiding one, or putting our
  // line between them, stopped the feed loading after a hidden post. The
  // card frame is made invisible instead (see shellFor).
  const STOP = 'main, aside, body, [data-testid="mainFeed"], [role="list"], [role="listitem"], [data-lazy-mount-id]';
  // A post's comments sometimes sit next to it in the card rather than inside
  // it. Hiding the post hides them too, so the card goes up to the post's
  // own box plus its comment section (never another post).
  const COMMENTS_AREA = `${COMMENT},${CONFIG.commentsAreaSelector}`;
  const ignorable = (c) => c.classList.contains('lf-bar') || c.tagName === 'STYLE' || c.tagName === 'SCRIPT';
  const isCommentsPart = (c) => !c.matches(POST) && !c.querySelector(POST) && (c.matches(COMMENTS_AREA) || !!c.querySelector(COMMENTS_AREA));
  const isEmpty = (c) => !c.textContent.trim() && !c.querySelector('img, video');

  function slotFor(el, kind) {
    let s = el;
    for (let i = 0; i < 8; i++) {
      const p = s.parentElement;
      if (!p || p.matches(STOP)) break;
      const others = [...p.children].filter((c) => c !== s && !ignorable(c));
      const ok = !others.length
        || (kind === 'post' && others.some(isCommentsPart) && others.every((c) => isCommentsPart(c) || isEmpty(c)));
      if (!ok) break;
      s = p;
    }
    if (kind === 'post') {
      // If the post still sits inside a card that LinkedIn draws around it
      // (with its reactions and comments under it), hide the whole card:
      // otherwise the card's outline shows around our line, and its comments
      // stay. The card is found by how it looks, not by class names.
      for (let a = s.parentElement, i = 0; a && i < 6 && !a.matches(STOP); a = a.parentElement, i++) {
        if (holdsOtherPost(a, el)) break;
        if (drawsCard(a)) { s = a; break; }
      }
      for (let p = s.parentElement; p && !p.matches(STOP) && [...p.children].every((c) => c === s || ignorable(c)); p = p.parentElement) s = p;
    }
    return liftSlot(s, el);
  }

  // Last, by what's on screen: while everything else in the parent shows
  // nothing (empty frames, spacers, a divider, things already hidden), the
  // parent goes too. However LinkedIn draws its card (a border, a shadow, a
  // pseudo-element, padding around an empty footer), once our item is the
  // only thing in it, the whole card is replaced by our line instead of
  // leaving an empty outline under it.
  function liftSlot(s, el) {
    for (let i = 0; i < 8; i++) {
      const p = s.parentElement;
      if (!p || p.matches(STOP) || holdsOtherItem(p, el, s)) break;
      if (![...p.children].every((c) => c === s || ignorable(c) || showsNothing(c))) break;
      s = p;
    }
    return s;
  }
  const ITEM = `${POST},${COMMENT}`;
  // Another post or comment in `a`. Only one with words counts: LinkedIn keeps
  // empty, hidden matches next to the post (its comment tools hold one), and
  // those mustn't stop us from hiding the card. If one fills in later, the
  // bar sweep notices and places the line again.
  const realItem = (x) => !!x.textContent.trim();
  const holdsOtherItem = (a, el, s = el) => [...a.querySelectorAll(ITEM)].some((x) => !s.contains(x) && !x.contains(el) && realItem(x));
  function showsNothing(c) {
    if (c.dataset.lfState || c.querySelector('[data-lf-state], [data-lf-kind]')) return false; // another hidden item: not ours to merge
    if ('lfGhost' in c.dataset) return true;
    const cs = getComputedStyle(c);
    if (cs.display === 'none' || cs.visibility === 'hidden') return true;
    if (c.textContent.trim() || c.querySelector('img, video, iframe, canvas, svg, button, a, input, textarea, select')) return false;
    return c.getBoundingClientRect().height < 24;
  }

  const holdsOtherPost = (a, el) => [...a.querySelectorAll(POST)].some((x) => x !== el && !el.contains(x) && !x.contains(el) && realItem(x));
  function drawsCard(a) {
    const cs = getComputedStyle(a);
    if (cs.display === 'contents' || cs.display === 'none') return false;
    const edge = cs.boxShadow !== 'none' || parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderBottomWidth) > 0;
    const filled = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent' && parseFloat(cs.borderTopLeftRadius) > 0;
    return edge || filled;
  }


  const bars = new WeakMap(); // item -> { bar, slot }

  function clearItem(el) {
    const b = bars.get(el);
    if (b) {
      b.bar.remove();
      delete b.slot.dataset.lfState;
      setShell(b, null);
      bars.delete(el);
    }
    delete el.dataset.lfState;
    delete el.dataset.lfKind;
  }

  function apply(el, st) {
    if (!st.hit || !settings.enabled) { clearItem(el); return; }
    el.dataset.lfKind = st.kind;
    let b = bars.get(el);
    let slot = slotFor(el, st.kind); // again each time: comments can load after the post
    // Keep a box found by measuring (below) while it still holds just this item.
    if (b && b.lifted && b.lifted.isConnected && b.lifted.contains(slot) && !holdsOtherItem(b.lifted, el, slot)) slot = b.lifted;
    if (b && b.slot !== slot) { delete b.slot.dataset.lfState; b.bar.remove(); setShell(b, null); b = null; }
    if (!b) { b = { bar: makeBar(el, st.kind), slot }; bars.set(el, b); }
    if (settings.mode === 'remove') {
      b.bar.remove();
      slot.dataset.lfState = 'removed';
      absorb(el, b, 'removed');
      setShell(b, shellFor(b, slot), 'empty');
      return;
    }
    const bar = b.bar;
    bar.lfTarget = slot;
    bar.lfItem = el;
    if (slot.previousSibling !== bar) slot.before(bar);
    const sr = bar.shadowRoot;
    // "Post hidden · mentions “crypto”", "Comment hidden · by Jane Doe",
    // "Puzzle games hidden". Once shown: "Showing hidden post · …".
    const text = sr.querySelector('.text');
    text.textContent = '';
    const strong = document.createElement('b');
    // LinkedIn's own things say just what they are: "Ad hidden".
    if (st.kind === 'panel' || st.hit.title) {
      const t = st.hit.title;
      strong.textContent = st.revealed ? `Showing ${/^LinkedIn/.test(t) ? t : t[0].toLowerCase() + t.slice(1)}` : `${t} hidden`;
      text.append(strong);
    } else {
      const noun = st.kind === 'comment' ? 'comment' : 'post';
      strong.textContent = st.revealed ? `Showing hidden ${noun}` : `${noun[0].toUpperCase()}${noun.slice(1)} hidden`;
      text.append(strong, ` · ${st.hit.reason || st.hit.label}`);
    }
    bar.title = `Hidden by ${CONFIG.name}: ${st.hit.detail || st.hit.label}`;
    sr.querySelector('.show').textContent = st.revealed ? 'Hide again' : 'Show';
    sr.querySelector('.bar').classList.toggle('revealed', !!st.revealed && st.kind !== 'comment');
    slot.dataset.lfState = st.revealed ? 'revealed' : 'collapsed';
    if (!st.revealed) absorb(el, b, 'collapsed');
    setShell(b, st.revealed ? null : shellFor(b, b.bar), '');
    fitGap(b.bar, !!b.shell);
    // Shown again inside LinkedIn's card: our line becomes the card's header.
    const inCard = !!st.revealed && cardAround(b.bar);
    if (inCard !== b.bar.hasAttribute('data-in-card')) b.bar.toggleAttribute('data-in-card', inCard);
  }

  // The card LinkedIn draws round the item, when it now shows nothing but our
  // line (or nothing at all): its frame is made invisible, so our line is the
  // only card there, without hiding the card itself.
  // Decided by what's in the card, not by its height: LinkedIn lays out
  // cards lazily, so a card far down the page can still report a made-up
  // height when we first see it.
  function shellFor(b, from) {
    for (let a = from.parentElement; a && !a.matches('main, aside, body, [data-testid="mainFeed"], [role="list"]'); a = a.parentElement) {
      if (drawsCard(a)) return onlyOurs(a, b) ? a : null;
      if (a.matches(STOP)) return null;
    }
    return null;
  }
  // Everything in `card` beside our line and the hidden item shows nothing.
  function onlyOurs(card, b) {
    if (!card.contains(b.slot)) return false;
    for (let n = b.slot; n !== card; n = n.parentElement) {
      for (const c of n.parentElement.children) if (c !== n && c !== b.bar && !quiet(c)) return false;
    }
    return true;
  }
  const quiet = (c) => ignorable(c) || 'lfGhost' in c.dataset || getComputedStyle(c).display === 'none'
    || (!c.textContent.trim() && !c.querySelector('img, video, iframe, canvas, svg, button, input, textarea, select'));
  function cardAround(bar) {
    for (let a = bar.parentElement; a && !a.matches('main, aside, body, [data-testid="mainFeed"], [role="list"]'); a = a.parentElement) {
      if (drawsCard(a)) return true;
      if (a.matches(STOP)) return false;
    }
    return false;
  }
  function setShell(b, card, kind = '') {
    if (b.shell && b.shell !== card) delete b.shell.dataset.lfShell;
    b.shell = card || null;
    if (card && card.dataset.lfShell !== kind) card.dataset.lfShell = kind;
  }

  // Our line keeps 8px under it, like a card. But where it sits right in
  // LinkedIn's feed list, the list spaces its items with a flex or grid gap,
  // and the 8px would come on top of that: a bigger hole under the line.
  function fitGap(bar, inShell = false) {
    if (inShell || (bar.parentElement && bar.parentElement.closest('[data-lf-shell]'))) { if (!bar.hasAttribute('data-gap')) bar.toggleAttribute('data-gap', true); return; }
    let p = bar.parentElement;
    while (p && getComputedStyle(p).display === 'contents') p = p.parentElement;
    const cs = p && getComputedStyle(p);
    const gap = !!cs && /flex|grid/.test(cs.display) && parseFloat(cs.rowGap) > 0;
    if (gap !== bar.hasAttribute('data-gap')) bar.toggleAttribute('data-gap', gap);
  }

  // Measured on the page, once the item is hidden: while the box around it
  // is no taller than our line (plus a few pixels of padding or a divider),
  // it shows nothing but our line, so it's hidden too and the line goes in
  // front of it. On LinkedIn the post's wrapper draws a 1px bottom border
  // and holds a few empty, zero-height parts next to the post; without this
  // that border stayed as a second line under ours.
  const SLACK = 16;
  function absorb(el, b, state) {
    for (let i = 0; i < 6; i++) {
      const p = b.slot.parentElement;
      if (!p || p.matches(STOP) || holdsOtherItem(p, el, b.slot)) return;
      const inside = b.bar.isConnected && b.bar.parentElement === p ? b.bar.getBoundingClientRect().height : 0;
      if (p.getBoundingClientRect().height - inside > SLACK) return;
      delete b.slot.dataset.lfState;
      b.slot = b.lifted = p;
      p.dataset.lfState = state;
      if (state !== 'removed') { p.before(b.bar); b.bar.lfTarget = p; }
    }
  }

  // Bars whose item LinkedIn removed or moved.
  function sweepBars() {
    for (const bar of document.querySelectorAll('.lf-bar')) {
      const t = bar.lfTarget;
      if (!t || !t.isConnected) bar.remove();
      else if (bar.lfItem && holdsOtherItem(t, bar.lfItem)) { const st = state.get(bar.lfItem); if (st) apply(bar.lfItem, st); } // something new loaded into it
      else if (t.dataset.lfState === 'collapsed') {
        // The card may have filled in or been laid out since: check its frame again.
        const b = bars.get(bar.lfItem);
        if (b && !b.shell) { setShell(b, shellFor(b, bar), ''); fitGap(bar, !!b.shell); }
      }
      else if (bar.nextSibling !== t && t.dataset.lfState && t.dataset.lfState !== 'removed') { t.before(bar); fitGap(bar); }
    }
    sweepGhosts();
  }

  // LinkedIn sometimes leaves an empty frame right after an item (ads have
  // one). Once the item is hidden, that frame shows as a stray second line
  // under the collapsed bar, so it's hidden too, for as long as it's empty
  // and the item before it is hidden.
  const isHidden = (n) => !!n && (n.dataset.lfState === 'collapsed' || n.dataset.lfState === 'removed');
  function isGhost(n) {
    if (n.classList.contains('lf-bar') || n.dataset.lfState || n.textContent.trim()) return false;
    if (n.querySelector('img, video, iframe, canvas, svg, button, a, input')) return false;
    const r = n.getBoundingClientRect();
    return getComputedStyle(n).display === 'contents' || r.height < 24;
  }
  function sweepGhosts() {
    for (const g of document.querySelectorAll('[data-lf-ghost]')) {
      if (!isHidden(g.previousElementSibling) || !isGhost(g)) delete g.dataset.lfGhost;
    }
    for (const t of document.querySelectorAll('[data-lf-state="collapsed"], [data-lf-state="removed"]')) {
      const n = t.nextElementSibling;
      if (n && !('lfGhost' in n.dataset) && isGhost(n)) n.dataset.lfGhost = '';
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
    const o = pageOwner();
    if (o !== owner) { owner = o; version += 1; } // moved to another page: judge again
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
    markAiImages();
    sweepBars();
    const n = count();
    const kinds = countKinds();
    for (const fn of countListeners) fn(n, kinds);
  }

  // How many items on this page are hidden right now.
  function count() {
    return document.querySelectorAll('[data-lf-kind]').length;
  }
  // The same, by kind: { post, comment, panel }.
  function countKinds() {
    const k = { post: 0, comment: 0, panel: 0 };
    for (const el of document.querySelectorAll('[data-lf-kind]')) k[el.dataset.lfKind] = (k[el.dataset.lfKind] || 0) + 1;
    return k;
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
    if (settings.enabled && settings.badges && settings.badges.icons) document.documentElement.dataset.lfBadges = '';
    else delete document.documentElement.dataset.lfBadges;
    if (settings.enabled && settings.aiImages && settings.aiImages.mode === 'image') document.documentElement.dataset.lfAiImages = '';
    else delete document.documentElement.dataset.lfAiImages;
  }

  function update(next) {
    settings = next;
    compiled = R.compile(settings);
    const b = settings.badges || {};
    needs = {
      body: compiled.some((r) => r.type === 'emoji'),
      lang: compiled.some((r) => r.type === 'language'),
      badges: !!(b.premium || b.creator || b.influencer || b.icons),
      ai: compiled.some((r) => r.type === 'aiImage'),
    };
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

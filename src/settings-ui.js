// The settings panel. The same code draws it inside LinkedIn (as a dialog,
// in a shadow root so LinkedIn's CSS can't reach it) and on the extension's
// options page.
(function (root) {
  const { CONFIG, rules: R, stats: S, store, pictures: P } = root.LF;

  // Tiny DOM builder. User text only ever goes in through text nodes.
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v; // only ever our own constant markup
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : String(kid));
    return el;
  }

  const FONT = '-apple-system, system-ui, "Segoe UI", Roboto, "Helvetica Neue", sans-serif';
  const BLUE = '#0a66c2';
  const GREEN = '#01754f';
  const PINK = '#fd2ec0';
  const CHEVRON = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="M4 6l4 4 4-4" fill="none" stroke="#666" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>')}")`;

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .panel { font: 14px/1.45 ${FONT}; color: rgba(0,0,0,.9); background: #fff; }
    .panel.dialog { display: flex; flex-direction: column; max-height: calc(100vh - 96px); }
    .panel.dialog .body { overflow: auto; overscroll-behavior: contain; }

    header { display: flex; align-items: center; gap: 12px; padding: 14px 16px 14px 24px; border-bottom: 1px solid rgba(0,0,0,.08); }
    header img { width: 36px; height: 36px; border-radius: 8px; }
    header .title { flex: 1; min-width: 0; }
    header h1 { font-size: 20px; line-height: 1.2; font-weight: 600; margin: 0; }
    header .status { font-size: 12px; color: rgba(0,0,0,.6); }
    header .status b { color: ${GREEN}; font-weight: 600; }
    header .status b.off { color: #b24d00; }
    .close { all: unset; cursor: pointer; width: 40px; height: 40px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; color: rgba(0,0,0,.6); }
    .close:hover { background: rgba(0,0,0,.08); color: rgba(0,0,0,.9); }

    .body { padding: 0 24px 8px; }
    .body.paused > section:not(.keep) { opacity: .45; }
    section { padding: 20px 0; border-bottom: 1px solid rgba(0,0,0,.08); }
    section:last-child { border-bottom: 0; }
    h2 { font-size: 16px; font-weight: 600; margin: 0 0 2px; }
    .hint { font-size: 13px; color: rgba(0,0,0,.6); margin: 0 0 12px; }
    code { font: 12px/1.3 ui-monospace, Menlo, Consolas, monospace; background: rgba(0,0,0,.05); padding: 2px 5px; border-radius: 4px; color: rgba(0,0,0,.85); }

    /* Switch, like LinkedIn's own toggles. */
    .switch { position: relative; display: inline-flex; flex: none; cursor: pointer; }
    .switch input { position: absolute; opacity: 0; width: 100%; height: 100%; margin: 0; cursor: pointer; }
    .switch .track { width: 40px; height: 24px; border-radius: 12px; background: rgba(0,0,0,.25); transition: background .15s; position: relative; }
    .switch .track::after { content: ""; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.3); transition: transform .15s; }
    .switch input:checked + .track { background: ${GREEN}; }
    .switch input:checked + .track::after { transform: translateX(16px); }
    .switch input:focus-visible + .track { outline: 2px solid ${BLUE}; outline-offset: 2px; }
    .switch.small .track { width: 32px; height: 18px; border-radius: 9px; }
    .switch.small .track::after { top: 2px; left: 2px; width: 14px; height: 14px; }
    .switch.small input:checked + .track::after { transform: translateX(14px); }

    /* Segmented control. */
    .seg { display: flex; padding: 3px; border-radius: 22px; background: rgba(0,0,0,.06); gap: 2px; }
    .seg button { all: unset; flex: 1; cursor: pointer; text-align: center; padding: 8px 12px; border-radius: 19px; font-weight: 600; color: rgba(0,0,0,.6); transition: background .15s, color .15s; }
    .seg button:hover { color: rgba(0,0,0,.9); }
    .seg button[aria-pressed="true"] { background: #fff; color: ${BLUE}; box-shadow: 0 1px 3px rgba(0,0,0,.15); }
    .seg button:focus-visible { outline: 2px solid ${BLUE}; }
    .mode-preview { display: flex; gap: 16px; align-items: center; margin-top: 12px; }
    .mode-preview .pic { width: 160px; flex: none; border-radius: 8px; overflow: hidden; box-shadow: 0 0 0 1px rgba(0,0,0,.08); }
    .mode-preview .pic svg { display: block; width: 100%; height: auto; }
    .mode-preview p { margin: 0; font-size: 13px; color: rgba(0,0,0,.7); }

    /* Add row. */
    .add { display: flex; gap: 8px; margin: 4px 0 6px; }
    input[type=text], textarea { font: inherit; min-width: 0; border: 1px solid rgba(0,0,0,.6); border-radius: 4px; padding: 0 12px; background: #fff; color: inherit; }
    input[type=text] { flex: 1; height: 36px; }
    textarea { width: 100%; padding: 8px 12px; resize: vertical; min-height: 56px; }
    input[type=text]:focus, textarea:focus, select:focus { outline: none; border-color: ${BLUE}; box-shadow: 0 0 0 1px ${BLUE}; }
    select {
      -webkit-appearance: none; appearance: none; height: 36px; font: inherit; font-size: 13px; color: rgba(0,0,0,.75);
      border: 1px solid rgba(0,0,0,.3); border-radius: 4px; padding: 0 32px 0 12px; background: #fff ${CHEVRON} no-repeat right 10px center / 14px; cursor: pointer;
    }
    .btn { all: unset; cursor: pointer; height: 32px; padding: 0 16px; border-radius: 16px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; white-space: nowrap; }
    .btn.primary { background: ${BLUE}; color: #fff; }
    .btn.primary:hover { background: #004182; }
    .btn.secondary { color: ${BLUE}; box-shadow: inset 0 0 0 1px ${BLUE}; }
    .btn.secondary:hover { background: rgba(10,102,194,.1); box-shadow: inset 0 0 0 2px #004182; color: #004182; }
    .btn.danger { color: #cc1016; }
    .btn.danger:hover { background: rgba(204,16,22,.08); }
    .btn:focus-visible, .close:focus-visible, .x:focus-visible { outline: 2px solid ${BLUE}; outline-offset: 1px; }
    .add .btn { height: 36px; border-radius: 18px; }
    .msg { font-size: 12px; margin: 0 0 8px; color: rgba(0,0,0,.6); }
    .msg.err { color: #cc1016; }
    .msg.ok { color: ${GREEN}; }
    .preview { min-height: 16px; }

    /* Rule lists. */
    ul { list-style: none; margin: 0; padding: 0; }
    .rules { border: 1px solid rgba(0,0,0,.08); border-radius: 8px; overflow: hidden; }
    li.rule { display: flex; align-items: center; gap: 10px; padding: 8px 8px 8px 12px; }
    li.rule + li.rule { border-top: 1px solid rgba(0,0,0,.06); }
    li.rule:hover { background: rgba(0,0,0,.025); }
    li.rule .v { flex: 1; min-width: 0; overflow-wrap: anywhere; }
    li.rule .v code { font-size: 13px; background: none; padding: 0; }
    li.rule.off .v { color: rgba(0,0,0,.4); text-decoration: line-through; }
    li.rule .bad { color: #cc1016; font-size: 12px; display: block; }
    li.rule .who { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 50%; background: #e8f0f9; color: ${BLUE}; flex: none; }
    li.rule .who.page { border-radius: 6px; background: #fdeee0; color: #b24d00; }
    li.rule .kind { display: block; font-size: 12px; color: rgba(0,0,0,.55); }
    .chip { font-size: 12px; color: rgba(0,0,0,.6); background: rgba(0,0,0,.06); border-radius: 10px; padding: 1px 8px; white-space: nowrap; }
    .n { font-size: 12px; color: rgba(0,0,0,.55); font-variant-numeric: tabular-nums; white-space: nowrap; }
    .x { all: unset; cursor: pointer; width: 28px; height: 28px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; color: rgba(0,0,0,.5); flex: none; }
    .x:hover { background: rgba(0,0,0,.08); color: rgba(0,0,0,.9); }
    .empty { font-size: 13px; color: rgba(0,0,0,.5); padding: 12px; text-align: center; border: 1px dashed rgba(0,0,0,.15); border-radius: 8px; margin: 0; }

    /* "How rules work". */
    details.how { margin-top: 12px; border-radius: 8px; background: #f8fafd; box-shadow: inset 0 0 0 1px #dde7f3; }
    details.how > summary { cursor: pointer; list-style: none; padding: 10px 14px; font-weight: 600; color: ${BLUE}; display: flex; align-items: center; gap: 8px; }
    details.how > summary::-webkit-details-marker { display: none; }
    details.how > summary::before { content: "›"; display: inline-block; font-size: 18px; line-height: 1; transition: transform .15s; }
    details.how[open] > summary::before { transform: rotate(90deg); }
    .how-body { padding: 0 14px 14px; }
    .how-body > p { margin: 0 0 12px; font-size: 13px; color: rgba(0,0,0,.75); }
    .ex { background: #fff; border-radius: 8px; box-shadow: 0 0 0 1px rgba(0,0,0,.08); padding: 10px 12px; margin-bottom: 8px; }
    .ex-head { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
    .ex-head code { font-size: 13px; background: #e8f0f9; color: #004182; font-weight: 600; }
    .ex-head span { font-size: 13px; color: rgba(0,0,0,.7); }
    .samples { display: grid; gap: 6px; }
    .sample { display: flex; align-items: center; gap: 8px; font-size: 13px; padding: 6px 8px; border-radius: 6px; background: rgba(0,0,0,.03); }
    .sample .txt { flex: 1; min-width: 0; }
    .sample.hidden .txt { color: rgba(0,0,0,.45); text-decoration: line-through; text-decoration-color: rgba(0,0,0,.3); }
    .verdict { flex: none; font-size: 11px; font-weight: 700; letter-spacing: .02em; text-transform: uppercase; border-radius: 10px; padding: 2px 8px; }
    .verdict.hide { background: #ffe3f6; color: #b0007f; }
    .verdict.show { background: #e3f3eb; color: ${GREEN}; }
    .try { background: #fff; border-radius: 8px; box-shadow: 0 0 0 1px rgba(0,0,0,.08); padding: 12px; }
    .try h3 { font-size: 14px; margin: 0 0 8px; }
    .try .add { margin: 0 0 8px; }
    .try .out { margin-top: 8px; display: flex; align-items: center; gap: 8px; font-size: 13px; color: rgba(0,0,0,.7); }

    /* People: how to get an address. */
    .steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 0 0 12px; }
    .step { display: flex; gap: 8px; align-items: flex-start; font-size: 12px; color: rgba(0,0,0,.7); background: rgba(0,0,0,.03); border-radius: 8px; padding: 8px 10px; }
    .step b { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 20px; height: 20px; border-radius: 50%; background: ${BLUE}; color: #fff; font-size: 12px; }

    /* Option cards with a picture. */
    .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 12px; }
    .opt { position: relative; display: flex; flex-direction: column; border-radius: 10px; overflow: hidden; box-shadow: 0 0 0 1px rgba(0,0,0,.1); cursor: pointer; background: #fff; transition: box-shadow .15s; }
    .opt:hover { box-shadow: 0 0 0 1px rgba(0,0,0,.25), 0 2px 6px rgba(0,0,0,.08); }
    .opt.on { box-shadow: 0 0 0 2px ${GREEN}; }
    .opt .pic { position: relative; }
    .opt .pic svg { display: block; width: 100%; height: auto; transition: opacity .2s, filter .2s; }
    .opt.on .pic svg { opacity: .35; filter: grayscale(1); }
    .opt .tag { position: absolute; top: 8px; left: 8px; display: none; align-items: center; gap: 4px; font-size: 11px; font-weight: 700; color: #fff; background: ${PINK}; border-radius: 10px; padding: 2px 8px; text-transform: uppercase; letter-spacing: .02em; }
    .opt.on .tag { display: inline-flex; }
    .opt .meta { display: flex; align-items: flex-start; gap: 8px; padding: 10px 12px 12px; }
    .opt .meta div { flex: 1; min-width: 0; }
    .opt .meta b { display: block; font-weight: 600; font-size: 14px; }
    .opt .meta span { display: block; font-size: 12px; color: rgba(0,0,0,.6); }

    /* Stats. */
    .stats-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 12px 0; }
    .tile { border-radius: 10px; padding: 12px; background: linear-gradient(135deg, #f3f6fb, #eaf1f9); }
    .tile:first-child { background: linear-gradient(135deg, #fff0fa, #ffe3f6); }
    .tile b { display: block; font-size: 26px; line-height: 1.1; font-weight: 700; font-variant-numeric: tabular-nums; }
    .tile span { font-size: 12px; color: rgba(0,0,0,.6); }
    .chart { display: flex; align-items: flex-end; gap: 4px; height: 72px; margin: 4px 0; border-bottom: 1px solid rgba(0,0,0,.1); }
    .chart div { flex: 1; background: linear-gradient(${BLUE}, #378fe9); border-radius: 3px 3px 0 0; min-height: 2px; }
    .chart div.zero { background: rgba(0,0,0,.08); }
    .chart div.today { background: linear-gradient(${PINK}, #ff7ad9); }
    .axis { display: flex; justify-content: space-between; font-size: 11px; color: rgba(0,0,0,.5); }
    .kinds { display: flex; gap: 16px; margin: 12px 0 4px; font-size: 13px; color: rgba(0,0,0,.7); }
    .kinds b { font-variant-numeric: tabular-nums; }
    .top { margin-top: 12px; font-size: 13px; }
    .top li { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; padding: 4px 0; }
    .top .meter { grid-column: 1 / -1; height: 4px; border-radius: 2px; background: rgba(0,0,0,.06); overflow: hidden; }
    .top .meter i { display: block; height: 100%; background: ${BLUE}; border-radius: 2px; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }

    footer { font-size: 12px; color: rgba(0,0,0,.6); padding: 12px 24px 16px; border-top: 1px solid rgba(0,0,0,.08); }
    footer a { color: ${BLUE}; font-weight: 600; text-decoration: none; }
    footer a:hover { text-decoration: underline; }
  `;

  const SCOPES = [['all', 'Posts and comments'], ['posts', 'Posts only'], ['comments', 'Comments only']];
  const scopeLabel = (s) => (SCOPES.find(([k]) => k === s) || SCOPES[0])[1];

  const PANEL_OPTIONS = [
    ['games', 'Puzzle games', 'The games box in the right column.'],
    ['railAds', 'Ad boxes', 'Ads in the right column.'],
    ['promoted', 'Promoted posts', 'Ads in the feed, marked “Promoted”.'],
    ['suggested', 'Suggested posts', 'Posts from outside your network.'],
    ['follow', 'Add to your feed', 'Who-to-follow suggestions.'],
    ['news', 'LinkedIn News', 'The news box in the right column.'],
  ];

  // Worked examples. Each sample's verdict is computed with the real rule
  // engine when the panel is drawn, so the examples can't lie.
  const EXAMPLES = [
    { rule: 'crypto', says: 'the word crypto, with or without a #. Not longer words that contain it.',
      samples: ['Is crypto dead?', 'Top 5 #Crypto tips', 'Cryptography 101 for engineers'] },
    { rule: '"open to work"', says: 'this exact phrase, words in this order.',
      samples: ['I’m open to work!', 'Our office is open, come to work with us'] },
    { rule: 'crypto*', says: 'any word that starts with crypto.',
      samples: ['Cryptocurrency explained', 'Cryptography 101 for engineers', 'I love tea'] },
    { rule: 'ai + hiring', says: 'both words, anywhere in the text. + means “and”.',
      samples: ['We’re hiring AI engineers', 'We’re hiring designers', 'AI will replace us all'] },
    { rule: 'ai|ml + hiring', says: 'ai or ml, and hiring. | means “or”.',
      samples: ['Hiring ML researchers', 'Hiring AI folks', 'ML is overrated'] },
    { rule: 'hiring + -remote', says: 'hiring, but not if it also says remote. - means “not”.',
      samples: ['Hiring in Milan, on site', 'Hiring, fully remote'] },
  ];

  function download(name, data) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = h('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function toggle(checked, onchange, label, small) {
    return h('label', { class: `switch${small ? ' small' : ''}`, title: label, onclick: (e) => e.stopPropagation() },
      h('input', { type: 'checkbox', role: 'switch', checked, 'aria-label': label, onchange: (e) => onchange(e.target.checked) }),
      h('span', { class: 'track' }));
  }

  const ICON_PERSON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4.5-7 8-7s7 2 8 7z"/></svg>';
  const ICON_PAGE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M4 21V7h9v4h7v10zM7 10v2h3v-2zm0 4v2h3v-2zm6 0v2h3v-2z"/></svg>';
  const pageKind = (key) => ({ in: 'Person', company: 'Company page', showcase: 'Showcase page', school: 'School page' })[key.split('/')[0]] || 'Page';
  const slug = (key) => key.split('/').slice(1).join('/');

  // Draws the panel into `mount` (an element or shadow root).
  // opts.onClose: shows a close button that calls it.
  function render(mount, opts = {}) {
    let settings = null;
    let stats = null;
    let message = null;
    let howOpen = null; // keeps the "how rules work" box open or shut across redraws
    const panel = h('div', { class: `panel${opts.onClose ? ' dialog' : ''}` });
    mount.append(h('style', {}, CSS), panel);

    const save = (fn) => {
      fn(settings);
      draw();
      store.save(settings).catch((e) => { message = { err: true, text: `Couldn't save: ${e.message}` }; draw(); });
    };

    function ruleList(listKey, kind) {
      const list = settings[listKey];
      const statRules = (stats && stats.rules) || {};
      if (!list.length) return h('p', { class: 'empty' }, kind === 'keyword' ? 'No keywords yet. Add one above.' : 'No people or pages yet. Paste an address above.');
      return h('ul', { class: 'rules' }, list.map((r) => {
        const parsed = kind === 'keyword' ? R.parseKeyword(r.value) : R.parseProfile(r.value);
        const n = statRules[r.id] ? statRules[r.id].n : 0;
        const isPage = parsed.key && !parsed.key.startsWith('in/');
        const label = kind === 'profile' && parsed.key
          ? [h('span', {}, slug(parsed.key)), h('span', { class: 'kind' }, pageKind(parsed.key))]
          : [h('code', {}, r.value)];
        return h('li', { class: `rule${r.enabled === false ? ' off' : ''}` },
          kind === 'profile' ? h('span', { class: `who${isPage ? ' page' : ''}`, html: isPage ? ICON_PAGE : ICON_PERSON }) : null,
          h('span', { class: 'v', title: r.value }, label, parsed.ok ? null : h('span', { class: 'bad' }, parsed.error)),
          h('span', { class: 'chip' }, scopeLabel(r.scope)),
          settings.trackStats ? h('span', { class: 'n', title: 'Items hidden by this rule' }, `${n} hidden`) : null,
          toggle(r.enabled !== false, (on) => save((s) => { s[listKey].find((x) => x.id === r.id).enabled = on; }), `Turn ${r.value} on or off`, true),
          h('button', {
            class: 'x', type: 'button', title: 'Remove', 'aria-label': `Remove ${r.value}`,
            onclick: () => save((s) => { s[listKey] = s[listKey].filter((x) => x.id !== r.id); }),
          }, '✕'),
        );
      }));
    }

    function adder(listKey, kind, placeholder) {
      const input = h('input', { type: 'text', placeholder, 'aria-label': placeholder, spellcheck: 'false' });
      const scope = h('select', { 'aria-label': 'Where' }, SCOPES.map(([k, l]) => h('option', { value: k }, l)));
      const note = h('div', { class: 'msg preview' });
      // Live check while typing: what it will hide, or what's wrong.
      const check = (strict) => {
        const value = input.value.trim();
        note.className = 'msg preview';
        note.textContent = '';
        if (!value) return null;
        const parsed = kind === 'keyword' ? R.parseKeyword(value) : R.parseProfile(value);
        if (!parsed.ok) {
          // Don't shout while someone is still typing an address.
          if (strict || kind === 'keyword') { note.classList.add('err'); note.textContent = parsed.error; }
          return null;
        }
        if (parsed.key) { note.classList.add('ok'); note.textContent = `✓ ${pageKind(parsed.key)}: ${slug(parsed.key)}`; }
        return parsed;
      };
      const add = () => {
        if (!input.value.trim()) { input.focus(); return; }
        if (!check(true)) return;
        const value = input.value.trim();
        save((s) => { s[listKey] = [...s[listKey], { id: store.newId(), value, scope: scope.value, enabled: true }]; });
      };
      input.addEventListener('input', () => check(false));
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
      return [h('div', { class: 'add' }, input, scope, h('button', { class: 'btn primary', type: 'button', onclick: add }, 'Add')), note];
    }

    function howRulesWork() {
      const verdict = (hide) => h('span', { class: `verdict ${hide ? 'hide' : 'show'}` }, hide ? 'Hidden' : 'Shown');
      const ruleIn = h('input', { type: 'text', value: 'ai + hiring', 'aria-label': 'Rule to try', spellcheck: 'false' });
      const textIn = h('textarea', { 'aria-label': 'Text of a post to try it on' }, 'Exciting news: we’re hiring AI engineers in Milan! #AI #hiring');
      const out = h('div', { class: 'out' });
      const run = () => {
        const p = R.parseKeyword(ruleIn.value);
        const hide = p.ok && p.test(textIn.value);
        out.replaceChildren(...(p.ok
          ? [verdict(hide), hide ? 'This post would be hidden.' : 'This post would stay.']
          : [h('span', { class: 'msg err', style: 'margin:0' }, p.error)]));
      };
      ruleIn.addEventListener('input', run);
      textIn.addEventListener('input', run);
      run();
      const d = h('details', { class: 'how', open: howOpen == null ? settings.keywords.length === 0 : howOpen },
        h('summary', {}, 'How keyword rules work, with examples'),
        h('div', { class: 'how-body' },
          h('p', {}, 'A rule is a word, or a few words combined. Each rule works on its own: a post or comment is hidden as soon as any one of your rules matches it. ',
            'Upper or lower case, accents and 𝗳𝗮𝗻𝗰𝘆 𝗹𝗲𝘁𝘁𝗲𝗿𝘀 make no difference. ',
            'A post is checked as a whole (author line, text, link preview, the post it reshares) but without its comments: each comment is checked on its own.'),
          EXAMPLES.map((ex) => {
            const p = R.parseKeyword(ex.rule);
            return h('div', { class: 'ex' },
              h('div', { class: 'ex-head' }, h('code', {}, ex.rule), h('span', {}, 'hides ', ex.says)),
              h('div', { class: 'samples' }, ex.samples.map((t) => {
                const hide = p.test(t);
                return h('div', { class: `sample${hide ? ' hidden' : ''}` }, h('span', { class: 'txt' }, t), verdict(hide));
              })));
          }),
          h('p', { style: 'margin:12px 0' }, 'Need something else? A ', h('code', {}, '/regular expression/'), ' works too.'),
          h('div', { class: 'try' }, h('h3', {}, 'Try a rule'), h('div', { class: 'add' }, ruleIn), textIn, out)));
      d.addEventListener('toggle', () => { howOpen = d.open; });
      return d;
    }

    function optionCard(title, sub, pic, checked, onchange) {
      return h('label', { class: `opt${checked ? ' on' : ''}` },
        h('div', { class: 'pic' }, h('span', { html: pic }), h('span', { class: 'tag' }, 'Hidden')),
        h('div', { class: 'meta' },
          h('div', {}, h('b', {}, title), h('span', {}, sub)),
          h('span', { class: 'switch small' },
            h('input', { type: 'checkbox', role: 'switch', checked, 'aria-label': title, onchange: (e) => onchange(e.target.checked) }),
            h('span', { class: 'track' }))));
    }

    function statsSection() {
      const sum = S.summarize(stats);
      const max = Math.max(1, ...sum.series.map((d) => d.n));
      const day = (d) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      const topMax = Math.max(1, ...sum.topRules.map((r) => r.n));
      return h('section', { class: 'keep stats' },
        h('div', { class: 'stats-head' },
          h('div', {}, h('h2', {}, 'Stats'), h('p', { class: 'hint', style: 'margin:0' }, 'Counted in this browser only. Nothing is sent anywhere.')),
          toggle(settings.trackStats, (on) => save((s) => { s.trackStats = on; }), 'Count what gets hidden')),
        settings.trackStats ? [
          h('div', { class: 'tiles' },
            h('div', { class: 'tile' }, h('b', {}, sum.today.toLocaleString()), h('span', {}, 'hidden today')),
            h('div', { class: 'tile' }, h('b', {}, sum.week.toLocaleString()), h('span', {}, 'last 7 days')),
            h('div', { class: 'tile' }, h('b', {}, sum.total.toLocaleString()), h('span', {}, `since ${day(sum.since)}`))),
          h('div', { class: 'chart', role: 'img', 'aria-label': 'Items hidden per day, last 14 days' },
            sum.series.map((d, i) => h('div', {
              class: [d.n ? '' : 'zero', i === sum.series.length - 1 ? 'today' : ''].join(' ').trim(),
              style: `height:${Math.round((d.n / max) * 100)}%`, title: `${day(d.day)}: ${d.n}`,
            }))),
          h('div', { class: 'axis' }, h('span', {}, day(sum.series[0].day)), h('span', {}, 'today')),
          h('div', { class: 'kinds' },
            h('span', {}, h('b', {}, (sum.byKind.post || 0).toLocaleString()), ' posts'),
            h('span', {}, h('b', {}, (sum.byKind.comment || 0).toLocaleString()), ' comments'),
            h('span', {}, h('b', {}, (sum.byKind.panel || 0).toLocaleString()), ' boxes')),
          sum.topRules.length ? h('div', { class: 'top' }, h('b', {}, 'Top reasons'),
            h('ul', {}, sum.topRules.map((r) => h('li', {}, h('span', {}, r.label), h('span', { class: 'n' }, r.n.toLocaleString()),
              h('span', { class: 'meter' }, h('i', { style: `width:${Math.round((r.n / topMax) * 100)}%` })))))) : null,
        ] : null,
        h('div', { class: 'actions' },
          h('button', { class: 'btn secondary', type: 'button', onclick: async () => download(`${CONFIG.name.toLowerCase()}-backup-${S.dayKey()}.json`, await store.exportAll()) }, 'Save backup file'),
          h('button', {
            class: 'btn secondary', type: 'button', onclick: () => {
              const file = h('input', { type: 'file', accept: 'application/json,.json' });
              file.addEventListener('change', async () => {
                try {
                  await store.importAll(JSON.parse(await file.files[0].text()));
                  message = { text: 'Backup restored.' };
                } catch (e) { message = { err: true, text: e.message }; }
                draw();
              });
              file.click();
            },
          }, 'Restore backup'),
          h('button', {
            class: 'btn danger', type: 'button', onclick: async (e) => {
              if (e.target.dataset.armed == null) { e.target.dataset.armed = ''; e.target.textContent = 'Click again to reset'; return; }
              await store.resetStats();
            },
          }, 'Reset stats')),
        message ? h('div', { class: `msg${message.err ? ' err' : ''}`, style: 'margin-top:8px' }, message.text) : null,
      );
    }

    function draw() {
      if (!settings) return;
      const body0 = panel.querySelector('.body');
      const scroll = body0 ? body0.scrollTop : 0;
      panel.replaceChildren(
        h('header', {},
          h('img', { src: chrome.runtime.getURL('icons/icon48.png'), alt: '' }),
          h('div', { class: 'title' },
            h('h1', {}, CONFIG.name),
            h('div', { class: 'status' }, settings.enabled ? h('b', {}, 'Filtering is on') : h('b', { class: 'off' }, 'Paused: nothing is hidden'))),
          toggle(settings.enabled, (on) => save((s) => { s.enabled = on; }), settings.enabled ? 'Pause filtering' : 'Turn filtering on'),
          opts.onClose ? h('button', { class: 'close', type: 'button', 'aria-label': 'Close', onclick: opts.onClose },
            h('span', { html: '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M13.42 12L20 18.58 18.58 20 12 13.42 5.42 20 4 18.58 10.58 12 4 5.42 5.42 4 12 10.58 18.58 4 20 5.42z"/></svg>' })) : null),
        h('div', { class: `body${settings.enabled ? '' : ' paused'}` },
          h('section', {},
            h('h2', {}, 'When something is hidden'),
            h('p', { class: 'hint' }, 'Applies to posts, comments and boxes alike.'),
            h('div', { class: 'seg', role: 'group', 'aria-label': 'When something is hidden' },
              [['collapse', 'Collapse to one line'], ['remove', 'Remove completely']].map(([k, l]) => h('button', {
                type: 'button', 'aria-pressed': String(settings.mode === k), onclick: () => save((s) => { s.mode = k; }),
              }, l))),
            h('div', { class: 'mode-preview' },
              h('div', { class: 'pic', html: settings.mode === 'remove' ? P.modeRemove : P.modeCollapse }),
              h('p', {}, settings.mode === 'remove'
                ? 'Hidden items are simply gone. The feed closes up around them, with no trace.'
                : ['Each hidden item shrinks to one line that says which rule hid it, with a ', h('b', {}, 'Show'), ' button to see it anyway.']))),

          h('section', {},
            h('h2', {}, 'Keywords'),
            h('p', { class: 'hint' }, 'Hide posts and comments that contain these words.'),
            adder('keywords', 'keyword', 'e.g. crypto, or ai + hiring'),
            ruleList('keywords', 'keyword'),
            howRulesWork()),

          h('section', {},
            h('h2', {}, 'People and pages'),
            h('p', { class: 'hint' }, 'Hide everything someone posts or comments, without blocking or unfollowing them. They won’t know. Addresses only, so a namesake is never hidden by mistake.'),
            h('div', { class: 'steps' },
              h('div', { class: 'step' }, h('b', {}, '1'), h('span', {}, 'Open their profile or page on LinkedIn.')),
              h('div', { class: 'step' }, h('b', {}, '2'), h('span', {}, 'Copy the address from the address bar.')),
              h('div', { class: 'step' }, h('b', {}, '3'), h('span', {}, 'Paste it here, like ', h('code', {}, 'linkedin.com/in/jane-doe')))),
            adder('profiles', 'profile', 'Profile or page address'),
            ruleList('profiles', 'profile')),

          h('section', {},
            h('h2', {}, 'Ads and boxes'),
            h('p', { class: 'hint' }, 'Switch on what you’d rather not see.'),
            h('div', { class: 'cards' }, PANEL_OPTIONS.map(([id, title, sub]) =>
              optionCard(title, sub, P[id], !!settings.panels[id], (on) => save((s) => { s.panels[id] = on; }))))),

          h('section', {},
            h('h2', {}, 'Pictures'),
            h('p', { class: 'hint' }, 'A grey placeholder takes their place, everywhere on LinkedIn.'),
            h('div', { class: 'cards' },
              optionCard('Profile pictures', 'Everyone’s, yours included.', P.avatars, !!settings.avatars.people, (on) => save((s) => { s.avatars.people = on; })),
              optionCard('Company and school logos', 'Page logos.', P.logos, !!settings.avatars.logos, (on) => save((s) => { s.avatars.logos = on; })))),

          statsSection()),
        h('footer', {}, `${CONFIG.fullName} v${chrome.runtime.getManifest().version} · free and open source · `,
          h('a', { href: CONFIG.repoUrl, target: '_blank', rel: 'noopener' }, 'GitHub'), ' · ',
          h('a', { href: `${CONFIG.repoUrl}/issues`, target: '_blank', rel: 'noopener' }, 'Report a problem')),
      );
      const body = panel.querySelector('.body');
      if (body) body.scrollTop = scroll;
    }

    Promise.all([store.load(), store.loadStats()]).then(([s, st]) => { settings = s; stats = st; draw(); });
    store.onChange((s) => { settings = s; draw(); });
    // Stats change while you scroll the feed: redraw only their section, so
    // nothing you're typing elsewhere in the panel gets wiped.
    store.onStatsChange((st) => {
      stats = st;
      const old = panel.querySelector('section.stats');
      if (old && settings) old.replaceWith(statsSection());
    });
    return panel;
  }

  root.LF = Object.assign(root.LF || {}, { settingsUI: { render } });
})(globalThis);

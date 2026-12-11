// The settings panel. The same code draws it inside LinkedIn (as a dialog,
// in a shadow root so LinkedIn's CSS can't reach it) and on the extension's
// options page.
(function (root) {
  const { CONFIG, rules: R, stats: S, store } = root.LF;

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
  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .panel { font: 14px/1.45 ${FONT}; color: rgba(0,0,0,.9); background: #fff; }
    header { display: flex; align-items: center; gap: 10px; padding: 16px 24px; border-bottom: 1px solid rgba(0,0,0,.08); }
    header img { width: 28px; height: 28px; border-radius: 6px; }
    header h1 { font-size: 20px; font-weight: 600; margin: 0; flex: 1; }
    .close { all: unset; cursor: pointer; width: 40px; height: 40px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; color: rgba(0,0,0,.6); }
    .close:hover { background: rgba(0,0,0,.08); color: rgba(0,0,0,.9); }
    .body { padding: 4px 24px 24px; }
    section { padding: 16px 0; border-bottom: 1px solid rgba(0,0,0,.08); }
    section:last-child { border-bottom: 0; }
    h2 { font-size: 16px; font-weight: 600; margin: 0 0 4px; }
    .hint { font-size: 12px; color: rgba(0,0,0,.6); margin: 0 0 10px; }
    .hint code, details code { font: 12px/1.3 ui-monospace, Menlo, Consolas, monospace; background: rgba(0,0,0,.05); padding: 1px 4px; border-radius: 3px; }
    label.row { display: flex; align-items: center; gap: 10px; padding: 6px 0; cursor: pointer; }
    label.row .sub { display: block; font-size: 12px; color: rgba(0,0,0,.6); }
    input[type=checkbox], input[type=radio] { width: 18px; height: 18px; margin: 0; accent-color: #0a66c2; flex: none; cursor: pointer; }
    .add { display: flex; gap: 8px; margin: 6px 0 10px; }
    .add input[type=text] { flex: 1; min-width: 0; height: 36px; padding: 0 12px; font: inherit; border: 1px solid rgba(0,0,0,.6); border-radius: 4px; }
    .add input[type=text]:focus { outline: none; border-color: #0a66c2; box-shadow: 0 0 0 1px #0a66c2; }
    select { height: 36px; font: inherit; font-size: 13px; border: 1px solid rgba(0,0,0,.3); border-radius: 4px; padding: 0 6px; background: #fff; }
    .btn { all: unset; cursor: pointer; height: 32px; padding: 0 16px; border-radius: 16px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; white-space: nowrap; }
    .btn.primary { background: #0a66c2; color: #fff; }
    .btn.primary:hover { background: #004182; }
    .btn.secondary { color: #0a66c2; box-shadow: inset 0 0 0 1px #0a66c2; }
    .btn.secondary:hover { background: rgba(10,102,194,.1); box-shadow: inset 0 0 0 2px #004182; color: #004182; }
    .btn.danger { color: #cc1016; }
    .btn.danger:hover { background: rgba(204,16,22,.08); }
    .btn:focus-visible, .close:focus-visible, .x:focus-visible { outline: 2px solid #0a66c2; outline-offset: 1px; }
    .add .btn { height: 36px; }
    ul { list-style: none; margin: 0; padding: 0; }
    li.rule { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border-radius: 6px; }
    li.rule:hover { background: rgba(0,0,0,.04); }
    li.rule .v { flex: 1; min-width: 0; overflow-wrap: anywhere; }
    li.rule.off .v { color: rgba(0,0,0,.45); text-decoration: line-through; }
    li.rule .bad { color: #cc1016; font-size: 12px; display: block; }
    .chip { font-size: 12px; color: rgba(0,0,0,.6); background: rgba(0,0,0,.06); border-radius: 10px; padding: 1px 8px; white-space: nowrap; }
    .n { font-size: 12px; color: rgba(0,0,0,.6); font-variant-numeric: tabular-nums; white-space: nowrap; }
    .x { all: unset; cursor: pointer; width: 28px; height: 28px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; color: rgba(0,0,0,.6); flex: none; }
    .x:hover { background: rgba(0,0,0,.08); color: rgba(0,0,0,.9); }
    .empty { font-size: 13px; color: rgba(0,0,0,.5); padding: 4px 0; }
    details { font-size: 13px; color: rgba(0,0,0,.75); margin-top: 8px; }
    details summary { cursor: pointer; color: #0a66c2; font-weight: 600; font-size: 13px; }
    details table { border-collapse: collapse; margin-top: 6px; }
    details td { padding: 3px 12px 3px 0; vertical-align: top; }
    .tiles { display: flex; gap: 8px; margin: 8px 0 12px; }
    .tile { flex: 1; border-radius: 8px; background: rgba(0,0,0,.04); padding: 10px 12px; }
    .tile b { display: block; font-size: 22px; font-weight: 600; font-variant-numeric: tabular-nums; }
    .tile span { font-size: 12px; color: rgba(0,0,0,.6); }
    .chart { display: flex; align-items: flex-end; gap: 3px; height: 64px; margin: 4px 0 2px; }
    .chart div { flex: 1; background: #0a66c2; border-radius: 2px 2px 0 0; min-height: 2px; opacity: .85; }
    .chart div.zero { background: rgba(0,0,0,.1); }
    .axis { display: flex; justify-content: space-between; font-size: 11px; color: rgba(0,0,0,.5); }
    .top { margin-top: 10px; font-size: 13px; }
    .top li { display: flex; justify-content: space-between; gap: 12px; padding: 2px 0; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
    .switch { display: flex; align-items: center; gap: 8px; font-size: 13px; color: rgba(0,0,0,.6); cursor: pointer; }
    .msg { font-size: 12px; margin-top: 8px; color: rgba(0,0,0,.6); }
    .msg.err { color: #cc1016; }
    footer { font-size: 12px; color: rgba(0,0,0,.6); padding: 12px 24px 16px; border-top: 1px solid rgba(0,0,0,.08); }
    footer a { color: #0a66c2; font-weight: 600; text-decoration: none; }
    footer a:hover { text-decoration: underline; }
    .disabled > section:not(.keep) { opacity: .5; }
    .panel.dialog { display: flex; flex-direction: column; max-height: calc(100vh - 96px); }
    .panel.dialog .body { overflow: auto; overscroll-behavior: contain; }
  `;

  const SCOPES = [['all', 'Posts and comments'], ['posts', 'Posts only'], ['comments', 'Comments only']];
  const scopeLabel = (s) => (SCOPES.find(([k]) => k === s) || SCOPES[0])[1];

  const PANEL_OPTIONS = [
    ['games', 'LinkedIn puzzle games', 'The games box in the right column.'],
    ['railAds', 'Ad boxes', 'Ads in the right column.'],
    ['promoted', 'Promoted posts', 'Ads in the feed, marked "Promoted".'],
    ['suggested', 'Suggested posts', 'Posts from outside your network, marked "Suggested".'],
    ['follow', '"Add to your feed"', 'Who-to-follow suggestions in the right column.'],
    ['news', 'LinkedIn News', 'The news box in the right column.'],
  ];

  function download(name, data) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = h('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Draws the panel into `mount` (an element or shadow root).
  // opts.onClose: shows a close button that calls it.
  function render(mount, opts = {}) {
    let settings = null;
    let stats = null;
    let message = null;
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
      if (!list.length) return h('p', { class: 'empty' }, kind === 'keyword' ? 'No keywords yet.' : 'No people or pages yet.');
      return h('ul', {}, list.map((r) => {
        const parsed = kind === 'keyword' ? R.parseKeyword(r.value) : R.parseProfile(r.value);
        const n = statRules[r.id] ? statRules[r.id].n : 0;
        return h('li', { class: `rule${r.enabled === false ? ' off' : ''}` },
          h('input', {
            type: 'checkbox', checked: r.enabled !== false, title: 'On/off', 'aria-label': `Turn ${r.value} on or off`,
            onchange: (e) => save((s) => { s[listKey].find((x) => x.id === r.id).enabled = e.target.checked; }),
          }),
          h('span', { class: 'v', title: r.value }, parsed.key ? `${parsed.key.replace('/', ' / ')}` : r.value, parsed.ok ? null : h('span', { class: 'bad' }, parsed.error)),
          h('span', { class: 'chip' }, scopeLabel(r.scope)),
          settings.trackStats ? h('span', { class: 'n', title: 'Items hidden by this rule' }, `${n} hidden`) : null,
          h('button', {
            class: 'x', type: 'button', title: 'Remove', 'aria-label': `Remove ${r.value}`,
            onclick: () => save((s) => { s[listKey] = s[listKey].filter((x) => x.id !== r.id); }),
          }, '✕'),
        );
      }));
    }

    function adder(listKey, kind, placeholder) {
      const input = h('input', { type: 'text', placeholder, 'aria-label': placeholder });
      const scope = h('select', { 'aria-label': 'Where' }, SCOPES.map(([k, l]) => h('option', { value: k }, l)));
      const err = h('div', { class: 'msg err', hidden: true });
      const add = () => {
        const value = input.value.trim();
        if (!value) return;
        const parsed = kind === 'keyword' ? R.parseKeyword(value) : R.parseProfile(value);
        if (!parsed.ok) { err.textContent = parsed.error; err.hidden = false; return; }
        save((s) => { s[listKey] = [...s[listKey], { id: store.newId(), value, scope: scope.value, enabled: true }]; });
      };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
      return [h('div', { class: 'add' }, input, scope, h('button', { class: 'btn primary', type: 'button', onclick: add }, 'Add')), err];
    }

    function statsSection() {
      const sum = S.summarize(stats);
      const max = Math.max(1, ...sum.series.map((d) => d.n));
      const label = (d) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      return h('section', { class: 'keep stats' },
        h('h2', {}, 'Stats'),
        h('label', { class: 'row' },
          h('input', { type: 'checkbox', checked: settings.trackStats, onchange: (e) => save((s) => { s.trackStats = e.target.checked; }) }),
          h('span', {}, 'Count what gets hidden', h('span', { class: 'sub' }, 'Kept in this browser only (Chrome\'s local extension storage). Nothing is sent anywhere.'))),
        settings.trackStats ? [
          h('div', { class: 'tiles' },
            h('div', { class: 'tile' }, h('b', {}, sum.today.toLocaleString()), h('span', {}, 'today')),
            h('div', { class: 'tile' }, h('b', {}, sum.week.toLocaleString()), h('span', {}, 'last 7 days')),
            h('div', { class: 'tile' }, h('b', {}, sum.total.toLocaleString()), h('span', {}, `since ${label(sum.since)}`))),
          h('div', { class: 'chart', role: 'img', 'aria-label': 'Items hidden per day, last 14 days' },
            sum.series.map((d) => h('div', { class: d.n ? '' : 'zero', style: `height:${Math.round((d.n / max) * 100)}%`, title: `${label(d.day)}: ${d.n}` }))),
          h('div', { class: 'axis' }, h('span', {}, label(sum.series[0].day)), h('span', {}, 'today')),
          h('p', { class: 'hint', style: 'margin-top:8px' }, `${sum.byKind.post || 0} posts · ${sum.byKind.comment || 0} comments · ${sum.byKind.panel || 0} panels`),
          sum.topRules.length ? h('div', { class: 'top' }, h('b', {}, 'Top reasons'),
            h('ul', {}, sum.topRules.map((r) => h('li', {}, h('span', {}, r.label), h('span', { class: 'n' }, r.n.toLocaleString()))))) : null,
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
              if (!confirmReset.armed) { confirmReset.armed = true; e.target.textContent = 'Click again to reset'; return; }
              confirmReset.armed = false;
              await store.resetStats();
            },
          }, confirmReset.armed ? 'Click again to reset' : 'Reset stats')),
        message ? h('div', { class: `msg${message.err ? ' err' : ''}` }, message.text) : null,
      );
    }
    const confirmReset = { armed: false };

    function draw() {
      if (!settings) return;
      const scroll = panel.querySelector('.body') ? panel.querySelector('.body').scrollTop : 0;
      panel.replaceChildren(
        h('header', {},
          h('img', { src: chrome.runtime.getURL('icons/icon48.png'), alt: '' }),
          h('h1', {}, CONFIG.name),
          h('label', { class: 'switch' },
            h('input', { type: 'checkbox', checked: settings.enabled, onchange: (e) => save((s) => { s.enabled = e.target.checked; }) }),
            settings.enabled ? 'On' : 'Paused'),
          opts.onClose ? h('button', { class: 'close', type: 'button', 'aria-label': 'Close', onclick: opts.onClose },
            h('span', { html: '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M13.42 12L20 18.58 18.58 20 12 13.42 5.42 20 4 18.58 10.58 12 4 5.42 5.42 4 12 10.58 18.58 4 20 5.42z"/></svg>' })) : null),
        h('div', { class: `body${settings.enabled ? '' : ' disabled'}` },
          h('section', {},
            h('h2', {}, 'Hidden items'),
            h('label', { class: 'row' },
              h('input', { type: 'radio', name: 'mode', checked: settings.mode === 'collapse', onchange: () => save((s) => { s.mode = 'collapse'; }) }),
              h('span', {}, 'Collapse to one line', h('span', { class: 'sub' }, 'Shows what hid it, with a button to see it anyway.'))),
            h('label', { class: 'row' },
              h('input', { type: 'radio', name: 'mode', checked: settings.mode === 'remove', onchange: () => save((s) => { s.mode = 'remove'; }) }),
              h('span', {}, 'Remove completely', h('span', { class: 'sub' }, 'No trace in the feed.')))),

          h('section', {},
            h('h2', {}, 'Keywords'),
            h('p', { class: 'hint' }, 'Hide posts and comments that contain these words. Case and accents don\'t matter.'),
            adder('keywords', 'keyword', 'e.g. crypto, or ai + hiring'),
            ruleList('keywords', 'keyword'),
            h('details', {},
              h('summary', {}, 'Combining words'),
              h('table', {}, [
                ['crypto', 'the word crypto, also #crypto'],
                ['"open to work"', 'this exact phrase'],
                ['crypto*', 'words starting with crypto'],
                ['ai + hiring', 'both words, anywhere'],
                ['ai|ml + hiring', 'ai or ml, and hiring'],
                ['hiring + -remote', 'hiring, but not remote'],
                ['/thought ?leader/', 'a regular expression'],
              ].map(([c, d]) => h('tr', {}, h('td', {}, h('code', {}, c)), h('td', {}, d)))))),

          h('section', {},
            h('h2', {}, 'People and pages'),
            h('p', { class: 'hint' }, 'Hide posts and comments by someone, without blocking or unfollowing them. Paste their profile or page address (', h('code', {}, 'linkedin.com/in/…'), ', ', h('code', {}, '/company/…'), '), or type their name.'),
            adder('profiles', 'profile', 'Profile address or name'),
            ruleList('profiles', 'profile')),

          h('section', {},
            h('h2', {}, 'Ads and boxes'),
            PANEL_OPTIONS.map(([id, title, sub]) => h('label', { class: 'row' },
              h('input', { type: 'checkbox', checked: settings.panels[id], onchange: (e) => save((s) => { s.panels[id] = e.target.checked; }) }),
              h('span', {}, title, h('span', { class: 'sub' }, sub))))),

          h('section', {},
            h('h2', {}, 'Pictures'),
            h('label', { class: 'row' },
              h('input', { type: 'checkbox', checked: settings.avatars.people, onchange: (e) => save((s) => { s.avatars.people = e.target.checked; }) }),
              h('span', {}, 'Hide profile pictures', h('span', { class: 'sub' }, 'Everyone\'s, yours included. A grey silhouette takes their place.'))),
            h('label', { class: 'row' },
              h('input', { type: 'checkbox', checked: settings.avatars.logos, onchange: (e) => save((s) => { s.avatars.logos = e.target.checked; }) }),
              h('span', {}, 'Hide company and school logos'))),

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
      if (old) old.replaceWith(statsSection());
    });
    return panel;
  }

  root.LF = Object.assign(root.LF || {}, { settingsUI: { render } });
})(globalThis);

// Counts what was filtered, per day, per kind and per rule. Pure functions on
// a plain object, so it runs (and is tested) in Node too. Each device keeps its
// own object in chrome.storage.local and a compact copy in chrome.storage.sync
// (see store.js), and the settings add up every device's copy.
//
// Shape: {
//   since: '2026-12-11',
//   total: 42,
//   days:  { '2026-12-11': { post: 3, comment: 1, panel: 2 } },
//   rules: { '<rule id>': { label: 'keyword “crypto”', n: 3 } },
// }
(function (root) {
  const KEEP_DAYS = 400;

  // Local calendar day, so "today" means the user's today.
  function dayKey(d = new Date()) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function empty(today = dayKey()) {
    return { since: today, total: 0, days: {}, rules: {} };
  }

  // Adds one filtered item. Returns a new object; the input is untouched.
  // hit = { kind: 'post' | 'comment' | 'panel', ruleId, label }
  function record(stats, hit, today = dayKey()) {
    const s = stats && stats.days ? JSON.parse(JSON.stringify(stats)) : empty(today);
    s.total = (s.total || 0) + 1;
    const d = (s.days[today] = s.days[today] || {});
    d[hit.kind] = (d[hit.kind] || 0) + 1;
    if (hit.ruleId) {
      const r = (s.rules[hit.ruleId] = s.rules[hit.ruleId] || { label: hit.label || hit.ruleId, n: 0 });
      r.n += 1;
      if (hit.label) r.label = hit.label;
    }
    // Drop days older than KEEP_DAYS; the total keeps counting them.
    const keys = Object.keys(s.days).sort();
    while (keys.length > KEEP_DAYS) delete s.days[keys.shift()];
    return s;
  }

  const sumDay = (d) => (d ? Object.values(d).reduce((a, b) => a + b, 0) : 0);

  // What the settings show: today, last 7 days, all time, a bar per day for
  // the last `span` days (oldest first), totals per kind and the top rules.
  function summarize(stats, today = dayKey(), span = 14) {
    const s = stats && stats.days ? stats : empty(today);
    const [y, m, dd] = today.split('-').map(Number);
    const series = [];
    for (let i = span - 1; i >= 0; i--) {
      const key = dayKey(new Date(y, m - 1, dd - i));
      series.push({ day: key, n: sumDay(s.days[key]) });
    }
    const byKind = { post: 0, comment: 0, panel: 0 };
    for (const d of Object.values(s.days)) for (const [k, n] of Object.entries(d)) byKind[k] = (byKind[k] || 0) + n;
    return {
      since: s.since,
      total: s.total || 0,
      today: sumDay(s.days[today]),
      week: series.slice(-7).reduce((a, b) => a + b.n, 0),
      series,
      byKind,
      topRules: Object.entries(s.rules || {})
        .map(([id, r]) => ({ id, label: r.label, n: r.n }))
        .sort((a, b) => b.n - a.n)
        .slice(0, 5),
    };
  }

  // ---- Compact copy for chrome.storage.sync -------------------------------------
  // Chrome sync allows 8 KB per key and ~100 KB in all, so a device's copy is
  // two keys: `meta` (since, total, top rules) and `days`, a string of the last
  // year: "261211.3.1.2,261212.5.0.0" = yymmdd.posts.comments.boxes.
  const SYNC_DAYS = 366;
  const SYNC_RULES = 60;
  const ITEM_MAX = 7600; // bytes, under the 8192 per key, leaving room for the key name
  const KINDS = ['post', 'comment', 'panel'];
  const bytes = (v) => (typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(JSON.stringify(v)).length : JSON.stringify(v).length);

  function toSync(stats) {
    const s = stats && stats.days ? stats : empty();
    const keys = Object.keys(s.days).filter((k) => sumDay(s.days[k]) > 0).sort().slice(-SYNC_DAYS);
    let parts = keys.map((k) => [k.slice(2).replace(/-/g, ''), ...KINDS.map((x) => s.days[k][x] || 0)].join('.'));
    while (parts.length && bytes(parts.join(',')) > ITEM_MAX) parts = parts.slice(1);
    const rules = {};
    for (const [id, r] of Object.entries(s.rules || {}).sort((a, b) => b[1].n - a[1].n).slice(0, SYNC_RULES)) {
      rules[id] = [String(r.label || id).slice(0, 60), r.n];
    }
    const meta = { since: s.since, total: s.total || 0, rules };
    while (bytes(meta) > ITEM_MAX && Object.keys(meta.rules).length) {
      const ids = Object.keys(meta.rules);
      delete meta.rules[ids[ids.length - 1]];
    }
    return { meta, days: parts.join(',') };
  }

  function fromSync(meta, days) {
    const m = meta || {};
    const s = empty(m.since || dayKey());
    s.total = m.total || 0;
    for (const part of String(days || '').split(',')) {
      const [d, ...n] = part.split('.');
      if (!/^\d{6}$/.test(d)) continue;
      const day = {};
      KINDS.forEach((k, i) => { if (+n[i]) day[k] = +n[i]; });
      s.days[`20${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4)}`] = day;
    }
    for (const [id, r] of Object.entries(m.rules || {})) s.rules[id] = { label: r[0], n: r[1] || 0 };
    return s;
  }

  // Adds several devices' stats into one.
  function merge(list) {
    const all = list.filter((s) => s && s.days);
    if (!all.length) return empty();
    const out = empty(all.map((s) => s.since).filter(Boolean).sort()[0]);
    for (const s of all) {
      out.total += s.total || 0;
      for (const [k, d] of Object.entries(s.days)) {
        const o = (out.days[k] = out.days[k] || {});
        for (const [kind, n] of Object.entries(d)) o[kind] = (o[kind] || 0) + n;
      }
      for (const [id, r] of Object.entries(s.rules || {})) {
        const o = (out.rules[id] = out.rules[id] || { label: r.label, n: 0 });
        o.n += r.n || 0;
      }
    }
    return out;
  }

  const api = { dayKey, empty, record, summarize, toSync, fromSync, merge };
  root.LF = Object.assign(root.LF || {}, { stats: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

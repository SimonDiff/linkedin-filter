// Counts what was filtered, per day, per kind and per rule. Pure functions on
// a plain object, so it runs (and is tested) in Node too. The object lives in
// chrome.storage.local (see store.js); nothing leaves the browser.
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

  const api = { dayKey, empty, record, summarize };
  root.LF = Object.assign(root.LF || {}, { stats: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

// Settings and stats, kept by Chrome itself:
//  - settings in chrome.storage.sync, so they follow you to every Chrome
//    signed in to the same profile (Chrome keeps them; no account of ours).
//  - stats in chrome.storage.local, on this computer only.
// Nothing is ever sent anywhere else.
(function (root) {
  const { stats: S } = root.LF;

  const DEFAULTS = {
    enabled: true,
    mode: 'collapse', // 'collapse' = one line with a Show button; 'remove' = gone
    panels: { games: true, railAds: true, promoted: true, suggested: false, follow: false, news: false },
    avatars: { people: false, logos: false },
    trackStats: true,
  };
  // Rule lists are stored under their own keys: Chrome sync allows 8 KB per
  // key, and one key per list leaves room for a few hundred rules each.
  const LIST_KEYS = ['keywords', 'profiles'];
  const SEEN_MAX = 3000;

  const clone = (o) => JSON.parse(JSON.stringify(o));

  function withDefaults(raw) {
    const s = { ...clone(DEFAULTS), ...(raw.settings || {}) };
    s.panels = { ...DEFAULTS.panels, ...((raw.settings || {}).panels || {}) };
    s.avatars = { ...DEFAULTS.avatars, ...((raw.settings || {}).avatars || {}) };
    for (const k of LIST_KEYS) s[k] = Array.isArray(raw[k]) ? raw[k] : [];
    return s;
  }

  async function load() {
    const raw = await chrome.storage.sync.get(['settings', ...LIST_KEYS]);
    return withDefaults(raw);
  }

  // Saves a full settings object (as load() returns it).
  async function save(settings) {
    const { keywords, profiles, ...rest } = settings;
    await chrome.storage.sync.set({ settings: rest, keywords: keywords || [], profiles: profiles || [] });
  }

  async function update(fn) {
    const s = await load();
    const next = fn(s) || s;
    await save(next);
    return next;
  }

  // Calls fn(settings) whenever settings change, here or in another tab.
  function onChange(fn) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'sync') load().then(fn);
    });
  }

  function onStatsChange(fn) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.stats) fn(changes.stats.newValue || S.empty());
    });
  }

  async function loadStats() {
    const { stats } = await chrome.storage.local.get('stats');
    return stats && stats.days ? stats : S.empty();
  }

  // Hits are queued and written every couple of seconds, so a fast scroll
  // through a busy feed means one storage write, not fifty.
  // `seen` remembers recent items so the same post scrolled past twice (or
  // shown again after a reload) is counted once.
  let queue = [];
  let timer = null;
  function recordHit(hit) {
    queue.push(hit);
    if (!timer) timer = setTimeout(flush, 2000);
  }
  async function flush() {
    timer = null;
    const hits = queue;
    queue = [];
    if (!hits.length) return;
    const { stats, seen } = await chrome.storage.local.get(['stats', 'seen']);
    let s = stats && stats.days ? stats : S.empty();
    const seenList = Array.isArray(seen) ? seen : [];
    const seenSet = new Set(seenList);
    for (const h of hits) {
      if (h.key && seenSet.has(h.key)) continue;
      if (h.key) { seenSet.add(h.key); seenList.push(h.key); }
      s = S.record(s, h);
    }
    await chrome.storage.local.set({ stats: s, seen: seenList.slice(-SEEN_MAX) });
  }

  async function resetStats() {
    await chrome.storage.local.set({ stats: S.empty(), seen: [] });
  }

  // Everything, as one JSON-friendly object, for the backup file.
  async function exportAll() {
    return {
      app: root.LF.CONFIG ? root.LF.CONFIG.name : 'DiffFilter',
      version: chrome.runtime.getManifest().version,
      exported: new Date().toISOString(),
      settings: await load(),
      stats: await loadStats(),
    };
  }

  async function importAll(data) {
    if (!data || typeof data !== 'object' || !data.settings) throw new Error('This file is not a settings backup.');
    await save(withDefaults({ settings: data.settings, keywords: data.settings.keywords, profiles: data.settings.profiles }));
    if (data.stats && data.stats.days) await chrome.storage.local.set({ stats: data.stats });
  }

  const newId = () => Math.random().toString(36).slice(2, 10);

  root.LF = Object.assign(root.LF || {}, {
    store: { DEFAULTS, load, save, update, onChange, onStatsChange, loadStats, recordHit, resetStats, exportAll, importAll, newId },
  });
})(globalThis);

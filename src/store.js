// Settings and stats, kept by Chrome itself:
//  - settings in chrome.storage.sync, so they follow you to every Chrome
//    signed in to the same profile (Chrome keeps them; no account of ours).
//  - stats: each device counts in chrome.storage.local and keeps a compact
//    copy in chrome.storage.sync under its own keys (lfs.<device>), so
//    devices never overwrite each other; the settings add them all up.
//    The "already counted" list stays local.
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
  const newId = () => Math.random().toString(36).slice(2, 10);

  function withDefaults(raw) {
    const s = { ...clone(DEFAULTS), ...(raw.settings || {}) };
    s.panels = { ...DEFAULTS.panels, ...((raw.settings || {}).panels || {}) };
    s.avatars = { ...DEFAULTS.avatars, ...((raw.settings || {}).avatars || {}) };
    for (const k of LIST_KEYS) s[k] = Array.isArray(raw[k]) ? raw[k] : [];
    return s;
  }

  // ---- Surviving an extension reload ------------------------------------------
  // When the extension is reloaded or updated, LinkedIn tabs that were already
  // open keep running this old copy, but every chrome.* call now throws
  // "Extension context invalidated". So: check before calling, catch what
  // slips through, and tell everyone once, so they can stop their timers and
  // observers. The page keeps what it shows; a reload brings the new version.
  let dead = false;
  const deadListeners = new Set();
  function alive() {
    if (dead) return false;
    let ok = false;
    try { ok = !!(globalThis.chrome && chrome.runtime && chrome.runtime.id); } catch (e) { ok = false; }
    if (!ok) die();
    return ok;
  }
  function die() {
    if (dead) return;
    dead = true;
    clearTimeout(timer);
    clearTimeout(syncTimer);
    queue = [];
    console.debug('[LF] extension was reloaded or removed; this page stops filtering until it is reloaded');
    for (const fn of deadListeners) { try { fn(); } catch (e) { /* keep going */ } }
  }
  const onDead = (fn) => { if (dead) fn(); else deadListeners.add(fn); };
  const isGone = (e) => /context invalidated|Extension context|message port closed/i.test(String(e && e.message));

  // Runs a chrome.* call; returns `fallback` instead if the extension is gone.
  async function guard(fn, fallback) {
    if (!alive()) return fallback;
    try {
      return await fn();
    } catch (e) {
      if (isGone(e) || !alive()) { die(); return fallback; }
      throw e;
    }
  }

  async function load() {
    const raw = await guard(() => chrome.storage.sync.get(['settings', ...LIST_KEYS]), {});
    return withDefaults(raw || {});
  }

  // Saves a full settings object (as load() returns it).
  async function save(settings) {
    const { keywords, profiles, ...rest } = settings;
    await guard(() => chrome.storage.sync.set({ settings: rest, keywords: keywords || [], profiles: profiles || [] }));
  }

  async function update(fn) {
    const s = await load();
    const next = fn(s) || s;
    await save(next);
    return next;
  }

  // Calls fn(settings) whenever settings change, here or in another tab.
  function onChange(fn) {
    if (!alive()) return;
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'sync' && alive()) load().then(fn);
    });
  }

  // ---- Stats across devices ----------------------------------------------------
  const SYNC_PREFIX = 'lfs.';
  const RESET_KEY = 'lfsReset';
  const SYNC_EVERY = 30000; // Chrome sync allows ~120 writes a minute and 1,800 an hour
  const isStatsKey = (k) => k.startsWith(SYNC_PREFIX) || k === RESET_KEY;

  // One id per browser profile, made by the background worker when the
  // extension is installed or Chrome starts (one place, so two tabs can't
  // each make their own). `create` is only passed there.
  async function deviceId(create) {
    const { deviceId: id } = (await guard(() => chrome.storage.local.get('deviceId'), {})) || {};
    if (id || !create) return id || null;
    const made = newId() + newId();
    await guard(() => chrome.storage.local.set({ deviceId: made }));
    return made;
  }

  // "Reset stats" on any device leaves a timestamp in sync; every other device
  // clears its own counts when it sees a newer one.
  async function applyReset() {
    const [{ [RESET_KEY]: at } = {}, { resetSeen } = {}] = await Promise.all([
      guard(() => chrome.storage.sync.get(RESET_KEY), {}),
      guard(() => chrome.storage.local.get('resetSeen'), {}),
    ]);
    if (at && at > (resetSeen || 0)) {
      await guard(() => chrome.storage.local.set({ stats: S.empty(), seen: [], resetSeen: at }));
    }
  }

  async function ownStats() {
    const { stats } = (await guard(() => chrome.storage.local.get('stats'), {})) || {};
    return stats && stats.days ? stats : S.empty();
  }

  // Copies this device's counts to sync. Skipped when nothing changed.
  let lastPushed = '';
  let syncTimer = null;
  async function pushSync() {
    syncTimer = null;
    try {
      const dev = await deviceId(false);
      if (!dev || !alive()) return;
      await applyReset();
      const { meta, days } = S.toSync(await ownStats());
      const json = JSON.stringify([meta, days]);
      if (json === lastPushed) return;
      await guard(() => chrome.storage.sync.set({ [`${SYNC_PREFIX}${dev}`]: meta, [`${SYNC_PREFIX}${dev}.d`]: days }));
      lastPushed = json;
    } catch (e) {
      // Usually the sync quota; the counts are still safe in local storage.
      console.debug('[LF] could not sync stats:', e && e.message);
    }
  }
  function scheduleSync() {
    if (!syncTimer && !dead) syncTimer = setTimeout(pushSync, SYNC_EVERY);
  }

  // This device's own counts (freshest, from local) plus every other device's
  // synced copy. `devices` says how many were added up.
  async function loadStats() {
    await applyReset();
    const [own, dev, all] = await Promise.all([ownStats(), deviceId(false), guard(() => chrome.storage.sync.get(null), {})]);
    const others = Object.keys(all || {})
      .filter((k) => k.startsWith(SYNC_PREFIX) && !k.endsWith('.d') && k !== `${SYNC_PREFIX}${dev}`)
      .map((k) => S.fromSync(all[k], all[`${k}.d`]));
    const merged = S.merge([own, ...others]);
    merged.devices = 1 + others.length;
    return merged;
  }

  function onStatsChange(fn) {
    if (!alive()) return;
    let t = null;
    chrome.storage.onChanged.addListener((changes, area) => {
      const hit = area === 'local' ? 'stats' in changes : area === 'sync' && Object.keys(changes).some(isStatsKey);
      if (!hit || !alive()) return;
      clearTimeout(t);
      t = setTimeout(() => loadStats().then(fn), 300);
    });
  }

  // Hits are queued and written every couple of seconds, so a fast scroll
  // through a busy feed means one storage write, not fifty.
  // `seen` remembers recent items so the same post scrolled past twice (or
  // shown again after a reload) is counted once.
  let queue = [];
  let timer = null;
  function recordHit(hit) {
    if (dead) return;
    queue.push(hit);
    if (!timer) timer = setTimeout(flush, 2000);
  }
  async function flush() {
    timer = null;
    const hits = queue;
    queue = [];
    if (!hits.length || !alive()) return;
    await applyReset();
    const got = await guard(() => chrome.storage.local.get(['stats', 'seen']), null);
    if (!got) return;
    const { stats, seen } = got;
    let s = stats && stats.days ? stats : S.empty();
    const seenList = Array.isArray(seen) ? seen : [];
    const seenSet = new Set(seenList);
    for (const h of hits) {
      if (h.key && seenSet.has(h.key)) continue;
      if (h.key) { seenSet.add(h.key); seenList.push(h.key); }
      s = S.record(s, h);
    }
    await guard(() => chrome.storage.local.set({ stats: s, seen: seenList.slice(-SEEN_MAX) }));
    scheduleSync();
  }

  // Clears the counts on every device.
  async function resetStats(replaceWith) {
    const at = Date.now();
    const all = (await guard(() => chrome.storage.sync.get(null), {})) || {};
    const old = Object.keys(all).filter((k) => k.startsWith(SYNC_PREFIX));
    if (old.length) await guard(() => chrome.storage.sync.remove(old));
    await guard(() => chrome.storage.local.set({ stats: replaceWith || S.empty(), seen: [], resetSeen: at }));
    await guard(() => chrome.storage.sync.set({ [RESET_KEY]: at }));
    lastPushed = '';
    await pushSync();
  }

  const version = () => { try { return chrome.runtime.getManifest().version; } catch (e) { return '?'; } };
  const assetUrl = (path) => { try { return chrome.runtime.getURL(path); } catch (e) { return ''; } };

  // Everything, as one JSON-friendly object, for the backup file.
  async function exportAll() {
    return {
      app: root.LF.CONFIG ? root.LF.CONFIG.name : 'DiffFilter',
      version: version(),
      exported: new Date().toISOString(),
      settings: await load(),
      stats: await loadStats(),
    };
  }

  async function importAll(data) {
    if (!data || typeof data !== 'object' || !data.settings) throw new Error('This file is not a settings backup.');
    await save(withDefaults({ settings: data.settings, keywords: data.settings.keywords, profiles: data.settings.profiles }));
    // A backup holds every device's counts added up, so it replaces them all.
    if (data.stats && data.stats.days) {
      const { devices, ...stats } = data.stats;
      await resetStats(stats);
    }
  }

  root.LF = Object.assign(root.LF || {}, {
    store: { DEFAULTS, load, save, update, onChange, onStatsChange, loadStats, recordHit, resetStats, pushSync, deviceId, exportAll, importAll, newId, alive, onDead, version, assetUrl },
  });
})(globalThis);

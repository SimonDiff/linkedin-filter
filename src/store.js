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
    panels: { games: true, railAds: true, promoted: true, offers: true, suggested: false, follow: false, news: false },
    avatars: { people: false, logos: false },
    badges: { premium: false, creator: false, influencer: false, icons: false },
    language: { mode: 'off', langs: [] }, // mode: 'off' | 'only' (show only these) | 'hide' (hide these)
    emoji: { mode: 'off', max: 3 }, // mode: 'off' | 'any' | 'more' (more than max)
    aiImages: { mode: 'off' }, // images with the Content Credentials badge: 'off' | 'image' (grey placeholder) | 'post' (hide the post)
    trackStats: true,
  };
  const NESTED = ['panels', 'avatars', 'badges', 'language', 'emoji', 'aiImages'];
  // Rule lists are stored under their own keys: Chrome sync allows 8 KB per
  // key, and one key per list leaves room for a few hundred rules each.
  const LIST_KEYS = ['keywords', 'profiles'];
  const SEEN_MAX = 3000;

  const clone = (o) => JSON.parse(JSON.stringify(o));
  const newId = () => Math.random().toString(36).slice(2, 10);

  function withDefaults(raw) {
    const s = { ...clone(DEFAULTS), ...(raw.settings || {}) };
    for (const k of NESTED) s[k] = { ...clone(DEFAULTS[k]), ...((raw.settings || {})[k] || {}) };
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

  // ---- Sync on or off ---------------------------------------------------------
  // On (the default): settings and stats go through Chrome sync. Off: this
  // computer keeps its own, in chrome.storage.local. The switch itself is
  // per computer, so it lives in local storage.
  const SETTING_KEYS = ['settings', ...LIST_KEYS];
  let syncOff = null;
  async function isSyncOff() {
    if (syncOff === null) {
      const r = await guard(() => chrome.storage.local.get('syncOff'), {});
      syncOff = !!(r && r.syncOff);
    }
    return syncOff;
  }
  if (alive()) {
    chrome.storage.onChanged.addListener((changes, a) => {
      if (a === 'local' && 'syncOff' in changes) syncOff = !!changes.syncOff.newValue;
    });
  }
  const settingsArea = async () => ((await isSyncOff()) ? chrome.storage.local : chrome.storage.sync);

  async function load() {
    const area = await settingsArea();
    const raw = await guard(() => area.get(SETTING_KEYS), {});
    return withDefaults(raw || {});
  }

  // Saves a full settings object (as load() returns it).
  async function save(settings) {
    const { keywords, profiles, ...rest } = settings;
    const area = await settingsArea();
    await guard(() => area.set({ settings: rest, keywords: keywords || [], profiles: profiles || [] }));
  }

  const syncEnabled = async () => !(await isSyncOff());

  // Turning sync off copies the synced settings to this computer and takes
  // its stats out of the shared total. Turning it on brings this computer's
  // settings back: its options win, and its rules join the synced ones.
  async function setSync(on) {
    if (on === (await syncEnabled())) return;
    if (!on) {
      const s = await load();
      const { keywords, profiles, ...rest } = s;
      await guard(() => chrome.storage.local.set({ settings: rest, keywords, profiles }));
      const dev = await deviceId(false);
      if (dev) await guard(() => chrome.storage.sync.remove([`${SYNC_PREFIX}${dev}`, `${SYNC_PREFIX}${dev}.d`]));
      await guard(() => chrome.storage.local.set({ syncOff: true }));
      syncOff = true;
    } else {
      const mine = await load();
      const theirs = withDefaults((await guard(() => chrome.storage.sync.get(SETTING_KEYS), {})) || {});
      const same = (a, b) => a.value.trim().toLowerCase() === b.value.trim().toLowerCase() && (a.scope || 'all') === (b.scope || 'all');
      for (const k of LIST_KEYS) mine[k] = [...theirs[k], ...mine[k].filter((r) => !theirs[k].some((t) => same(r, t)))];
      const { keywords, profiles, ...rest } = mine;
      await guard(() => chrome.storage.sync.set({ settings: rest, keywords, profiles }));
      await guard(() => chrome.storage.local.remove(['syncOff', ...SETTING_KEYS]));
      syncOff = false;
      lastPushed = '';
      await pushSync();
    }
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
      if (!alive()) return;
      const keys = Object.keys(changes);
      const mine = area === (syncOff ? 'local' : 'sync') && keys.some((k) => SETTING_KEYS.includes(k));
      if (mine || (area === 'local' && keys.includes('syncOff'))) load().then(fn);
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
      if (!dev || !alive() || (await isSyncOff())) return;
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
    if (await isSyncOff()) {
      const own = await ownStats();
      own.devices = 1;
      own.local = true;
      return own;
    }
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
    if (!(await isSyncOff())) await applyReset();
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

  // Clears the counts on every device (or just this one, with sync off).
  async function resetStats(replaceWith) {
    if (await isSyncOff()) {
      await guard(() => chrome.storage.local.set({ stats: replaceWith || S.empty(), seen: [] }));
      return;
    }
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
    store: { DEFAULTS, load, save, update, onChange, onStatsChange, loadStats, recordHit, resetStats, pushSync, deviceId, syncEnabled, setSync, exportAll, importAll, newId, alive, onDead, version, assetUrl },
  });
})(globalThis);

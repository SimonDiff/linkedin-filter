// Starts everything once the settings are loaded, and keeps it in sync when
// they change (in the settings dialog, the options page or another tab).
(function (root) {
  const { store, scanner, nav } = root.LF;
  document.documentElement.dataset.lfVersion = store.version();

  store.load().then((settings) => {
    scanner.start(settings);
    nav.start();
    store.onChange((s) => scanner.update(s));
  });

  // The toolbar icon asks the open LinkedIn tab to show its settings dialog.
  if (store.alive()) {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === 'lf:open-settings') nav.openSettings();
    });
  }
})(globalThis);

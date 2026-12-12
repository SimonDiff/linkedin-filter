importScripts('config.js', 'stats.js', 'store.js');

// Give this browser its stats id, and copy its counts to Chrome sync. On the
// first run after updating, that moves the stats kept so far on this computer.
async function setUpStats() {
  await LF.store.deviceId(true);
  await LF.store.pushSync();
}
chrome.runtime.onInstalled.addListener(setUpStats);
chrome.runtime.onStartup.addListener(setUpStats);

// Clicking the toolbar icon opens the settings: as a dialog on top of
// LinkedIn when you're on LinkedIn, otherwise on the extension's options page.
chrome.action.onClicked.addListener(async (tab) => {
  if (tab && tab.id && /^https:\/\/www\.linkedin\.com\//.test(tab.url || '')) {
    try {
      await chrome.tabs.sendMessage(tab.id, { type: 'lf:open-settings' });
      return;
    } catch (e) {
      // The tab was open before the extension was installed: no content script yet.
    }
  }
  chrome.runtime.openOptionsPage();
});

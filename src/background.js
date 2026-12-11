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

# Privacy policy: DiffFilter for LinkedIn™

_Last updated: 11 December 2026_

DiffFilter for LinkedIn™ ("DiffFilter") is a browser extension that hides posts, comments and boxes on LinkedIn
according to rules you set.

## What DiffFilter collects

Nothing. DiffFilter does not collect, transmit, sell or share any personal or usage data.

- Posts and comments are checked against your rules inside your browser tab, as the page shows them.
  Their content is never saved and never leaves your device.
- Languages are detected by Chrome's built-in detector (`chrome.i18n.detectLanguage`), on your computer.
- DiffFilter makes no network requests. It has no servers, no analytics, no tracking, no cookies and no ads.

## What DiffFilter stores, and where

DiffFilter uses Chrome's extension storage, which only DiffFilter can read:

- **Your settings and rules** (keywords, profile addresses or names, on/off options) are kept in
  `chrome.storage.sync`. If you're signed in to Chrome with sync turned on, Chrome copies them to your other
  computers the way it syncs bookmarks. DiffFilter has no account or server of its own.
- **Stats**, if you leave "Count what gets hidden" on: how many items were hidden per day, per kind (post,
  comment, box) and per rule, plus a short list of fingerprints (LinkedIn's post ids, or a hash of the text)
  of recently hidden items, so the same post isn't counted twice. Each computer counts in
  `chrome.storage.local` and keeps a compact copy of its daily totals (the last year) and top rules in
  `chrome.storage.sync`, so Chrome can add them up across your computers like your settings. The fingerprints
  stay on each computer. No post text is stored.
- **Sync off:** if you turn off "Sync with your other computers", that computer keeps its settings, rules and
  stats in `chrome.storage.local` only, and removes its stats from the synced total.

"Save backup file" writes your settings and stats to a JSON file in your Downloads folder, only when you click it.
"Reset stats" deletes the stats on every computer. Uninstalling deletes this computer's local copy.

## Permissions

- Runs on `https://www.linkedin.com/*`, because that is where it hides things.
- `storage`, to keep your settings and stats as described above.

## Links

The settings panel links to the extension's source code and issue tracker on GitHub.
That site has its own privacy policy; DiffFilter sends it nothing.

## Changes

If this ever changes, this page will be updated before the new version is published, and the date above will change.

## Contact

Simon Diff, at [hello@simondiff.com](mailto:hello@simondiff.com) or via [GitHub issues](https://github.com/SimonDiff/linkedin-filter/issues)
or [LinkedIn](https://www.linkedin.com/in/simondiff/).

DiffFilter is an independent open source project, not affiliated with or endorsed by LinkedIn.

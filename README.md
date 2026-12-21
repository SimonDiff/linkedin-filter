# DiffFilter for LinkedIn™

A Chrome extension that hides LinkedIn posts and comments you don't want to see: by keyword, by person or page,
and the ads, puzzle games and boxes around the feed. Hidden things collapse into one line that says why,
with a button to see them anyway, or disappear completely if you prefer. It collects no data:
see the [privacy policy](PRIVACY.md).

DiffFilter is an independent project, not affiliated with or endorsed by LinkedIn.

> [!NOTE]
> Version 0.3, not on the Chrome Web Store yet. Install it from GitHub: see [Install](#install-chrome).

## Features

- **Keywords:** hide posts and comments that contain a word, a phrase, or a combination of words.
  Case and accents don't matter, and 𝗯𝗼𝗹𝗱 or 𝘪𝘵𝘢𝘭𝘪𝘤 look-alike letters are read as plain ones.
- **People and pages:** hide posts and comments by someone without blocking, unfollowing or disconnecting.
  They'll never know. Each rule can hide what they post, what @mentions them, or both. On their own profile and activity pages
  nothing of theirs is hidden; a banner says their posts are hidden elsewhere. Click **Hide posts** on their profile or page, or paste their address (or just `simon-diff`) in the settings.
- **Languages:** show only posts in the languages you pick, or hide the ones you pick. Chrome's own
  built-in language detector does the guessing, offline.
- **Badges:** hide posts and comments by Premium members, Creators or Influencers (each on its own), or keep the
  posts and just hide the badges.
- **AI images:** images LinkedIn marks with the **CR** (Content Credentials) badge can turn into a grey
  "AI-generated image hidden" box (click to see it), or hide their whole post.
- **Emojis:** hide posts and comments with any emoji, or with more than a number you choose.
- **Ads and boxes:** LinkedIn puzzle games, ad boxes, promoted posts, LinkedIn's own offers ("Free LinkedIn Ads consultation"), and optionally suggested posts,
  "Add to your feed" and LinkedIn News.
- **Collapse or remove:** by default a hidden item shrinks to one line, like *Post hidden · mentions “crypto”*
  or *Comment hidden · by Simon Diff*, with a **Show** button. Or turn on **Remove completely** and it's simply gone.
- **Profile pictures off:** replace everyone's profile picture with a grey silhouette (and, if you want,
  company and school logos too).
- **Stats, for fun:** how many posts, comments and boxes were hidden today, this week and since you installed it,
  a 14-day chart, and your top reasons, added up across your computers.
- **Settings inside LinkedIn:** a **DiffFilter** item in the top bar's **More** menu, and a small
  "*12 hidden*" counter next to **Select feed view** on your home feed. Both open the settings on top of the page.
  The toolbar icon does the same.
- **Pause** everything with one switch.

### Keyword rules

Add rules one at a time in the settings. Each rule can hide posts, comments, or both, and works on its own:
an item is hidden as soon as any rule matches. The settings show worked examples of each kind of rule, with sample
posts marked *Hidden* or *Shown*, and a box to try a rule on your own text. Buttons under the field add the syntax
for you: **Exact phrase**, **Starts with**, **And**, **Or**, **Not**.

| Rule | Hides text that has |
|---|---|
| `crypto` | the word crypto, also `#crypto` (but not "cryptography") |
| `"open to work"` | this exact phrase |
| `crypto*` | words starting with crypto (cryptocurrency, cryptobro) |
| `ai + hiring` | both words, anywhere |
| `ai\|ml + hiring` | ai or ml, and hiring |
| `hiring + -remote` | hiring, but not remote |
| `/thought ?leader/` | a match for this regular expression |

What counts as the text: everything in the post (author line, text, link previews, the post it reshares),
but not its comments, which are judged one by one. So a post isn't hidden because someone commented "crypto" under it.

### People and pages rules

The quickest way: open their profile or page and click **Hide posts**, next to Follow and Message (click again to undo).
Or, in the settings, paste their address (`linkedin.com/in/simon-diff`, `/company/acme`, `/showcase/…`, `/school/…`),
the `/in/simon-diff` part, or just `simon-diff`. Display names aren't accepted on purpose: there are too many namesakes.

A rule hides posts and comments by that person or page. It also hides posts where they're the one shown at the top
("Simon Diff likes this", reposts of their posts). It does *not* hide posts that just @mention them.

## Where to find the settings

- **More menu** (top bar, every page): **More → DiffFilter**.
- **Home feed:** the small funnel counter on the same line as **Select feed view**, at the left. It shows how many items on the page are hidden.
- **Toolbar:** click the DiffFilter icon (pin it from Chrome's puzzle-piece menu).
- Every collapsed line has a **⋯** button that opens the settings too.

## Install (Chrome)

1. On this page, click the green **Code** button, then **Download ZIP**.
2. Unzip it. You get a folder called `linkedin-filter-main`. Keep it somewhere permanent:
   Chrome loads the extension from that folder, so deleting or moving it removes the extension.
3. In Chrome, go to `chrome://extensions`.
4. Turn on **Developer mode** (switch in the top right corner).
5. Click **Load unpacked** and select the `linkedin-filter-main` folder (the one that contains `manifest.json`).
6. Open LinkedIn, or reload any LinkedIn tab that was already open.

**To update:** download the ZIP again, replace the old folder with the new one, then click the ↻ reload icon on the
extension's card in `chrome://extensions` and reload LinkedIn. Your settings and stats stay. LinkedIn tabs left open
keep the old copy, which stops quietly and asks you to reload the page if you open its settings.

## Your data

- Settings and rules live in Chrome's synced extension storage, so they follow you to other computers
  where you're signed in to Chrome. No account, no server.
- Stats sync too: each computer keeps its own daily totals (the last year, per kind and per rule) in Chrome's synced
  storage, and the settings add them up. **Reset stats** clears them on every computer.
- Turn off **Sync with your other computers** to keep settings, rules and stats on this computer only.
  Turning it back on adds this computer's rules to the synced ones.
- **Save backup file** in the settings downloads everything as a JSON file; **Restore backup** loads one back.

Details in the [privacy policy](PRIVACY.md).

## Roadmap

- "Hide posts by this person" right from a post's **⋯** menu.
- Chrome Web Store listing.
- Other browsers.

Ideas welcome, see below.

## Feedback, bugs and feature requests

- Email [hello@simondiff.com](mailto:hello@simondiff.com),
- Open an [issue on GitHub](https://github.com/SimonDiff/linkedin-filter/issues), or
- Send me a DM on [LinkedIn](https://www.linkedin.com/in/simondiff/).

Want to contribute code? See [CONTRIBUTING.md](CONTRIBUTING.md).

LinkedIn changes its page often, so sometimes something that should be hidden isn't, or the More menu item goes missing:
that's the most useful thing to report. Say which page it was on and add a screenshot if you can.

## For developers

No build step: plain JavaScript, Manifest V3. After editing a file, hit ↻ on the extension's card and reload LinkedIn.

| File | What it does |
|---|---|
| `src/config.js` | Every LinkedIn selector and label: posts, comments, right-rail boxes, the More menu, the feed view control. |
| `src/rules.js` | Rule engine: parses keyword and people rules, matches them. Pure functions, no DOM. |
| `src/stats.js` | Stats counting and summaries. Pure functions, no DOM. |
| `src/store.js` | Settings (`chrome.storage.sync`) and stats (`chrome.storage.local`), backup and restore. |
| `src/scanner.js` | Finds posts, comments and boxes as LinkedIn adds them, collapses or removes the ones that match. |
| `src/settings-ui.js` | The settings panel (Shadow DOM), used in the dialog on LinkedIn and on the options page. |
| `src/illustrations.js` | The before/after pictures in the settings. |
| `src/nav.js` | The More menu item, the feed counter, the profile **Hide posts** button and the settings dialog. |
| `src/content.js`, `src/background.js`, `src/options.*` | Wiring: start-up, toolbar icon, options page. |

**Something not hidden that should be?** LinkedIn serves two page structures in 2026: the older one with readable
class names and a newer one with hashed class names and `data-view-name` / `data-testid` / `componentkey` attributes.
`src/config.js` covers both. The extension logs to the DevTools console at the **Verbose** level, prefixed `[LF]`
(type `[LF]` in the console filter): every hidden item is logged with its element, so you can see what was matched.

**Tests:**

```sh
node --test tests/*.test.js
```

**End-to-end check** (loads the extension in Chromium on mock LinkedIn pages, [`tests/e2e/mock-feed.html`](tests/e2e/mock-feed.html) and [`mock-profile.html`](tests/e2e/mock-profile.html)):

```sh
npm install --no-save playwright && npx playwright install chromium
node tests/e2e/run.js
node tests/e2e/lazy-card.js   # an ad card LinkedIn lays out late, on a fresh profile
```

**Packaging for the Chrome Web Store:** `./scripts/package.sh` builds `dist/difffilter-<version>.zip` with only the
files the extension needs (manifest, icons, `src/`, license).

## License

[MIT](LICENSE) © Simon Diff

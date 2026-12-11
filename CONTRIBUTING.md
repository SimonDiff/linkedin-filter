# Contributing

Thanks for helping out.

- **Bugs and feature requests:** open a [GitHub issue](https://github.com/SimonDiff/linkedin-filter/issues)
  or DM me on [LinkedIn](https://www.linkedin.com/in/simondiff/). For bugs, say what should have been hidden
  (or shouldn't have been), on which page (home feed, a single post, a profile), which Chrome version you use,
  and add a screenshot if you can.
- **Pull requests:** welcome. Keep them small and focused, run `node --test tests/*.test.js` before opening one,
  and if you touched the page code, `node tests/e2e/run.js` too (see the README), then try it on linkedin.com.
- **LinkedIn changed its page?** Every LinkedIn-specific selector and label lives in `src/config.js`.
  That's usually the only file a fix needs.

By contributing you agree that your work is released under the [MIT License](LICENSE).

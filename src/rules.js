// Rule engine. Pure functions, no DOM, so it runs (and is tested) in Node too.
//
// Keyword rules, one per line in the settings:
//   crypto              the word "crypto" (also #crypto), any case, any accents
//   "open to work"      an exact phrase
//   crypto*             words starting with "crypto" (cryptocurrency, cryptobro)
//   ai + hiring         both words, anywhere in the text
//   ai|ml + hiring      "ai" or "ml", and "hiring"
//   hiring + -remote    "hiring" but not "remote"
//   /\bthought ?leader/ a regular expression, for anything else
//
// People rules: a profile or page address (linkedin.com/in/…, /company/…,
// /showcase/…, /school/…), the /in/… part alone, or just the name from a
// profile address ("jane-doe"). Never a display name: too many namesakes.
(function (root) {
  // Lowercase, without accents, with look-alike letters folded back to plain
  // ones (𝗯𝗼𝗹𝗱 → bold: NFKC handles the "mathematical" letters), with
  // DiffStyle's underline/strikethrough marks dropped, and curly quotes
  // straightened.
  // keepCase: the same, without lowercasing (for case-sensitive rules).
  function normalize(text, keepCase = false) {
    const s = String(text || '')
      .normalize('NFKC')
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[‘’ʼ]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/\s+/g, ' ');
    return keepCase ? s : s.toLowerCase();
  }

  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // A regex that finds `term` as a whole word (or word prefix, with *).
  // "Word" edges are letters and digits in any script, so "ai" matches
  // "#ai" and "AI-powered" but not "said".
  function termRegex(term, keepCase = false) {
    let t = normalize(term, keepCase).trim().replace(/^"(.*)"$/, '$1').trim();
    const prefix = t.endsWith('*');
    const suffix = t.startsWith('*');
    t = t.replace(/^\*+|\*+$/g, '').trim();
    if (!t) return null;
    const body = escapeRe(t).replace(/ /g, '\\s+');
    return new RegExp(`${suffix ? '' : '(?<![\\p{L}\\p{N}])'}${body}${prefix ? '' : '(?![\\p{L}\\p{N}])'}`, 'u');
  }

  // Splits on `sep` outside double quotes.
  function splitOutsideQuotes(s, sep) {
    const out = [];
    let cur = '';
    let q = false;
    for (const ch of s) {
      if (ch === '"') q = !q;
      if (ch === sep && !q) { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur);
    return out;
  }

  // Parses a keyword rule into a matcher. Returns { ok, test(text), error }.
  // opts.caseSensitive: "AI" doesn't match "ai" (accents still don't matter).
  function parseKeyword(value, opts = {}) {
    const cs = !!opts.caseSensitive;
    const src = String(value || '').trim();
    if (!src) return { ok: false, error: 'Empty rule', test: () => false };

    const re = src.match(/^\/(.+)\/([a-z]*)$/s);
    if (re) {
      try {
        const flags = [...new Set((re[2] + (cs ? 'u' : 'iu')).split(''))].filter((f) => 'imsu'.includes(f)).join('');
        const rx = new RegExp(re[1], flags);
        return { ok: true, highlight: [rx], test: (text) => rx.test(normalize(text, cs)) || rx.test(String(text || '')) };
      } catch (e) {
        return { ok: false, error: 'Invalid regular expression', test: () => false };
      }
    }

    // " AND " (in capitals) works as well as "+".
    const clauses = splitOutsideQuotes(src.replace(/\s+AND\s+/g, ' + '), '+')
      .map((c) => c.trim())
      .filter(Boolean)
      .map((c) => {
        const not = /^[-!]/.test(c);
        const body = not ? c.slice(1).trim() : c;
        const alts = splitOutsideQuotes(body, '|').map((t) => termRegex(t, cs)).filter(Boolean);
        return { not, alts };
      })
      .filter((c) => c.alts.length);

    const must = clauses.filter((c) => !c.not);
    const mustNot = clauses.filter((c) => c.not);
    if (!must.length) return { ok: false, error: 'A rule needs at least one word that must be there', test: () => false };

    return {
      ok: true,
      // What to bold when showing a matching example (the words that must be there).
      highlight: must.flatMap((c) => c.alts),
      test(text) {
        const n = normalize(text, cs);
        const hit = (c) => c.alts.some((rx) => rx.test(n));
        return must.every(hit) && !mustNot.some(hit);
      },
    };
  }

  // "https://www.linkedin.com/in/jane-doe-123/?x=1" → "in/jane-doe-123".
  // Returns null for anything that isn't a profile or page address.
  function profileKey(href) {
    const m = String(href || '').match(/(?:^|linkedin\.com)\/?(in|company|showcase|school)\/([^/?#\s]+)/i);
    if (!m) return null;
    let slug = m[2];
    try { slug = decodeURIComponent(slug); } catch (e) { /* keep as is */ }
    return `${m[1].toLowerCase()}/${slug.toLowerCase()}`;
  }

  // Parses a people rule: a profile or page address, as a profile key.
  // Returns { ok, key?, test(profiles), error }. `profiles` is a list of
  // { key, name } found on the item.
  function parseProfile(value) {
    const src = String(value || '').trim();
    if (!src) return { ok: false, error: 'Empty rule', test: () => false };
    let key = profileKey(src);
    // A bare profile name, as in linkedin.com/in/<this>: letters, digits,
    // dashes, no spaces.
    if (!key && /^@?[\p{L}\p{N}][\p{L}\p{N}_.%-]*$/u.test(src)) key = profileKey(`in/${src.replace(/^@/, '')}`);
    if (key) return { ok: true, key, test: (profiles) => profiles.some((p) => p.key === key) };
    return { ok: false, error: 'Use their profile address, or just the name from it, like simon-diff', test: () => false };
  }

  // Compiles the stored rule lists once per settings change.
  // A rule is { id, value, scope: 'all' | 'posts' | 'comments', enabled }.
  // ---- Emojis, languages, badges ---------------------------------------------
  // Emojis as people see them: a flag, a family or 👍🏽 counts once. Symbols
  // drawn as text (©, ™, ✔ without the emoji style) don't count.
  const EMOJI = /\p{Emoji_Presentation}|\uFE0F|\p{Regional_Indicator}/u;
  function countEmoji(text) {
    const t = String(text || '');
    if (!EMOJI.test(t)) return 0;
    let n = 0;
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(t)) if (EMOJI.test(segment)) n += 1;
    } else {
      n = (t.match(new RegExp(EMOJI.source, 'gu')) || []).length;
    }
    return n;
  }

  // Language codes as Chrome's detector gives them ("en", "zh-Hant", "pt-BR") → "en", "zh", "pt".
  const baseLang = (code) => String(code || '').toLowerCase().split(/[-_]/)[0];
  function languageName(code, locale) {
    try { return new Intl.DisplayNames([locale || 'en'], { type: 'language' }).of(code); } catch (e) { return code; }
  }
  const BADGES = { premium: 'Premium', creator: 'Creator', influencer: 'Influencer' };

  function compile(settings) {
    const out = [];
    for (const r of settings.keywords || []) {
      if (r.enabled === false) continue;
      const m = parseKeyword(r.value, { caseSensitive: r.caseSensitive });
      if (m.ok) out.push({ ...r, type: 'keyword', match: (item) => m.test(item.text) });
    }
    for (const r of settings.profiles || []) {
      if (r.enabled === false) continue;
      const m = parseProfile(r.value);
      // match: 'by' (they posted or commented), 'mentions' (they're
      // @mentioned in the text) or 'both'. Older rules have none: 'by'.
      const where = r.match || 'by';
      if (m.ok) {
        out.push({
          ...r, type: 'profile', key: m.key,
          match: (item) => (where !== 'mentions' && m.test(item.profiles || [])) || (where !== 'by' && m.test(item.mentions || [])),
        });
      }
    }
    const b = settings.badges || {};
    for (const id of Object.keys(BADGES)) {
      if (b[id]) out.push({ id: `badge:${id}`, type: 'badge', badge: id, scope: 'all', match: (item) => (item.badges || []).includes(id) });
    }
    // Show only some languages, or hide some. An item whose language isn't
    // known (too short, or still being detected) is left alone.
    const L = settings.language || {};
    const langs = (L.langs || []).map(baseLang);
    if ((L.mode === 'only' || L.mode === 'hide') && langs.length) {
      out.push({
        id: 'lang', type: 'language', scope: L.scope || 'all',
        match: (item) => {
          const lang = baseLang(item.lang);
          if (lang) return L.mode === 'only' ? !langs.includes(lang) : langs.includes(lang);
          // No reliable guess, but LinkedIn offers "See translation": at least
          // it's not in the page's language.
          return !!(item.foreign && L.mode === 'only' && langs.length === 1 && langs[0] === baseLang(item.uiLang));
        },
      });
    }
    if ((settings.aiImages || {}).mode === 'post') {
      out.push({ id: 'ai-image', type: 'aiImage', scope: 'all', match: (item) => !!item.aiImage });
    }
    const E = settings.emoji || {};
    if (E.mode === 'any' || E.mode === 'more') {
      const max = E.mode === 'any' ? 0 : Math.max(0, parseInt(E.max, 10) || 0);
      out.push({ id: 'emoji', type: 'emoji', scope: E.scope || 'all', max, match: (item) => countEmoji(item.body != null ? item.body : item.text) > max });
    }
    return out;
  }

  // The first rule that hides `item` ({ kind: 'post' | 'comment', text,
  // profiles }), or null. People rules are checked first: they're the more
  // specific reason to show in the collapsed line.
  function evaluate(item, compiled) {
    const scoped = compiled.filter((r) => !r.scope || r.scope === 'all' || r.scope === `${item.kind}s`);
    for (const type of ['profile', 'keyword', 'badge', 'aiImage', 'language', 'emoji']) {
      for (const r of scoped) if (r.type === type && r.match(item)) return r;
    }
    return null;
  }

  // How a rule reads in the collapsed line: keyword “ai + hiring”, or
  // the profile's slug / the name.
  function describe(rule, item) {
    if (rule.type === 'badge') return `${BADGES[rule.badge]} badge`;
    if (rule.type === 'aiImage') return 'AI image';
    if (rule.type === 'emoji') return rule.max ? `more than ${rule.max} emojis` : 'emojis';
    if (rule.type === 'language') return item && item.lang ? `language ${languageName(baseLang(item.lang))}` : 'language';
    if (rule.type === 'profile') {
      const key = parseProfile(rule.value).key;
      return `${key && key.startsWith('in/') ? 'profile' : 'page'} ${key ? key.split('/')[1] : rule.value.trim()}`;
    }
    return `keyword “${String(rule.value).trim()}”`;
  }

  // Splits `text` into [{ text, hit }] pieces, hit = true where one of the
  // rule's required words matches, for showing examples with those words bold.
  function highlightParts(value, text) {
    const p = parseKeyword(value);
    if (!p.ok || !p.highlight) return [{ text, hit: false }];
    const marks = new Array(text.length).fill(false);
    for (const rx of p.highlight) {
      const g = new RegExp(rx.source, `g${rx.flags.replace('g', '').includes('i') ? '' : 'i'}${rx.flags.replace('g', '')}`);
      for (const m of text.matchAll(g)) for (let i = m.index; i < m.index + m[0].length; i++) marks[i] = true;
    }
    const out = [];
    for (let i = 0; i < text.length; i++) {
      if (out.length && out[out.length - 1].hit === marks[i]) out[out.length - 1].text += text[i];
      else out.push({ text: text[i], hit: marks[i] });
    }
    return out;
  }

  // Short stable hash (FNV-1a), for recognising an item seen before.
  function hash(s) {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(36);
  }

  const api = { normalize, termRegex, parseKeyword, parseProfile, profileKey, compile, evaluate, describe, highlightParts, hash, countEmoji, baseLang, languageName, BADGES };
  root.LF = Object.assign(root.LF || {}, { rules: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

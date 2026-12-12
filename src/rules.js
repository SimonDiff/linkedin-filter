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
  function normalize(text) {
    return String(text || '')
      .normalize('NFKC')
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[‘’ʼ]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/\s+/g, ' ')
      .toLowerCase();
  }

  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // A regex that finds `term` as a whole word (or word prefix, with *).
  // "Word" edges are letters and digits in any script, so "ai" matches
  // "#ai" and "AI-powered" but not "said".
  function termRegex(term) {
    let t = normalize(term).trim().replace(/^"(.*)"$/, '$1').trim();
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
  function parseKeyword(value) {
    const src = String(value || '').trim();
    if (!src) return { ok: false, error: 'Empty rule', test: () => false };

    const re = src.match(/^\/(.+)\/([a-z]*)$/s);
    if (re) {
      try {
        const flags = [...new Set((re[2] + 'iu').split(''))].filter((f) => 'imsu'.includes(f)).join('');
        const rx = new RegExp(re[1], flags);
        return { ok: true, highlight: [rx], test: (text) => rx.test(normalize(text)) || rx.test(String(text || '')) };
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
        const alts = splitOutsideQuotes(body, '|').map(termRegex).filter(Boolean);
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
        const n = normalize(text);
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
    return { ok: false, error: 'Use their profile address, or just the name from it, like jane-doe', test: () => false };
  }

  // Compiles the stored rule lists once per settings change.
  // A rule is { id, value, scope: 'all' | 'posts' | 'comments', enabled }.
  function compile(settings) {
    const out = [];
    for (const r of settings.keywords || []) {
      if (r.enabled === false) continue;
      const m = parseKeyword(r.value);
      if (m.ok) out.push({ ...r, type: 'keyword', match: (item) => m.test(item.text) });
    }
    for (const r of settings.profiles || []) {
      if (r.enabled === false) continue;
      const m = parseProfile(r.value);
      if (m.ok) out.push({ ...r, type: 'profile', match: (item) => m.test(item.profiles || []) });
    }
    return out;
  }

  // The first rule that hides `item` ({ kind: 'post' | 'comment', text,
  // profiles }), or null. People rules are checked first: they're the more
  // specific reason to show in the collapsed line.
  function evaluate(item, compiled) {
    const scoped = compiled.filter((r) => !r.scope || r.scope === 'all' || r.scope === `${item.kind}s`);
    for (const type of ['profile', 'keyword']) {
      for (const r of scoped) if (r.type === type && r.match(item)) return r;
    }
    return null;
  }

  // How a rule reads in the collapsed line: keyword “ai + hiring”, or
  // the profile's slug / the name.
  function describe(rule) {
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

  const api = { normalize, termRegex, parseKeyword, parseProfile, profileKey, compile, evaluate, describe, highlightParts, hash };
  root.LF = Object.assign(root.LF || {}, { rules: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

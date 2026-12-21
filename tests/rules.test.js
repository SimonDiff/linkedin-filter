// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../src/rules.js');

const kw = (rule, text) => R.parseKeyword(rule).test(text);

test('single words match whole words, any case, any accents', () => {
  assert.ok(kw('crypto', 'Big news about Crypto today'));
  assert.ok(kw('crypto', 'Loving #crypto'));
  assert.ok(!kw('crypto', 'cryptography is fun'));
  assert.ok(kw('cafe', 'Meet me at the café'));
  assert.ok(kw('ai', 'AI-powered everything'));
  assert.ok(!kw('ai', 'as I said before'));
});

test('look-alike bold and italic letters still match', () => {
  assert.ok(kw('hiring', '𝗪𝗲’𝗿𝗲 𝗵𝗶𝗿𝗶𝗻𝗴!'));
  assert.ok(kw('agile', '𝘢𝘨𝘪𝘭𝘦 coach'));
});

test('phrases, prefixes and suffixes', () => {
  assert.ok(kw('"open to work"', 'I am OPEN  to work again'));
  assert.ok(!kw('"open to work"', 'open for work'));
  assert.ok(kw('crypto*', 'cryptocurrency rules'));
  assert.ok(kw('*coin', 'Bitcoin to the moon'));
});

test('combinations: and, or, not', () => {
  assert.ok(kw('ai + hiring', 'We are hiring AI engineers'));
  assert.ok(!kw('ai + hiring', 'We are hiring designers'));
  assert.ok(kw('ai|ml + hiring', 'hiring ML folks'));
  assert.ok(kw('hiring AND ai', 'AI, hiring'));
  assert.ok(kw('hiring + -remote', 'hiring in Milan'));
  assert.ok(!kw('hiring + -remote', 'hiring, fully remote'));
  assert.ok(kw('"a + b" + c', 'a + b equals c'));
});

test('rules that would match everything are refused', () => {
  assert.equal(R.parseKeyword('-remote').ok, false);
  assert.equal(R.parseKeyword('   ').ok, false);
  assert.equal(R.parseKeyword('*').ok, false);
});

test('regular expressions', () => {
  assert.ok(kw('/thought ?leader/', 'A true Thought Leader'));
  assert.equal(R.parseKeyword('/([/').ok, false);
});

test('profile addresses become keys', () => {
  assert.equal(R.profileKey('https://www.linkedin.com/in/Jane-Doe-123/?miniProfile=x'), 'in/jane-doe-123');
  assert.equal(R.profileKey('/company/acme/posts/'), 'company/acme');
  assert.equal(R.profileKey('linkedin.com/showcase/acme-labs'), 'showcase/acme-labs');
  assert.equal(R.profileKey('in/m%C3%BCller'), 'in/müller');
  assert.equal(R.profileKey('https://example.com/join/us'), null);
  assert.equal(R.profileKey('Jane Doe'), null);
});

test('people rules take addresses only', () => {
  const byUrl = R.parseProfile('https://www.linkedin.com/in/jane-doe/');
  assert.ok(byUrl.test([{ key: 'in/jane-doe', name: '' }]));
  assert.ok(!byUrl.test([{ key: 'in/jane-doe-2', name: 'Jane Doe' }]));
  assert.equal(R.parseProfile('Jane Doe').ok, false);
  assert.equal(R.parseProfile('/in/jane-doe').key, 'in/jane-doe');
  assert.equal(R.parseProfile('jane-doe-12345').key, 'in/jane-doe-12345');
  assert.equal(R.parseProfile('@jane').key, 'in/jane');
  assert.equal(R.parseProfile('/company/acme').key, 'company/acme');
});

test('evaluate respects scope, enabled, and prefers people rules', () => {
  const compiled = R.compile({
    keywords: [
      { id: 'k1', value: 'crypto', scope: 'comments' },
      { id: 'k2', value: 'web3', scope: 'all' },
      { id: 'k3', value: 'nft', scope: 'all', enabled: false },
    ],
    profiles: [{ id: 'p1', value: 'linkedin.com/in/spammy', scope: 'posts' }],
  });
  const post = (text, profiles = []) => ({ kind: 'post', text, profiles });
  assert.equal(R.evaluate(post('crypto talk'), compiled), null);
  assert.equal(R.evaluate({ kind: 'comment', text: 'crypto talk', profiles: [] }, compiled).id, 'k1');
  assert.equal(R.evaluate(post('nft drop'), compiled), null);
  assert.equal(R.evaluate(post('web3', [{ key: 'in/spammy' }]), compiled).id, 'p1');
  assert.equal(R.evaluate({ kind: 'comment', text: 'hi', profiles: [{ key: 'in/spammy' }] }, compiled), null);
});

test('describe', () => {
  assert.equal(R.describe({ type: 'keyword', value: ' ai + hiring ' }), 'keyword “ai + hiring”');
  assert.equal(R.describe({ type: 'profile', value: 'https://linkedin.com/in/jane/' }), 'profile jane');
  assert.equal(R.describe({ type: 'profile', value: '/company/acme' }), 'page acme');
});

test('highlightParts bolds the required words only', () => {
  const parts = R.highlightParts('ai|ml + hiring + -remote', 'Hiring AI folks, not remote');
  assert.deepEqual(parts.filter((p) => p.hit).map((p) => p.text), ['Hiring', 'AI']);
  assert.deepEqual(R.highlightParts('crypto*', 'Cryptocurrency!').filter((p) => p.hit).map((p) => p.text), ['Crypto']);
});

test('countEmoji counts emojis as people see them', () => {
  assert.equal(R.countEmoji('Hello world'), 0);
  assert.equal(R.countEmoji('LinkedIn™ © 2026 ✔ done'), 0);
  assert.equal(R.countEmoji('Big news 🚀🚀 thanks 👍🏽'), 3);
  assert.equal(R.countEmoji('Ciao 🇮🇹 👨‍👩‍👧 ❤️'), 3);
});

test('emoji rule: any, or more than a number', () => {
  const any = R.compile({ emoji: { mode: 'any' } });
  assert.ok(R.evaluate({ kind: 'post', text: 'hi 🙂' }, any));
  assert.equal(R.evaluate({ kind: 'post', text: 'hi' }, any), null);
  const more = R.compile({ emoji: { mode: 'more', max: '2' } });
  assert.equal(R.evaluate({ kind: 'post', text: '🙂🙂' }, more), null);
  const r = R.evaluate({ kind: 'post', text: '🙂🙂🙂' }, more);
  assert.equal(r.id, 'emoji');
  assert.equal(R.describe(r), 'more than 2 emojis');
  assert.equal(R.compile({ emoji: { mode: 'off' } }).length, 0);
});

test('language rule: show only, or hide', () => {
  const only = R.compile({ language: { mode: 'only', langs: ['en', 'it'] } });
  assert.equal(R.evaluate({ kind: 'post', text: 'x', lang: 'en' }, only), null);
  assert.equal(R.evaluate({ kind: 'post', text: 'x', lang: 'it' }, only), null);
  const r = R.evaluate({ kind: 'post', text: 'x', lang: 'de' }, only);
  assert.equal(r.id, 'lang');
  assert.equal(R.describe(r, { lang: 'de' }), 'language German');
  assert.equal(R.evaluate({ kind: 'post', text: 'x' }, only), null, 'unknown language stays');
  const hide = R.compile({ language: { mode: 'hide', langs: ['pt'] } });
  assert.ok(R.evaluate({ kind: 'post', text: 'x', lang: 'pt-BR' }, hide));
  assert.equal(R.evaluate({ kind: 'post', text: 'x', lang: 'en' }, hide), null);
  assert.equal(R.compile({ language: { mode: 'only', langs: [] } }).length, 0);
});

test('language rule falls back on "See translation"', () => {
  const only = R.compile({ language: { mode: 'only', langs: ['en'] } });
  assert.ok(R.evaluate({ kind: 'post', text: 'x', foreign: true, uiLang: 'en' }, only));
  const two = R.compile({ language: { mode: 'only', langs: ['en', 'it'] } });
  assert.equal(R.evaluate({ kind: 'post', text: 'x', foreign: true, uiLang: 'en' }, two), null);
});

test('badge rules, each on its own', () => {
  const c = R.compile({ badges: { premium: true, influencer: false } });
  const r = R.evaluate({ kind: 'post', text: 'x', badges: ['premium'] }, c);
  assert.equal(R.describe(r), 'Premium badge');
  assert.equal(R.evaluate({ kind: 'post', text: 'x', badges: ['influencer'] }, c), null);
});

test('AI image rule hides the post only in "post" mode', () => {
  assert.equal(R.compile({ aiImages: { mode: 'image' } }).length, 0);
  const c = R.compile({ aiImages: { mode: 'post' } });
  assert.equal(R.describe(R.evaluate({ kind: 'post', text: 'x', aiImage: true }, c)), 'AI image');
  assert.equal(R.evaluate({ kind: 'post', text: 'x', aiImage: false }, c), null);
});

test('people rules: by them, mentioning them, or both', () => {
  const item = (by, men) => ({ kind: 'post', text: 'x', profiles: by.map((key) => ({ key })), mentions: men.map((key) => ({ key })) });
  const rule = (match) => R.compile({ profiles: [{ id: 'p', value: 'jane-doe', match }] });
  assert.ok(R.evaluate(item(['in/jane-doe'], []), rule('by')));
  assert.equal(R.evaluate(item([], ['in/jane-doe']), rule('by')), null);
  assert.equal(R.evaluate(item([], ['in/jane-doe']), rule(undefined)), null, 'older rules: by them');
  assert.ok(R.evaluate(item([], ['in/jane-doe']), rule('mentions')));
  assert.equal(R.evaluate(item(['in/jane-doe'], []), rule('mentions')), null);
  assert.ok(R.evaluate(item(['in/jane-doe'], []), rule('both')));
  assert.ok(R.evaluate(item([], ['in/jane-doe']), rule('both')));
});

test('case-sensitive keyword rules', () => {
  const cs = (rule, text) => R.parseKeyword(rule, { caseSensitive: true }).test(text);
  assert.ok(cs('AI', 'We use AI daily'));
  assert.ok(!cs('AI', 'we use ai daily'));
  assert.ok(kw('AI', 'we use ai daily'), 'still any case by default');
  assert.ok(cs('Café', 'Le Cafe is open'), 'accents still don’t matter');
  assert.ok(!cs('Apple + hiring', 'apple is hiring'));
  assert.ok(cs('/\\bGPT-\\d/', 'GPT-5 is here'));
  assert.ok(!cs('/\\bGPT-\\d/', 'gpt-5 is here'));
  const rules = R.compile({ keywords: [{ id: 'k', value: 'AI', scope: 'all', caseSensitive: true }] });
  assert.equal(rules.length, 1);
  assert.ok(rules[0].match({ text: 'AI is here' }));
  assert.ok(!rules[0].match({ text: 'said ai' }));
});

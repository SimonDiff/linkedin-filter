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

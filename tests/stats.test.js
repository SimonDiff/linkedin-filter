// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/stats.js');

test('record counts per day, kind and rule without touching the input', () => {
  const a = S.empty('2026-12-01');
  const b = S.record(a, { kind: 'post', ruleId: 'k1', label: 'keyword “x”' }, '2026-12-01');
  const c = S.record(b, { kind: 'comment', ruleId: 'k1', label: 'keyword “x”' }, '2026-12-02');
  assert.equal(a.total, 0);
  assert.equal(c.total, 2);
  assert.deepEqual(c.days, { '2026-12-01': { post: 1 }, '2026-12-02': { comment: 1 } });
  assert.equal(c.rules.k1.n, 2);
});

test('summarize: today, week, series, kinds and top rules', () => {
  let s = S.empty('2026-11-20');
  s = S.record(s, { kind: 'post', ruleId: 'a', label: 'A' }, '2026-11-20');
  for (let i = 0; i < 3; i++) s = S.record(s, { kind: 'panel', ruleId: 'b', label: 'B' }, '2026-12-10');
  s = S.record(s, { kind: 'comment', ruleId: 'a', label: 'A' }, '2026-12-11');
  const sum = S.summarize(s, '2026-12-11');
  assert.equal(sum.today, 1);
  assert.equal(sum.week, 4);
  assert.equal(sum.total, 5);
  assert.equal(sum.series.length, 14);
  assert.equal(sum.series.at(-1).day, '2026-12-11');
  assert.equal(sum.series.at(-2).n, 3);
  assert.deepEqual(sum.byKind, { post: 1, comment: 1, panel: 3 });
  assert.deepEqual(sum.topRules.map((r) => r.id), ['b', 'a']);
});

test('summarize works across month ends', () => {
  const sum = S.summarize(S.empty('2026-03-01'), '2026-03-01', 3);
  assert.deepEqual(sum.series.map((d) => d.day), ['2026-02-27', '2026-02-28', '2026-03-01']);
});

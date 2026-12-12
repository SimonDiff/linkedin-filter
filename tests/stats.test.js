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

test('toSync / fromSync round-trip the last year compactly', () => {
  let s = S.empty('2025-01-01');
  s = S.record(s, { kind: 'post', ruleId: 'k1', label: 'keyword “x”' }, '2025-01-01');
  s = S.record(s, { kind: 'panel', ruleId: 'panel:games', label: 'Puzzle games' }, '2026-12-11');
  s = S.record(s, { kind: 'comment', ruleId: 'k1', label: 'keyword “x”' }, '2026-12-11');
  const { meta, days } = S.toSync(s);
  assert.equal(days, '250101.1.0.0,261211.0.1.1');
  const back = S.fromSync(meta, days);
  assert.deepEqual(back.days, s.days);
  assert.equal(back.total, 3);
  assert.equal(back.since, '2025-01-01');
  assert.deepEqual(back.rules.k1, { label: 'keyword “x”', n: 2 });
});

test('toSync stays under the 8 KB per-key limit with a busy year', () => {
  let s = S.empty('2025-01-01');
  for (let i = 0; i < 400; i++) {
    const d = S.dayKey(new Date(2025, 0, 1 + i));
    s.days[d] = { post: 12345, comment: 678, panel: 90 };
  }
  for (let i = 0; i < 200; i++) s.rules[`k${i}`] = { label: `keyword “${'x'.repeat(80)}${i}”`, n: i };
  const { meta, days } = S.toSync(s);
  assert.ok(JSON.stringify(days).length < 8000);
  assert.ok(JSON.stringify(meta).length < 8000);
  assert.ok(days.split(',').length >= 300);
  assert.ok(meta.rules.k199, 'keeps the busiest rules');
});

test('merge adds devices together', () => {
  let a = S.empty('2026-12-01');
  a = S.record(a, { kind: 'post', ruleId: 'k1', label: 'A' }, '2026-12-10');
  let b = S.empty('2026-11-15');
  b = S.record(b, { kind: 'post', ruleId: 'k1', label: 'A' }, '2026-12-10');
  b = S.record(b, { kind: 'comment', ruleId: 'k2', label: 'B' }, '2026-12-11');
  const m = S.merge([a, b, null]);
  assert.equal(m.since, '2026-11-15');
  assert.equal(m.total, 3);
  assert.deepEqual(m.days['2026-12-10'], { post: 2 });
  assert.equal(m.rules.k1.n, 2);
  assert.equal(m.rules.k2.n, 1);
});

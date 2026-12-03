const test = require('node:test');
const assert = require('node:assert/strict');
const { computeStreaks } = require('../backend/src/lib/streak');
const { addDays, dayString, weekday } = require('../backend/src/lib/time');

const d = (day, seconds = 900) => ({ day, seconds });

test('streak counts consecutive qualifying days ending today', () => {
  const r = computeStreaks([d('2026-03-01'), d('2026-03-02'), d('2026-03-03')], '2026-03-03');
  assert.deepEqual([r.current, r.longest], [3, 3]);
});
test('streak survives until the day ends (today not yet studied)', () => {
  const r = computeStreaks([d('2026-03-01'), d('2026-03-02')], '2026-03-03');
  assert.equal(r.current, 2);
});
test('streak breaks after a missed day; longest is remembered', () => {
  const r = computeStreaks([d('2026-03-01'), d('2026-03-02'), d('2026-03-03'), d('2026-03-06')], '2026-03-06');
  assert.deepEqual([r.current, r.longest], [1, 3]);
});
test('days under 10 minutes do not count', () => {
  const r = computeStreaks([d('2026-03-02', 300), d('2026-03-03', 599)], '2026-03-03');
  assert.deepEqual([r.current, r.longest], [0, 0]);
});
test('month/year boundaries and leap day', () => {
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  const r = computeStreaks([d('2026-12-30'), d('2026-12-31'), d('2027-01-01')], '2027-01-01');
  assert.equal(r.current, 3);
});
test('dayString respects timezone boundaries', () => {
  const t = new Date('2026-03-01T20:00:00Z'); // already Mar 2 in Mumbai (UTC+5:30), still Mar 1 in New York
  assert.equal(dayString(t, 'Asia/Kolkata'), '2026-03-02');
  assert.equal(dayString(t, 'America/New_York'), '2026-03-01');
  assert.equal(dayString(t, 'UTC'), '2026-03-01');
});
test('weekday', () => { assert.equal(weekday('2026-12-05'), 6); });

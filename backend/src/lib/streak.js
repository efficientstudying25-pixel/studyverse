const { addDays } = require('./time');

/**
 * days: [{day:'YYYY-MM-DD', seconds:number}]
 * A "study day" has at least minSeconds of focus.
 * current streak counts back from today, or from yesterday if today has not qualified yet
 * (so your streak is not lost until the day actually ends).
 */
function computeStreaks(days, today, minSeconds = 600) {
  const ok = new Set(days.filter((d) => d.seconds >= minSeconds).map((d) => d.day));
  const sorted = [...ok].sort();
  let longest = 0, run = 0, prev = null;
  for (const d of sorted) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    if (run > longest) longest = run;
    prev = d;
  }
  let cursor = ok.has(today) ? today : addDays(today, -1);
  let current = 0;
  while (ok.has(cursor)) { current++; cursor = addDays(cursor, -1); }
  return { current, longest, studyDays: ok.size };
}

module.exports = { computeStreaks };

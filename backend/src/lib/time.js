// Timezone-safe helpers. All "day" logic uses an IANA timezone, never the server's local time.
function isValidTz(tz) {
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; }
}
/** 'YYYY-MM-DD' for the given instant in timezone tz */
function dayString(date, tz) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}
function addDays(dayStr, n) {
  const d = new Date(dayStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** 0=Sunday..6=Saturday for a 'YYYY-MM-DD' string */
function weekday(dayStr) { return new Date(dayStr + 'T00:00:00Z').getUTCDay(); }

module.exports = { isValidTz, dayString, addDays, weekday };
